import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const projectRef = "qgkjnzcqjhhqdgxmvtew";
const municipalityA = "da7cb43d-e27b-4448-8476-c9fdc0a2e0aa";
const unitA = "dc3d6b9f-27d0-483c-afbb-df433c88884e";
const legacyUnitA = "54a823a1-7448-4210-a3aa-9479c608bfc5";
const ataA = 168;
const itemA = 1065;
const supplierA = 149;
const requestingOrgA = 18;
const disposableAtaId = 171;
const disposableItemId = 1068;
const scenarioFile = "/tmp/h13-scenario-fixtures-private.json";
const credentialsFile = "/tmp/h13-fixtures-private.json";
const pdfFile = "/tmp/h13-fixtures/h13-documento-sintetico.pdf";

function loadEnv(path) {
  const values = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
  return values;
}

function must(value, label) {
  if (value === undefined || value === null || value === "") throw new Error(`Preflight: falta ${label}.`);
  return value;
}

function check(result, label) {
  if (result.error) {
    const code = result.error.code ?? result.error.status ?? "?";
    throw new Error(`${label} falhou (${code}); fixture não será marcada como concluída.`);
  }
  return result.data;
}

const env = loadEnv(".env.test.local");
if (existsSync(scenarioFile)) throw new Error("O manifesto de fixtures já existe; recusando duplicar pedidos/publicação.");
const url = must(env.VITE_SUPABASE_URL, "URL Supabase");
const key = must(env.VITE_SUPABASE_PUBLISHABLE_KEY, "chave publicável");
if (url !== `https://${projectRef}.supabase.co` || !key.startsWith("sb_publishable_")) {
  throw new Error("Preflight recusou destino/chave; nenhuma fixture foi criada.");
}
const credentialDoc = JSON.parse(readFileSync(credentialsFile, "utf8"));
const users = new Map(credentialDoc.users.map((user) => [user.alias, user]));
const requesterCredential = must(users.get("requester-a"), "credencial requester-a");
const managerCredential = must(users.get("manager-a"), "credencial manager-a");

function makeClient() {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

const requester = makeClient();
const manager = makeClient();
check(await requester.auth.signInWithPassword({ email: requesterCredential.email, password: requesterCredential.password }), "login requester-a");
check(await manager.auth.signInWithPassword({ email: managerCredential.email, password: managerCredential.password }), "login manager-a");

const marker = randomUUID().slice(0, 8).toUpperCase();
const fixture = {};

// H13-05: a dedicated disposable ATA/item and a separately registered PDF.
const existingDocuments = check(await manager.from("compras_documentos_modulo")
  .select("id,nome_arquivo,storage_path,status,tamanho_bytes")
  .eq("entidade", "ATA")
  .eq("entidade_id", String(disposableAtaId))
  .like("nome_arquivo", "%-h13-publication-fixture.pdf")
  .limit(5), "preflight documental H13-05");
if (existingDocuments.length > 1) throw new Error("Mais de um documento H13-05 encontrado para a ATA descartável.");
let actualDocumentId;
if (existingDocuments.length === 1) {
  const existing = existingDocuments[0];
  if (existing.status !== "DISPONIVEL" || Number(existing.tamanho_bytes) !== 40594) {
    throw new Error("Documento H13-05 existente não está DISPONIVEL/íntegro; requer revisão manual.");
  }
  actualDocumentId = existing.id;
} else {
  const pdf = readFileSync(pdfFile);
  const documentId = randomUUID();
  const filename = `${documentId}-h13-publication-fixture.pdf`;
  const storagePath = `${municipalityA}/ATA/${disposableAtaId}/${filename}`;
  const registered = check(await manager.rpc("compras_registrar_documento", {
    p_entidade: "ATA",
    p_entidade_id: String(disposableAtaId),
    p_nome_arquivo: filename,
    p_storage_path: storagePath,
    p_mime_type: "application/pdf",
    p_tamanho_bytes: pdf.byteLength,
  }), "pré-registro do PDF H13-05");
  const registeredObject = typeof registered === "string" ? JSON.parse(registered) : registered;
  actualDocumentId = registeredObject.id ?? documentId;
  const uploaded = await manager.storage.from("compras-documentos").upload(storagePath, pdf, {
    contentType: "application/pdf",
    upsert: false,
  });
  if (uploaded.error) {
    await manager.rpc("compras_cancelar_upload_documento", { p_documento_id: actualDocumentId });
    throw new Error(`Upload do PDF H13-05 falhou (${uploaded.error.name ?? "Storage"}); pré-registro compensado quando possível.`);
  }
  check(await manager.rpc("compras_confirmar_upload_documento", { p_documento_id: actualDocumentId }), "confirmação do PDF H13-05");
}

const ataBase = {
  numero_ata: "H13P-20261130133837",
  objeto: "NÃO REAL — fixture descartável H13-05 e H13-13",
  processo_administrativo: "H13-SYNTHETIC-ONLY",
  numero_pregao: "H13-PUB",
  data_assinatura: "2026-11-30",
  data_inicio_vigencia: "2026-11-30",
  data_fim_vigencia: "2027-11-30",
  valor_global: 10,
};
const itemBase = {
  item_numero: "1",
  descricao: "NÃO REAL — item fixture H13 publicação e ajuste saldo",
  unidade_medida: "UN",
  quantidade_contratada: 10,
  valor_unitario: 1,
  valor_total: 10,
};
fixture.publication = {
  documentId: actualDocumentId,
  ataId: disposableAtaId,
  data: {
    numero_ata: "H13P-PUBLICADA",
    objeto: "NÃO REAL — ATA sintética publicada por H13-05",
    processo_administrativo: ataBase.processo_administrativo,
    numero_pregao: ataBase.numero_pregao,
    data_assinatura: ataBase.data_assinatura,
    data_inicio_vigencia: ataBase.data_inicio_vigencia,
    data_fim_vigencia: ataBase.data_fim_vigencia,
    valor_global: 10,
    _base_ata: ataBase,
  },
  items: [{
    item_ata_id: disposableItemId,
    item_numero: "1",
    descricao: "NÃO REAL — item sintético publicado por H13-05",
    unidade_medida: "UN",
    quantidade_contratada: 10,
    valor_unitario: 1,
    valor_total: 10,
    _base: itemBase,
  }],
  conflicts: [],
};
fixture.balance = { itemAtaId: disposableItemId, initialSaldo: 10, adjustedSaldo: 9 };

async function createSubmittedOrder(label, quantity) {
  const orderNumber = `H13-${marker}-${label}`;
  const created = check(await requester.rpc("compras_criar_pedido_rascunho_com_itens", {
    p_numero_pedido: orderNumber,
    p_ata_id: ataA,
    p_orgao_solicitante_id: requestingOrgA,
    p_fornecedor_id: supplierA,
    p_data_solicitacao: "2026-11-30",
    p_unidade_id: legacyUnitA,
    p_unidade_organizacional_id: unitA,
    p_itens: [{ item_ata_id: itemA, quantidade: quantity, lote_numero: null }],
    p_numero_requisicao: null,
    p_observacoes: `NÃO REAL — fixture sintética ${label} ${marker}`,
    p_justificativa: `Teste de integração H13 ${label}`,
    p_local_entrega: "Local sintético de homologação",
  }), `criação do pedido ${label}`);
  const orderId = Number(created.pedido_id ?? created.id);
  if (!Number.isInteger(orderId) || orderId <= 0) throw new Error(`Resposta sem ID válido para ${label}.`);
  const sent = check(await requester.rpc("compras_enviar_pedido_aprovacao", { p_pedido_id: orderId }), `envio do pedido ${label}`);
  if (Number(sent.pedido_id) !== orderId || sent.status !== "AGUARDANDO_APROVACAO") throw new Error(`Estado inesperado no pedido ${label}.`);
  const itemRows = check(await requester.from("itens_pedido")
    .select("id,item_ata_id,quantidade_solicitada")
    .eq("pedido_id", orderId)
    .limit(2), `leitura do item ${label}`);
  if (itemRows.length !== 1) throw new Error(`Esperado um item no pedido ${label}.`);
  return { orderId, itemPedidoId: Number(itemRows[0].id), quantity: Number(quantity) };
}

async function approveOrder(order, label) {
  check(await manager.rpc("compras_aprovar_pedido", { p_pedido_id: order.orderId }), `aprovação fixture ${label}`);
}

// H13-09 two 60-unit orders; exactly one can reserve the 100-unit synthetic item.
const competitionA = await createSubmittedOrder("APPROVAL-A", 60);
const competitionB = await createSubmittedOrder("APPROVAL-B", 60);
fixture.approval = { orderIdA: competitionA.orderId, orderIdB: competitionB.orderId };

// H13-10: isolated partial and final receipt orders.
const partial = await createSubmittedOrder("RECEIPT-PARTIAL", 2);
await approveOrder(partial, "RECEIPT-PARTIAL");
fixture.receipt = { orderId: partial.orderId, itemPedidoId: partial.itemPedidoId, quantity: 1 };
const final = await createSubmittedOrder("RECEIPT-FINAL", 2);
await approveOrder(final, "RECEIPT-FINAL");
fixture.receiptFinal = { orderId: final.orderId, itemPedidoId: final.itemPedidoId, quantity: 2 };

// H13-11: full final delivery is prepared; the integration test then conciliates and closes it.
const consumption = await createSubmittedOrder("CONSUMPTION", 1);
await approveOrder(consumption, "CONSUMPTION");
const consumptionDelivery = check(await manager.rpc("compras_registrar_entrega_idempotente", {
  p_request_id: randomUUID(),
  p_pedido_id: consumption.orderId,
  p_itens: [{ item_pedido_id: consumption.itemPedidoId, quantidade: consumption.quantity }],
  p_tipo: "FINAL",
  p_data_entrega: "2026-11-30",
  p_documento: `H13-${marker}-CONSUMO-FINAL`,
  p_observacao: `NÃO REAL — fixture H13-11 ${marker}`,
  p_ocorrencia: null,
}), "recebimento de preparação H13-11");
const deliveryId = consumptionDelivery.entrega_id;
const deliveryItems = check(await manager.from("pedidos_entregas_itens")
  .select("id,entrega_id,item_pedido_id,quantidade")
  .eq("entrega_id", deliveryId)
  .eq("item_pedido_id", consumption.itemPedidoId)
  .limit(2), "leitura do item de entrega H13-11");
if (deliveryItems.length !== 1) throw new Error("Não foi encontrado exatamente um item de entrega H13-11.");
fixture.consumption = {
  orderId: consumption.orderId,
  lancamentos: [{ item_pedido_id: consumption.itemPedidoId, quantidade: consumption.quantity, entrega_item_id: deliveryItems[0].id }],
  dataConsumo: "2026-11-30",
  closeAfterConciliation: true,
};

// H13-12: approved order with no active blocking occurrence.
const occurrence = await createSubmittedOrder("OCCURRENCE", 1);
await approveOrder(occurrence, "OCCURRENCE");
fixture.occurrence = { orderId: occurrence.orderId };

writeFileSync(scenarioFile, `${JSON.stringify(fixture, null, 2)}\n`, { mode: 0o600, flag: "wx" });
chmodSync(scenarioFile, 0o600);
console.log(JSON.stringify({
  scenarioFixtureFile: scenarioFile,
  marker,
  publicationAtaId: disposableAtaId,
  publicationItemId: disposableItemId,
  documentId: actualDocumentId,
  orderIds: {
    approval: [competitionA.orderId, competitionB.orderId],
    partial: partial.orderId,
    final: final.orderId,
    consumption: consumption.orderId,
    occurrence: occurrence.orderId,
  },
  expectedApprovals: { partial: "APROVADO", final: "APROVADO", consumption: "APROVADO", occurrence: "APROVADO", competition: "AGUARDANDO_APROVACAO" },
}, null, 2));
await Promise.all([requester.auth.signOut(), manager.auth.signOut()]);
