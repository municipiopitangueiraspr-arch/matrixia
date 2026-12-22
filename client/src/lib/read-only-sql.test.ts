import { describe, expect, it } from "vitest";
import { validateReadOnlySql } from "../../../supabase/functions/_shared/read-only-sql.ts";

describe("validateReadOnlySql", () => {
  it("aceita SELECT com agregação, filtro e limite", () => {
    expect(validateReadOnlySql("SELECT COUNT(*) AS total FROM public.census_families WHERE created_at >= CURRENT_DATE - INTERVAL '30 days' LIMIT 1"))
      .toContain("COUNT(*)");
  });

  it("aceita CTE de leitura com subconsulta", () => {
    const sql = "WITH visits AS (SELECT id FROM public.census_families LIMIT 100) SELECT COUNT(*) FROM visits";
    expect(validateReadOnlySql(sql)).toBe(sql);
  });

  it.each([
    "DELETE FROM public.census_families",
    "WITH gone AS (DELETE FROM public.census_families RETURNING id) SELECT COUNT(*) FROM gone",
    "SELECT nextval('public.sequence')",
    "SELECT pg_sleep(1)",
    "SELECT * FROM auth.users",
    "SELECT public.matrixia_assistant_execute_readonly('SELECT 1')",
    "SELECT 1; DROP TABLE public.census_families",
    "SELECT unknown_function(id) FROM public.census_families",
  ])("recusa consulta não permitida: %s", (sql) => {
    expect(() => validateReadOnlySql(sql)).toThrow();
  });
});
