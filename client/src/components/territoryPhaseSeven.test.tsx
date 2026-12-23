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
const draftZoneMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261223143327_territory_draft_lot_zone_classification.sql"),
  "utf8",
);
const zoneClassificationStyles = readFileSync(
  resolve(process.cwd(), "client/src/components/CensusLotZoneClassification.css"),
  "utf8",
);
const draftRestartMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261223173521_territory_draft_restart.sql"),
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
      // CIRCLE com centro (10/20) é preservado como ponto desenhável da sua camada.
      nonDrawableEntities: 0,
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
  it("rejeita arquivo não-DXF antes do upload e permite substituir o rascunho após gravação verificada", () => {
    expect(preparationSource).toMatch(/if \(!\/\\.dxf\$\/i\.test\(file\.name\)\)/);
    expect(preparationSource).not.toContain("Já existe um rascunho em preparação. Publique-o antes de importar outro mapa.");
    expect(preparationSource).not.toContain("if (existingDrafts?.length) throw new Error('Já existe um rascunho em preparação.");
    expect(preparationSource).toContain("Importar e substituir rascunho");
    expect(preparationSource.indexOf("if (!/\\.dxf$/i.test(file.name))")).toBeLessThan(preparationSource.indexOf("storage.from('census-maps').upload"));
  });

  it("mantém o seletor de arquivo disponível e oferece reinício explícito do rascunho", () => {
    expect(preparationSource).toContain('aria-label="Selecionar arquivo DXF"');
    expect(preparationSource).toContain('disabled={loading || saving} onChange={(event) => setFile');
    expect(preparationSource).not.toContain('aria-label="Selecionar arquivo DXF" aria-describedby="census-file-picker-help" disabled={loading || saving || mapImport?.status === \'DRAFT\'}');
    expect(preparationSource).toContain("setPendingWrite('discard-draft')");
    expect(preparationSource).toContain("Reiniciar rascunho");
    expect(preparationSource).toContain("db.rpc('census_map_discard_draft'");
    expect(preparationSource).toContain("async function discardDraft()");
    expect(preparationSource).toContain("publishedDxfEntities");
    expect(preparationSource).toContain("CAMADAS DO MAPA PUBLICADO");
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

  it("protege o reinício do rascunho para somente DRAFT não vigente, sem tocar no publicado", () => {
    expect(draftRestartMigration).toMatch(/auth\.uid\(\) IS NULL/i);
    expect(draftRestartMigration).toMatch(/current_user_is_admin\(\)/i);
    expect(draftRestartMigration).toMatch(/status <> 'DRAFT' OR v_is_current IS TRUE/i);
    expect(draftRestartMigration).toMatch(/published_map_untouched/i);
    expect(draftRestartMigration).toMatch(/GRANT EXECUTE[\s\S]*TO authenticated/i);
    expect(draftRestartMigration).toMatch(/REVOKE ALL[\s\S]*FROM PUBLIC, anon/i);
    expect(sqlSecurityTest).toContain("anon não pode invocar a RPC de reinício de rascunho");
    expect(sqlSecurityTest).toContain("a RPC de reinício rejeita descarte sem identidade autenticada/autorizada antes de tocar em dados");
    expect(sqlSecurityTest).toContain("Somente um administrador pode reiniciar o rascunho do mapa.");
  });
});


describe("classificação lote→zona protegida no rascunho do Território compartilhado", () => {
  it("carrega zone_id, pinta o mapa pela zona e oferece gravação somente no rascunho", () => {
    expect(preparationSource).toContain("zone_id,zone_number");
    expect(preparationSource).toContain("census_territory_map_lots");
    expect(preparationSource).toContain("census_map_save_draft_lot_zone_assignment");
    expect(preparationSource).toContain("p_draft_import_id: assignment.draftImportId");
    expect(preparationSource).toContain("p_lot_ids: assignment.lotIds");
    expect(preparationSource).toContain("A classificação só pode ser alterada no rascunho do Território compartilhado.");
    expect(preparationSource).toContain("Classificação manual dos lotes");
    expect(preparationSource).toContain("fill={selected ? '#2563eb' : zone?.color");
    expect(preparationSource).toContain("pendingZoneAssignment");
    expect(preparationSource).toContain("onConfirm={confirmPendingWrite}");
    expect(preparationSource).not.toContain(".from('census_map_lots').update");
    expect(preparationSource).not.toContain(".from('census_map_lots').delete");
    expect(preparationSource).not.toContain(".from('census_zones').insert");
  });

  it("destaca a classificação antes do mapa e explica rascunhos sem polígonos válidos", () => {
    expect(preparationSource).toContain("census-zone-classification-featured");
    expect(preparationSource).toContain("validLots.length === 0");
    expect(preparationSource).toContain("Sem polígonos de lote válidos neste rascunho");
    expect(preparationSource).toContain("mapImport?.status !== 'DRAFT'");
    expect(preparationSource.indexOf("census-zone-classification-featured")).toBeLessThan(preparationSource.indexOf('<div className="census-workspace-grid">'));
    expect(zoneClassificationStyles).toContain("box-sizing: border-box");
    expect(zoneClassificationStyles).toContain("min-width: 0");
    expect(zoneClassificationStyles).toContain("max-width: 100%");
  });

  it("mostra vínculos de microárea somente pela FK oficial, sem completar publicação como requisito", () => {
    expect(preparationSource).toContain("microarea_id");
    expect(preparationSource).toContain("Microárea vinculada · ID");
    expect(preparationSource).toContain("a classificação não é obrigatória");
    expect(preparationSource).toContain("A publicação continuará disponível");
  });

  it("protege a RPC, aceita somente lotes válidos do mesmo rascunho e impede escrita REST em publicação", () => {
    expect(draftZoneMigration).toMatch(/auth\.uid\(\) IS NULL/i);
    expect(draftZoneMigration).toMatch(/current_user_is_admin\(\)/i);
    expect(draftZoneMigration).toMatch(/FOR UPDATE/i);
    expect(draftZoneMigration).toMatch(/status = 'DRAFT'/i);
    expect(draftZoneMigration).toMatch(/is_current IS NOT TRUE/i);
    expect(draftZoneMigration).toMatch(/is_valid IS TRUE/i);
    expect(draftZoneMigration).toMatch(/GRANT EXECUTE[\s\S]*TO authenticated/i);
    expect(draftZoneMigration).toMatch(/REVOKE ALL[\s\S]*FROM PUBLIC, anon/i);
    expect(draftZoneMigration).toMatch(/census_map_lots_admin_update_draft/i);
    expect(draftZoneMigration).toMatch(/zone_id = v_zone_id/i);
    expect(draftZoneMigration).not.toMatch(/SET[\s\S]{0,200}geometry\s*=/i);
    expect(draftZoneMigration).toMatch(/microarea_id\)\s*VALUES[\s\S]*NULL/i);
  });
});
