-- Item 13 — tranche de auditoria e documentos (29/11/2026)
--
-- Decisões desta tranche:
--   * auditoria_eventos é a trilha canônica para novas mutações;
--   * compras_eventos_auditoria permanece preservada para leitura histórica/transição;
--   * compras_documentos_modulo recebe o mesmo trigger canônico das entidades documentais;
--   * ambas as trilhas ficam append-only para authenticated/anon;
--   * as policies Storage compras_documentos_storage_* não são removidas nesta etapa:
--     o frontend ainda faz upload antes do registro de metadados em documentos_modulo.
--     Sua substituição exige primeiro um fluxo de pré-registro/rollback transacional.

-- 1) Trilha canônica para o contrato documental legado ainda consumido pelo frontend.
drop trigger if exists compras_documentos_modulo_auditoria_canonica
  on public.compras_documentos_modulo;

create trigger compras_documentos_modulo_auditoria_canonica
after insert or update or delete on public.compras_documentos_modulo
for each row execute function app_private.registrar_auditoria_canonica();

-- 2) Preserva a trilha paralela durante a transição, mas impede mutação direta.
drop trigger if exists compras_eventos_auditoria_append_only
  on public.compras_eventos_auditoria;

create trigger compras_eventos_auditoria_append_only
before update or delete on public.compras_eventos_auditoria
for each row execute function app_private.bloquear_auditoria_mutacao();

revoke insert, update, delete on table public.auditoria_eventos from anon, authenticated;
revoke insert, update, delete on table public.compras_eventos_auditoria from anon, authenticated;

-- 3) O registro documental deve aceitar somente os MIME types do bucket/fluxo atual,
--    manter o limite efetivo do frontend e exigir o formato de path do Storage:
--    <municipio>/<entidade>/<entidade_id>/<uuid>-<nome seguro>.
create or replace function public.compras_registrar_documento(
  p_entidade text,
  p_entidade_id text,
  p_nome_arquivo text,
  p_storage_path text,
  p_mime_type text,
  p_tamanho_bytes bigint
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
declare
  tid uuid := app_private.current_municipio_id();
  uid integer := app_private.current_user_id();
  d public.compras_documentos_modulo;
  v_mime text := lower(btrim(coalesce(p_mime_type, '')));
  v_entidade text := upper(btrim(coalesce(p_entidade, '')));
  v_nome text := btrim(coalesce(p_nome_arquivo, ''));
begin
  if tid is null or uid is null then
    raise exception 'Tenant ou usuário não identificado' using errcode = '42501';
  end if;

  if v_entidade not in ('ATA','ADITIVO','PEDIDO','ENTREGA','OCORRENCIA','ESTORNO') then
    raise exception 'Entidade inválida' using errcode = '22023';
  end if;

  if v_nome = '' or length(v_nome) > 255 then
    raise exception 'Nome de arquivo inválido' using errcode = '22023';
  end if;

  if v_mime not in (
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/png',
    'image/jpeg'
  ) then
    raise exception 'Tipo MIME não permitido' using errcode = '22023';
  end if;

  if p_storage_path is null
     or p_storage_path !~ (
       '^' || tid::text || '/' || v_entidade || '/[^/\\]+/[0-9a-fA-F-]{36}-[^/]+$'
     ) then
    raise exception 'Caminho de documento inválido' using errcode = '22023';
  end if;

  if p_tamanho_bytes is null or p_tamanho_bytes <= 0 or p_tamanho_bytes > 26214400 then
    raise exception 'Documento excede o limite de 25 MB' using errcode = '22023';
  end if;

  if v_entidade = 'ATA' and not exists (
    select 1 from public.atas a
     where a.id::text = p_entidade_id
       and a.municipio_id = tid
  ) then
    raise exception 'Ata não pertence ao município corrente' using errcode = '22023';
  end if;

  insert into public.compras_documentos_modulo (
    municipio_id, entidade, entidade_id, nome_arquivo, storage_path,
    mime_type, tamanho_bytes, enviado_por
  )
  values (
    tid, v_entidade, p_entidade_id, v_nome, p_storage_path,
    v_mime, p_tamanho_bytes, uid
  )
  returning * into d;

  -- A auditoria canônica é emitida pelo trigger da tabela, preservando antes/depois,
  -- ator, município, request/correlação e hash sem duplicar uma gravação manual aqui.
  return to_jsonb(d);
end;
$$;

revoke execute on function public.compras_registrar_documento(text,text,text,text,text,bigint)
  from public, anon;
grant execute on function public.compras_registrar_documento(text,text,text,text,text,bigint)
  to authenticated;

-- Guardas de regressão da tranche.
do $$
begin
  if not exists (
    select 1 from pg_trigger
     where tgname = 'compras_documentos_modulo_auditoria_canonica'
       and tgrelid = 'public.compras_documentos_modulo'::regclass
  ) then
    raise exception 'Trigger canônico de compras_documentos_modulo não foi criado';
  end if;

  if not exists (
    select 1 from pg_trigger
     where tgname = 'compras_eventos_auditoria_append_only'
       and tgrelid = 'public.compras_eventos_auditoria'::regclass
  ) then
    raise exception 'Trigger append-only da trilha legada não foi criado';
  end if;
end;
$$;
