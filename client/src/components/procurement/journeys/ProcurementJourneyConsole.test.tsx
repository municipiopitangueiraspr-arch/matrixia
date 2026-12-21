// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProcurementJourneyConsole } from "./ProcurementJourneyConsole";
import * as procurementScale from "@/lib/procurementScale";
import type { AtasWorkspaceData } from "@/lib/atas";
import type { OrderDetail } from "@/lib/procurementScale";
import type { ProcurementService } from "@/lib/procurementService";
import {
  createProcurementJourney,
  updateProcurementJourney,
  type ProcurementJourneyContext,
} from "@/lib/procurementJourney";

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const data: AtasWorkspaceData = {
  atas: [
    {
      id: 10,
      municipio_id: "m1",
      numero_ata: "045/2026",
      processo_administrativo: "PA-12/2026",
      numero_pregao: "PE-03/2026",
      objeto: "Material de expediente",
      data_assinatura: "2026-01-10",
      data_inicio_vigencia: "2026-01-10",
      data_fim_vigencia: "2026-12-31",
      valor_global: 100000,
      fornecedor_id: 1,
      situacao: "VIGENTE",
      observacoes: null,
      modalidade: "Pregão eletrônico",
      processo_compras_id: null,
      orgao_responsavel_id: 1,
    },
  ],
  fornecedores: [
    { id: 1, razao_social: "Papelaria Central", nome_fantasia: null, cnpj: "00.000.000/0001-00" },
  ],
  orgaos: [{ id: 1, nome: "Secretaria de Educação", sigla: "SEMED" }],
  itens: [
    {
      id: 1,
      ata_id: 10,
      item_numero: "1",
      descricao: "Papel A4 75g",
      unidade_medida: "caixa",
      quantidade_contratada: 100,
      valor_unitario: 10,
      valor_total: 1000,
      saldo_quantidade: 30,
      saldo_valor: 300,
      situacao: "ATIVO",
    },
  ],
  pedidos: [
    {
      id: 1,
      numero_pedido: "PED-0001",
      ata_id: 10,
      fornecedor_id: 1,
      status: "AGUARDANDO_APROVACAO",
      status_aprovacao: "AGUARDANDO_APROVACAO",
      estado_fluxo: "ENVIADO_PARA_ANALISE",
      prioridade: null,
      responsavel_id: null,
      correlacao_id: null,
      versao: 1,
      valor_total: 400,
      data_solicitacao: "2026-12-01",
      data_prevista_entrega: "2026-12-20",
      orgao_solicitante_id: 1,
      unidade_organizacional_id: "u1",
      unidade_id: null,
      created_at: "2026-12-01T10:00:00Z",
    },
  ],
  itensPedidos: [
    {
      id: 11,
      pedido_id: 1,
      item_ata_id: 1,
      quantidade_solicitada: 40,
      valor_total: 400,
      valor_unitario: 10,
    },
  ],
  atasOrgaos: [],
  historico: [],
  unidades: [
    {
      id: "u1",
      nome: "Escola Municipal Centro",
      sigla: "EMC",
      legacy_unidade_id: "12",
      legacy_orgao_id: 1,
      ativo: true,
    },
  ],
  reservas: [],
  entregas: [],
  entregasItens: [],
  eventos: [],
  ocorrencias: [],
  consumos: [],
  documentos: [],
  importacoes: [],
  estornos: [],
};

const service: ProcurementService = {
  consultarSaldos: vi.fn(async () => ({ itens: [], resumo: {} })),
  ajustarSaldo: vi.fn(async () => ({ saldo_novo: 60 })),
  reconciliar: vi.fn(async () => ({ itens: [], resumo: {} })),
  pedidosAprovaveis: vi.fn(async () => [1]),
  enviarAprovacao: vi.fn(async () => ({ ok: true })),
  ajustarItensPedido: vi.fn(async () => ({ ok: true })),
  responderDevolucao: vi.fn(async () => ({ ok: true })),
  decidirPedido: vi.fn(async () => ({ ok: true })),
  registrarEntrega: vi.fn(async () => ({ entrega_id: "e1" })),
  atualizarDataPrevistaEntrega: vi.fn(async () => ({ id: 1 })),
  conciliarConsumo: vi.fn(async () => ({ consumos: 1 })),
  encerrarPedido: vi.fn(async () => ({ ok: true })),
  solicitarEstorno: vi.fn(async () => ({ ok: true })),
  decidirEstorno: vi.fn(async () => ({ ok: true })),
  registrarOcorrencia: vi.fn(async () => ({ id: 7 })),
  resolverOcorrencia: vi.fn(async () => ({ ok: true })),
  cancelarPedido: vi.fn(async () => ({ ok: true })),
  criarPedido: vi.fn(async () => ({ pedidos: [{ id: 9 }] })),
  criarListaCompra: vi.fn(async () => ({ lista_id: "lista-1", pedidos: [{ id: 9, numero_pedido: "LISTA-01-01", ata_id: 10 }] })),
};

function Harness({
  initial,
  onChange,
  workspaceData = data,
  omitWorkspace = false,
}: {
  initial: ProcurementJourneyContext;
  onChange?: (journey: ProcurementJourneyContext) => void;
  workspaceData?: AtasWorkspaceData;
  omitWorkspace?: boolean;
}) {
  const [journey, setJourney] = React.useState(initial);
  return (
    <ProcurementJourneyConsole
      {...(omitWorkspace ? { loadServerOrderDetail: true as const } : { data: workspaceData })}
      journey={journey}
      operatorName="Ana Souza"
      service={service}
      onChange={next => {
        setJourney(next);
        onChange?.(next);
      }}
      onClose={() => undefined}
      onRestart={() => undefined}
      onRefresh={() => undefined}
      onStartJourney={() => undefined}
    />
  );
}

function renderConsole(
  initial: ProcurementJourneyContext,
  onChange?: (journey: ProcurementJourneyContext) => void,
  workspaceData: AtasWorkspaceData = data,
  omitWorkspace = false
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<Harness initial={initial} onChange={onChange} workspaceData={workspaceData} omitWorkspace={omitWorkspace} />);
  });
  return { container, root };
}

function orderData(state: "RASCUNHO" | "DEVOLVIDO" | "ENVIADO_PARA_ANALISE", quantity = 10): AtasWorkspaceData {
  return {
    ...data,
    pedidos: [
      {
        ...data.pedidos[0],
        status: state,
        status_aprovacao: state,
        estado_fluxo: state,
        valor_total: quantity * 10,
      },
    ],
    itensPedidos: [
      { ...data.itensPedidos[0], quantidade_solicitada: quantity, valor_total: quantity * 10 },
    ],
    reservas: [],
    entregas: [],
    entregasItens: [],
    consumos: [],
  };
}

async function settle(ms = 0) {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
}

function buttonByText(container: HTMLElement, text: string) {
  const target = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
    element => element.textContent?.includes(text)
  );
  if (!target) throw new Error(`Botão com texto "${text}" não encontrado`);
  return target;
}

function clickByText(container: HTMLElement, text: string) {
  const target = buttonByText(container, text);
  act(() => {
    target.click();
  });
  return target;
}

function typeInto(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    value === "" ? HTMLInputElement.prototype : input.constructor.prototype,
    "value"
  )?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("console das jornadas de compras", () => {
  let root: Root | null = null;
  let container: HTMLElement | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = "";
  });
  afterEach(() => {
    act(() => root?.unmount());
    vi.restoreAllMocks();
    root = null;
    container = null;
  });

  it("conduz o ajuste de saldo até a confirmação e mostra o recibo", async () => {
    const journey = updateProcurementJourney(
      createProcurementJourney("ajuste_saldo", "mesa", { ids: { itemId: 1 } }),
      {
        step: "justificativa",
        data: {
          novoSaldo: 60,
          justificativa: "Recontagem documental após conferência do processo.",
        },
      }
    );
    const workspaceData: AtasWorkspaceData = {
      ...data,
      historico: [
        {
          id: 77,
          ata_id: 10,
          campo_alterado: "AJUSTE_SALDO",
          valor_antigo: JSON.stringify({ item_ata_id: 1, saldo_quantidade: 30 }),
          valor_novo: JSON.stringify({ item_ata_id: 1, saldo_quantidade: 60, justificativa: "Recontagem documental após conferência do processo." }),
          created_at: "2026-12-11T12:00:00Z",
          usuario_id: 46,
        },
      ],
    };
    const rendered = renderConsole(journey, undefined, workspaceData);
    root = rendered.root;
    container = rendered.container;

    expect(container.textContent).toContain("O que será gravado");
    expect(container.textContent).toContain("Saldo atual");
    clickByText(container, "Revisar e confirmar");
    await settle();

    expect(container.textContent).toContain("Confirmar ajuste de saldo");
    clickByText(container, "Confirmar");
    await settle(20);

    expect(service.ajustarSaldo).toHaveBeenCalledWith(
      1,
      60,
      "Recontagem documental após conferência do processo.",
      expect.any(String)
    );
    expect(container.textContent).toContain("ajustado para 60");
    expect(container.textContent).toContain("Identificador retornado");
    expect(container.textContent).toContain("Não fornecido pela RPC");
    expect(container.textContent).toContain("A gravação foi feita pela RPC transacional");
    expect(container.textContent).toContain("Trilha de auditoria");
    expect(container.textContent).toContain("ID do histórico: 77");
  });

  it("mostra e persiste o evento retornado pela RPC", async () => {
    vi.mocked(service.ajustarSaldo).mockResolvedValueOnce({ evento_id: "evt-1", pedido_id: 1 });
    let latest: ProcurementJourneyContext | undefined;
    const journey = updateProcurementJourney(
      createProcurementJourney("ajuste_saldo", "mesa", { ids: { itemId: 1 } }),
      {
        step: "justificativa",
        data: { novoSaldo: 60, justificativa: "Recontagem documental após conferência do processo." },
      }
    );
    const rendered = renderConsole(journey, next => {
      latest = next;
    });
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "Revisar e confirmar");
    await settle();
    clickByText(container, "Confirmar");
    await settle(20);

    expect(container.textContent).toContain("ID do evento");
    expect(container.textContent).toContain("evt-1");
    expect(latest?.data.resultadoOperacao).toEqual({ evento_id: "evt-1", pedido_id: 1 });
    expect(latest?.data.eventoId).toBe("evt-1");
    expect(latest?.data.entidadeId).toBe("1");
  });

  it("orienta atualização em conflito e não repete automaticamente a RPC", async () => {
    vi.mocked(service.ajustarSaldo).mockRejectedValueOnce({
      code: "40001",
      message: "concurrent update detected",
    });
    const journey = updateProcurementJourney(
      createProcurementJourney("ajuste_saldo", "mesa", { ids: { itemId: 1 } }),
      {
        step: "justificativa",
        data: { novoSaldo: 60, justificativa: "Recontagem documental após conferência do processo." },
      }
    );
    const telemetry: CustomEvent[] = [];
    const onTelemetry = (event: Event) => telemetry.push(event as CustomEvent);
    window.addEventListener("matrixia:journey-error", onTelemetry);
    const rendered = renderConsole(journey);
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "Revisar e confirmar");
    await settle();
    clickByText(container, "Confirmar");
    await settle(20);

    expect(container.textContent).toContain("Atualize a Mesa");
    expect(container.textContent).toContain("Não repita");
    expect(service.ajustarSaldo).toHaveBeenCalledTimes(1);
    expect(telemetry).toHaveLength(1);
    expect(telemetry[0].detail).toEqual({
      journeyType: "ajuste_saldo",
      step: "confirmacao",
      code: "40001",
      hasPedido: false,
      hasItem: true,
    });
    expect(JSON.stringify(telemetry[0].detail)).not.toContain("concurrent update");
    window.removeEventListener("matrixia:journey-error", onTelemetry);
  });

  it("explica o bloqueio de saldo e impede aprovar o pedido", async () => {
    const journey = updateProcurementJourney(
      createProcurementJourney("aprovacao", "mesa", { ids: { pedidoId: 1 } }),
      { step: "conferencia" }
    );
    const rendered = renderConsole(journey);
    root = rendered.root;
    container = rendered.container;

    expect(container.textContent).toContain("Saldo insuficiente");
    expect(container.textContent).toContain("solicitado 40 · disponível 30");

    clickByText(container, "Ir para a decisão");
    await settle();

    const approve = buttonByText(container, "Aprovar");
    expect(approve.disabled).toBe(true);
    expect(container.textContent).toContain("Há bloqueio no snapshot");
  });

  it("devolve o pedido com justificativa e quantidades sugeridas", async () => {
    const journey = updateProcurementJourney(
      createProcurementJourney("aprovacao", "mesa", { ids: { pedidoId: 1 } }),
      { step: "decisao" }
    );
    const rendered = renderConsole(journey);
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "Devolver para ajuste");
    await settle();

    expect(container.textContent).toContain("O que deve ser corrigido?");
    const textarea = container.querySelector<HTMLTextAreaElement>("textarea")!;
    typeInto(textarea, "Reduza a quantidade do item 1 para o saldo disponível.");
    await settle();

    clickByText(container, "Continuar");
    await settle();
    expect(container.textContent).toContain("Confirmar decisão");
    clickByText(container, "Confirmar");
    await settle(20);

    expect(service.decidirPedido).toHaveBeenCalledTimes(1);
    const [pedidoId, decisao, input] = vi.mocked(service.decidirPedido).mock.calls[0];
    expect(pedidoId).toBe(1);
    expect(decisao).toBe("devolver");
    expect(input.justificativa).toContain("Reduza a quantidade");
    expect(input.itens?.[0]).toEqual({ item_pedido_id: 11, quantidade_sugerida: 30 });
    expect(container.textContent).toContain("devolvido para ajuste");
  });

  it("revisa e confirma o envio do rascunho para aprovação", async () => {
    const draft = orderData("RASCUNHO", 10);
    const journey = createProcurementJourney("enviar_pedido", "mesa", {
      ids: { pedidoId: 1 },
    });
    const rendered = renderConsole(journey, undefined, draft);
    root = rendered.root;
    container = rendered.container;

    expect(container.textContent).toContain("Conferência de PED-0001");
    expect(container.textContent).toContain("saldo disponível 30");
    clickByText(container, "Revisar envio");
    await settle();
    expect(container.textContent).toContain("Confirmar envio para aprovação");
    clickByText(container, "Confirmar");
    await settle(20);

    expect(service.enviarAprovacao).toHaveBeenCalledWith(1);
    expect(container.textContent).toContain("enviado para aprovação");
    expect(container.textContent).toContain("Identificador retornado");
    expect(container.textContent).toContain("Não fornecido pela RPC");
  });

  it("exibe a trilha de auditoria canônica carregada para o pedido", async () => {
    const draft = orderData("RASCUNHO", 10);
    const workspaceData: AtasWorkspaceData = {
      ...draft,
      eventos: [
        {
          id: 101,
          pedido_id: 1,
          evento: "PEDIDO_ENVIADO_APROVACAO",
          status_anterior: "RASCUNHO",
          status_novo: "AGUARDANDO_APROVACAO",
          justificativa: null,
          ocorrido_em: "2026-12-11T12:00:00Z",
          metadados: null,
        },
      ],
    };
    const journey = createProcurementJourney("enviar_pedido", "mesa", {
      ids: { pedidoId: 1 },
    });
    const rendered = renderConsole(journey, undefined, workspaceData);
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "Revisar envio");
    await settle();
    clickByText(container, "Confirmar");
    await settle(20);

    expect(container.textContent).toContain("Trilha de auditoria");
    expect(container.textContent).toContain("PEDIDO_ENVIADO_APROVACAO");
    expect(container.textContent).toContain("ID do evento: 101");
    expect(container.textContent).toContain("RASCUNHO → AGUARDANDO_APROVACAO");
  });

  it("bloqueia o envio quando o rascunho excede o saldo e não chama a RPC", () => {
    const draft = orderData("RASCUNHO", 40);
    const journey = createProcurementJourney("enviar_pedido", "mesa", {
      ids: { pedidoId: 1 },
    });
    const rendered = renderConsole(journey, undefined, draft);
    root = rendered.root;
    container = rendered.container;

    expect(container.textContent).toContain("O rascunho ainda não pode ser enviado");
    expect(buttonByText(container, "Revisar envio").disabled).toBe(true);
    expect(service.enviarAprovacao).not.toHaveBeenCalled();
  });

  it("mostra o diff e confirma o ajuste de itens do rascunho", async () => {
    const draft = orderData("RASCUNHO", 10);
    const journey = createProcurementJourney("ajustar_itens", "mesa", {
      ids: { pedidoId: 1 },
    });
    const rendered = renderConsole(journey, undefined, draft);
    root = rendered.root;
    container = rendered.container;

    const quantity = container.querySelector<HTMLInputElement>('input[type="number"]');
    expect(quantity).not.toBeNull();
    typeInto(quantity!, "20");
    await settle();
    clickByText(container, "Conferir diferenças");
    await settle();
    expect(container.textContent).toContain("10 → 20");
    clickByText(container, "Revisar confirmação");
    await settle();
    expect(container.textContent).toContain("Confirmar ajuste dos itens");
    clickByText(container, "Confirmar");
    await settle(20);

    expect(service.ajustarItensPedido).toHaveBeenCalledWith(
      1,
      true,
      [{ itemPedidoId: 11, itemAtaId: 1, quantidade: 20 }],
      null,
      expect.any(String)
    );
    expect(container.textContent).toContain("Quantidades de 1 item(ns) atualizadas");
  });

  it("exige justificativa e confirma o ajuste de itens fora de rascunho", async () => {
    const active = orderData("ENVIADO_PARA_ANALISE", 10);
    const journey = createProcurementJourney("ajustar_itens", "mesa", {
      ids: { pedidoId: 1 },
    });
    const rendered = renderConsole(journey, undefined, active);
    root = rendered.root;
    container = rendered.container;

    const quantity = container.querySelector<HTMLInputElement>('input[type="number"]');
    typeInto(quantity!, "20");
    await settle();
    clickByText(container, "Conferir diferenças");
    await settle();

    const confirmAdjustment = buttonByText(container, "Revisar confirmação");
    expect(confirmAdjustment.disabled).toBe(true);
    typeInto(
      container.querySelector<HTMLTextAreaElement>("textarea")!,
      "Correção solicitada pela unidade após revisão do pedido."
    );
    await settle();
    clickByText(container, "Revisar confirmação");
    await settle();
    expect(container.textContent).toContain("10 → 20");
    expect(container.textContent).toContain("Confirmar ajuste dos itens");
    clickByText(container, "Confirmar");
    await settle(20);

    expect(service.ajustarItensPedido).toHaveBeenCalledWith(
      1,
      false,
      [{ itemPedidoId: 11, itemAtaId: 1, quantidade: 20 }],
      "Correção solicitada pela unidade após revisão do pedido.",
      expect.any(String)
    );
  });

  it("orienta a atualizar o pedido quando a conexão cai e não repete a RPC", async () => {
    vi.mocked(service.enviarAprovacao).mockRejectedValueOnce(
      new Error("Failed to fetch")
    );
    const draft = orderData("RASCUNHO", 10);
    const journey = createProcurementJourney("enviar_pedido", "mesa", {
      ids: { pedidoId: 1 },
    });
    const rendered = renderConsole(journey, undefined, draft);
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "Revisar envio");
    await settle();
    clickByText(container, "Confirmar");
    await settle(20);

    expect(service.enviarAprovacao).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("Não foi possível confirmar o resultado");
    expect(container.textContent).toContain("A operação pode ter sido gravada");
    expect(container.textContent).toContain("Atualize o pedido e confira a situação");
  });

  it("exige justificativa mínima antes de contestar uma devolução", async () => {
    const returned = orderData("DEVOLVIDO", 10);
    const journey = createProcurementJourney("responder_devolucao", "mesa", {
      ids: { pedidoId: 1 },
    });
    const rendered = renderConsole(journey, undefined, returned);
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "Contestar a devolução");
    await settle();
    const textarea = container.querySelector<HTMLTextAreaElement>("textarea")!;
    typeInto(textarea, "Curto");
    await settle();
    expect(buttonByText(container, "Revisar contestação").disabled).toBe(true);

    typeInto(textarea, "A justificativa explica a contestação do pedido.");
    await settle();
    clickByText(container, "Revisar contestação");
    await settle();
    expect(container.textContent).toContain("Confirmar contestação da devolução");
    clickByText(container, "Confirmar");
    await settle(20);

    expect(service.responderDevolucao).toHaveBeenCalledWith(
      1,
      false,
      "A justificativa explica a contestação do pedido.",
      expect.any(String)
    );
    expect(container.textContent).toContain("devolução contestada em PED-0001");
  });

  it("aceita a devolução sem solicitar justificativa", async () => {
    const returned = orderData("DEVOLVIDO", 10);
    const journey = createProcurementJourney("responder_devolucao", "mesa", {
      ids: { pedidoId: 1 },
    });
    const rendered = renderConsole(journey, undefined, returned);
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "Aceitar a devolução");
    await settle();
    expect(container.textContent).toContain("Confirmar aceite da devolução");
    clickByText(container, "Confirmar");
    await settle(20);

    expect(service.responderDevolucao).toHaveBeenCalledWith(
      1,
      true,
      null,
      expect.any(String)
    );
    expect(container.textContent).toContain("devolução aceita");
  });

  it("confere entrega parcial por item, calcula o saldo e envia a observação", async () => {
    const approved: AtasWorkspaceData = {
      ...data,
      pedidos: [{ ...data.pedidos[0], status: "APROVADO", status_aprovacao: "APROVADO", estado_fluxo: "APROVADO" }],
    };
    const journey = createProcurementJourney("entrega", "mesa-almoxarifado", { ids: { pedidoId: 1 } });
    const rendered = renderConsole(journey, undefined, approved);
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "PED-0001");
    await settle();
    expect(container.textContent).toContain("Entrega completa");
    expect(container.textContent).toContain("saldo pendente 40");
    clickByText(container, "Entrega parcial");
    await settle();

    const quantity = container.querySelector<HTMLInputElement>('input[type="number"]');
    typeInto(quantity!, "8");
    typeInto(container.querySelector<HTMLTextAreaElement>("textarea")!, "Fornecedor entregará o restante amanhã.");
    await settle();
    expect(container.textContent).toContain("Saldo após esta entrada: 32");
    clickByText(container, "Continuar");
    await settle();
    clickByText(container, "Sem divergência");
    await settle();
    clickByText(container, "Revisar entrega");
    await settle();
    expect(container.textContent).toContain("Confirmar entrega");
    clickByText(container, "Confirmar");
    await settle(20);

    expect(service.registrarEntrega).toHaveBeenCalledWith(expect.objectContaining({
      pedidoId: 1,
      requestId: expect.any(String),
      tipo: "PARCIAL",
      itens: [{ item_pedido_id: 11, quantidade: 8, observacao: "Fornecedor entregará o restante amanhã." }],
    }));
  });

  it("conduz recebimento com detalhe server-side sem receber workspace de compatibilidade", async () => {
    const approved: AtasWorkspaceData = {
      ...data,
      pedidos: [{ ...data.pedidos[0], status: "APROVADO", status_aprovacao: "APROVADO", estado_fluxo: "APROVADO" }],
    };
    const detail: OrderDetail = {
      pedido: approved.pedidos[0],
      ata: approved.atas[0],
      fornecedor: approved.fornecedores[0],
      orgao: approved.orgaos[0],
      unidade: approved.unidades[0],
      itensAta: approved.itens,
      itens: approved.itensPedidos,
      reservas: [],
      entregas: [],
      ocorrencias: [],
      consumos: [],
    };
    const loadDetail = vi.spyOn(procurementScale, "loadOrderDetail").mockResolvedValue(detail);
    const journey = createProcurementJourney("entrega", "mesa-almoxarifado", { ids: { pedidoId: 1 } });
    const rendered = renderConsole(journey, undefined, data, true);
    root = rendered.root;
    container = rendered.container;
    await settle();

    expect(loadDetail).toHaveBeenCalledWith(1);
    expect(container.textContent).toContain("PED-0001");
    clickByText(container, "PED-0001");
    await settle();
    expect(container.textContent).toContain("Papel A4 75g");
    expect(container.textContent).toContain("saldo pendente 40");
  });

  it("aceita itens completos e parciais na mesma entrega", async () => {
    const mixed: AtasWorkspaceData = {
      ...data,
      pedidos: [{ ...data.pedidos[0], status: "APROVADO", status_aprovacao: "APROVADO", estado_fluxo: "APROVADO" }],
      itens: [
        ...data.itens,
        { ...data.itens[0], id: 2, item_numero: "2", descricao: "Caneta azul", unidade_medida: "caixa", quantidade_contratada: 50, saldo_quantidade: 20, saldo_valor: 200, valor_total: 500 },
      ],
      itensPedidos: [
        ...data.itensPedidos,
        { ...data.itensPedidos[0], id: 12, item_ata_id: 2, quantidade_solicitada: 20, valor_total: 200 },
      ],
    };
    const journey = createProcurementJourney("entrega", "mesa-almoxarifado", { ids: { pedidoId: 1 } });
    const rendered = renderConsole(journey, undefined, mixed);
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "PED-0001");
    await settle();
    const partialOptions = [...container.querySelectorAll<HTMLButtonElement>(".receiving-conference-option")]
      .filter(button => button.textContent?.includes("Entrega parcial"));
    expect(partialOptions).toHaveLength(2);
    act(() => partialOptions[1].click());
    await settle();
    const quantities = container.querySelectorAll<HTMLInputElement>('input[type="number"]');
    typeInto(quantities[0], "5");
    typeInto(container.querySelector<HTMLTextAreaElement>("textarea")!, "Parte do lote chegará amanhã.");
    await settle();
    clickByText(container, "Continuar");
    await settle();
    clickByText(container, "Sem divergência");
    await settle();
    clickByText(container, "Revisar entrega");
    await settle();
    clickByText(container, "Confirmar");
    await settle(20);

    expect(service.registrarEntrega).toHaveBeenCalledWith(expect.objectContaining({
      tipo: "PARCIAL",
      itens: [
        { item_pedido_id: 11, quantidade: 40, observacao: "" },
        { item_pedido_id: 12, quantidade: 5, observacao: "Parte do lote chegará amanhã." },
      ],
    }));
  });

  it("mantém entrega completa como padrão e envia tipo FINAL quando todo o saldo é conferido", async () => {
    const approved: AtasWorkspaceData = {
      ...data,
      pedidos: [{ ...data.pedidos[0], status: "APROVADO", status_aprovacao: "APROVADO", estado_fluxo: "APROVADO" }],
    };
    const journey = createProcurementJourney("entrega", "mesa-almoxarifado", { ids: { pedidoId: 1 } });
    const rendered = renderConsole(journey, undefined, approved);
    root = rendered.root;
    container = rendered.container;
    clickByText(container, "PED-0001");
    await settle();
    expect(buttonByText(container, "Entrega completa").className).toContain("is-active");
    clickByText(container, "Continuar");
    await settle();
    clickByText(container, "Sem divergência");
    await settle();
    clickByText(container, "Revisar entrega");
    await settle();
    clickByText(container, "Confirmar");
    await settle(20);
    expect(service.registrarEntrega).toHaveBeenCalledWith(expect.objectContaining({ tipo: "FINAL" }));
  });

  it("preserva o request_id ao repetir uma lista após falha de transporte", async () => {
    vi.mocked(service.criarListaCompra)
      .mockRejectedValueOnce(new Error("Failed to fetch"))
      .mockResolvedValueOnce({
        lista_id: "lista-1",
        pedidos: [{
          id: 9,
          numero_pedido: "LISTA-01-01",
          ata_id: 10,
          itensPedidoSnapshot: [{
            itemAtaId: 1,
            ataId: 10,
            quantidade: 2,
            descricao: "Papel A4 75g",
            itemNumero: "1",
            unidade: "caixa",
            valorUnitario: 10,
            fornecedor: "Papelaria Central",
            numeroAta: "045/2026",
          }],
        }],
      });
    const journey = updateProcurementJourney(
      createProcurementJourney("pedido", "mesa", {
        ids: { orgaoId: 1, unidadeId: "u1" },
        data: {
          pedidoItens: [{ itemAtaId: 1, quantidade: 2 }],
          numeroPedido: "LISTA-01",
        },
      }),
      { step: "confirmacao", status: "awaiting_confirmation" }
    );
    const rendered = renderConsole(journey);
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "Confirmar");
    await settle(20);
    expect(container.textContent).toContain("Não foi possível confirmar o resultado");
    clickByText(container, "Confirmar");
    await settle(20);

    expect(service.criarListaCompra).toHaveBeenCalledTimes(2);
    const requestIds = vi.mocked(service.criarListaCompra).mock.calls.map(
      ([input]) => input.requestId
    );
    expect(requestIds[0]).toBeTruthy();
    expect(requestIds[1]).toBe(requestIds[0]);
    expect(container.textContent).toContain("Lista LISTA-01 criada");
  });

  it("traduz erro da RPC sem perder o contexto da jornada", async () => {
    vi.mocked(service.ajustarSaldo).mockRejectedValueOnce(
      new Error("Saldo novo não pode ser menor que reservas ativas mais consumo conciliado")
    );
    const journey = updateProcurementJourney(
      createProcurementJourney("ajuste_saldo", "mesa", { ids: { itemId: 1 } }),
      {
        step: "confirmacao",
        status: "awaiting_confirmation",
        data: {
          novoSaldo: 20,
          justificativa: "Recontagem documental após conferência do processo.",
        },
      }
    );
    const rendered = renderConsole(journey);
    root = rendered.root;
    container = rendered.container;

    clickByText(container, "Confirmar");
    await settle(20);

    expect(container.textContent).toContain(
      "O novo saldo ficaria abaixo do que já está comprometido"
    );
    expect(container.textContent).toContain("Ajuste para o menor saldo permitido");
    expect(container.textContent).toContain("Confirmar ajuste de saldo");
  });
});
