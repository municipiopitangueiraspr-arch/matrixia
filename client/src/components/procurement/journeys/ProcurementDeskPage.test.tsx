// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProcurementDeskPage } from "./ProcurementDeskPage";
import type { AtasWorkspaceData } from "@/lib/atas";
import {
  createProcurementJourney,
  clearProcurementJourney,
  loadProcurementJourney,
  saveProcurementJourney,
} from "@/lib/procurementJourney";
import type { ProcurementService } from "@/lib/procurementService";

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
      saldo_quantidade: 10,
      saldo_valor: 100,
      situacao: "ATIVO",
    },
  ],
  pedidos: [
    {
      id: 1,
      numero_pedido: "PED-0001",
      ata_id: 10,
      fornecedor_id: 1,
      status: "APROVADO",
      status_aprovacao: "APROVADO",
      estado_fluxo: "APROVADO",
      prioridade: null,
      responsavel_id: null,
      correlacao_id: null,
      versao: 1,
      valor_total: 100,
      data_solicitacao: "2026-12-01",
      data_prevista_entrega: "2026-12-01",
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
      quantidade_solicitada: 10,
      valor_total: 100,
      valor_unitario: 10,
    },
  ],
  atasOrgaos: [],
  historico: [],
  unidades: [],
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

function approvalService(allow: boolean): ProcurementService {
  return {
    pedidosAprovaveis: vi.fn(async ids => allow ? ids : []),
  } as unknown as ProcurementService;
}

function renderDesk(
  props: Partial<React.ComponentProps<typeof ProcurementDeskPage>> = {}
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const onNavigate = vi.fn();
  const onRefresh = vi.fn();
  const onFeedback = vi.fn();
  act(() => {
    root.render(
      <ProcurementDeskPage
        data={data}
        busy={false}
        onRefresh={onRefresh}
        onFeedback={onFeedback}
        operatorName="Ana Souza"
        onNavigate={onNavigate}
        {...props}
      />
    );
  });
  return { container, root, onNavigate, onRefresh, onFeedback };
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

describe("mesa de trabalho da Central de Compras", () => {
  let root: Root | null = null;

  beforeEach(() => {
    window.sessionStorage.clear();
    document.body.innerHTML = "";
  });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
  });

  it("abre com a situação do dia e todos os grupos de jornada", () => {
    const rendered = renderDesk();
    root = rendered.root;

    expect(rendered.container.textContent).toContain("Mesa de trabalho");
    expect(rendered.container.textContent).toContain(
      "Escolha a tarefa que você quer concluir"
    );
    for (const group of [
      "Saldos e execução contratual",
      "Pedidos",
      "Entregas e execução",
      "Exceções",
    ]) {
      expect(rendered.container.textContent).toContain(group);
    }
    for (const card of [
      "Consultar saldo",
      "Ajustar saldo",
      "Reconciliar saldos",
      "Abrir pedido",
      "Enviar para aprovação",
      "Ajustar itens do pedido",
      "Responder devolução",
      "Decidir pedido",
      "Acompanhar recebimentos",
      "Conciliar consumo",
      "Encerrar pedido",
      "Resolver pendência",
      "Tratar estorno",
    ]) {
      expect(rendered.container.textContent).toContain(card);
    }
    expect(rendered.container.textContent).toContain("Saldos críticos");
    expect(rendered.container.textContent).toContain("Retaguarda administrativa");
    expect(rendered.container.textContent).not.toContain(
      "Você tem uma jornada em andamento"
    );
  });

  it("inicia a jornada de ajuste já dentro do console", async () => {
    const rendered = renderDesk();
    root = rendered.root;

    act(() => {
      buttonByText(rendered.container, "Ajustar saldo").click();
    });
    await settle();

    expect(rendered.container.textContent).toContain("Qual item terá o saldo ajustado?");
    expect(loadProcurementJourney()?.type).toBe("ajuste_saldo");
  });

  it("permite iniciar solicitação sem exigir o papel de aprovador", async () => {
    const rendered = renderDesk();
    root = rendered.root;

    act(() => buttonByText(rendered.container, "Abrir pedido").click());
    await settle();

    expect(loadProcurementJourney()?.type).toBe("pedido");
  });

  it("inicia a jornada de envio para aprovação pelo atalho da Mesa", async () => {
    const rendered = renderDesk();
    root = rendered.root;

    act(() => {
      buttonByText(rendered.container, "Enviar para aprovação").click();
    });
    await settle();

    expect(rendered.container.textContent).toContain("Qual rascunho será encaminhado");
    expect(loadProcurementJourney()?.type).toBe("enviar_pedido");
  });

  it("abre o acompanhamento de recebimentos sem iniciar uma jornada de baixa", async () => {
    const rendered = renderDesk();
    root = rendered.root;

    expect(rendered.container.textContent).toContain("Recebimentos atrasados");
    act(() => {
      buttonByText(rendered.container, "PED-0001").click();
    });
    await settle();

    expect(rendered.onNavigate).toHaveBeenCalledWith("recebimentos");
    expect(loadProcurementJourney()).toBeNull();
  });

  it("redireciona um link legado de entrega ao monitor sem abrir a jornada de registro", async () => {
    const rendered = renderDesk({
      initialRequest: { type: "entrega", ids: { pedidoId: 1 } },
    });
    root = rendered.root;
    await settle();

    expect(rendered.onNavigate).toHaveBeenCalledWith("recebimentos");
    expect(loadProcurementJourney()).toBeNull();
    expect(rendered.container.textContent).not.toContain("Confirmar entrega");
  });

  it("explica e permite descartar jornada antiga de recebimento sem retomá-la", async () => {
    saveProcurementJourney(createProcurementJourney("entrega", "mesa-de-trabalho", {
      ids: { pedidoId: 1 },
    }));
    const rendered = renderDesk();
    root = rendered.root;
    await settle();

    expect(rendered.container.textContent).toContain("Jornada antiga de recebimento");
    expect(rendered.container.textContent).toContain(
      "Esta jornada antiga não pode ser retomada na Central"
    );
    expect(buttonByText(rendered.container, "Retomar").disabled).toBe(true);

    act(() => buttonByText(rendered.container, "Descartar").click());
    await settle();
    expect(loadProcurementJourney()).toBeNull();
  });

  it("abre a busca por Ctrl+K, foca o campo e devolve o foco ao fechar", async () => {
    const rendered = renderDesk();
    root = rendered.root;
    const trigger = buttonByText(rendered.container, "Buscar");

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
    });
    await settle();

    const searchInput = rendered.container.querySelector<HTMLInputElement>(
      '[aria-label="Buscar pedido, Ata ou item"]'
    );
    expect(rendered.container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.activeElement).toBe(searchInput);

    act(() => {
      searchInput?.dispatchEvent(new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true,
      }));
    });
    expect(document.activeElement).toBe(
      rendered.container.querySelector('[aria-label="Fechar busca"]')
    );

    act(() => {
      rendered.container.querySelector('[aria-label="Fechar busca"]')?.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Tab",
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    expect(document.activeElement).toBe(searchInput);

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await settle();

    expect(rendered.container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("oferece retomar a jornada salva na sessão e descarta quando pedido", async () => {
    const pendingData = {
      ...data,
      pedidos: [{ ...data.pedidos[0], estado_fluxo: "EM_ANALISE", status: "EM_ANALISE", status_aprovacao: "AGUARDANDO_APROVACAO" }],
    };
    saveProcurementJourney(
      createProcurementJourney("aprovacao", "mesa-de-trabalho", {
        ids: { pedidoId: 1 },
      })
    );
    const rendered = renderDesk({ data: pendingData, service: approvalService(true) });
    root = rendered.root;
    await settle();

    expect(rendered.container.textContent).toContain(
      "Você tem uma jornada em andamento"
    );
    expect(rendered.container.textContent).toContain("Decisão de pedido");

    act(() => {
      buttonByText(rendered.container, "Retomar").click();
    });
    await settle();

    expect(rendered.container.textContent).toContain("Conferência de PED-0001");
  });

  it("abre link direto de aprovação somente quando o servidor autoriza", async () => {
    const pendingData = {
      ...data,
      pedidos: [{ ...data.pedidos[0], estado_fluxo: "EM_ANALISE", status: "EM_ANALISE", status_aprovacao: "AGUARDANDO_APROVACAO" }],
    };
    const rendered = renderDesk({
      data: pendingData,
      service: approvalService(true),
      initialRequest: { type: "aprovacao", ids: { pedidoId: 1 } },
    });
    root = rendered.root;
    await settle();

    expect(loadProcurementJourney()?.ids.pedidoId).toBe(1);
    expect(rendered.container.textContent).toContain("Conferência de PED-0001");
  });

  it("explica a restrição e não abre link direto de aprovação sem autorização", async () => {
    const pendingData = {
      ...data,
      pedidos: [{ ...data.pedidos[0], estado_fluxo: "EM_ANALISE", status: "EM_ANALISE", status_aprovacao: "AGUARDANDO_APROVACAO" }],
    };
    const rendered = renderDesk({
      data: pendingData,
      service: approvalService(false),
      initialRequest: { type: "aprovacao", ids: { pedidoId: 1 } },
    });
    root = rendered.root;
    await settle();

    expect(loadProcurementJourney()).toBeNull();
    expect(rendered.container.textContent).toContain("Secretaria responsável pelo departamento");
  });

  it("descarta a jornada salva sem abrir o console", async () => {
    saveProcurementJourney(
      createProcurementJourney("pedido", "mesa-de-trabalho", {})
    );
    const rendered = renderDesk();
    root = rendered.root;

    act(() => {
      buttonByText(rendered.container, "Descartar").click();
    });
    await settle();

    expect(window.sessionStorage.getItem("matrixia:compras:jornada-ativa")).toBeNull();
    expect(rendered.container.textContent).not.toContain(
      "Você tem uma jornada em andamento"
    );
    expect(rendered.container.textContent).toContain("Mesa de trabalho");
    clearProcurementJourney();
  });

  it("reabre recibo e PDFs de lista persistida preservando a jornada em andamento", async () => {
    saveProcurementJourney(createProcurementJourney("pedido", "mesa-de-trabalho", {}));
    const rendered = renderDesk({
      data: {
        ...data,
        listasCompra: [{
          id: "list-1",
          numero_lista: "LC-2026-01",
          request_id: "request-1",
          orgao_solicitante_id: 1,
          unidade_id: "unit-1",
          unidade_organizacional_id: "unit-1",
          local_entrega: null,
          data_prevista_entrega: null,
          created_at: "2026-12-10T12:00:00Z",
          resultado: {
            orgaoNome: "Secretaria de Educação",
            unidadeNome: "Almoxarifado Central",
            pedidos: [{
              id: 21,
              ata_id: 11,
              numero_pedido: "LC-2026-01-01",
              itensPedidoSnapshot: [{
                itemAtaId: 31,
                ataId: 11,
                quantidade: 2,
                descricao: "Papel A4",
                itemNumero: "1",
                unidade: "caixa",
                valorUnitario: 20,
                fornecedor: "Papelaria Central",
                numeroAta: "045/2026",
              }],
            }],
          },
        }],
      },
    });
    root = rendered.root;
    await settle();

    act(() => buttonByText(rendered.container, "Lista LC-2026-01").click());
    await settle();
    expect(rendered.container.textContent).toContain("já gravada com 1 pedido(s)-filho");
    expect(rendered.container.textContent).toContain("Baixar PDFs separados por Ata");
    expect(rendered.container.textContent).toContain("Baixar PDF unificado");

    act(() => buttonByText(rendered.container, "Voltar à mesa de trabalho").click());
    await settle();
    expect(loadProcurementJourney()?.type).toBe("pedido");
    expect(rendered.container.textContent).toContain("Listas recentes");
  });

  it("mantém a retaguarda acessível a partir da mesa", () => {
    const rendered = renderDesk();
    root = rendered.root;

    act(() => {
      buttonByText(rendered.container, "Saldos e consumo").click();
    });
    expect(rendered.onNavigate).toHaveBeenCalledWith("saldos");

    act(() => {
      buttonByText(rendered.container, "Atualizar situação").click();
    });
    expect(rendered.onRefresh).toHaveBeenCalled();
  });
});
