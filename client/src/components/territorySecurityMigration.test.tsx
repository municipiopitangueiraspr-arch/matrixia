import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261204110400_territory_dxf_entity_acl_hardening.sql"),
  "utf8",
);

describe("migration de segurança das entidades DXF", () => {
  it("revoga privilégios amplos e mantém somente leitura e inserção autenticadas", () => {
    expect(migration).toMatch(/revoke\s+all\s+privileges\s+on\s+table\s+public\.census_map_dxf_entities\s+from\s+public,\s*anon,\s*authenticated/i);
    expect(migration).toMatch(/grant\s+select,\s*insert\s+on\s+table\s+public\.census_map_dxf_entities\s+to\s+authenticated/i);
    expect(migration).toMatch(/alter\s+table\s+public\.census_map_dxf_entities\s+enable\s+row\s+level\s+security/i);
  });

  it("falha se as policies administrativas e de leitura esperadas não existirem", () => {
    expect(migration).toContain("census_map_dxf_entities_admin_manage");
    expect(migration).toContain("census_map_dxf_entities_select_accessible");
    expect(migration).toContain("app_private.current_user_is_admin()");
    expect(migration).toContain("has_table_privilege");
  });

  it("não contém remoção de tabelas, linhas ou entidades DXF", () => {
    expect(migration).not.toMatch(/^\s*drop\s+table\b/im);
    expect(migration).not.toMatch(/^\s*delete\s+from\b/im);
    expect(migration).not.toMatch(/^\s*truncate\s+table\b/im);
  });
});
