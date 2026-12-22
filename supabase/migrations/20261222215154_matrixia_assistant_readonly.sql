-- MatrixIA test assistant: schema metadata and bounded read-only SELECT executor.
-- The Edge Function verifies the caller's MatrixIA/Supabase session before using
-- the server-side service key; these RPCs are intentionally unavailable to clients.

CREATE OR REPLACE FUNCTION public.matrixia_assistant_schema()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'table_name', tables.table_name,
        'columns', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'name', columns.column_name,
                'type', columns.data_type
              ) ORDER BY columns.ordinal_position
            ),
            '[]'::jsonb
          )
          FROM information_schema.columns AS columns
          WHERE columns.table_schema = 'public'
            AND columns.table_name = tables.table_name
        ),
        'foreign_keys', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'column', keys.column_name,
                'references_table', refs.table_name,
                'references_column', refs.column_name
              ) ORDER BY keys.ordinal_position
            ),
            '[]'::jsonb
          )
          FROM information_schema.key_column_usage AS keys
          JOIN information_schema.constraint_column_usage AS refs
            ON refs.constraint_catalog = keys.constraint_catalog
           AND refs.constraint_schema = keys.constraint_schema
           AND refs.constraint_name = keys.constraint_name
           AND refs.table_name <> keys.table_name
          WHERE keys.table_schema = 'public'
            AND keys.table_name = tables.table_name
            AND keys.position_in_unique_constraint IS NOT NULL
        )
      ) ORDER BY tables.table_name
    ),
    '[]'::jsonb
  )
  FROM information_schema.tables AS tables
  WHERE tables.table_schema = 'public'
    AND tables.table_type IN ('BASE TABLE', 'VIEW', 'FOREIGN')
    AND LEFT(tables.table_name, 1) <> '_';
$function$;

CREATE OR REPLACE FUNCTION public.matrixia_assistant_execute_readonly(p_query text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET statement_timeout = '8s'
AS $function$
DECLARE
  query_text text := btrim(p_query);
  result jsonb;
  called_function text[];
  allowed_functions text[] := ARRAY[
    'abs', 'age', 'array', 'array_agg', 'avg', 'bool_and', 'bool_or', 'btrim', 'cast',
    'ceil', 'ceiling', 'char_length', 'coalesce', 'concat', 'concat_ws', 'count',
    'date_part', 'date_trunc', 'extract', 'floor', 'generate_series', 'greatest', 'json_agg',
    'jsonb_agg', 'jsonb_build_object', 'json_build_object', 'least', 'length', 'lower', 'ltrim',
    'max', 'min', 'nullif', 'now', 'round', 'row', 'split_part', 'string_agg', 'substr',
    'substring', 'sum', 'to_char', 'to_date', 'to_json', 'to_jsonb', 'to_timestamp', 'trim',
    'trunc', 'upper'
  ];
  syntax_words text[] := ARRAY['all', 'any', 'as', 'exists', 'filter', 'in', 'over', 'partition', 'select', 'values', 'with'];
BEGIN
  IF query_text IS NULL OR query_text = '' OR length(query_text) > 12000 THEN
    RAISE EXCEPTION 'A consulta está vazia ou excede o limite permitido.' USING ERRCODE = '22023';
  END IF;

  IF query_text !~* '^\s*(select|with)\M'
     OR position(';' IN query_text) > 0
     OR position('--' IN query_text) > 0
     OR position('/*' IN query_text) > 0
     OR position('*/' IN query_text) > 0
     OR position('$' IN query_text) > 0 THEN
    RAISE EXCEPTION 'Somente uma consulta SELECT sem comentários é permitida.' USING ERRCODE = '42501';
  END IF;

  IF query_text ~* '\m(insert|update|delete|merge|upsert|drop|alter|create|truncate|grant|revoke|copy|call|do|execute|refresh|vacuum|analyze|comment|set|reset|begin|commit|rollback|into|lock|listen|notify|prepare|deallocate|discard|transaction|security|owner|language)\M'
     OR query_text ~* '\m(auth|storage|vault|extensions|realtime|graphql_public|information_schema|net|cron|supabase_migrations)\M\s*\.'
     OR query_text ~* '\m(nextval|setval|pg_sleep|pg_advisory_[a-z_]+|set_config|dblink_[a-z_]*|lo_import|lo_export|pg_read_[a-z_]*|pg_ls_[a-z_]*)\M' THEN
    RAISE EXCEPTION 'A consulta contém uma operação ou função não permitida.' USING ERRCODE = '42501';
  END IF;

  FOR called_function IN
    SELECT matches.parts
    FROM regexp_matches(query_text, '\m([a-z_][a-z0-9_$]*)\M\s*\(', 'gi') AS matches(parts)
  LOOP
    IF lower(called_function[1]) <> ALL (allowed_functions)
       AND lower(called_function[1]) <> ALL (syntax_words) THEN
      RAISE EXCEPTION 'A função SQL % não está autorizada.', called_function[1] USING ERRCODE = '42501';
    END IF;
  END LOOP;

  EXECUTE format(
    'SELECT COALESCE(jsonb_agg(to_jsonb(rows_limited)), ''[]''::jsonb) FROM (SELECT * FROM (%s) AS assistant_rows LIMIT 100) AS rows_limited',
    query_text
  ) INTO result;

  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.matrixia_assistant_schema() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.matrixia_assistant_execute_readonly(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.matrixia_assistant_schema() TO service_role;
GRANT EXECUTE ON FUNCTION public.matrixia_assistant_execute_readonly(text) TO service_role;

COMMENT ON FUNCTION public.matrixia_assistant_schema() IS 'Returns public schema metadata for the authenticated MatrixIA test assistant; no business rows.';
COMMENT ON FUNCTION public.matrixia_assistant_execute_readonly(text) IS 'Executes one bounded, validated SELECT for the authenticated MatrixIA test assistant; service-role only.';
