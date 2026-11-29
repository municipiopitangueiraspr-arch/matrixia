-- Item 13 — ACL mínima para a staging de importação de atas (29/11/2026)
--
-- A migration anterior endureceu as policies RLS, mas o catálogo mostrou que
-- anon e authenticated ainda tinham privilégios de tabela, inclusive TRUNCATE.
-- A UI somente lê esta tabela diretamente; todas as mutações já passam pelas
-- RPCs SECURITY DEFINER de criação, revisão, análise e publicação.
-- Nenhum dado ou histórico é alterado por esta migration.

REVOKE ALL PRIVILEGES ON TABLE public.compras_atas_importacoes
  FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.compras_atas_importacoes TO authenticated;

-- A política de leitura municipal permanece; escrita direta não é contrato.
DROP POLICY IF EXISTS compras_atas_importacoes_manage
  ON public.compras_atas_importacoes;

DO $$
DECLARE
  v_privilege record;
BEGIN
  IF NOT has_table_privilege(
    'authenticated', 'public.compras_atas_importacoes', 'SELECT'
  ) THEN
    RAISE EXCEPTION 'authenticated precisa manter SELECT em compras_atas_importacoes';
  END IF;

  FOR v_privilege IN
    SELECT role_name, privilege_name
      FROM (VALUES
        ('anon', 'SELECT'), ('anon', 'INSERT'), ('anon', 'UPDATE'),
        ('anon', 'DELETE'), ('anon', 'TRUNCATE'), ('anon', 'REFERENCES'),
        ('anon', 'TRIGGER'),
        ('authenticated', 'INSERT'), ('authenticated', 'UPDATE'),
        ('authenticated', 'DELETE'), ('authenticated', 'TRUNCATE'),
        ('authenticated', 'REFERENCES'), ('authenticated', 'TRIGGER')
      ) AS required(role_name, privilege_name)
  LOOP
    IF has_table_privilege(
      v_privilege.role_name,
      'public.compras_atas_importacoes',
      v_privilege.privilege_name
    ) THEN
      RAISE EXCEPTION 'Privilégio direto não revogado: % % em compras_atas_importacoes',
        v_privilege.role_name, v_privilege.privilege_name;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_catalog.pg_policies
     WHERE schemaname = 'public'
       AND tablename = 'compras_atas_importacoes'
       AND policyname = 'compras_atas_importacoes_read'
       AND cmd = 'SELECT'
       AND 'authenticated' = ANY (roles)
  ) THEN
    RAISE EXCEPTION 'Policy municipal de leitura autenticada não encontrada';
  END IF;

  IF has_function_privilege(
       'anon', 'public.compras_criar_rascunho_ata_importacao(uuid,integer,jsonb,jsonb,jsonb)'::regprocedure, 'EXECUTE'
     )
     OR has_function_privilege(
       'anon', 'public.compras_salvar_rascunho_ata_importacao(uuid,jsonb,jsonb,jsonb,text)'::regprocedure, 'EXECUTE'
     )
     OR has_function_privilege(
       'anon', 'public.compras_analisar_publicacao_ata_importacao(uuid)'::regprocedure, 'EXECUTE'
     )
     OR has_function_privilege(
       'anon', 'public.compras_publicar_ata_importacao(uuid,boolean,jsonb)'::regprocedure, 'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'RPC de importação não pode ser executável por anon';
  END IF;

  IF NOT has_function_privilege(
       'authenticated', 'public.compras_criar_rascunho_ata_importacao(uuid,integer,jsonb,jsonb,jsonb)'::regprocedure, 'EXECUTE'
     )
     OR NOT has_function_privilege(
       'authenticated', 'public.compras_salvar_rascunho_ata_importacao(uuid,jsonb,jsonb,jsonb,text)'::regprocedure, 'EXECUTE'
     )
     OR NOT has_function_privilege(
       'authenticated', 'public.compras_analisar_publicacao_ata_importacao(uuid)'::regprocedure, 'EXECUTE'
     )
     OR NOT has_function_privilege(
       'authenticated', 'public.compras_publicar_ata_importacao(uuid,boolean,jsonb)'::regprocedure, 'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'authenticated precisa manter EXECUTE nas quatro RPCs de importação';
  END IF;
END
$$;
