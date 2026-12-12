import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  H13_FIXTURES,
  closeH13Sessions,
  isSqlError,
  loadH13Context,
  mutationProbesEnabled,
  newH13Marker,
  signedInClient,
  type H13Alias,
  type H13Context,
} from "./helpers";

type JsonObject = Record<string, unknown>;
type H13ScenarioFixtures = {
  /** A disposable import publication fixture; publication is irreversible. */
  publication?: {
    documentId: string;
    ataId: number;
    data: JsonObject;
    items: JsonObject[];
    conflicts?: JsonObject[];
  };
  /** Two distinct, disposable orders whose aggregate demand competes for stock. */
  approval?: { orderIdA: number; orderIdB: number };
  /** Dedicated approved order with enough remaining quantity for one partial receipt. */
  receipt?: { orderId: number; itemPedidoId: number; quantity: number };
  /** Dedicated approved order whose remaining quantity is delivered as FINAL. */
  receiptFinal?: { orderId: number; itemPedidoId: number; quantity: number };
  /** Dedicated fully received, fully unconsumed order. */
  consumption?: {
    orderId: number;
    lancamentos: Array<{ item_pedido_id: number; quantidade: number; entrega_item_id: string }>;
    dataConsumo?: string;
    closeAfterConciliation: boolean;
  };
  /** Approved order with no active blocking occurrence; resulting occurrence is retained as evidence. */
  occurrence?: { orderId: number; entregaId?: string };
  /** Disposable item; restoreSaldo must equal its observed initial saldo. */
  balance?: { itemAtaId: number; initialSaldo: number; adjustedSaldo: number };
};

function readScenarioFixtures(): H13ScenarioFixtures {
  const fixturePath = process.env.H13_SCENARIO_FIXTURES_FILE?.trim();
  if (!fixturePath) return {};
  try {
    return JSON.parse(readFileSync(fixturePath, "utf8")) as H13ScenarioFixtures;
  } catch {
    throw new Error("H13 test preflight: arquivo privado de fixtures de negócio inválido; valores não são exibidos.");
  }
}

const scenarioFixtures = readScenarioFixtures();
const itMutation = mutationProbesEnabled() ? it : it.skip;
const documentIdA = process.env.H13_DOCUMENT_ID_A?.trim();
const hasDocumentA = Boolean(documentIdA);
let context: H13Context | undefined;

beforeAll(() => {
  context = loadH13Context();
});

afterAll(async () => {
  await closeH13Sessions(context);
});

function ctx(): H13Context {
  if (!context) throw new Error("H13 context was not initialized.");
  return context;
}

function expectSqlState(
  result: { error: { code?: string | null } | null },
  code: string,
  label: string
): void {
  if (!isSqlError(result.error, code)) {
    throw new Error(`${label}: esperado SQLSTATE ${code}, recebido ${result.error?.code ?? "sem erro"}.`);
  }
}

function errorCode(result: { error: { code?: string | null } | null }): string | null {
  return result.error?.code ?? null;
}

function resultObject<T extends JsonObject>(data: unknown, label: string): T {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`${label}: resposta JSON ausente ou inválida.`);
  }
  return data as T;
}

const activeImportStatuses = ["RASCUNHO", "EM_REVISAO", "VALIDADO"];

// H13-04: duplicate concurrent create, stable replay and payload mismatch.
describe.sequential("H13-04 · concorrência e retry de importação", () => {
  if (!hasDocumentA) {
    it.skip("requer H13_DOCUMENT_ID_A e uma fixture documental sintética disponível", () => undefined);
  } else {
    itMutation("criação concorrente com a mesma chave retorna uma revisão e rejeita payload divergente", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      const documentId = documentIdA as string;
      const before = await client
        .from("compras_atas_importacoes")
        .select("id,status")
        .eq("documento_id", documentId)
        .in("status", activeImportStatuses);
      if (before.error) throw new Error(`H13-04 preflight da revisão falhou (${before.error.code}).`);
      expect(before.data ?? []).toHaveLength(0);

      const requestId = randomUUID();
      const marker = newH13Marker();
      const args = {
        p_request_id: requestId,
        p_documento_id: documentId,
        p_ata_id: H13_FIXTURES.ataA,
        p_dados: { h13_marker: marker, numero_ata: "H13-04-SYN" },
        p_itens: [],
        p_pendencias: [],
      };
      let importId: string | undefined;
      try {
        const concurrent = await Promise.all([
          client.rpc("compras_criar_rascunho_ata_importacao_idempotente", args),
          client.rpc("compras_criar_rascunho_ata_importacao_idempotente", args),
        ]);
        const successes = concurrent.filter((entry) => !entry.error);
        const errors = concurrent.filter((entry) => entry.error);
        expect(successes.length).toBeGreaterThan(0);
        expect(errors.every((entry) => errorCode(entry) === "40001")).toBe(true);
        const createdIds = successes.map((entry) => String(entry.data));
        expect(new Set(createdIds).size).toBe(1);
        importId = createdIds[0];

        const replay = await client.rpc("compras_criar_rascunho_ata_importacao_idempotente", args);
        expect(replay.error).toBeNull();
        expect(String(replay.data)).toBe(importId);

        const differentPayload = await client.rpc("compras_criar_rascunho_ata_importacao_idempotente", {
          ...args,
          p_dados: { ...args.p_dados, h13_marker: `${marker}-different` },
        });
        expectSqlState(differentPayload, "22023", "H13-04 chave reutilizada com payload diferente");

        const active = await client
          .from("compras_atas_importacoes")
          .select("id,status,dados")
          .eq("documento_id", documentId)
          .in("status", activeImportStatuses);
        if (active.error) throw new Error(`H13-04 leitura final falhou (${active.error.code}).`);
        expect(active.data).toHaveLength(1);
        expect(String(active.data?.[0]?.id)).toBe(importId);
        expect(active.data?.[0]?.status).toBe("RASCUNHO");
        expect(active.data?.[0]?.dados).toMatchObject({ h13_marker: marker });
      } finally {
        if (importId) {
          const cancelled = await client.rpc("compras_salvar_rascunho_ata_importacao_idempotente", {
            p_request_id: randomUUID(),
            p_importacao_id: importId,
            p_dados: { h13_marker: marker, test_cleanup: true },
            p_itens: [],
            p_pendencias: [],
            p_status: "CANCELADO",
          });
          if (cancelled.error) {
            throw new Error(`H13-04 limpeza incompleta: importação sintética ${importId} precisa de revisão (${cancelled.error.code}).`);
          }
        }
      }
    });
  }
});

// H13-05: publish only against a separately provisioned, disposable fixture.
describe.sequential("H13-05 · publicação transacional da importação", () => {
  const fixture = scenarioFixtures.publication;
  if (!fixture) {
    it.skip(
      "requer publication em H13_SCENARIO_FIXTURES_FILE; publicar é irreversível e não usa ATA compartilhada",
      () => undefined
    );
  } else {
    itMutation("publicação validada aplica ata/itens uma vez e o retry devolve o mesmo resultado", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      const requestIdCreate = randomUUID();
      const requestIdSave = randomUUID();
      const requestIdPublish = randomUUID();
      const marker = newH13Marker();
      let importId: string | undefined;
      let published = false;
      const created = await client.rpc("compras_criar_rascunho_ata_importacao_idempotente", {
        p_request_id: requestIdCreate,
        p_documento_id: fixture.documentId,
        p_ata_id: fixture.ataId,
        p_dados: { ...fixture.data, h13_marker: marker },
        p_itens: fixture.items,
        p_pendencias: [],
      });
      if (created.error) throw new Error(`H13-05 criação da fixture falhou (${created.error.code}).`);
      importId = String(created.data);
      try {
        const validated = await client.rpc("compras_salvar_rascunho_ata_importacao_idempotente", {
          p_request_id: requestIdSave,
          p_importacao_id: importId,
          p_dados: { ...fixture.data, h13_marker: marker },
          p_itens: fixture.items,
          p_pendencias: [],
          p_status: "VALIDADO",
        });
        if (validated.error) throw new Error(`H13-05 validação da fixture falhou (${validated.error.code}).`);

        const analysis = await client.rpc("compras_analisar_publicacao_ata_importacao", {
          p_importacao_id: importId,
        });
        if (analysis.error) throw new Error(`H13-05 análise falhou (${analysis.error.code}).`);
        expect(analysis.data).toMatchObject({ ok: true, status: "VALIDADO", conflitos: [] });

        const publicationArgs = {
          p_request_id: requestIdPublish,
          p_importacao_id: importId,
          p_confirmar: true,
          p_conflitos_confirmados: fixture.conflicts ?? [],
        };
        const first = await client.rpc("compras_publicar_ata_importacao_idempotente", publicationArgs);
        if (first.error) throw new Error(`H13-05 publicação falhou (${first.error.code}).`);
        published = true;
        expect(first.data).toMatchObject({ ok: true, importacao_id: importId, ata_id: fixture.ataId });

        const replay = await client.rpc("compras_publicar_ata_importacao_idempotente", publicationArgs);
        expect(replay.error).toBeNull();
        expect(replay.data).toEqual(first.data);

        const row = await client
          .from("compras_atas_importacoes")
          .select("id,status,dados,itens")
          .eq("id", importId)
          .single();
        if (row.error) throw new Error(`H13-05 leitura final falhou (${row.error.code}).`);
        expect(row.data.status).toBe("PUBLICADO");
        expect(row.data.dados).toMatchObject({ h13_marker: marker });
      } finally {
        if (importId && !published) {
          const cancelled = await client.rpc("compras_salvar_rascunho_ata_importacao_idempotente", {
            p_request_id: randomUUID(),
            p_importacao_id: importId,
            p_dados: { ...fixture.data, h13_marker: marker, test_cleanup: true },
            p_itens: fixture.items,
            p_pendencias: [],
            p_status: "CANCELADO",
          });
          if (cancelled.error) {
            throw new Error(`H13-05 limpeza incompleta: importação ${importId} precisa de revisão (${cancelled.error.code}).`);
          }
        }
      }
    });
  }
});

// H13-06: use only the shared synthetic PDF A; never delete this available fixture.
describe.sequential("H13-06 · autorização de Storage e URL assinada", () => {
  if (!hasDocumentA) {
    it.skip("requer H13_DOCUMENT_ID_A com documento sintético DISPONIVEL", () => undefined);
  } else {
    it("manager A acessa URL assinada enquanto válida e o link expira", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      const metadata = await client
        .from("compras_documentos_modulo")
        .select("storage_path,status,mime_type,tamanho_bytes")
        .eq("id", documentIdA as string)
        .single();
      if (metadata.error) throw new Error(`H13-06 leitura de documento falhou (${metadata.error.code}).`);
      expect(metadata.data.status).toBe("DISPONIVEL");
      expect(metadata.data.mime_type).toBe("application/pdf");

      const signed = await client.storage.from("compras-documentos").createSignedUrl(metadata.data.storage_path, 5);
      if (signed.error || !signed.data?.signedUrl) {
        throw new Error(`H13-06 geração da URL assinada falhou (${signed.error?.name ?? "sem URL"}).`);
      }
      const url = new URL(signed.data.signedUrl, ctx().url).toString();
      const beforeExpiry = await fetch(url);
      expect(beforeExpiry.ok).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 6_000));
      const afterExpiry = await fetch(url);
      expect(afterExpiry.ok).toBe(false);
    });

    it("manager B não lê nem assina objeto privado do município A", async () => {
      const managerA = await signedInClient(ctx(), "manager-a");
      const managerB = await signedInClient(ctx(), "manager-b");
      const metadata = await managerA
        .from("compras_documentos_modulo")
        .select("storage_path")
        .eq("id", documentIdA as string)
        .single();
      if (metadata.error) throw new Error(`H13-06 leitura de fixture A falhou (${metadata.error.code}).`);

      const foreign = await managerB
        .storage.from("compras-documentos")
        .createSignedUrl(metadata.data.storage_path, 60);
      expect(foreign.error).not.toBeNull();
    });
  }
});

// H13-07: validate paths/MIME/size and prove pending metadata is compensatable.
describe.sequential("H13-07 · validação de metadados documentais", () => {
  if (!mutationProbesEnabled()) {
    it.skip("requer H13_ALLOW_MUTATION_PROBES=1 para registrar/cancelar metadados sintéticos", () => undefined);
  } else {
    it("registra metadado PENDENTE_UPLOAD e o cancela antes de enviar o objeto", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      const marker = newH13Marker();
      const path = `${H13_FIXTURES.municipioA}/ATA/${H13_FIXTURES.ataA}/${randomUUID()}-${marker}.pdf`;
      const registered = await client.rpc("compras_registrar_documento", {
        p_entidade: "ATA",
        p_entidade_id: String(H13_FIXTURES.ataA),
        p_nome_arquivo: `${marker}.pdf`,
        p_storage_path: path,
        p_mime_type: "application/pdf",
        p_tamanho_bytes: 128,
      });
      if (registered.error) throw new Error(`H13-07 pré-registro falhou (${registered.error.code}).`);
      const document = resultObject<{ id: string; status: string; storage_path: string }>(registered.data, "H13-07 pré-registro");
      expect(document.status).toBe("PENDENTE_UPLOAD");
      expect(document.storage_path).toBe(path);

      const cancelled = await client.rpc("compras_cancelar_upload_documento", { p_documento_id: document.id });
      if (cancelled.error) throw new Error(`H13-07 cancelamento de pendência falhou (${cancelled.error.code}).`);
      expect(resultObject<JsonObject>(cancelled.data, "H13-07 cancelamento")).toMatchObject({ cancelado: true });
    });

    it("rejeita ATA inexistente, caminho incompatível, MIME inválido e tamanho acima do limite", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      const id = randomUUID();
      const cases = [
        {
          label: "ATA inexistente",
          args: { p_entidade: "ATA", p_entidade_id: "2147483000", p_nome_arquivo: `${id}.pdf`, p_storage_path: `${H13_FIXTURES.municipioA}/ATA/2147483000/${id}-${id}.pdf`, p_mime_type: "application/pdf", p_tamanho_bytes: 1 },
        },
        {
          label: "caminho incompatível",
          args: { p_entidade: "ATA", p_entidade_id: String(H13_FIXTURES.ataA), p_nome_arquivo: `${id}.pdf`, p_storage_path: `${H13_FIXTURES.municipioB}/ATA/${H13_FIXTURES.ataA}/${id}-${id}.pdf`, p_mime_type: "application/pdf", p_tamanho_bytes: 1 },
        },
        {
          label: "MIME inválido",
          args: { p_entidade: "ATA", p_entidade_id: String(H13_FIXTURES.ataA), p_nome_arquivo: `${id}.webp`, p_storage_path: `${H13_FIXTURES.municipioA}/ATA/${H13_FIXTURES.ataA}/${id}-${id}.webp`, p_mime_type: "image/webp", p_tamanho_bytes: 1 },
        },
        {
          label: "limite excedido",
          args: { p_entidade: "ATA", p_entidade_id: String(H13_FIXTURES.ataA), p_nome_arquivo: `${id}.pdf`, p_storage_path: `${H13_FIXTURES.municipioA}/ATA/${H13_FIXTURES.ataA}/${id}-${id}.pdf`, p_mime_type: "application/pdf", p_tamanho_bytes: 26_214_401 },
        },
      ];
      for (const testCase of cases) {
        const result = await client.rpc("compras_registrar_documento", testCase.args);
        expectSqlState(result, "22023", `H13-07 ${testCase.label}`);
      }
    });
  }
});

// H13-08: export audit metadata persists; file contents are never sent to RPCs.
describe.sequential("H13-08 · auditoria append-only e exportações", () => {
  if (!mutationProbesEnabled()) {
    it.skip("requer H13_ALLOW_MUTATION_PROBES=1 para registrar tentativas sintéticas de exportação", () => undefined);
  } else {
    itMutation("inicia uma exportação idempotente, finaliza uma vez e rejeita metadado divergente", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      const catalog = await client.rpc("compras_relatorios_catalogo");
      if (catalog.error) throw new Error(`H13-08 catálogo de relatórios falhou (${catalog.error.code}).`);
      const catalogData = resultObject<{ relatorios?: Array<{ id?: string }> }>(catalog.data, "H13-08 catálogo");
      const reportId = catalogData.relatorios?.find((row) => row.id && !row.id.toLowerCase().includes("aditiv"))?.id;
      if (!reportId) throw new Error("H13-08 catálogo não forneceu relatório não relacionado a aditivos.");

      const requestId = randomUUID();
      const correlation = `H13-08-${newH13Marker()}`;
      const args = {
        p_tipo_relatorio: reportId,
        p_formato: "CSV",
        p_periodo_inicio: null,
        p_periodo_fim: null,
        p_filtros: { ata_id: H13_FIXTURES.ataA, orgao_id: null, limite_aplicado: 10, truncado: false },
        p_quantidade_registros: 0,
        p_correlacao_id: correlation,
        p_request_id: requestId,
      };
      const first = await client.rpc("compras_iniciar_exportacao_auditada", args);
      if (first.error) throw new Error(`H13-08 início falhou (${first.error.code}).`);
      const retry = await client.rpc("compras_iniciar_exportacao_auditada", args);
      expect(retry.error).toBeNull();
      expect(String(retry.data)).toBe(String(first.data));

      const mismatch = await client.rpc("compras_iniciar_exportacao_auditada", { ...args, p_formato: "PDF" });
      expectSqlState(mismatch, "23505", "H13-08 request_id com metadados diferentes");

      const finalized = await client.rpc("compras_finalizar_exportacao_auditada", {
        p_request_id: requestId,
        p_status: "CONCLUIDA",
      });
      expect(finalized.error).toBeNull();
      expect(String(finalized.data)).toBe(String(first.data));
      const finalizedRetry = await client.rpc("compras_finalizar_exportacao_auditada", {
        p_request_id: requestId,
        p_status: "CONCLUIDA",
      });
      expect(finalizedRetry.error).toBeNull();
      expect(String(finalizedRetry.data)).toBe(String(first.data));

      const oppositeTerminal = await client.rpc("compras_finalizar_exportacao_auditada", {
        p_request_id: requestId,
        p_status: "FALHOU",
      });
      expectSqlState(oppositeTerminal, "23514", "H13-08 status terminal conflitante");
      const directWrite = await client.from("auditoria_exportacoes").insert({
        municipio_id: H13_FIXTURES.municipioA,
        usuario_id: 46,
        tipo_relatorio: reportId,
        status: "INICIADA",
        request_id: randomUUID(),
      });
      expectSqlState(directWrite, "42501", "H13-08 escrita direta na trilha");
    });

    it("rejeita filtro fora da allowlist sem iniciar tentativa", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      const catalog = await client.rpc("compras_relatorios_catalogo");
      if (catalog.error) throw new Error(`H13-08 catálogo de relatórios falhou (${catalog.error.code}).`);
      const data = resultObject<{ relatorios?: Array<{ id?: string }> }>(catalog.data, "H13-08 catálogo");
      const reportId = data.relatorios?.find((row) => row.id && !row.id.toLowerCase().includes("aditiv"))?.id;
      if (!reportId) throw new Error("H13-08 catálogo sem relatório de teste.");
      const rejected = await client.rpc("compras_iniciar_exportacao_auditada", {
        p_tipo_relatorio: reportId,
        p_formato: "CSV",
        p_periodo_inicio: null,
        p_periodo_fim: null,
        p_filtros: { ata_id: H13_FIXTURES.ataA, orgao_id: null, limite_aplicado: 10, truncado: false, lineas: [{ secret: true }] },
        p_quantidade_registros: 0,
        p_correlacao_id: newH13Marker(),
        p_request_id: randomUUID(),
      });
      expectSqlState(rejected, "22023", "H13-08 filtro fora da allowlist");
    });
  }
});

// H13-09: orders must be isolated, pending approval and intentionally compete for stock.
describe.sequential("H13-09 · aprovação e reserva sob concorrência", () => {
  const fixture = scenarioFixtures.approval;
  if (!fixture) {
    it.skip("requer dois pedidos sintéticos distintos em AGUARDANDO_APROVACAO com disputa de saldo", () => undefined);
  } else {
    itMutation("aprova concorrencialmente dois pedidos e não reserva saldo acima do disponível", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      const [a, b] = await Promise.all([
        client.rpc("compras_aprovar_pedido", { p_pedido_id: fixture.orderIdA }),
        client.rpc("compras_aprovar_pedido", { p_pedido_id: fixture.orderIdB }),
      ]);
      const approved = [a, b].filter((result) => !result.error);
      const rejected = [a, b].filter((result) => result.error);
      expect(approved).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expectSqlState(rejected[0], "23514", "H13-09 saldo concorrente insuficiente");

      const pedidos = await client
        .from("pedidos")
        .select("id,status_aprovacao")
        .in("id", [fixture.orderIdA, fixture.orderIdB]);
      if (pedidos.error) throw new Error(`H13-09 leitura dos pedidos falhou (${pedidos.error.code}).`);
      expect(pedidos.data?.filter((row) => row.status_aprovacao === "APROVADO")).toHaveLength(1);
      const activeReservations = await client
        .from("pedidos_reservas")
        .select("id,pedido_id,item_ata_id,quantidade,status")
        .in("pedido_id", [fixture.orderIdA, fixture.orderIdB])
        .eq("status", "ATIVA");
      if (activeReservations.error) throw new Error(`H13-09 leitura de reservas falhou (${activeReservations.error.code}).`);
      expect(activeReservations.data?.length).toBeGreaterThan(0);
      expect(new Set(activeReservations.data?.map((row) => row.pedido_id)).size).toBe(1);
      const events = await client
        .from("pedidos_eventos")
        .select("id,pedido_id,evento,status_novo")
        .in("pedido_id", [fixture.orderIdA, fixture.orderIdB])
        .eq("evento", "SALDO_RESERVADO");
      if (events.error) throw new Error(`H13-09 leitura da auditoria falhou (${events.error.code}).`);
      expect(events.data?.length).toBeGreaterThan(0);
      expect(new Set(events.data?.map((row) => row.pedido_id)).size).toBe(1);
    });
  }
});

// H13-10: a order is disposable because a successful receipt is durable evidence.
describe.sequential("H13-10 · recebimento e repetição pós-commit", () => {
  const fixture = scenarioFixtures.receipt;
  if (!fixture) {
    it.skip("requer pedido sintético aprovado e item sem recebimentos anteriores", () => undefined);
  } else {
    itMutation("recebimento parcial repetido com a mesma chave não cria segunda entrega", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      const args = {
        p_request_id: randomUUID(),
        p_pedido_id: fixture.orderId,
        p_itens: [{ item_pedido_id: fixture.itemPedidoId, quantidade: fixture.quantity }],
        p_tipo: "PARCIAL",
        p_data_entrega: new Date().toISOString().slice(0, 10),
        p_documento: `H13-${newH13Marker()}`,
        p_observacao: "Fixture sintética H13-10",
        p_ocorrencia: null,
      };
      const first = await client.rpc("compras_registrar_entrega_idempotente", args);
      if (first.error) throw new Error(`H13-10 recebimento inicial falhou (${first.error.code}).`);
      const replay = await client.rpc("compras_registrar_entrega_idempotente", args);
      expect(replay.error).toBeNull();
      expect(replay.data).toEqual(first.data);
      const result = resultObject<{ entrega_id: string; estado_fluxo: string }>(first.data, "H13-10 retorno");
      expect(result.entrega_id).toBeTruthy();
      expect(["PARCIALMENTE_RECEBIDO", "RECEBIDO"]).toContain(result.estado_fluxo);
      const rows = await client
        .from("pedidos_entregas")
        .select("id,pedido_id")
        .eq("pedido_id", fixture.orderId)
        .eq("id", result.entrega_id);
      if (rows.error) throw new Error(`H13-10 leitura da entrega falhou (${rows.error.code}).`);
      expect(rows.data).toHaveLength(1);
    });
  }

  const finalFixture = scenarioFixtures.receiptFinal;
  if (!finalFixture) {
    it.skip("recebimento FINAL requer pedido sintético aprovado e item sem recebimentos anteriores", () => undefined);
  } else {
    itMutation("recebimento FINAL aceita a quantidade integral e repete idempotentemente", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      const args = {
        p_request_id: randomUUID(),
        p_pedido_id: finalFixture.orderId,
        p_itens: [{ item_pedido_id: finalFixture.itemPedidoId, quantidade: finalFixture.quantity }],
        p_tipo: "FINAL",
        p_data_entrega: new Date().toISOString().slice(0, 10),
        p_documento: `H13-${newH13Marker()}`,
        p_observacao: "Fixture sintética H13-10 recebimento final",
        p_ocorrencia: null,
      };
      const first = await client.rpc("compras_registrar_entrega_idempotente", args);
      if (first.error) throw new Error(`H13-10 FINAL falhou (${first.error.code}).`);
      const replay = await client.rpc("compras_registrar_entrega_idempotente", args);
      expect(replay.error).toBeNull();
      expect(replay.data).toEqual(first.data);
      expect(resultObject<JsonObject>(first.data, "H13-10 FINAL")).toMatchObject({
        tipo: "FINAL",
        estado_fluxo: "RECEBIDO",
      });
    });
  }
});

// H13-11: receipt/consumption fixtures must be fully populated and dedicated.
describe.sequential("H13-11 · conciliação e encerramento idempotentes", () => {
  const fixture = scenarioFixtures.consumption;
  if (!fixture) {
    it.skip("requer pedido sintético aprovado, entregue integralmente e ainda não conciliado", () => undefined);
  } else {
    itMutation("concilia uma vez, repete a mesma chave e encerra o pedido", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      expect(fixture.closeAfterConciliation).toBe(true);
      const requestId = randomUUID();
      const date = fixture.dataConsumo ?? new Date().toISOString().slice(0, 10);
      const args = {
        p_request_id: requestId,
        p_pedido_id: fixture.orderId,
        p_lancamentos: fixture.lancamentos,
        p_observacao: `Fixture ${newH13Marker()}`,
        p_data_consumo: date,
      };
      const first = await client.rpc("compras_conciliar_consumo_pedido_idempotente", args);
      if (first.error) throw new Error(`H13-11 conciliação falhou (${first.error.code}).`);
      const replay = await client.rpc("compras_conciliar_consumo_pedido_idempotente", args);
      expect(replay.error).toBeNull();
      expect(replay.data).toEqual(first.data);

      const mismatch = await client.rpc("compras_conciliar_consumo_pedido_idempotente", {
        ...args,
        p_observacao: `${args.p_observacao} alterado`,
      });
      expectSqlState(mismatch, "22023", "H13-11 chave divergente");

      const closeArgs = {
        p_request_id: randomUUID(),
        p_pedido_id: fixture.orderId,
        p_observacao: "Fechamento sintético H13-11",
      };
      const closed = await client.rpc("compras_encerrar_pedido_idempotente", closeArgs);
      if (closed.error) throw new Error(`H13-11 encerramento falhou (${closed.error.code}).`);
      expect(closed.data).toMatchObject({ pedido_id: fixture.orderId, status: "ENCERRADO" });
      const closeReplay = await client.rpc("compras_encerrar_pedido_idempotente", closeArgs);
      expect(closeReplay.error).toBeNull();
      expect(closeReplay.data).toEqual(closed.data);
      const events = await client
        .from("pedidos_eventos")
        .select("id,pedido_id,evento,status_novo")
        .eq("pedido_id", fixture.orderId)
        .in("evento", ["CONSUMO_CONCILIADO", "PEDIDO_ENCERRADO"]);
      if (events.error) throw new Error(`H13-11 leitura da auditoria falhou (${events.error.code}).`);
      expect(events.data?.map((row) => row.evento)).toEqual(
        expect.arrayContaining(["CONSUMO_CONCILIADO", "PEDIDO_ENCERRADO"]),
      );
    });
  }
});

// H13-12: occurrence records and resolutions are durable; fixture is dedicated.
describe.sequential("H13-12 · ocorrência bloqueante e resolução", () => {
  const fixture = scenarioFixtures.occurrence;
  if (!fixture) {
    it.skip("requer pedido sintético elegível para registrar e resolver ocorrência", () => undefined);
  } else {
    itMutation("registra ocorrência bloqueante, resolve e confirma idempotência", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      const marker = newH13Marker();
      const created = await client.rpc("compras_registrar_ocorrencia", {
        p_pedido_id: fixture.orderId,
        p_tipo: "DIVERGENCIA",
        p_descricao: `${marker} avaria no recebimento`,
        p_severidade: "ALTA",
        p_entrega_id: fixture.entregaId ?? null,
      });
      if (created.error) throw new Error(`H13-12 registro de ocorrência falhou (${created.error.code}).`);
      const result = resultObject<{ ocorrencia_id: number; estado_fluxo: string }>(created.data, "H13-12 criação");
      expect(result.ocorrencia_id).toBeGreaterThan(0);
      expect(result.estado_fluxo).toBe("COM_DIVERGENCIA");

      const resolved = await client.rpc("compras_resolver_ocorrencia", {
        p_ocorrencia_id: result.ocorrencia_id,
        p_resolucao: `${marker} resolvido após conferência`,
      });
      if (resolved.error) throw new Error(`H13-12 resolução falhou (${resolved.error.code}).`);
      expect(resolved.data).toMatchObject({ ocorrencia_id: result.ocorrencia_id, idempotente: false });
      const replay = await client.rpc("compras_resolver_ocorrencia", {
        p_ocorrencia_id: result.ocorrencia_id,
        p_resolucao: `${marker} resolução repetida`,
      });
      expect(replay.error).toBeNull();
      expect(replay.data).toMatchObject({ ocorrencia_id: result.ocorrencia_id, idempotente: true });

      const row = await client
        .from("pedidos_ocorrencias")
        .select("id,pedido_id,resolvida,status,bloqueante,resolucao")
        .eq("id", result.ocorrencia_id)
        .eq("pedido_id", fixture.orderId)
        .single();
      if (row.error) throw new Error(`H13-12 leitura de ocorrência falhou (${row.error.code}).`);
      expect(row.data).toMatchObject({ resolvida: true, status: "RESOLVIDA", bloqueante: true });
      expect(row.data.resolucao).toContain(marker);
    });
  }
});

// H13-13: negative invariants are safe; positive mutation requires a disposable item and restoration.
describe.sequential("H13-13 · divergência e ajuste de saldo", () => {
  itMutation("rejeita saldo negativo sem alterar o item sintético", async () => {
    const client = await signedInClient(ctx(), "manager-a");
    const before = await client
      .from("itens_ata")
      .select("id,saldo_quantidade,saldo_valor")
      .eq("id", H13_FIXTURES.itemA)
      .single();
    if (before.error) throw new Error(`H13-13 leitura inicial falhou (${before.error.code}).`);
    const rejected = await client.rpc("gestao_atas_ajustar_saldo", {
      p_item_ata_id: H13_FIXTURES.itemA,
      p_saldo_novo: -1,
      p_justificativa: "H13 saldo negativo inválido",
    });
    expectSqlState(rejected, "22023", "H13-13 saldo negativo");
    const after = await client
      .from("itens_ata")
      .select("id,saldo_quantidade,saldo_valor")
      .eq("id", H13_FIXTURES.itemA)
      .single();
    if (after.error) throw new Error(`H13-13 leitura final falhou (${after.error.code}).`);
    expect(after.data).toEqual(before.data);
  });

  const fixture = scenarioFixtures.balance;
  if (!fixture) {
    it.skip("ajuste positivo requer item de ata descartável e saldo inicial confirmado em H13_SCENARIO_FIXTURES_FILE", () => undefined);
  } else {
    itMutation("ajusta saldo permitido e restaura o valor inicial com trilha de auditoria", async () => {
      const client = await signedInClient(ctx(), "manager-a");
      const before = await client
        .from("itens_ata")
        .select("id,ata_id,saldo_quantidade,saldo_valor,valor_unitario")
        .eq("id", fixture.itemAtaId)
        .single();
      if (before.error) throw new Error(`H13-13 leitura da fixture falhou (${before.error.code}).`);
      expect(Number(before.data.saldo_quantidade)).toBe(fixture.initialSaldo);
      const changed = await client.rpc("gestao_atas_ajustar_saldo", {
        p_item_ata_id: fixture.itemAtaId,
        p_saldo_novo: fixture.adjustedSaldo,
        p_justificativa: `H13-13 ${newH13Marker()} ajuste sintético`,
      });
      if (changed.error) throw new Error(`H13-13 ajuste permitido falhou (${changed.error.code}).`);
      expect(resultObject<JsonObject>(changed.data, "H13-13 ajuste")).toMatchObject({
        ok: true,
        item_ata_id: fixture.itemAtaId,
        saldo_anterior: fixture.initialSaldo,
        saldo_novo: fixture.adjustedSaldo,
      });
      try {
        const after = await client
          .from("itens_ata")
          .select("id,ata_id,saldo_quantidade,saldo_valor,valor_unitario")
          .eq("id", fixture.itemAtaId)
          .single();
        if (after.error) throw new Error(`H13-13 verificação do ajuste falhou (${after.error.code}).`);
        expect(Number(after.data.saldo_quantidade)).toBe(fixture.adjustedSaldo);
        expect(Number(after.data.saldo_valor)).toBeCloseTo(Number(after.data.valor_unitario) * fixture.adjustedSaldo, 2);
        const audit = await client
          .from("atas_historico")
          .select("id,ata_id,campo_alterado,valor_novo")
          .eq("ata_id", Number((before.data as { ata_id?: number }).ata_id ?? 0))
          .eq("campo_alterado", "AJUSTE_SALDO")
          .order("created_at", { ascending: false })
          .limit(20);
        if (audit.error) throw new Error(`H13-13 leitura da auditoria falhou (${audit.error.code}).`);
        expect(audit.data?.some((row) => String(row.valor_novo ?? "").includes(String(fixture.adjustedSaldo)))).toBe(true);
      } finally {
        const restored = await client.rpc("gestao_atas_ajustar_saldo", {
          p_item_ata_id: fixture.itemAtaId,
          p_saldo_novo: fixture.initialSaldo,
          p_justificativa: `H13-13 ${newH13Marker()} restauracao sintetica`,
        });
        if (restored.error) {
          throw new Error(`H13-13 restauração incompleta do item ${fixture.itemAtaId} (${restored.error.code}); requer reconciliação.`);
        }
      }
    });
  }
});

// Keep the type import meaningful and prevent accidental use of an alias outside this suite.
const _h13Aliases: H13Alias[] = ["manager-a", "manager-b", "requester-a", "reader-a", "unbound"];
void _h13Aliases;
