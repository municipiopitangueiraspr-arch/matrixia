import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  H13_FIXTURES,
  anonymousClient,
  closeH13Sessions,
  isSqlError,
  loadH13Context,
  mutationProbesEnabled,
  newH13Marker,
  signedInClient,
  type H13Alias,
  type H13Context,
} from "./helpers";

let context: H13Context | undefined;
const itMutation = mutationProbesEnabled() ? it : it.skip;
const syntheticDocumentIdA = process.env.H13_DOCUMENT_ID_A?.trim();
const hasDocumentA = Boolean(syntheticDocumentIdA);

beforeAll(() => {
  context = loadH13Context();
});

afterAll(async () => {
  await closeH13Sessions(context);
});

function requiredContext(): H13Context {
  if (!context) throw new Error("H13 context was not initialized.");
  return context;
}

async function scopedIds(
  alias: H13Alias,
  table: "atas" | "itens_ata",
  ids: number[]
): Promise<number[]> {
  const client = await signedInClient(requiredContext(), alias);
  const { data, error } = await client.from(table).select("id").in("id", ids);
  if (error) {
    if (error.code === "42501") return [];
    throw new Error(`H13-01 ${alias}: leitura de ${table} falhou (${error.code}).`);
  }
  return (data ?? []).map((row: { id: number | string }) => Number(row.id)).sort((a, b) => a - b);
}

async function expectSqlState(
  result: { error: { code?: string | null } | null },
  expectedCode: string,
  label: string
): Promise<void> {
  if (!isSqlError(result.error, expectedCode)) {
    throw new Error(
      `${label}: esperado SQLSTATE ${expectedCode}, recebido ${result.error?.code ?? "sem erro"}.`
    );
  }
}

async function assertNoImportForDocument(documentId: string): Promise<void> {
  const client = await signedInClient(requiredContext(), "manager-a");
  const { data, error } = await client
    .from("compras_atas_importacoes")
    .select("id")
    .eq("documento_id", documentId);
  if (error) {
    throw new Error(`H13 importação: não foi possível conferir ausência de gravação (${error.code}).`);
  }
  expect(data ?? []).toEqual([]);
}

describe.sequential("H13-01 · leitura autenticada e isolamento municipal", () => {
  it.each([
    { alias: "manager-a" as const, ataIds: [H13_FIXTURES.ataA], itemIds: [H13_FIXTURES.itemA] },
    { alias: "manager-b" as const, ataIds: [H13_FIXTURES.ataB], itemIds: [H13_FIXTURES.itemB] },
    { alias: "requester-a" as const, ataIds: [H13_FIXTURES.ataA], itemIds: [H13_FIXTURES.itemA] },
    { alias: "reader-a" as const, ataIds: [H13_FIXTURES.ataA], itemIds: [H13_FIXTURES.itemA] },
    { alias: "unbound" as const, ataIds: [], itemIds: [] },
  ])("$alias vê apenas as fixtures permitidas", async ({ alias, ataIds, itemIds }) => {
    const visibleAtaIds = await scopedIds(alias, "atas", [H13_FIXTURES.ataA, H13_FIXTURES.ataB]);
    const visibleItemIds = await scopedIds(alias, "itens_ata", [H13_FIXTURES.itemA, H13_FIXTURES.itemB]);
    expect(visibleAtaIds).toEqual(ataIds);
    expect(visibleItemIds).toEqual(itemIds);
  });

  it.skip(
    "H13-01 tenant_admin municipal: bloqueado porque admin-a tem perfil legado ADMIN global, não tenant_admin isolado"
  );
  it.skip(
    "H13-01 usuário vinculado sem papel municipal: não há uma persona sintética sem role e com vínculo neste conjunto de fixtures"
  );
});

describe.sequential("H13-02 · escrita direta bloqueada em compras_atas_importacoes", () => {
  const mutationCases = [
    { alias: "anon" as const, operation: "insert" as const },
    { alias: "anon" as const, operation: "update" as const },
    { alias: "anon" as const, operation: "delete" as const },
    { alias: "manager-a" as const, operation: "insert" as const },
    { alias: "manager-a" as const, operation: "update" as const },
    { alias: "manager-a" as const, operation: "delete" as const },
  ];

  itMutation.each(mutationCases)(
    "$alias não pode executar $operation direto (requer H13_ALLOW_MUTATION_PROBES=1)",
    async ({ alias, operation }) => {
      const ctx = requiredContext();
      const client = alias === "anon" ? anonymousClient(ctx) : await signedInClient(ctx, alias);
      const marker = newH13Marker();
      const rowId = randomUUID();
      const documentId = randomUUID();
      let result: { error: { code?: string | null } | null };

      if (operation === "insert") {
        result = await client.from("compras_atas_importacoes").insert({
          id: rowId,
          municipio_id: H13_FIXTURES.municipioA,
          documento_id: documentId,
          ata_id: H13_FIXTURES.ataA,
          status: "RASCUNHO",
          dados: { h13_marker: marker },
          itens: [],
          pendencias: [],
          criado_por: H13_FIXTURES.usuarioManagerA,
        });
      } else if (operation === "update") {
        result = await client
          .from("compras_atas_importacoes")
          .update({ dados: { h13_marker: marker } })
          .eq("id", rowId);
      } else {
        result = await client.from("compras_atas_importacoes").delete().eq("id", rowId);
      }

      await expectSqlState(result, "42501", `H13-02 ${alias} ${operation}`);
      if (operation === "insert") await assertNoImportForDocument(documentId);
    }
  );

  it.todo(
    "H13-02 TRUNCATE: verificar has_table_privilege para anon/authenticated em teste SQL/pgTAP; PostgREST não oferece TRUNCATE"
  );
});

describe.sequential("H13-03 · autorização e atomicidade das RPCs de importação", () => {
  itMutation(
    "nega a criação para usuário sem papel e não deixa registro parcial (requer H13_ALLOW_MUTATION_PROBES=1)",
    async () => {
      const documentId = randomUUID();
      const client = await signedInClient(requiredContext(), "requester-a");
      const result = await client.rpc("compras_criar_rascunho_ata_importacao_idempotente", {
        p_request_id: randomUUID(),
        p_documento_id: documentId,
        p_ata_id: H13_FIXTURES.ataA,
        p_dados: { h13_marker: newH13Marker() },
        p_itens: [],
        p_pendencias: [],
      });
      await expectSqlState(result, "42501", "H13-03 requester-a create");
      await assertNoImportForDocument(documentId);
    }
  );

  itMutation(
    "manager A recebe validação de documento inexistente sem gravação parcial (requer H13_ALLOW_MUTATION_PROBES=1)",
    async () => {
      const documentId = randomUUID();
      const client = await signedInClient(requiredContext(), "manager-a");
      const result = await client.rpc("compras_criar_rascunho_ata_importacao_idempotente", {
        p_request_id: randomUUID(),
        p_documento_id: documentId,
        p_ata_id: H13_FIXTURES.ataA,
        p_dados: { h13_marker: newH13Marker() },
        p_itens: [],
        p_pendencias: [],
      });
      await expectSqlState(result, "22023", "H13-03 manager-a invalid document");
      await assertNoImportForDocument(documentId);
    }
  );

  itMutation(
    "manager A recebe not-found para revisão inexistente, sem criar registro (requer H13_ALLOW_MUTATION_PROBES=1)",
    async () => {
      const importId = randomUUID();
      const client = await signedInClient(requiredContext(), "manager-a");
      const result = await client.rpc("compras_salvar_rascunho_ata_importacao_idempotente", {
        p_request_id: randomUUID(),
        p_importacao_id: importId,
        p_dados: { h13_marker: newH13Marker() },
        p_itens: [],
        p_pendencias: [],
        p_status: "RASCUNHO",
      });
      await expectSqlState(result, "P0002", "H13-03 manager-a missing import");
      const { data, error } = await client
        .from("compras_atas_importacoes")
        .select("id")
        .eq("id", importId);
      if (error) throw new Error(`H13-03 leitura de confirmação falhou (${error.code}).`);
      expect(data ?? []).toEqual([]);
    }
  );

  if (!hasDocumentA || !mutationProbesEnabled()) {
    it.skip(
      "manager B não pode usar documento sintético de A (requer H13_ALLOW_MUTATION_PROBES=1 e H13_DOCUMENT_ID_A)",
      () => undefined
    );
  } else {
    it(
      "manager B não pode usar documento sintético de A",
      async () => {
        const client = await signedInClient(requiredContext(), "manager-b");
        const result = await client.rpc("compras_criar_rascunho_ata_importacao_idempotente", {
          p_request_id: randomUUID(),
          p_documento_id: syntheticDocumentIdA,
          p_ata_id: H13_FIXTURES.ataA,
          p_dados: { h13_marker: newH13Marker() },
          p_itens: [],
          p_pendencias: [],
        });
        await expectSqlState(result, "22023", "H13-03 cross-municipality document");
      }
    );
  }

  if (!hasDocumentA || !mutationProbesEnabled()) {
    it.skip(
      "H13-03 criação autorizada e cancelamento de limpeza (requer H13_ALLOW_MUTATION_PROBES=1 e H13_DOCUMENT_ID_A)",
      () => undefined
    );
  } else {
      itMutation(
        "manager A cria rascunho com documento sintético e o cancela para deixar a fixture inativa",
        async () => {
          const client = await signedInClient(requiredContext(), "manager-a");
          const marker = newH13Marker();
        const created = await client.rpc("compras_criar_rascunho_ata_importacao_idempotente", {
          p_request_id: randomUUID(),
          p_documento_id: syntheticDocumentIdA,
          p_ata_id: H13_FIXTURES.ataA,
          p_dados: { h13_marker: marker },
          p_itens: [],
          p_pendencias: [],
        });
        if (created.error) {
          throw new Error(`H13-03 criação autorizada falhou (${created.error.code}); nenhum token foi exibido.`);
        }
        if (typeof created.data !== "string" || !created.data) {
          throw new Error("H13-03 criação autorizada não retornou UUID de importação; limpeza automática impossível.");
        }
        const importId = String(created.data);
        try {
          const { data, error } = await client
            .from("compras_atas_importacoes")
            .select("id, status, dados")
            .eq("id", importId)
            .single();
          if (error) throw new Error(`H13-03 verificação de rascunho falhou (${error.code}).`);
          expect(data.status).toBe("RASCUNHO");
          expect(data.dados).toMatchObject({ h13_marker: marker });
        } finally {
          const cancelled = await client.rpc("compras_salvar_rascunho_ata_importacao_idempotente", {
            p_request_id: randomUUID(),
            p_importacao_id: importId,
            p_dados: { h13_marker: marker, test_cleanup: true },
            p_itens: [],
            p_pendencias: [],
            p_status: "CANCELADO",
          });
          if (cancelled.error) {
            throw new Error(
              `H13-03 limpeza incompleta: importação sintética ${importId} precisa ser revisada (${cancelled.error.code}).`
            );
          }
        }
      }
    );
  }
});
