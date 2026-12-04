import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  decodeDxfBytes,
  parseDxfLotBoundaries,
  summarizeDxfImport,
} from "./mapLogic";

const preparationSource = readFileSync(
  resolve(process.cwd(), "client/src/components/MapPreparationWorkspace.tsx"),
  "utf8",
);
const securityMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261204110400_territory_dxf_entity_acl_hardening.sql"),
  "utf8",
);
const sqlSecurityTest = readFileSync(
  resolve(process.cwd(), "supabase/tests/territory_security.test.sql"),
  "utf8",
);

function referenceDxf() {
  return [
    "0", "SECTION", "2", "HEADER", "9", "$DWGCODEPAGE", "3", "ANSI_1252", "9", "$INSUNITS", "70", "6", "0", "ENDSEC",
    "0", "SECTION", "2", "ENTITIES",
    "0", "LWPOLYLINE", "5", "LOT-01", "8", "Lotes_Urbanos", "70", "1", "90", "4",
    "10", "0", "20", "0", "10", "10", "20", "0", "10", "10", "20", "10", "10", "0", "20", "10",
    "0", "MTEXT", "5", "TXT-01", "8", "Quadras_Point", "1", "Quadra Centro \\P Árvore", "10", "5", "20", "5",
    "0", "POINT", "5", "P-01", "8", "Camada_Desconhecida", "10", "4", "20", "5",
    "0", "LINE", "5", "L-01", "8", "Sistema_Viario", "10", "0", "20", "0", "11", "1", "21", "1",
    "0", "CIRCLE", "5", "C-01", "8", "Camada_Desconhecida", "10", "8", "20", "8", "40", "2",
    "0", "ENDSEC", "0", "EOF",
  ].join("\n");
}

describe("fase sete — parser e semântica de importação DXF", () => {
  it("classifica a fixture de referência por camada/tipo sem converter Quadras_Point em polígono", () => {
    const decoded = decodeDxfBytes(Uint8Array.from([...referenceDxf()].map((character) => character.charCodeAt(0))));
    const parsed = parseDxfLotBoundaries(decoded.text, decoded);
    const summary = summarizeDxfImport(parsed);

    expect(parsed.lots).toHaveLength(1);
    expect(parsed.lots[0]).toMatchObject({
      source_handle: "LOT-01",
      layer_name: "Lotes_Urbanos",
      is_valid: true,
    });
    expect(parsed.entities.map((entity) => entity.entity_type)).toEqual([
      "LWPOLYLINE", "MTEXT", "POINT", "LINE", "CIRCLE",
    ]);
    expect(parsed.entities[1]).toMatchObject({
      layer_name: "Quadras_Point",
      text_content: "Quadra Centro Árvore",
      insertion_point: [5, 5],
    });
    expect(parsed.entities[1].geometry).toBeNull();
    expect(summary).toMatchObject({
      totalEntities: 5,
      lotCandidates: 1,
      validLotPolygons: 1,
      invalidLotGeometries: 0,
      otherEntities: 4,
      nonDrawableEntities: 1,
    });
    expect(summary.warnings).toContain("CRS não informado pelo DXF; sistema de coordenadas requer confirmação humana.");
  });

  it("preserva texto acentuado e registra o aviso de codepage ausente quando necessário", () => {
    const bytes = Uint8Array.from([..."0\nSECTION\n2\nENTITIES\n0\nMTEXT\n8\nQuadras_Point\n1\nÁÉÊÍÓÔÚÇ\n10\n2\n20\n3\n0\nENDSEC\n0\nEOF\n"].map((character) => character.charCodeAt(0)));
    const decoded = decodeDxfBytes(bytes);
    const parsed = parseDxfLotBoundaries(decoded.text, decoded);

    expect(parsed.entities[0].text_content).toBe("ÁÉÊÍÓÔÚÇ");
    expect(parsed.sourceMetadata.warnings).toContain("Codepage DXF não declarada; foi usado windows-1252 como fallback.");
    expect(parsed.sourceMetadata.warnings).toContain("CRS não informado pelo DXF; sistema de coordenadas requer confirmação humana.");
  });
});

describe("fase sete — contrato do fluxo de rascunho e publicação", () => {
  it("rejeita arquivo não-DXF e rascunho concorrente antes do upload", () => {
    expect(preparationSource).toMatch(/if \(!\/\\.dxf\$\/i\.test\(file\.name\)\)/);
    expect(preparationSource).toMatch(/Já existe um rascunho em preparação\. Publique-o antes de importar outro mapa\./);
    expect(preparationSource.indexOf("if (!/\\.dxf$/i.test(file.name))")).toBeLessThan(preparationSource.indexOf("storage.from('census-maps').upload"));
  });

  it("mantém o seletor de arquivo disponível e bloqueia a duplicidade somente no fluxo de importação", () => {
    expect(preparationSource).toContain('aria-label="Selecionar arquivo DXF"');
    expect(preparationSource).toContain('disabled={loading || saving} onChange={(event) => setFile');
    expect(preparationSource).not.toContain('aria-label="Selecionar arquivo DXF" aria-describedby="census-file-picker-help" disabled={loading || saving || mapImport?.status === \'DRAFT\'}');
    expect(preparationSource).toContain("if (existingDrafts?.length) throw new Error('Já existe um rascunho em preparação.");
  });

  it("preserva o original no Storage e cria o rascunho antes de persistir lotes e entidades", () => {
    expect(preparationSource).toContain("storage.from('census-maps').upload(path, file");
    expect(preparationSource).toContain("status: 'DRAFT', is_current: false");
    expect(preparationSource).toContain("from('census_map_imports').insert(record)");
    expect(preparationSource).toContain("from('census_map_lots').insert(chunk)");
    expect(preparationSource).toContain("from('census_map_dxf_entities').insert(chunk)");
    expect(preparationSource).toContain("preparation_stage: 'IMPORT_AND_REVIEW_ONLY'");
  });

  it("mantém paginação de gravação limitada e preserva os metadados brutos de cada entidade", () => {
    expect(preparationSource).toContain("async function chunks<T>(values: T[], size: number");
    expect(preparationSource).toMatch(/await chunks\(rows, 100/);
    expect(preparationSource).toMatch(/await chunks\(entityRows, 100/);
    expect(preparationSource).toContain("raw_text_content");
    expect(preparationSource).toContain("metadata: { ...entity.metadata, raw_text_content }");
  });

  it("publica somente após confirmação e pela RPC, sem mutation direta de is_current", () => {
    expect(preparationSource).toContain("onClick={() => setPendingWrite('publish')}");
    expect(preparationSource).toContain("db.rpc('census_map_publish_draft', { p_draft_import_id: mapImport.id })");
    expect(preparationSource).not.toMatch(/\.update\(\{[^}]*is_current/s);
    expect(preparationSource).not.toMatch(/\.from\(['\"]census_map_imports['\"]\)[\s\S]{0,500}\.update\(\{[^}]*is_current/s);
  });

  it("não oferece exclusão ou atualização direta de entidades publicadas", () => {
    expect(preparationSource).not.toContain("from('census_map_dxf_entities').update");
    expect(preparationSource).not.toContain("from('census_map_dxf_entities').delete");
    expect(preparationSource).toContain("A versão publicada anteriormente permanecerá inalterada.");
    expect(preparationSource).toContain("a nova versão ficará em rascunho até a publicação");
  });
});

describe("fase sete — segurança das gravações", () => {
  it("mantém entidades DXF autenticadas sujeitas a RLS e sem update/delete direto", () => {
    expect(securityMigration).toMatch(/enable row level security/i);
    expect(securityMigration).toMatch(/grant\s+select,\s*insert\s+on table public\.census_map_dxf_entities\s+to authenticated/i);
    expect(sqlSecurityTest).toContain("authenticated não altera entidades DXF existentes diretamente");
    expect(sqlSecurityTest).toContain("authenticated não apaga entidades DXF diretamente");
    expect(sqlSecurityTest).toContain("anon não pode invocar a RPC de publicação");
  });

  it("protege a publicação não autorizada antes de tocar em dados", () => {
    expect(sqlSecurityTest).toContain("a RPC rejeita publicação sem identidade autenticada/autorizada antes de tocar em dados");
    expect(sqlSecurityTest).toContain("Somente um administrador pode publicar uma versão do mapa.");
  });
});
