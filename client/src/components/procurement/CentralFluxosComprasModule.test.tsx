// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AtasWorkspaceData } from "@/lib/atas";

// A tela de pedidos passou a paginar no servidor. Sem esta fixture, o
// teste anterior acessava o cliente Supabase padrão fora do laboratório.
const {rpcFixture}=vi.hoisted(()=>({rpcFixture:vi.fn()}));
vi.mock("@/lib/supabase",()=>({supabase:{rpc:rpcFixture},isSupabaseConfigured:true}));
const workspace: AtasWorkspaceData = {
  atas: [],
  fornecedores: [],
  orgaos: [],
  itens: [],
  pedidos: [],
  itensPedidos: [],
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

vi.mock("@/lib/atas", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atas")>("@/lib/atas");
  return { ...actual, loadAtasWorkspace: vi.fn(async () => workspace) };
});

import { CentralFluxosComprasModule } from "./CentralFluxosComprasModule";
import { procurementNav } from "./central/CentralSidebar";

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const user = {
  id: "u1",
  email: "ana@semed.pitangueiras.pr.gov.br",
  user_metadata: { full_name: "Ana Souza" },
} as unknown as React.ComponentProps<typeof CentralFluxosComprasModule>["user"];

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

describe("entrada da Central de Compras", () => {
  let root: Root | null = null;
  let container: HTMLElement | null = null;

  beforeEach(() => {
    rpcFixture.mockReset();
    rpcFixture.mockImplementation(async (name:string,args:Record<string,unknown>={})=>{
      if(name==="compras_onda3_pagina"){
        const rows=args.p_recurso==="pedidos"?workspace.pedidos:args.p_recurso==="entregas"?workspace.entregas:[];
        return {data:{rows,total:rows.length,page:1,page_size:Number(args.p_page_size||25),page_count:1,has_next:false,has_previous:false},error:null};
      }
      if(name==="compras_mesa_resumo")return {data:null,error:null};
      return {data:null,error:{code:"FIXTURE_DENIED"}};
    });
    window.sessionStorage.clear();
    document.body.innerHTML = "";
  });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container = null;
    workspace.pedidos = [];
  });

  function render(
    props: Partial<React.ComponentProps<typeof CentralFluxosComprasModule>> = {}
  ) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <CentralFluxosComprasModule
          user={user}
          onBack={vi.fn()}
          onLogout={vi.fn()}
          {...props}
        />
      );
    });
    return container;
  }

  it("abre na Mesa de trabalho, não na Visão geral", async () => {
    const rendered = render();
    await settle(30);

    expect(rendered.textContent).toContain("Escolha a tarefa que você quer concluir");
    expect(rendered.textContent).toContain("Saldos críticos");
    expect(rendered.textContent).not.toContain("Fluxos de compras e execução");
    expect(procurementNav[0]).toMatchObject({ id: "balcao", label: "Mesa de trabalho" });
  });

  it("trata uma entrada antiga em 'inicio' como Mesa de trabalho", async () => {
    const rendered = render({ initialScreen: "inicio" });
    await settle(30);

    expect(rendered.textContent).toContain("Escolha a tarefa que você quer concluir");
    expect(rendered.textContent).not.toContain("Fluxos de compras e execução");
  });

  it("mantém a Visão geral acessível pela navegação de retaguarda", async () => {
    const rendered = render();
    await settle(30);

    act(() => {
      buttonByText(rendered, "Visão geral").click();
    });
    await settle();

    expect(rendered.textContent).toContain("Fluxos de compras e execução");
    expect(rendered.textContent).not.toContain(
      "Escolha a tarefa que você quer concluir"
    );
  });

  it("leva o botão da tabela de pedidos ao monitor somente para consulta", async () => {
    workspace.pedidos = [{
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
      valor_total: 300,
      data_solicitacao: "2026-12-01",
      data_prevista_entrega: "2026-12-10",
      orgao_solicitante_id: 1,
      unidade_organizacional_id: null,
      unidade_id: null,
      created_at: "2026-12-01T10:00:00Z",
    }];
    const rendered = render();
    await settle(30);

    act(() => {
      rendered.querySelector<HTMLButtonElement>('button[aria-label="Todos os pedidos"]')?.click();
    });
    await settle();
    expect(rendered.textContent).toContain("PED-0001");
    expect(rpcFixture).toHaveBeenCalledWith("compras_onda3_pagina",expect.objectContaining({p_recurso:"pedidos"}));

    act(() => buttonByText(rendered, "Acompanhar recebimento").click());
    await settle();

    expect(rendered.textContent).toContain("Registros de recebimento");
    expect(rendered.textContent).toContain("Esta tela não registra entrada nem altera estoque");
    expect(rendered.textContent).not.toContain("Registrar entrega");
  });
});
