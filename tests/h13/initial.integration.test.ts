import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  H13_FIXTURES,
  anonymousClient,
  closeH13Sessions,
  hasH13Credential,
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

async function assertLocalPersona(
  alias: H13Alias,
  expectedProfile: string,
  expectedMunicipalLink: boolean
): Promise<void> {
  const client = await signedInClient(requiredContext(), alias);
  const session = await client.auth.getUser();
  if (session.error || !session.data.user) {
    throw new Error(`H13-01 sessão inválida para ${alias}; nenhum dado de credencial foi exibido.`);
  }

  const identity = await client
    .from("usuarios")
    .select("id,perfil")
    .eq("uuid", session.data.user.id)
    .maybeSingle();
  if (identity.error || !identity.data) {
    throw new Error(`H13-01 identidade pública ausente para ${alias} (${identity.error?.code ?? "sem linha"}).`);
  }
  expect(identity.data.perfil).toBe(expectedProfile);

  const links = await client
    .from("vinculos_acesso_municipais")
    .select("id")
    .eq("user_id", identity.data.id)
    .eq("municipio_id", H13_FIXTURES.municipioA)
    .eq("ativo", true)
    .limit(2);
  if (links.error) {
    throw new Error(`H13-01 leitura do vínculo próprio falhou para ${alias} (${links.error.code}).`);
  }
  expect(Boolean(links.data?.length)).toBe(expectedMunicipalLink);
}

describe.sequential("H13-01 · matriz local de leitura da prefeitura", () => {
  // O cenário funcional usa somente a prefeitura A. As fixtures B continuam
  // reservadas aos testes de regressão de escopo H13-03/H13-06, não a uma
  // persona SaaS tenant_admin neste checklist local.
  const personas = [
    { label: "administrador local", alias: "admin-a", profile: "ADMIN", linked: true, canReadAta: true, canReadItem: true, optional: true },
    { label: "gestor de compras", alias: "manager-a", profile: "SECRETARIO", linked: true, canReadAta: true, canReadItem: true },
    { label: "solicitante com leitura de Atas", alias: "requester-a", profile: "SOLICITANTE", linked: true, canReadAta: true, canReadItem: true },
    { label: "leitor com leitura de Atas", alias: "reader-a", profile: "ESTAGIARIO", linked: true, canReadAta: true, canReadItem: true },
    { label: "vinculado sem ações atas.visualizar/compras.visualizar", alias: "linked-no-action", profile: "SOLICITANTE", linked: true, canReadAta: false, canReadItem: false, optional: true },
    { label: "leitor somente de Compras", alias: "compras-reader-a", profile: "SOLICITANTE", linked: true, canReadAta: false, canReadItem: true, optional: true },
    { label: "usuário sem vínculo", alias: "unbound", profile: "ESTAGIARIO", linked: false, canReadAta: false, canReadItem: false },
  ] as const;

  for (const persona of personas) {
    const title = `${persona.label}: acesso à ATA/item sintético da prefeitura A conforme ação do módulo`;
    if (persona.optional && !hasH13Credential(persona.alias)) {
      it.skip(`${title} (alias ainda não consta no arquivo privado de credenciais)`, () => undefined);
      continue;
    }

    it(title, async () => {
      await assertLocalPersona(persona.alias, persona.profile, persona.linked);
      const expectedAtaIds = persona.canReadAta ? [H13_FIXTURES.ataA] : [];
      const expectedItemIds = persona.canReadItem ? [H13_FIXTURES.itemA] : [];
      expect(await scopedIds(persona.alias, "atas", [H13_FIXTURES.ataA])).toEqual(expectedAtaIds);
      expect(await scopedIds(persona.alias, "itens_ata", [H13_FIXTURES.itemA])).toEqual(expectedItemIds);
    });
  }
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
