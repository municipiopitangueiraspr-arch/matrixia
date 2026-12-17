-- MatrixIA — Onda 6: hardening de grants do recebimento e ocorrências.
-- A migration de composição reabriu acidentalmente a RPC legada de entrega;
-- authenticated deve usar somente o wrapper idempotente.

REVOKE ALL ON FUNCTION public.compras_registrar_entrega(
  integer, jsonb, text, date, text, text, jsonb
) FROM PUBLIC, anon, authenticated;

-- Ocorrências são gravadas exclusivamente pelas RPCs SECURITY DEFINER,
-- e lidas somente dentro do escopo municipal/organizacional via RLS.
REVOKE ALL ON TABLE public.pedidos_ocorrencias FROM anon, authenticated;
GRANT SELECT ON TABLE public.pedidos_ocorrencias TO authenticated;

DO $assert_receiving_grants$
BEGIN
  IF has_function_privilege(
    'authenticated',
    'public.compras_registrar_entrega(integer,jsonb,text,date,text,text,jsonb)'::regprocedure,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'RPC direta de recebimento ainda disponível para authenticated';
  END IF;

  IF NOT has_function_privilege(
    'authenticated',
    'public.compras_registrar_entrega_idempotente(uuid,integer,jsonb,text,date,text,text,jsonb)'::regprocedure,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Wrapper idempotente de recebimento sem EXECUTE para authenticated';
  END IF;

  IF has_table_privilege('anon', 'public.pedidos_ocorrencias', 'INSERT')
     OR has_table_privilege('anon', 'public.pedidos_ocorrencias', 'UPDATE')
     OR has_table_privilege('anon', 'public.pedidos_ocorrencias', 'DELETE') THEN
    RAISE EXCEPTION 'anon ainda possui escrita direta em pedidos_ocorrencias';
  END IF;
END
$assert_receiving_grants$;
