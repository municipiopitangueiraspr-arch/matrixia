-- MatrixIA — reconciliação forward da auditoria unificada (29/11/2026)
--
-- Contexto:
-- O histórico remoto registra a migration 20261129233154_compras_item13_auditoria_unificada,
-- mas o SQL original não foi encontrado em main, branches ou histórico Git disponível.
-- Esta migration NÃO declara ser uma cópia daquele SQL perdido. Ela codifica o estado-alvo
-- observado read-only no projeto Supabase remoto: triggers das tabelas abaixo chamando
-- app_private.registrar_auditoria_canonica().
--
-- Escopo desta reconciliação: alinhar a fonte versionada ao estado atual observável, sem
-- backfill, alteração de registros existentes, consolidação/apagamento de trilhas históricas
-- ou mudanças nas policies de Storage. Aplicar somente depois de revisar dependências e
-- comparar o catálogo do ambiente de destino. A operação drop/create é idempotente quanto
-- ao resultado do catálogo, mas exige lock breve das tabelas enumeradas.

DO $reconcile$
DECLARE
  v_table text;
  v_relation regclass;
  v_tables text[] := ARRAY[
    'compras_classificacoes',
    'compras_contrato_eventos',
    'compras_contratos',
    'compras_demandas',
    'compras_documento_versoes',
    'compras_execucoes_contratuais',
    'compras_feriados',
    'compras_modelos_artefato',
    'compras_modelos_artefato_versoes',
    'compras_obrigacoes',
    'compras_pca_itens',
    'compras_pesquisa_precos',
    'compras_processos_fornecedores',
    'compras_processos_itens',
    'compras_propostas',
    'compras_publicacoes',
    'compras_recursos',
    'compras_tarefas',
    'compras_transmissoes',
    'compras_processos',
    'compras_documentos',
    'compras_decisoes'
  ];
BEGIN
  IF to_regprocedure('app_private.registrar_auditoria_canonica()') IS NULL THEN
    RAISE EXCEPTION
      'Reconciliação interrompida: app_private.registrar_auditoria_canonica() não existe';
  END IF;

  FOREACH v_table IN ARRAY v_tables LOOP
    v_relation := to_regclass(format('public.%I', v_table));
    IF v_relation IS NULL THEN
      RAISE EXCEPTION
        'Reconciliação interrompida: tabela public.% não existe', v_table;
    END IF;

    IF NOT EXISTS (
      SELECT 1
        FROM pg_attribute a
       WHERE a.attrelid = v_relation
         AND a.attname = 'municipio_id'
         AND a.attnum > 0
         AND NOT a.attisdropped
    ) OR NOT EXISTS (
      SELECT 1
        FROM pg_attribute a
       WHERE a.attrelid = v_relation
         AND a.attname IN ('id', 'uuid')
         AND a.attnum > 0
         AND NOT a.attisdropped
    ) THEN
      RAISE EXCEPTION
        'Reconciliação interrompida: public.% não satisfaz o contrato municipio_id + id/uuid',
        v_table;
    END IF;

    EXECUTE format(
      'DROP TRIGGER IF EXISTS auditoria_canonica_trigger ON public.%I',
      v_table
    );
    EXECUTE format(
      'CREATE TRIGGER auditoria_canonica_trigger '
      'AFTER INSERT OR UPDATE OR DELETE ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION app_private.registrar_auditoria_canonica()',
      v_table
    );
  END LOOP;

  -- Asserção de catálogo: cada tabela enumerada deve possuir exatamente o trigger
  -- canônico esperado, vinculado à função segura existente.
  FOREACH v_table IN ARRAY v_tables LOOP
    v_relation := to_regclass(format('public.%I', v_table));
    IF NOT EXISTS (
      SELECT 1
        FROM pg_trigger t
       WHERE t.tgrelid = v_relation
         AND t.tgname = 'auditoria_canonica_trigger'
         AND NOT t.tgisinternal
         AND t.tgenabled <> 'D'
         AND t.tgfoid = to_regprocedure('app_private.registrar_auditoria_canonica()')
    ) THEN
      RAISE EXCEPTION
        'Reconciliação incompleta: trigger canônico ausente ou desabilitado em public.%',
        v_table;
    END IF;
  END LOOP;
END
$reconcile$;
