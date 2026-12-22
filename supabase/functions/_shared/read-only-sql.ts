const SAFE_FUNCTIONS = new Set([
  "abs", "age", "array", "array_agg", "avg", "bool_and", "bool_or", "btrim", "cast",
  "ceil", "ceiling", "char_length", "coalesce", "concat", "concat_ws", "count",
  "date_part", "date_trunc", "extract", "floor", "generate_series", "greatest", "json_agg",
  "jsonb_agg", "jsonb_build_object", "json_build_object", "least", "length", "lower", "ltrim",
  "max", "min", "nullif", "now", "round", "row", "split_part", "string_agg", "substr",
  "substring", "sum", "to_char", "to_date", "to_json", "to_jsonb", "to_timestamp", "trim",
  "trunc", "upper",
]);

const SQL_KEYWORDS_WITH_PARENS = new Set([
  "all", "any", "as", "exists", "filter", "in", "over", "partition", "select", "values", "with",
]);

const FORBIDDEN_WORDS = /\b(insert|update|delete|merge|upsert|drop|alter|create|truncate|grant|revoke|copy|call|do|execute|refresh|vacuum|analyze|comment|set|reset|begin|commit|rollback|into|lock|listen|notify|prepare|deallocate|discard|transaction|security|owner|language)\b/i;
const FORBIDDEN_SCHEMAS = /\b(auth|storage|vault|extensions|realtime|graphql_public|information_schema|net|cron|supabase_migrations)\b\s*\./i;
const UNSAFE_FUNCTIONS = /\b(nextval|setval|pg_sleep|pg_advisory_[a-z_]+|set_config|dblink_[a-z_]*|lo_import|lo_export|pg_read_[a-z_]*|pg_ls_[a-z_]*)\b/i;

/** Validates a single, bounded read query before it reaches the database RPC. */
export function validateReadOnlySql(input: unknown): string {
  if (typeof input !== "string") throw new Error("O modelo não retornou uma consulta SQL válida.");
  const sql = input.trim();
  if (!sql || sql.length > 12_000) throw new Error("A consulta SQL está vazia ou excede o limite permitido.");
  if (sql.includes(";") || sql.includes("--") || sql.includes("/*") || sql.includes("*/") || sql.includes("$")) {
    throw new Error("A consulta deve conter uma única instrução sem comentários.");
  }
  if (!/^(select|with)\b/i.test(sql)) throw new Error("Somente consultas SELECT são permitidas.");
  if (FORBIDDEN_WORDS.test(sql)) throw new Error("A consulta contém uma operação que não é permitida.");
  if (FORBIDDEN_SCHEMAS.test(sql)) throw new Error("A consulta tentou acessar um schema interno não permitido.");
  if (UNSAFE_FUNCTIONS.test(sql)) throw new Error("A consulta contém uma função com efeitos colaterais.");

  const schemaFunction = /\b([a-z_][a-z0-9_$]*)\b\s*\.\s*\b([a-z_][a-z0-9_$]*)\b\s*\(/gi;
  for (const match of sql.matchAll(schemaFunction)) {
    if (match[1].toLowerCase() !== "pg_catalog" || !SAFE_FUNCTIONS.has(match[2].toLowerCase())) {
      throw new Error("A consulta contém uma função fora da lista de leitura permitida.");
    }
  }

  const calls = /\b([a-z_][a-z0-9_$]*)\b\s*\(/gi;
  for (const match of sql.matchAll(calls)) {
    const name = match[1].toLowerCase();
    if (!SAFE_FUNCTIONS.has(name) && !SQL_KEYWORDS_WITH_PARENS.has(name)) {
      throw new Error(`A função SQL "${name}" não está autorizada para este assistente.`);
    }
  }
  return sql;
}
