-- Fase 1.2. Uma única identidade municipal de lote: public.municipal_lots.id.
-- Não publicar geometrias, importar DXF ou criar registros automaticamente.
BEGIN;

-- Os dados atuais estavam vazios no diagnóstico. Se a base mudar antes da
-- aplicação, não inferir o município de registros antigos nem fazer limpeza.
LOCK TABLE public.municipal_lots IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF to_regclass('territorio_previa.contornos') IS NULL THEN
    RAISE EXCEPTION 'Aplique e homologue a fundação territorial da Fase 1.1 antes da Fase 1.2.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.municipal_lots) THEN
    RAISE EXCEPTION 'Existem lotes municipais legados sem município explícito; revisão de vínculos necessária antes da migration.';
  END IF;
END
$$;

ALTER TABLE public.municipal_lots
  ADD COLUMN municipio_id uuid NOT NULL REFERENCES public.municipios(id) ON DELETE RESTRICT,
  ADD CONSTRAINT municipal_lots_municipio_id_id_key UNIQUE (municipio_id, id);
-- A inscrição cadastral pode ser repetida em municípios diferentes, mas não
-- duas vezes no mesmo município. O UUID permanece a PK e não muda com o mapa.
DROP INDEX public.municipal_lots_registry_code_uidx;
CREATE UNIQUE INDEX municipal_lots_registry_code_uidx
  ON public.municipal_lots (municipio_id, lower(btrim(registry_code)))
  WHERE registry_code IS NOT NULL;
COMMENT ON COLUMN public.municipal_lots.municipio_id IS
  'Tenant canônico public.municipios.id. Identidade de lote independente do mapa e da microárea.';

-- O mapa do Censo legado não contém tenant_id e há mais de um município ativo.
-- Qualquer vínculo legado precisa de atribuição revisada; não assumir o tenant
-- pela sessão do usuário, pelo nome do arquivo ou por haver um mapa publicado.
CREATE TABLE territorio_previa.importacoes_legado_municipios (
  importacao_legado_id uuid PRIMARY KEY REFERENCES public.census_map_imports(id) ON DELETE RESTRICT,
  municipio_id uuid NOT NULL REFERENCES public.municipios(id) ON DELETE RESTRICT,
  justificativa text NOT NULL CHECK (length(btrim(justificativa)) > 0),
  registrado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE territorio_previa.importacoes_legado_municipios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.importacoes_legado_municipios FROM PUBLIC, anon, authenticated, service_role;

-- Origem versionada, ainda provisória, sem substituir map_lot_id nem publicar
-- geometria. O mesmo imóvel mantém o UUID quando uma versão é revisada.
CREATE TABLE territorio_previa.lote_origens (
  municipio_id uuid NOT NULL,
  municipal_lot_id uuid NOT NULL,
  arquivo_sha256 text NOT NULL,
  parser_versao text NOT NULL,
  entidade_indice integer NOT NULL,
  justificativa text NOT NULL CHECK (length(btrim(justificativa)) > 0),
  registrado_por_db name NOT NULL DEFAULT session_user,
  registrado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (municipio_id, arquivo_sha256, parser_versao, entidade_indice),
  UNIQUE (municipio_id, municipal_lot_id, arquivo_sha256, parser_versao),
  FOREIGN KEY (municipio_id, municipal_lot_id)
    REFERENCES public.municipal_lots(municipio_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (municipio_id, arquivo_sha256, parser_versao, entidade_indice)
    REFERENCES territorio_previa.contornos(municipio_id, arquivo_sha256, parser_versao, entidade_indice)
    ON DELETE RESTRICT
);
ALTER TABLE territorio_previa.lote_origens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.lote_origens FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION territorio_previa.bloquear_reescrita_origem()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Origem territorial revisada não pode ser apagada ou reescrita; registrar revisão em etapa própria.' USING ERRCODE='23514';
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.bloquear_reescrita_origem() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER lote_origens_preservar
  BEFORE UPDATE OR DELETE ON territorio_previa.lote_origens
  FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();
CREATE TRIGGER importacoes_legado_preservar
  BEFORE UPDATE OR DELETE ON territorio_previa.importacoes_legado_municipios
  FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();

CREATE FUNCTION territorio_previa.validar_origem_lote()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM 1 FROM territorio_previa.importacoes i
   WHERE i.municipio_id=NEW.municipio_id AND i.arquivo_sha256=NEW.arquivo_sha256
     AND i.parser_versao=NEW.parser_versao FOR SHARE OF i;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Importação de origem inexistente.' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM territorio_previa.contornos c
     WHERE c.municipio_id = NEW.municipio_id
       AND c.arquivo_sha256 = NEW.arquivo_sha256
       AND c.parser_versao = NEW.parser_versao
       AND c.entidade_indice = NEW.entidade_indice
       AND c.camada = 'Lotes_Urbanos'
       AND c.status_extracao = 'extraido' AND c.original IS NOT NULL
       AND extensions.ST_IsValid(c.original) FOR UPDATE OF c;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Origem não é um contorno de lote estrutural e geometricamente válido no mesmo município.' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.validar_origem_lote() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER lote_origens_validar
  BEFORE INSERT ON territorio_previa.lote_origens
  FOR EACH ROW EXECUTE FUNCTION territorio_previa.validar_origem_lote();

-- A função privada abaixo não é endpoint de aplicativo e não recebe serviço
-- privilegiado de cliente. O tenant é explícito por se tratar de revisão DB.
-- Essa operação cria PENDENTE ou registra uma nova proveniência em UUID
-- existente, sempre após revisão individual, sem confirmar o datum.
CREATE FUNCTION territorio_previa.registrar_lote_revisado(
  p_municipio_id uuid,
  p_arquivo_sha256 text,
  p_parser_versao text,
  p_entidade_indice integer,
  p_justificativa text,
  p_decisao text,
  p_lote_id uuid DEFAULT NULL,
  p_expected_version integer DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  v_lote_id uuid;
  v_version integer;
  v_status text;
BEGIN
  IF p_decisao IS NULL OR p_decisao NOT IN ('NOVO_LOTE','MESMO_LOTE')
     OR (p_decisao='NOVO_LOTE' AND p_lote_id IS NOT NULL)
     OR (p_decisao='MESMO_LOTE' AND p_lote_id IS NULL) THEN
    RAISE EXCEPTION 'Decisão explícita NOVO_LOTE ou MESMO_LOTE e identidade coerente obrigatórias.' USING ERRCODE='23514';
  END IF;
  IF p_justificativa IS NULL OR btrim(p_justificativa) = '' THEN
    RAISE EXCEPTION 'Informe a justificativa da revisão.' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.municipios m WHERE m.id=p_municipio_id AND m.ativo IS TRUE) THEN
    RAISE EXCEPTION 'Município inexistente ou inativo.' USING ERRCODE='23503';
  END IF;
  -- Fixar a metadata da importação durante a decisão para impedir revisão concorrente.
  PERFORM 1 FROM territorio_previa.importacoes i
   WHERE i.municipio_id=p_municipio_id AND i.arquivo_sha256=p_arquivo_sha256
     AND i.parser_versao=p_parser_versao FOR SHARE OF i;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Importação revisável não encontrada.' USING ERRCODE='23514';
  END IF;
  -- Bloqueio de origem serializa duas tentativas de registrar o mesmo contorno.
  PERFORM 1 FROM territorio_previa.contornos c
   WHERE c.municipio_id=p_municipio_id AND c.arquivo_sha256=p_arquivo_sha256
     AND c.parser_versao=p_parser_versao AND c.entidade_indice=p_entidade_indice
     AND c.camada='Lotes_Urbanos' AND c.status_extracao='extraido'
     AND c.original IS NOT NULL AND extensions.ST_IsValid(c.original)
   FOR UPDATE OF c;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contorno válido de lote não encontrado para este município.' USING ERRCODE='23514';
  END IF;
  SELECT o.municipal_lot_id INTO v_lote_id FROM territorio_previa.lote_origens o
   WHERE o.municipio_id=p_municipio_id AND o.arquivo_sha256=p_arquivo_sha256
     AND o.parser_versao=p_parser_versao AND o.entidade_indice=p_entidade_indice;
  IF FOUND THEN
    IF p_lote_id IS NOT NULL AND v_lote_id IS DISTINCT FROM p_lote_id THEN
      RAISE EXCEPTION 'Origem já associada a outro UUID permanente; revisão obrigatória.' USING ERRCODE='23505';
    END IF;
    -- Replay devolve UUID existente sem criar nova identidade nem trocar vínculo.
    RETURN v_lote_id;
  END IF;
  IF p_lote_id IS NULL THEN
    IF p_expected_version IS NOT NULL THEN
      RAISE EXCEPTION 'Lote novo não admite versão esperada.' USING ERRCODE='23514';
    END IF;
    INSERT INTO public.municipal_lots (municipio_id, registration_status)
      VALUES (p_municipio_id, 'PENDENTE') RETURNING id INTO v_lote_id;
  ELSE
    SELECT l.id, l.version, l.registration_status INTO v_lote_id, v_version, v_status
      FROM public.municipal_lots l
      WHERE l.id=p_lote_id AND l.municipio_id=p_municipio_id
      FOR UPDATE OF l;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Identidade não encontrada no município informado.' USING ERRCODE='42501';
    END IF;
    IF p_expected_version IS NULL OR p_expected_version IS DISTINCT FROM v_version THEN
      RAISE EXCEPTION 'Versão cadastral mudou; revise o vínculo antes de continuar.' USING ERRCODE='40001';
    END IF;
    IF v_status='INATIVO' THEN
      RAISE EXCEPTION 'Não vincular nova origem a lote inativo sem revisão cadastral.' USING ERRCODE='23514';
    END IF;
  END IF;
  INSERT INTO territorio_previa.lote_origens(
    municipio_id, municipal_lot_id, arquivo_sha256, parser_versao, entidade_indice, justificativa
  ) VALUES (p_municipio_id,v_lote_id,p_arquivo_sha256,p_parser_versao,p_entidade_indice,btrim(p_justificativa));
  RETURN v_lote_id;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.registrar_lote_revisado(uuid,text,text,integer,text,text,uuid,integer)
  FROM PUBLIC, anon, authenticated, service_role;


CREATE FUNCTION territorio_previa.preservar_contorno_referenciado()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM territorio_previa.lote_origens o
    WHERE o.municipio_id=OLD.municipio_id AND o.arquivo_sha256=OLD.arquivo_sha256
      AND o.parser_versao=OLD.parser_versao AND o.entidade_indice=OLD.entidade_indice
  ) THEN
    RAISE EXCEPTION 'Contorno de origem já referenciado por identidade permanente.' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.preservar_contorno_referenciado() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER contornos_preservar_origem_lote BEFORE UPDATE OR DELETE ON territorio_previa.contornos
  FOR EACH ROW EXECUTE FUNCTION territorio_previa.preservar_contorno_referenciado();

CREATE FUNCTION territorio_previa.preservar_importacao_referenciada()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM territorio_previa.lote_origens o
      WHERE o.municipio_id=OLD.municipio_id AND o.arquivo_sha256=OLD.arquivo_sha256
        AND o.parser_versao=OLD.parser_versao
  ) THEN
    RAISE EXCEPTION 'Importação já referenciada por identidade permanente; registre nova versão.' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.preservar_importacao_referenciada() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER importacoes_preservar_origem_lote BEFORE UPDATE OR DELETE ON territorio_previa.importacoes
  FOR EACH ROW EXECUTE FUNCTION territorio_previa.preservar_importacao_referenciada();

-- Um mapa legado que move uma feição entre importações não pode deslocar o
-- lote municipal para uma importação sem atribuição do mesmo tenant.
CREATE FUNCTION app_private.guardar_movimento_mapa_lote()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'app_private', 'auth' AS $$
BEGIN
  IF NEW.import_id IS DISTINCT FROM OLD.import_id AND EXISTS (
    SELECT 1 FROM public.municipal_lots l
     WHERE l.map_lot_id=OLD.id AND NOT EXISTS (
       SELECT 1 FROM territorio_previa.importacoes_legado_municipios lm
        WHERE lm.importacao_legado_id=NEW.import_id AND lm.municipio_id=l.municipio_id
     )
  ) THEN
    RAISE EXCEPTION 'Feição vinculada exige revisão da atribuição municipal da nova importação.' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION app_private.guardar_movimento_mapa_lote() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER census_map_lots_guardar_movimento_municipal
  BEFORE UPDATE OF import_id ON public.census_map_lots
  FOR EACH ROW EXECUTE FUNCTION app_private.guardar_movimento_mapa_lote();

-- Escopo de tenant aplicado inclusive ao RPC privilegiado anterior.
DROP POLICY municipal_lots_read_municipal_users ON public.municipal_lots;
CREATE POLICY municipal_lots_read_municipal_users ON public.municipal_lots
  FOR SELECT TO authenticated
  USING (public.municipal_lot_registry_can_read()
         AND app_private.has_municipio_access(municipio_id));

DROP POLICY municipal_lot_history_read_managers ON public.municipal_lot_history;
CREATE POLICY municipal_lot_history_read_managers ON public.municipal_lot_history
  FOR SELECT TO authenticated
  USING (public.municipal_lot_registry_can_manage() AND EXISTS (
    SELECT 1 FROM public.municipal_lots l
      WHERE l.id=municipal_lot_id AND app_private.has_municipio_access(l.municipio_id)
  ));

-- O trigger legado continua impedindo remoção. Amplia-se a checagem para
-- tenant imutável, inclusive quando a operação vem de RPC SECURITY DEFINER.
CREATE OR REPLACE FUNCTION app_private.guard_municipal_lot_registry_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'app_private', 'auth'
AS $$
DECLARE
  v_tenant uuid;
  v_trusted boolean := (
    (session_user = (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid='public.municipal_lots'::regclass)
      AND current_setting('role',true) = 'none' AND auth.uid() IS NULL)
    OR (current_setting('role',true)='service_role' AND auth.role()='service_role')
  );
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'O cadastro municipal de lotes não pode ser removido; use situação inativo.' USING ERRCODE='23514';
  END IF;
  IF NOT coalesce(v_trusted,false) THEN
    IF auth.uid() IS NULL OR NOT coalesce(public.municipal_lot_registry_can_manage(),false) THEN
      RAISE EXCEPTION 'Seu perfil não pode gravar o cadastro municipal de lotes.' USING ERRCODE='42501';
    END IF;
    v_tenant := app_private.current_municipio_id();
    IF v_tenant IS NULL THEN
      RAISE EXCEPTION 'Contexto municipal vigente e inequívoco é obrigatório.' USING ERRCODE='42501';
    END IF;
    IF TG_OP='INSERT' AND NEW.municipio_id IS NULL THEN
      NEW.municipio_id := v_tenant;
    END IF;
    IF NEW.municipio_id IS DISTINCT FROM v_tenant THEN
      RAISE EXCEPTION 'Lote fora do município autorizado.' USING ERRCODE='42501';
    END IF;
  END IF;
  IF TG_OP='UPDATE' AND OLD.municipio_id IS DISTINCT FROM NEW.municipio_id THEN
    RAISE EXCEPTION 'A identidade permanente não pode trocar de município.' USING ERRCODE='23514';
  END IF;
  IF NEW.municipio_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.municipios m WHERE m.id=NEW.municipio_id AND m.ativo IS TRUE
  ) THEN
    RAISE EXCEPTION 'Município explícito e ativo obrigatório.' USING ERRCODE='23514';
  END IF;
  IF NEW.map_lot_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.census_map_lots ml
      JOIN territorio_previa.importacoes_legado_municipios lm ON lm.importacao_legado_id=ml.import_id
     WHERE ml.id=NEW.map_lot_id AND lm.municipio_id=NEW.municipio_id
  ) THEN
    RAISE EXCEPTION 'Atribuição municipal da geometria legada não revisada.' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION app_private.guard_municipal_lot_registry_write() FROM PUBLIC, anon, authenticated, service_role;

-- Assinatura existente preservada; controle de escopo antes de consultar IDs.
create or replace function public.municipal_lot_registry_save(
  p_lot_id uuid default null,
  p_map_lot_id uuid default null,
  p_registry_code text default null,
  p_cadastral_label text default null,
  p_block_reference text default null,
  p_street_name text default null,
  p_address_number text default null,
  p_neighborhood_name text default null,
  p_property_type_code text default null,
  p_registration_status text default 'PENDENTE',
  p_expected_version integer default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'app_private', 'auth'
as $function$
declare
  v_tenant uuid;
  v_lot public.municipal_lots%rowtype;
  v_old_map_lot_id uuid;
  v_target_map_lot_id uuid;
begin
  if auth.uid() is null or not coalesce(public.municipal_lot_registry_can_manage(), false) then
    raise exception 'Seu perfil não pode cadastrar ou alterar o cadastro municipal de lotes.' using errcode = '42501';
  end if;

  v_tenant := app_private.current_municipio_id();
  if v_tenant is null then
    raise exception 'Contexto municipal vigente e inequívoco é obrigatório.' using errcode='42501';
  end if;
  if p_lot_id is not null and not exists (
    select 1 from public.municipal_lots l where l.id=p_lot_id and l.municipio_id=v_tenant
  ) then
    raise exception 'Lote cadastrado não encontrado no município autorizado.' using errcode='P0002';
  end if;
  if p_map_lot_id is not null and not exists (
    select 1 from public.census_map_lots ml
    join territorio_previa.importacoes_legado_municipios lm on lm.importacao_legado_id=ml.import_id
    where ml.id=p_map_lot_id and lm.municipio_id=v_tenant
  ) then
    raise exception 'Geometria não atribuída ao município autorizado.' using errcode='23514';
  end if;

  if p_registration_status is null
     or p_registration_status not in ('PENDENTE', 'CONFIRMADO', 'INATIVO') then
    raise exception 'A situação cadastral informada não é válida.' using errcode = '23514';
  end if;
  if p_registration_status = 'CONFIRMADO' and p_property_type_code is null then
    raise exception 'Classifique o tipo de uso do lote antes de confirmar o cadastro.' using errcode = '23514';
  end if;
  if p_property_type_code is not null and not exists (
    select 1 from public.municipal_lot_types t
     where t.code = p_property_type_code and t.is_active is true
  ) then
    raise exception 'O tipo de uso selecionado não está ativo no catálogo municipal.' using errcode = '23514';
  end if;

  if p_map_lot_id is not null then
    select map_lot.id
      into v_target_map_lot_id
      from public.census_map_lots map_lot
      join public.census_map_imports map_import on map_import.id = map_lot.import_id
     where map_lot.id = p_map_lot_id
       and map_lot.is_valid is true
       and map_import.is_current is true
       and map_import.status = 'PUBLISHED'
       and map_import.division_saved_at is not null
     for share of map_lot, map_import;
    if not found and p_lot_id is not null then
      select lot.map_lot_id
        into v_target_map_lot_id
        from public.municipal_lots lot
       where lot.id = p_lot_id and lot.municipio_id = v_tenant
         and lot.map_lot_id = p_map_lot_id;
    end if;
    if v_target_map_lot_id is null then
      raise exception 'Escolha uma geometria válida da versão publicada atual; só é permitido preservar, sem alterar, um vínculo histórico deste mesmo cadastro.' using errcode = '23514';
    end if;
    if exists (
      select 1 from public.municipal_lots other_lot
       where other_lot.municipio_id = v_tenant and other_lot.map_lot_id = p_map_lot_id
         and other_lot.id is distinct from p_lot_id
    ) then
      raise exception 'Esta geometria já está vinculada a outro lote cadastrado.' using errcode = '23505';
    end if;
  end if;

  if p_lot_id is null then
    if p_expected_version is not null then
      raise exception 'A versão esperada deve ficar vazia ao cadastrar um lote novo.' using errcode = '23514';
    end if;
    insert into public.municipal_lots (
      municipio_id, registry_code, map_lot_id, property_type_code, registration_status,
      cadastral_label, block_reference, street_name, address_number, neighborhood_name,
      created_by, updated_by
    ) values (
      v_tenant, nullif(btrim(p_registry_code), ''), p_map_lot_id, p_property_type_code, p_registration_status,
      nullif(btrim(p_cadastral_label), ''), nullif(btrim(p_block_reference), ''),
      nullif(btrim(p_street_name), ''), nullif(btrim(p_address_number), ''),
      nullif(btrim(p_neighborhood_name), ''), auth.uid(), auth.uid()
    ) returning * into v_lot;
  else
    select * into v_lot
      from public.municipal_lots
     where id = p_lot_id and municipio_id = v_tenant
     for update;
    if not found then
      raise exception 'O lote cadastrado não foi encontrado.' using errcode = 'P0002';
    end if;
    if p_expected_version is null or p_expected_version is distinct from v_lot.version then
      raise exception 'Este lote foi alterado por outra pessoa. Recarregue os dados antes de salvar.' using errcode = '40001';
    end if;

    v_old_map_lot_id := v_lot.map_lot_id;
    if v_old_map_lot_id is distinct from p_map_lot_id
       and exists (
         select 1 from public.census_households household
          where household.municipal_lot_id = p_lot_id
       ) then
      raise exception 'Este cadastro possui domicílios explicitamente vinculados. Atualize esses vínculos no fluxo autorizado de domicílios antes de trocar ou remover a geometria.' using errcode = '23514';
    end if;

    update public.municipal_lots
       set registry_code = nullif(btrim(p_registry_code), ''),
           map_lot_id = p_map_lot_id,
           property_type_code = p_property_type_code,
           registration_status = p_registration_status,
           cadastral_label = nullif(btrim(p_cadastral_label), ''),
           block_reference = nullif(btrim(p_block_reference), ''),
           street_name = nullif(btrim(p_street_name), ''),
           address_number = nullif(btrim(p_address_number), ''),
           neighborhood_name = nullif(btrim(p_neighborhood_name), ''),
           version = version + 1,
           updated_by = auth.uid(),
           updated_at = clock_timestamp()
     where id = p_lot_id and municipio_id = v_tenant
     returning * into v_lot;

  end if;

  return to_jsonb(v_lot);
end;
$function$;
REVOKE ALL ON FUNCTION public.municipal_lot_registry_save(uuid,uuid,text,text,text,text,text,text,text,text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_lot_registry_save(uuid,uuid,text,text,text,text,text,text,text,text,integer) TO authenticated;

-- Vínculo domiciliar legado conserva regra de geometria e acrescenta tenant.
create or replace function app_private.census_households_link_municipal_lot()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'app_private', 'auth'
as $function$
declare
  v_map_lot_id uuid;
  v_municipio_id uuid;
  v_registration_status text;
begin
  if tg_op = 'INSERT' then
    if new.municipal_lot_id is not null
       and auth.role() is distinct from 'service_role'
       and (auth.uid() is null or not coalesce(public.municipal_lot_registry_can_manage(), false)) then
      raise exception 'Seu perfil não pode alterar o vínculo municipal do domicílio.' using errcode = '42501';
    end if;
  elsif new.municipal_lot_id is distinct from old.municipal_lot_id
     or (old.municipal_lot_id is not null and new.lot_id is distinct from old.lot_id) then
    if auth.role() is distinct from 'service_role'
       and (auth.uid() is null or not coalesce(public.municipal_lot_registry_can_manage(), false)) then
      raise exception 'Seu perfil não pode alterar o vínculo municipal do domicílio.' using errcode = '42501';
    end if;
  end if;

  if new.municipal_lot_id is null then
    return new;
  end if;

  select lot.map_lot_id, lot.registration_status, lot.municipio_id
    into v_map_lot_id, v_registration_status, v_municipio_id
    from public.municipal_lots lot
   where lot.id = new.municipal_lot_id
   for share of lot;

  if not found then
    raise exception 'O lote municipal selecionado não existe.' using errcode = '23503';
  end if;
  if auth.uid() is not null and not coalesce(app_private.has_municipio_access(v_municipio_id),false) then
    raise exception 'Vínculo territorial fora do município autorizado.' using errcode='42501';
  end if;
  if not exists (
    select 1 from public.census_map_lots ml
    join territorio_previa.importacoes_legado_municipios lm on lm.importacao_legado_id=ml.import_id
    where ml.id=new.lot_id and lm.municipio_id=v_municipio_id
  ) then
    raise exception 'A origem cartográfica do domicílio não foi atribuída ao município do lote.' using errcode='23514';
  end if;
  if v_map_lot_id is null or new.lot_id is distinct from v_map_lot_id then
    raise exception 'O vínculo do domicílio deve corresponder à geometria atualmente associada ao lote municipal.' using errcode = '23514';
  end if;
  if v_registration_status = 'INATIVO'
     and (tg_op = 'INSERT' or new.municipal_lot_id is distinct from old.municipal_lot_id) then
    raise exception 'Não é possível vincular um novo domicílio a um lote municipal inativo.' using errcode = '23514';
  end if;

  return new;
end;
$function$;
REVOKE ALL ON FUNCTION app_private.census_households_link_municipal_lot() FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
