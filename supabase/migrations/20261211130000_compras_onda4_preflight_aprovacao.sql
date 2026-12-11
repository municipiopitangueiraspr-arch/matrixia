CREATE OR REPLACE FUNCTION public.compras_pedidos_aprovaveis(p_pedido_ids integer[])
RETURNS integer[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  v_pedido_id integer;
  v_autorizados integer[] := ARRAY[]::integer[];
BEGIN
  IF auth.uid() IS NULL OR app_private.current_user_perfil() NOT IN ('ADMIN', 'SECRETARIO') THEN
    RETURN v_autorizados;
  END IF;

  FOREACH v_pedido_id IN ARRAY coalesce(p_pedido_ids, ARRAY[]::integer[]) LOOP
    BEGIN
      IF NOT app_private.can_access_pedido(v_pedido_id) THEN
        CONTINUE;
      END IF;
      PERFORM app_private.require_pedido_action(v_pedido_id, 'pedidos_aprovar');
      v_autorizados := array_append(v_autorizados, v_pedido_id);
    EXCEPTION
      WHEN insufficient_privilege THEN
        NULL;
    END;
  END LOOP;

  RETURN v_autorizados;
END;
$function$;

REVOKE ALL ON FUNCTION public.compras_pedidos_aprovaveis(integer[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compras_pedidos_aprovaveis(integer[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.compras_pedidos_aprovaveis(integer[]) TO authenticated;
