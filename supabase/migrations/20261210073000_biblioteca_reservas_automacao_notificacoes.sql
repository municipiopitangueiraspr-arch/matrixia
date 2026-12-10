-- Automação nativa do ciclo de reservas da Biblioteca Municipal.
-- A fila reage a devoluções/cancelamentos/expirações e a rotina diária é idempotente.

CREATE OR REPLACE FUNCTION public.bib_notificar_equipe_reserva(
  p_municipio_id uuid,
  p_tipo text,
  p_titulo text,
  p_mensagem text,
  p_prioridade text DEFAULT 'normal',
  p_entidade_id text DEFAULT NULL,
  p_chave text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  v_usuario record;
  v_inseridas integer := 0;
  v_chave text := coalesce(p_chave, p_entidade_id, p_tipo);
BEGIN
  IF p_municipio_id IS NULL OR p_tipo IS NULL OR p_titulo IS NULL OR p_mensagem IS NULL THEN
    RETURN 0;
  END IF;

  FOR v_usuario IN
    SELECT u.id
      FROM public.usuarios u
     WHERE u.ativo IS TRUE
       AND u.perfil IN ('ADMIN', 'BIBLIOTECARIO', 'BIBLIOTECARIO_RESPONSAVEL')
     ORDER BY u.id
  LOOP
    -- O lock torna o teste + insert idempotente mesmo com duas devoluções concorrentes.
    PERFORM pg_advisory_xact_lock(
      hashtextextended(concat_ws('|', p_municipio_id::text, v_usuario.id::text, p_tipo, v_chave), 0)
    );
    IF NOT EXISTS (
      SELECT 1
        FROM public.bib_notificacoes n
       WHERE n.municipio_id = p_municipio_id
         AND n.usuario_id = v_usuario.id
         AND n.tipo = p_tipo
         AND n.entidade = 'RESERVA'
         AND n.entidade_id = coalesce(p_entidade_id, v_chave)
         AND n.mensagem = p_mensagem
    ) THEN
      INSERT INTO public.bib_notificacoes(
        municipio_id, usuario_id, tipo, titulo, mensagem, prioridade, entidade, entidade_id
      ) VALUES (
        p_municipio_id, v_usuario.id, p_tipo, p_titulo, p_mensagem,
        CASE WHEN p_prioridade IN ('normal', 'alta', 'critica') THEN p_prioridade ELSE 'normal' END,
        'RESERVA', coalesce(p_entidade_id, v_chave)
      );
      v_inseridas := v_inseridas + 1;
    END IF;
  END LOOP;
  RETURN v_inseridas;
END;
$function$;

CREATE OR REPLACE FUNCTION public.bib_liberar_proxima_reserva_automatica(
  p_municipio_id uuid,
  p_livro_id integer,
  p_dias_retirada integer DEFAULT 7
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  r public.bib_reservas;
  v_dias integer := greatest(1, least(coalesce(p_dias_retirada, 7), 30));
  v_disponivel boolean;
BEGIN
  IF p_municipio_id IS NULL OR p_livro_id IS NULL THEN RETURN 0; END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.bib_exemplares e
     WHERE e.municipio_id = p_municipio_id AND e.livro_id = p_livro_id
       AND e.ativo IS TRUE AND e.situacao = 'DISPONIVEL'
  ) INTO v_disponivel;
  IF NOT v_disponivel THEN RETURN 0; END IF;

  SELECT * INTO r
    FROM public.bib_reservas
   WHERE municipio_id = p_municipio_id AND livro_id = p_livro_id AND status = 'ATIVA'
     AND NOT EXISTS (
       SELECT 1 FROM public.bib_reservas a
        WHERE a.municipio_id = p_municipio_id AND a.livro_id = p_livro_id
          AND a.status = 'AGUARDANDO_RETIRADA'
     )
   ORDER BY data_reserva, id
   LIMIT 1
   FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN 0; END IF;

  UPDATE public.bib_reservas
     SET status = 'AGUARDANDO_RETIRADA',
         data_expiracao = current_date + v_dias,
         observacoes = CASE
           WHEN NULLIF(btrim(coalesce(observacoes, '')), '') IS NULL
             THEN 'Liberada automaticamente para retirada até ' || (current_date + v_dias)::text
           ELSE observacoes || ' | Liberada automaticamente para retirada até ' || (current_date + v_dias)::text
         END
   WHERE id = r.id AND municipio_id = p_municipio_id;

  PERFORM public.bib_registrar_auditoria(
    'RESERVA_LIBERADA_AUTOMATICAMENTE', 'RESERVA', r.id::text,
    jsonb_build_object('livro_id', r.livro_id, 'leitor_id', r.leitor_id, 'data_expiracao', current_date + v_dias)
  );
  PERFORM public.bib_notificar_equipe_reserva(
    p_municipio_id, 'RESERVA_LIBERADA', 'Reserva liberada para retirada',
    'A próxima reserva da obra #' || r.livro_id || ' está aguardando retirada até ' || (current_date + v_dias)::text || '.',
    'alta', r.id::text, 'liberada:' || r.id::text
  );
  RETURN 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.bib_processar_fila_livro_automatica(
  p_municipio_id uuid,
  p_livro_id integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
BEGIN
  RETURN public.bib_liberar_proxima_reserva_automatica(p_municipio_id, p_livro_id, 7);
END;
$function$;

CREATE OR REPLACE FUNCTION public.bib_reserva_devolucao_liberar_fila()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  v_livro_id integer;
BEGIN
  IF OLD.data_devolucao IS NULL AND NEW.data_devolucao IS NOT NULL THEN
    SELECT e.livro_id INTO v_livro_id
      FROM public.bib_exemplares e
     WHERE e.id = NEW.exemplar_id AND e.municipio_id = NEW.municipio_id;
    IF v_livro_id IS NOT NULL THEN
      PERFORM public.bib_processar_fila_livro_automatica(NEW.municipio_id, v_livro_id);
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_bib_reserva_devolucao_liberar_fila ON public.bib_emprestimo_itens;
CREATE TRIGGER trg_bib_reserva_devolucao_liberar_fila
AFTER UPDATE OF data_devolucao ON public.bib_emprestimo_itens
FOR EACH ROW EXECUTE FUNCTION public.bib_reserva_devolucao_liberar_fila();

CREATE OR REPLACE FUNCTION public.bib_cancelar_reserva(p_reserva_id integer, p_motivo text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  x public.bib_reservas;
  v_motivo text := NULLIF(btrim(coalesce(p_motivo, '')), '');
BEGIN
  IF NOT app_private.bib_cultura_gestor() THEN
    RAISE EXCEPTION 'Sem permissão para a Biblioteca' USING errcode = '42501';
  END IF;
  IF v_motivo IS NULL OR length(v_motivo) < 3 THEN
    RAISE EXCEPTION 'Informe o motivo do cancelamento' USING errcode = '22023';
  END IF;
  SELECT * INTO x FROM public.bib_reservas
   WHERE id = p_reserva_id AND municipio_id = app_private.current_municipio_id() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva não encontrada' USING errcode = 'P0002'; END IF;
  IF x.status NOT IN ('ATIVA', 'AGUARDANDO_RETIRADA') THEN
    RAISE EXCEPTION 'Somente reservas ativas ou aguardando retirada podem ser canceladas' USING errcode = '22023';
  END IF;
  UPDATE public.bib_reservas
     SET status = 'CANCELADA',
         observacoes = CASE WHEN NULLIF(btrim(coalesce(observacoes, '')), '') IS NULL
           THEN 'Cancelamento: ' || v_motivo ELSE observacoes || ' | Cancelamento: ' || v_motivo END
   WHERE id = x.id RETURNING * INTO x;
  PERFORM public.bib_registrar_auditoria('RESERVA_CANCELADA', 'RESERVA', x.id::text,
    jsonb_build_object('motivo', v_motivo, 'status_anterior', 'ATIVA', 'status_novo', x.status));
  PERFORM public.bib_notificar_equipe_reserva(x.municipio_id, 'RESERVA_CANCELADA', 'Reserva cancelada',
    'A reserva #' || x.id || ' da obra #' || x.livro_id || ' foi cancelada. A fila será reavaliada.',
    'normal', x.id::text, 'cancelada:' || x.id::text);
  PERFORM public.bib_processar_fila_livro_automatica(x.municipio_id, x.livro_id);
  RETURN to_jsonb(x);
END;
$function$;

CREATE OR REPLACE FUNCTION public.bib_expirar_reservas()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  v_mun uuid := app_private.current_municipio_id();
  item record;
  v_expiradas integer := 0;
BEGIN
  IF NOT app_private.bib_cultura_gestor() THEN RAISE EXCEPTION 'Sem permissão para a Biblioteca' USING errcode = '42501'; END IF;
  FOR item IN SELECT id, livro_id, leitor_id FROM public.bib_reservas
    WHERE municipio_id = v_mun AND status = 'AGUARDANDO_RETIRADA'
      AND data_expiracao IS NOT NULL AND data_expiracao < current_date
    ORDER BY data_expiracao, id FOR UPDATE
  LOOP
    UPDATE public.bib_reservas SET status = 'EXPIRADA', observacoes = CASE
      WHEN NULLIF(btrim(coalesce(observacoes, '')), '') IS NULL THEN 'Reserva expirada por falta de retirada'
      ELSE observacoes || ' | Reserva expirada por falta de retirada' END WHERE id = item.id;
    PERFORM public.bib_registrar_auditoria('RESERVA_EXPIRADA', 'RESERVA', item.id::text,
      jsonb_build_object('livro_id', item.livro_id, 'leitor_id', item.leitor_id));
    PERFORM public.bib_notificar_equipe_reserva(v_mun, 'RESERVA_EXPIRADA', 'Reserva expirada',
      'A reserva #' || item.id || ' da obra #' || item.livro_id || ' expirou sem retirada.',
      'alta', item.id::text, 'expirada:' || item.id::text);
    PERFORM public.bib_processar_fila_livro_automatica(v_mun, item.livro_id);
    v_expiradas := v_expiradas + 1;
  END LOOP;
  RETURN jsonb_build_object('expiradas', v_expiradas);
END;
$function$;

CREATE OR REPLACE FUNCTION public.bib_reservas_rotina_diaria()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  m record;
  r record;
  v_expiradas integer := 0;
  v_lembretes integer := 0;
  v_liberadas integer := 0;
BEGIN
  FOR m IN SELECT DISTINCT municipio_id FROM public.bib_reservas WHERE municipio_id IS NOT NULL LOOP
    FOR r IN SELECT id, livro_id, leitor_id, data_expiracao FROM public.bib_reservas
      WHERE municipio_id = m.municipio_id AND status = 'AGUARDANDO_RETIRADA'
        AND data_expiracao IS NOT NULL AND data_expiracao < current_date
      ORDER BY data_expiracao, id FOR UPDATE SKIP LOCKED
    LOOP
      UPDATE public.bib_reservas SET status = 'EXPIRADA', observacoes = CASE
        WHEN NULLIF(btrim(coalesce(observacoes, '')), '') IS NULL THEN 'Reserva expirada por falta de retirada'
        ELSE observacoes || ' | Reserva expirada por falta de retirada' END WHERE id = r.id;
      PERFORM public.bib_registrar_auditoria('RESERVA_EXPIRADA', 'RESERVA', r.id::text,
        jsonb_build_object('livro_id', r.livro_id, 'leitor_id', r.leitor_id, 'origem', 'ROTINA_DIARIA'));
      PERFORM public.bib_notificar_equipe_reserva(m.municipio_id, 'RESERVA_EXPIRADA', 'Reserva expirada',
        'A reserva #' || r.id || ' da obra #' || r.livro_id || ' expirou sem retirada.', 'alta', r.id::text, 'expirada:' || r.id::text);
      v_expiradas := v_expiradas + 1;
      v_liberadas := v_liberadas + public.bib_processar_fila_livro_automatica(m.municipio_id, r.livro_id);
    END LOOP;
    FOR r IN SELECT id, livro_id, data_expiracao FROM public.bib_reservas
      WHERE municipio_id = m.municipio_id AND status = 'AGUARDANDO_RETIRADA'
        AND data_expiracao = current_date + 1
    LOOP
      PERFORM public.bib_notificar_equipe_reserva(m.municipio_id, 'RESERVA_VENCIMENTO_PROXIMO', 'Reserva perto do vencimento',
        'A reserva #' || r.id || ' da obra #' || r.livro_id || ' vence em ' || r.data_expiracao::text || '.', 'normal', r.id::text,
        'lembrete:' || r.id::text || ':' || r.data_expiracao::text);
      v_lembretes := v_lembretes + 1;
    END LOOP;
    FOR r IN SELECT DISTINCT livro_id FROM public.bib_reservas
      WHERE municipio_id = m.municipio_id AND status = 'ATIVA'
    LOOP
      v_liberadas := v_liberadas + public.bib_processar_fila_livro_automatica(m.municipio_id, r.livro_id);
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('expiradas', v_expiradas, 'lembretes', v_lembretes, 'liberadas', v_liberadas);
END;
$function$;

CREATE OR REPLACE FUNCTION public.bib_registrar_emprestimo(
  p_leitor_id integer, p_exemplares integer[], p_dias integer DEFAULT NULL::integer
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  v_mun uuid := app_private.current_municipio_id();
  v_leitor public.bib_leitores;
  v_pessoa public.pessoas;
  v_cfg public.bib_configuracoes;
  v_dias integer; v_ativo integer; v_atrasado integer; v_qtd integer; v_exemplares_bloqueados integer;
  v_emprestimo public.bib_emprestimos;
BEGIN
  IF NOT app_private.bib_cultura_gestor() THEN RAISE EXCEPTION 'Sem permissão para a Biblioteca' USING errcode = '42501'; END IF;
  IF v_mun IS NULL OR NOT app_private.has_municipio_access(v_mun) THEN RAISE EXCEPTION 'Usuário sem acesso ao município da Biblioteca' USING errcode = '42501'; END IF;
  IF p_exemplares IS NULL OR cardinality(p_exemplares) = 0 THEN RAISE EXCEPTION 'Selecione ao menos um exemplar disponível' USING errcode = '22023'; END IF;
  v_qtd := cardinality(p_exemplares);
  IF EXISTS (SELECT 1 FROM unnest(p_exemplares) s(exemplar_id) WHERE exemplar_id IS NULL OR exemplar_id <= 0) THEN RAISE EXCEPTION 'A seleção contém identificador de exemplar inválido' USING errcode = '22023'; END IF;
  IF v_qtd <> (SELECT count(DISTINCT s.exemplar_id) FROM unnest(p_exemplares) s(exemplar_id)) THEN RAISE EXCEPTION 'Exemplar repetido na seleção' USING errcode = '22023'; END IF;
  SELECT * INTO v_leitor FROM public.bib_leitores WHERE id = p_leitor_id AND municipio_id = v_mun FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Leitor não encontrado neste município' USING errcode = 'P0002'; END IF;
  IF v_leitor.status <> 'ATIVO' THEN RAISE EXCEPTION 'A inscrição do leitor não está ativa' USING errcode = '22023'; END IF;
  SELECT * INTO v_pessoa FROM public.pessoas WHERE id = v_leitor.pessoa_id AND municipio_id = app_private.bib_municipality_id(v_mun) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pessoa vinculada ao leitor não encontrada neste município' USING errcode = 'P0002'; END IF;
  IF v_pessoa.situacao_cadastral IS DISTINCT FROM 'ativa' THEN RAISE EXCEPTION 'A pessoa está com situação cadastral incompatível para empréstimo' USING errcode = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.bib_bloqueios b WHERE b.municipio_id = v_mun AND b.leitor_id = p_leitor_id AND b.ativo AND (b.fim IS NULL OR b.fim >= now())) THEN RAISE EXCEPTION 'O leitor possui bloqueio ativo' USING errcode = '42501'; END IF;
  SELECT count(*) INTO v_atrasado FROM public.bib_emprestimos e WHERE e.municipio_id = v_mun AND e.leitor_id = p_leitor_id AND e.status IN ('ABERTO','PARCIAL','ATRASADO') AND e.prazo_devolucao < current_date;
  IF v_atrasado > 0 THEN RAISE EXCEPTION 'O leitor possui empréstimos em atraso' USING errcode = '22023'; END IF;
  SELECT * INTO v_cfg FROM public.bib_configuracoes WHERE municipio_id = v_mun AND id = 1;
  SELECT count(*) INTO v_ativo FROM public.bib_emprestimo_itens i JOIN public.bib_emprestimos e ON e.id = i.emprestimo_id AND e.municipio_id = i.municipio_id WHERE i.municipio_id = v_mun AND e.leitor_id = p_leitor_id AND e.status IN ('ABERTO','PARCIAL','ATRASADO') AND i.data_devolucao IS NULL;
  IF v_ativo + v_qtd > coalesce(v_cfg.limite_livros_por_leitor, 3) THEN RAISE EXCEPTION 'O limite de exemplares em circulação do leitor seria ultrapassado' USING errcode = '22023'; END IF;
  PERFORM ex.id FROM public.bib_exemplares ex WHERE ex.id = ANY(p_exemplares) ORDER BY ex.id FOR UPDATE;
  GET DIAGNOSTICS v_exemplares_bloqueados = ROW_COUNT;
  IF v_exemplares_bloqueados <> v_qtd THEN RAISE EXCEPTION 'Um ou mais exemplares não existem ou não estão disponíveis neste município' USING errcode = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_exemplares) s(exemplar_id) LEFT JOIN public.bib_exemplares ex ON ex.id = s.exemplar_id WHERE ex.id IS NULL OR ex.municipio_id IS DISTINCT FROM v_mun OR ex.ativo IS NOT TRUE OR ex.situacao IS DISTINCT FROM 'DISPONIVEL') THEN RAISE EXCEPTION 'Um ou mais exemplares não estão disponíveis para empréstimo' USING errcode = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_exemplares) s(exemplar_id) JOIN public.bib_exemplares ex ON ex.id = s.exemplar_id JOIN public.bib_reservas r ON r.livro_id = ex.livro_id AND r.municipio_id = ex.municipio_id WHERE r.municipio_id = v_mun AND r.status IN ('ATIVA','AGUARDANDO_RETIRADA') AND r.leitor_id <> p_leitor_id) THEN RAISE EXCEPTION 'Há reserva ativa de outro leitor para uma das obras selecionadas' USING errcode = '22023'; END IF;
  v_dias := least(greatest(coalesce(p_dias, v_cfg.prazo_padrao_dias, 14), 1), coalesce(v_cfg.prazo_maximo_dias, 30));
  INSERT INTO public.bib_emprestimos (municipio_id, leitor_id, usuario_id, data_retirada, prazo_devolucao, status, renovacoes) VALUES (v_mun, p_leitor_id, app_private.current_user_id(), now(), current_date + v_dias, 'ABERTO', 0) RETURNING * INTO v_emprestimo;
  INSERT INTO public.bib_emprestimo_itens (municipio_id, emprestimo_id, exemplar_id) SELECT v_mun, v_emprestimo.id, s.exemplar_id FROM unnest(p_exemplares) s(exemplar_id) ORDER BY s.exemplar_id;
  PERFORM public.bib_registrar_auditoria('EMPRESTIMO_REGISTRADO', 'EMPRESTIMO', v_emprestimo.id::text, jsonb_build_object('leitor_id', p_leitor_id, 'pessoa_id', v_leitor.pessoa_id, 'exemplares', p_exemplares, 'prazo', v_emprestimo.prazo_devolucao));
  PERFORM public.bib_notificar_equipe_reserva(v_mun, 'RESERVA_RETIRADA', 'Reserva retirada', 'A reserva do leitor #' || p_leitor_id || ' foi concluída com um novo empréstimo.', 'normal', NULL, 'retirada:emprestimo:' || v_emprestimo.id::text);
  RETURN to_jsonb(v_emprestimo) || jsonb_build_object('itens', v_qtd);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.bib_reservas_rotina_diaria() TO authenticated;
GRANT EXECUTE ON FUNCTION public.bib_notificar_equipe_reserva(uuid, text, text, text, text, text, text) TO authenticated;

DO $schedule$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'biblioteca-reservas-diaria') THEN
    PERFORM cron.schedule('biblioteca-reservas-diaria', '0 10 * * *', 'SELECT public.bib_reservas_rotina_diaria();');
  END IF;
END
$schedule$;
