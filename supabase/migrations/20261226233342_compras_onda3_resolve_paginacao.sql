-- Expose only the nine-parameter RPC. Its defaults preserve older callers.
SET LOCAL lock_timeout='3s';
DO $fix$
DECLARE
  body text := pg_get_functiondef('public.compras_onda3_pagina(text,integer,integer,text,text,boolean,integer,boolean,boolean)'::regprocedure);
  callsite text := 'RETURN public.compras_onda3_pagina(v_resource, v_page, v_page_size, p_busca, p_estado, p_only_open);';
BEGIN
  IF strpos(body,callsite)=0 THEN RAISE EXCEPTION 'Contrato de Compras divergente'; END IF;
  ALTER FUNCTION public.compras_onda3_pagina(text,integer,integer,text,text,boolean) SET SCHEMA app_private;
  REVOKE EXECUTE ON FUNCTION app_private.compras_onda3_pagina(text,integer,integer,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
  EXECUTE replace(body,callsite,replace(callsite,'public.','app_private.'));
END
$fix$;
NOTIFY pgrst, 'reload schema';
