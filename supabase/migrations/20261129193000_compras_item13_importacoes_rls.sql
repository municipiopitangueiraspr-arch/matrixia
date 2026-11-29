-- MatrixIA — Item 13: endurecimento inicial do contrato de importação de atas.
-- As RPCs já exigem sessão e papel municipal; as policies não devem permanecer em PUBLIC.
-- Esta migration não altera dados nem publica importações.

DROP POLICY IF EXISTS compras_atas_importacoes_read ON public.compras_atas_importacoes;
CREATE POLICY compras_atas_importacoes_read
  ON public.compras_atas_importacoes
  FOR SELECT
  TO authenticated
  USING (app_private.has_municipio_access(municipio_id));

DROP POLICY IF EXISTS compras_atas_importacoes_manage ON public.compras_atas_importacoes;
CREATE POLICY compras_atas_importacoes_manage
  ON public.compras_atas_importacoes
  FOR ALL
  TO authenticated
  USING (app_private.has_municipio_role(municipio_id, ARRAY['tenant_admin'::text, 'compras_manager'::text]))
  WITH CHECK (app_private.has_municipio_role(municipio_id, ARRAY['tenant_admin'::text, 'compras_manager'::text]));

DO $$
DECLARE
  v_public_policies text;
BEGIN
  SELECT string_agg(policyname, ', ' ORDER BY policyname)
    INTO v_public_policies
    FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename = 'compras_atas_importacoes'
     AND 'public' = ANY (roles);

  IF v_public_policies IS NOT NULL THEN
    RAISE EXCEPTION 'Policies de importação ainda expostas a PUBLIC: %', v_public_policies;
  END IF;
END
$$;
