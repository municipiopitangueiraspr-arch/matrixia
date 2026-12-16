import { describe, expect, it, vi } from "vitest";
import {
  compareTaskGrantIds,
  createTaskGrantService,
  initialTaskGrantSelection,
  normalizeAssignmentTaskGrants,
  normalizeTaskGrantCatalog,
  TASK_CATALOG_RPC,
  TASK_GRANTS_RPC,
  taskGrantGroup,
  taskGrantStatus,
  validateTaskGrantSelection,
  type TaskGrantDataClient,
} from "./governanceTaskGrants";

const catalogRows = [
  { id: "compras.alertas.consultar", module_id: "compras", label: "Consultar fila", description: "Ver alertas", operation: "consulta", risk: "consulta", is_active: true, sort_order: 10 },
  { id: "compras.alertas.resolver", module_id: "compras", label: "Resolver alerta", description: "Resolver", operation: "gravacao", risk: "sensivel", is_active: true, sort_order: 20 },
  { id: "compras.pedidos.aprovar", module_id: "compras", label: "Aprovar pedido", description: "Aprovar", operation: "gravacao", risk: "sensivel", is_active: true, sort_order: 30 },
  { id: "biblioteca.consultar", module_id: "biblioteca", label: "Consultar livros", is_active: true, sort_order: 1 },
  { id: "compras.legado.inativo", module_id: "compras", label: "Tarefa inativa", is_active: false, sort_order: 40 },
];

const grantRows = [
  { task_id: "compras.alertas.consultar", active: true, valid_from: "2026-12-01", valid_until: null },
  { task_id: "compras.alertas.resolver", active: false, valid_from: "2026-12-01", valid_until: null },
  { task_id: "compras.legado.inativo", active: true, valid_from: "2026-12-01", valid_until: null },
  { task_id: "biblioteca.consultar", active: true, valid_from: null, valid_until: null },
];

describe("grants granulares de tarefas da Governança", () => {
  it("mantém apenas linhas do módulo Compras e preserva o estado ativo do catálogo", () => {
    const tasks = normalizeTaskGrantCatalog(catalogRows);

    expect(tasks.map((task) => task.id)).toEqual([
      "compras.alertas.consultar",
      "compras.alertas.resolver",
      "compras.pedidos.aprovar",
      "compras.legado.inativo",
    ]);
    expect(tasks.find((task) => task.id === "compras.legado.inativo")?.is_active).toBe(false);
  });

  it("não carrega grants de outros módulos e calcula o estado da concessão", () => {
    const grants = normalizeAssignmentTaskGrants(grantRows);

    expect(grants.map((grant) => grant.task_id)).toEqual([
      "compras.alertas.consultar",
      "compras.alertas.resolver",
      "compras.legado.inativo",
    ]);
    expect(taskGrantStatus("compras.alertas.consultar", grants, "2026-12-16")).toBe("Concessão ativa · sem data final");
  });

  it("inicializa a seleção sem grants inativos, expirados ou fora do catálogo ativo", () => {
    const tasks = normalizeTaskGrantCatalog(catalogRows);
    const grants = normalizeAssignmentTaskGrants([
      ...grantRows,
      { task_id: "compras.pedidos.aprovar", active: true, valid_from: "2027-01-01", valid_until: null },
      { task_id: "compras.alertas.resolver", active: true, valid_from: "2026-12-01", valid_until: "2026-12-15" },
    ]);

    expect(initialTaskGrantSelection(grants, tasks, "2026-12-16")).toEqual([
      "compras.alertas.consultar",
      "compras.pedidos.aprovar",
    ]);
  });

  it("rejeita atribuição sem módulo Compras e tarefa de outro módulo/inativa", () => {
    const tasks = normalizeTaskGrantCatalog(catalogRows);

    expect(() => validateTaskGrantSelection(["biblioteca"], [], tasks)).toThrow(/não possui o módulo/i);
    expect(() => validateTaskGrantSelection(["compras"], ["biblioteca.consultar"], tasks)).toThrow(/indisponíveis ou de outro módulo/i);
    expect(() => validateTaskGrantSelection(["compras"], ["compras.legado.inativo"], tasks)).toThrow(/indisponíveis ou de outro módulo/i);
    expect(validateTaskGrantSelection(["compras", "biblioteca"], ["compras.alertas.resolver", "compras.alertas.resolver"], tasks)).toEqual(["compras.alertas.resolver"]);
  });

  it("calcula adições e revogações para a etapa de confirmação", () => {
    expect(compareTaskGrantIds(["compras.alertas.consultar"], ["compras.alertas.resolver"])).toEqual({
      added: ["compras.alertas.resolver"],
      removed: ["compras.alertas.consultar"],
    });
    expect(taskGrantGroup("compras.alertas.resolver")).toBe("alertas");
  });

  it("carrega catálogo/grants e grava o conjunto por meio da RPC administrativa, sem DML direto", async () => {
    const query: Record<string, ReturnType<typeof vi.fn>> = {};
    const result = { data: grantRows, error: null };
    query.eq = vi.fn(() => query);
    query.like = vi.fn(() => query);
    query.order = vi.fn(() => query);
    query.limit = vi.fn(async () => result);
    const select = vi.fn(() => query);
    const rpc = vi.fn(async (name: string) => ({
      data: name === TASK_CATALOG_RPC ? catalogRows : { assignment_id: "assignment-1" },
      error: null,
    }));
    const from = vi.fn(() => ({ select }));
    const service = createTaskGrantService({ rpc, from } as unknown as TaskGrantDataClient);

    const tasks = await service.loadCatalog();
    const grants = await service.loadAssignmentGrants("assignment-1");
    await service.save("assignment-1", ["compras.alertas.resolver", "biblioteca.consultar", "compras.alertas.consultar"]);

    expect(rpc).toHaveBeenNthCalledWith(1, TASK_CATALOG_RPC, { p_module_id: "compras" });
    expect(from).toHaveBeenCalledWith("municipal_assignment_tasks");
    expect(select).toHaveBeenCalledWith("task_id,active,valid_from,valid_until");
    expect(query.eq).toHaveBeenCalledWith("assignment_id", "assignment-1");
    expect(query.like).toHaveBeenCalledWith("task_id", "compras.%");
    expect(query.limit).toHaveBeenCalledWith(500);
    expect(tasks).toHaveLength(4);
    expect(grants.map((grant) => grant.task_id)).not.toContain("biblioteca.consultar");
    expect(rpc).toHaveBeenLastCalledWith(TASK_GRANTS_RPC, {
      p_assignment_id: "assignment-1",
      p_task_ids: ["compras.alertas.consultar", "compras.alertas.resolver"],
    });
    expect(from).toHaveBeenCalledTimes(1);
  });

  it("preserva mensagens de falha de leitura e de gravação para a interface", async () => {
    const query = { eq: vi.fn(), like: vi.fn(), order: vi.fn(), limit: vi.fn(async () => ({ data: null, error: { message: "RLS negou a leitura" } })) };
    query.eq.mockReturnValue(query);
    query.like.mockReturnValue(query);
    query.order.mockReturnValue(query);
    const client = {
      rpc: vi.fn(async (name: string) => name === TASK_CATALOG_RPC
        ? { data: catalogRows, error: null }
        : { data: null, error: { message: "Somente administradores podem conceder tarefas." } }),
      from: vi.fn(() => ({ select: vi.fn(() => query) })),
    } as unknown as TaskGrantDataClient;
    const service = createTaskGrantService(client);

    await expect(service.loadAssignmentGrants("assignment-1")).rejects.toThrow("RLS negou a leitura");
    await expect(service.save("assignment-1", ["compras.alertas.consultar"])).rejects.toThrow("Somente administradores");
  });

  it("recusa catálogo de Compras no limite de retorno para não marcar um conjunto truncado", async () => {
    const truncatedRows = Array.from({ length: 500 }, (_, index) => ({
      id: `compras.tarefas.${index}`,
      module_id: "compras",
      label: `Tarefa ${index}`,
      is_active: true,
      sort_order: index,
    }));
    const service = createTaskGrantService({
      rpc: vi.fn(async () => ({ data: truncatedRows, error: null })),
      from: vi.fn(),
    } as unknown as TaskGrantDataClient);

    await expect(service.loadCatalog()).rejects.toThrow(/limite de retorno/i);
  });
});
