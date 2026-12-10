// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProcurementJourneyConsole } from "./ProcurementJourneyConsole";
import type { AtasWorkspaceData } from "@/lib/atas";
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
  enviarAprovacao: vi.fn(async () => ({ ok: true })),
  decidirPedido: vi.fn(async () => ({ ok: true })),
  registrarEntrega: vi.fn(async () => ({ entrega_id: "e1" })),
  conciliarConsumo: vi.fn(async () => ({ consumos: 1 })),
  encerrarPedido: vi.fn(async () => ({ ok: true })),
  solicitarEstorno: vi.fn(async () => ({ ok: true })),
  decidirEstorno: vi.fn(async () => ({ ok: true })),
  registrarOcorrencia: vi.fn(async () => ({ id: 7 })),
  resolverOcorrencia: vi.fn(async () => ({ ok: true })),
  cancelarPedido: vi.fn(async () => ({ ok: true })),
  criarPedido: vi.fn(async () => ({ pedidos: [{ id: 9 }] })),
};

function Harness({
  initial,
  onChange,
}: {
  initial: ProcurementJourneyContext;
  onChange?: (journey: ProcurementJourneyContext) => void;
}) {
  const [journey, setJourney] = React.useState(initial);
  return (
    <ProcurementJourneyConsole
      data={data}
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
  onChange?: (journey: ProcurementJourneyContext) => void
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<Harness initial={initial} onChange={onChange} />);
  });
  return { container, root };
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
    const rendered = renderConsole(journey);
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
      "Recontagem documental após conferência do processo."
    );
    expect(container.textContent).toContain("ajustado para 60");
    expect(container.textContent).toContain("Protocolo");
    expect(container.textContent).toContain("A gravação foi feita pela RPC transacional");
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
