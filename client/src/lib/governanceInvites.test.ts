import { describe, expect, it } from "vitest";
import { normalizePendingInviteRequests } from "./governanceInvites";

describe("normalizePendingInviteRequests", () => {
  it("preserves a single-module request and its valid task", () => {
    const [request] = normalizePendingInviteRequests([{
      id: "request-1",
      invitee_name: "Ana Souza",
      invitee_email: "ana@example.test",
      module_id: "biblioteca",
      module_label: "Biblioteca Municipal",
      role_id: "operador",
      role_label: "Operador",
      org_unit_id: "cultura",
      org_unit_name: "Cultura e Turismo",
      requested_at: "2026-12-16T12:00:00Z",
      requested_tasks: [{ id: "biblioteca.livros.consultar", label: "Consultar livros", module_id: "biblioteca", is_active: true, request_active: true, valid: true }],
    }]);

    expect(request.accesses).toEqual([expect.objectContaining({ module_id: "biblioteca", module_label: "Biblioteca Municipal" })]);
    expect(request.requested_tasks).toEqual([expect.objectContaining({ id: "biblioteca.livros.consultar", valid: true })]);
    expect([request.requested_task_count, request.valid_task_count, request.invalid_task_count]).toEqual([1, 1, 0]);
  });

  it("groups legacy per-module rows and does not mark cross-module tasks invalid or duplicate them", () => {
    const rows = [
      {
        id: "request-2", invitee_name: "Bruno Lima", invitee_email: "bruno@example.test", requested_at: "2026-12-16T13:00:00Z",
        module_id: "biblioteca", module_label: "Biblioteca Municipal", role_id: "operador", role_label: "Operador", org_unit_id: "cultura", org_unit_name: "Cultura",
        requested_tasks: [
          { id: "biblioteca.livros.consultar", label: "Consultar livros", module_id: "biblioteca", is_active: true, request_active: true, valid: true },
          { id: "compras.alertas.consultar", label: "Consultar alertas", module_id: "compras", is_active: true, request_active: true, valid: false, reason: "Tarefa fora do módulo solicitado" },
        ],
      },
      {
        id: "request-2", invitee_name: "Bruno Lima", invitee_email: "bruno@example.test", requested_at: "2026-12-16T13:00:00Z",
        module_id: "compras", module_label: "Compras", role_id: "operador", role_label: "Operador", org_unit_id: "cultura", org_unit_name: "Cultura",
        requested_tasks: [
          { id: "biblioteca.livros.consultar", label: "Consultar livros", module_id: "biblioteca", is_active: true, request_active: true, valid: false, reason: "Tarefa fora do módulo solicitado" },
          { id: "compras.alertas.consultar", label: "Consultar alertas", module_id: "compras", is_active: true, request_active: true, valid: true },
        ],
      },
    ];

    const [request] = normalizePendingInviteRequests(rows);
    expect(normalizePendingInviteRequests(rows)).toHaveLength(1);
    expect(request.accesses.map((access) => access.module_id)).toEqual(["biblioteca", "compras"]);
    expect(request.requested_tasks.map((task) => task.id).sort()).toEqual(["biblioteca.livros.consultar", "compras.alertas.consultar"]);
    expect(request.requested_tasks.every((task) => task.valid)).toBe(true);
    expect([request.requested_task_count, request.valid_task_count, request.invalid_task_count]).toEqual([2, 2, 0]);
  });

  it("accepts the request-level multi-module RPC shape", () => {
    const [request] = normalizePendingInviteRequests([{
      id: "request-3", invitee_name: "Carla Reis", invitee_email: "carla@example.test", requested_at: "2026-12-16T14:00:00Z",
      requested_accesses: [
        { module_id: "compras", module_label: "Compras", role_id: "operador", role_label: "Operador", org_unit_id: "financas", org_unit_name: "Finanças" },
        { module_id: "biblioteca", module_label: "Biblioteca Municipal", role_id: "operador", role_label: "Operador", org_unit_id: "cultura", org_unit_name: "Cultura" },
      ],
      requested_tasks: [
        { id: "compras.alertas.consultar", label: "Consultar alertas", module_id: "compras", is_active: true, request_active: true, valid: true },
        { id: "biblioteca.livros.editar", label: "Editar livros", module_id: "biblioteca", is_active: true, request_active: true, valid: true },
      ],
    }]);

    expect(request.accesses.map((access) => access.module_id)).toEqual(["biblioteca", "compras"]);
    expect(request.valid_task_count).toBe(2);
    expect(request.invalid_task_count).toBe(0);
  });

  it("keeps inactive or out-of-scope tasks visible as invalid", () => {
    const [request] = normalizePendingInviteRequests([{
      id: "request-4", invitee_name: "Davi Melo", invitee_email: "davi@example.test", requested_at: "2026-12-16T15:00:00Z",
      requested_accesses: [{ module_id: "compras", module_label: "Compras" }],
      requested_tasks: [
        { id: "compras.alertas.antiga", label: "Tarefa inativa", module_id: "compras", is_active: false, request_active: true, valid: false, reason: "Tarefa inativada desde o pedido" },
        { id: "biblioteca.livros.editar", label: "Tarefa fora do pedido", module_id: "biblioteca", is_active: true, request_active: true, valid: false },
      ],
    }]);

    expect(request.requested_tasks.every((task) => !task.valid)).toBe(true);
    expect([request.requested_task_count, request.valid_task_count, request.invalid_task_count]).toEqual([2, 0, 2]);
    expect(request.requested_tasks.map((task) => task.reason)).toContain("Tarefa fora dos módulos solicitados");
  });
});
