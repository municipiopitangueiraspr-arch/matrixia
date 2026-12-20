-- RECONSTRUÇÃO EQUIVALENTE (não é o SQL original).
-- Proveniência: inspeção read-only do schema remoto Supabase em 2026-12-19.
-- Evidência: modulos_acoes_catalogo possui RLS ativo, ACL authenticated=r e
-- policy modulos_acoes_catalogo_read_active_modules para authenticated.

ALTER TABLE public.modulos_acoes_catalogo ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON TABLE public.modulos_acoes_catalogo TO authenticated;

DROP POLICY IF EXISTS modulos_acoes_catalogo_read_active_modules
  ON public.modulos_acoes_catalogo;

CREATE POLICY modulos_acoes_catalogo_read_active_modules
  ON public.modulos_acoes_catalogo
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.modulos_sistema m
      WHERE m.nome = modulos_acoes_catalogo.modulo
        AND m.ativo IS TRUE
    )
  );
