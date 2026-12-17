import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, ClipboardList, LoaderCircle, Search, ShieldCheck, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  compareTaskGrantIds,
  createTaskGrantService,
  initialTaskGrantSelection,
  normalizeAssignmentTaskGrants,
  PURCHASES_MODULE_ID,
  taskGrantGroup,
  taskGrantGroupLabel,
  taskGrantStatus,
  validateTaskGrantSelection,
  type AssignmentTaskGrant,
  type TaskGrantDataClient,
  type TaskGrantService,
  type TaskGrantTask,
} from "@/lib/governanceTaskGrants";
import "./task-grant-panel.css";

export type TaskGrantAssignmentOption = {
  id: string;
  userLabel: string;
  email: string;
  roleLabel: string;
  unitLabel: string;
  status: string;
  validUntil: string | null;
  moduleIds: string[];
  active: boolean;
};

type TaskGrantPanelProps = {
  assignments: TaskGrantAssignmentOption[];
  moduleLabel: string;
  onSaved?: () => void | Promise<void>;
  journeyFocus?: "grants";
  service?: TaskGrantService;
};

const defaultTaskGrantService = createTaskGrantService(supabase as unknown as TaskGrantDataClient);

function dateLabel(value?: string | null) {
  if (!value) return "";
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

function sameIds(left: readonly string[], right: readonly string[]) {
  const leftIds = [...new Set(left)].sort();
  const rightIds = [...new Set(right)].sort();
  return leftIds.length === rightIds.length && leftIds.every((id, index) => id === rightIds[index]);
}

function currentExpiredIds(grants: readonly AssignmentTaskGrant[], today = new Date().toISOString().slice(0, 10)) {
  return new Set(grants.filter((grant) => grant.active && grant.valid_until && grant.valid_until < today).map((grant) => grant.task_id));
}

function taskRiskLabel(risk: string) {
  const labels: Record<string, string> = {
    consulta: "Consulta",
    leitura: "Consulta",
    gravacao: "Gravação",
    status: "Mudança de estado",
    lote: "Ação em lote",
    sensivel: "Operação sensível",
    saida_dados: "Saída de dados",
  };
  return labels[risk] || risk.replaceAll("_", " ") || "Tarefa do módulo";
}

export function TaskGrantPanel({ assignments, moduleLabel, onSaved, journeyFocus, service = defaultTaskGrantService }: TaskGrantPanelProps) {
  const eligibleAssignments = useMemo(
    () => assignments.filter((assignment) => assignment.id && assignment.active && assignment.moduleIds.includes(PURCHASES_MODULE_ID)),
    [assignments],
  );
  const [catalog, setCatalog] = useState<TaskGrantTask[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [selectedAssignmentId, setSelectedAssignmentId] = useState("");
  const [grants, setGrants] = useState<AssignmentTaskGrant[]>([]);
  const [initialTaskIds, setInitialTaskIds] = useState<string[]>([]);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [grantsLoading, setGrantsLoading] = useState(false);
  const [grantReloadVersion, setGrantReloadVersion] = useState(0);
  const [grantsError, setGrantsError] = useState("");
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!eligibleAssignments.length) {
      setSelectedAssignmentId("");
      return;
    }
    if (!eligibleAssignments.some((assignment) => assignment.id === selectedAssignmentId)) {
      setSelectedAssignmentId(eligibleAssignments[0].id);
    }
  }, [eligibleAssignments, selectedAssignmentId]);

  useEffect(() => {
    let cancelled = false;
    setCatalogLoading(true);
    setCatalogError("");
    service.loadCatalog()
      .then((nextCatalog) => { if (!cancelled) setCatalog(nextCatalog); })
      .catch((loadError: unknown) => { if (!cancelled) setCatalogError(errorMessage(loadError)); })
      .finally(() => { if (!cancelled) setCatalogLoading(false); });
    return () => { cancelled = true; };
  }, [service]);

  useEffect(() => {
    if (!selectedAssignmentId || catalogLoading || catalogError) return undefined;
    let cancelled = false;
    setGrants([]);
    setInitialTaskIds([]);
    setSelectedTaskIds([]);
    setGrantsError("");
    setGrantsLoading(true);
    service.loadAssignmentGrants(selectedAssignmentId)
      .then((nextGrants) => {
        if (cancelled) return;
        const normalized = normalizeAssignmentTaskGrants(nextGrants);
        const initial = initialTaskGrantSelection(normalized, catalog);
        setGrants(normalized);
        setInitialTaskIds(initial);
        setSelectedTaskIds(initial);
      })
      .catch((loadError: unknown) => { if (!cancelled) setGrantsError(errorMessage(loadError)); })
      .finally(() => { if (!cancelled) setGrantsLoading(false); });
    return () => { cancelled = true; };
  }, [catalog, catalogError, catalogLoading, grantReloadVersion, selectedAssignmentId, service]);

  useEffect(() => {
    if (!dialogOpen) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) setDialogOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [dialogOpen, saving]);

  const selectedAssignment = eligibleAssignments.find((assignment) => assignment.id === selectedAssignmentId);
  const normalizedSelectedIds = useMemo(() => [...new Set(selectedTaskIds)].sort(), [selectedTaskIds]);
  const selectionChanges = useMemo(() => compareTaskGrantIds(initialTaskIds, normalizedSelectedIds), [initialTaskIds, normalizedSelectedIds]);
  const expiredIds = useMemo(() => currentExpiredIds(grants), [grants]);
  const activeCatalogIds = useMemo(() => new Set(catalog.filter((task) => task.is_active).map((task) => task.id)), [catalog]);
  const staleActiveGrants = useMemo(
    () => grants.filter((grant) => grant.active && (!activeCatalogIds.has(grant.task_id) || expiredIds.has(grant.task_id))),
    [activeCatalogIds, expiredIds, grants],
  );
  const hasPendingChanges = selectionChanges.added.length > 0 || selectionChanges.removed.length > 0 || staleActiveGrants.length > 0;
  const tasksByGroup = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    const filtered = catalog.filter((task) => !term || `${task.id} ${task.label} ${task.description}`.toLocaleLowerCase("pt-BR").includes(term));
    return filtered.reduce<Record<string, TaskGrantTask[]>>((groups, task) => {
      const group = taskGrantGroup(task.id);
      (groups[group] ||= []).push(task);
      return groups;
    }, {});
  }, [catalog, search]);
  const finiteSelectedGrants = grants.filter((grant) => grant.active && selectedTaskIds.includes(grant.task_id) && grant.valid_until);
  const staleDeactivationIds = [...new Set(staleActiveGrants
    .filter((grant) => !normalizedSelectedIds.includes(grant.task_id))
    .map((grant) => grant.task_id))];
  const taskById = new Map(catalog.map((task) => [task.id, task]));

  const toggleTask = (task: TaskGrantTask, checked: boolean) => {
    if (!task.is_active) return;
    setSelectedTaskIds((current) => checked
      ? [...new Set([...current, task.id])]
      : current.filter((id) => id !== task.id));
    setError("");
    setNotice("");
  };

  const toggleGroup = (groupTasks: TaskGrantTask[], checked: boolean) => {
    const groupIds = groupTasks.filter((task) => task.is_active).map((task) => task.id);
    setSelectedTaskIds((current) => checked
      ? [...new Set([...current, ...groupIds])]
      : current.filter((id) => !groupIds.includes(id)));
    setError("");
    setNotice("");
  };

  const activeCatalogTaskIds = catalog.filter((task) => task.is_active).map((task) => task.id);
  const allCatalogTasksSelected = activeCatalogTaskIds.length > 0 && activeCatalogTaskIds.every((id) => normalizedSelectedIds.includes(id));
  const toggleAllCatalogTasks = (checked: boolean) => {
    setSelectedTaskIds(checked ? activeCatalogTaskIds : []);
    setError("");
    setNotice("");
  };

  const saveGrants = async () => {
    if (!selectedAssignment) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const validTaskIds = validateTaskGrantSelection(selectedAssignment.moduleIds, normalizedSelectedIds, catalog);
      await service.save(selectedAssignment.id, validTaskIds);
      setInitialTaskIds(validTaskIds);
      setSelectedTaskIds(validTaskIds);
      setDialogOpen(false);
      setNotice(`Concessões atualizadas para ${selectedAssignment.userLabel}.`);
      try {
        const refreshed = await service.loadAssignmentGrants(selectedAssignment.id);
        const normalized = normalizeAssignmentTaskGrants(refreshed);
        const currentSelection = initialTaskGrantSelection(normalized, catalog);
        setGrants(normalized);
        setInitialTaskIds(currentSelection);
        setSelectedTaskIds(currentSelection);
      } catch {
        setError("A gravação foi concluída, mas não foi possível atualizar a leitura. As escolhas salvas permanecem exibidas; recarregue a seção para conferir o estado persistido.");
      }
      try { await onSaved?.(); } catch { /* A gravação principal já foi concluída; a falha de atualização geral não invalida o recibo local. */ }
    } catch (saveError: unknown) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  if (!eligibleAssignments.length) {
    return <section className="task-grants-panel">
      {journeyFocus && <div className="governance-journey-focus-note"><ShieldCheck size={16} /><span><strong>Jornada: conceder permissões por tarefa</strong><small>Revise o conjunto de tarefas da atribuição. O módulo, a lotação e as grants continuam sendo controles independentes.</small></span></div>}
      <header className="governance-panel-head governance-panel-head--compact"><div className="governance-panel-head-copy"><span className="governance-panel-kicker">Concessões granulares</span><h2>Permissões por tarefa</h2><p>Gerencie tarefas da {moduleLabel} por atribuição, sem alterar a lotação ou o acesso ao módulo.</p></div></header>
      <div className="task-grants-empty"><ClipboardList size={22} /><div><strong>Nenhuma atribuição ativa vinculada ao módulo</strong><p>Associe o módulo Gestão de Saldos, Pedidos e Entregas à atribuição em “Atribuições de acesso”. Depois, volte aqui para administrar as tarefas.</p></div></div>
    </section>;
  }

  const sortedGroups = Object.keys(tasksByGroup).sort((a, b) => {
    const order = ["saldos", "pedidos", "entregas", "relatorios", "auditoria", "alertas"];
    return (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b));
  });

  return <section className="task-grants-panel">
    {journeyFocus && <div className="governance-journey-focus-note"><ShieldCheck size={16} /><span><strong>Jornada: conceder permissões por tarefa</strong><small>Revise o conjunto de tarefas da atribuição. O módulo, a lotação e as grants continuam sendo controles independentes.</small></span></div>}
    <header className="governance-panel-head governance-panel-head--compact"><div className="governance-panel-head-copy"><span className="governance-panel-kicker">Concessões granulares</span><h2>Permissões por tarefa</h2><p>Selecione uma atribuição que já possua o módulo {moduleLabel}; as tarefas são independentes da lotação e do acesso de entrada ao módulo.</p></div></header>

    <div className="task-grants-scope-note"><ShieldCheck size={17} /><div><strong>Escopo desta tela: o conjunto completo de tarefas Compras.</strong><p>Ao salvar, a RPC valida novamente a atribuição e desativa grants <code>compras.*</code> que não estejam selecionados. Tarefas de outros módulos não são alteradas. O acesso ao módulo, a lotação e as tarefas são controles separados.</p></div></div>

    {catalogError && <div className="task-grants-alert task-grants-alert--error" role="alert"><AlertTriangle size={16} /><span>Falha ao carregar o catálogo: {catalogError}</span></div>}
    {error && <div className="task-grants-alert task-grants-alert--error" role="alert"><AlertTriangle size={16} /><span>{error}</span></div>}
    {notice && <div className="task-grants-alert task-grants-alert--success" role="status"><CheckCircle2 size={16} /><span>{notice}</span></div>}

    <div className="task-grants-controls">
      <label className="task-grants-assignment-select">Atribuição<select value={selectedAssignmentId} onChange={(event) => { setSelectedAssignmentId(event.target.value); setSearch(""); setError(""); setNotice(""); }} disabled={catalogLoading || saving}><option value="">Selecione uma atribuição</option>{eligibleAssignments.map((assignment) => <option key={assignment.id} value={assignment.id}>{assignment.userLabel} · {assignment.roleLabel || "Papel não informado"} · {assignment.unitLabel || "Lotação não informada"}</option>)}</select></label>
      {selectedAssignment && <div className="task-grants-assignment-summary"><span className="governance-pill governance-pill--green">Atribuição ativa</span><strong>{selectedAssignment.userLabel}</strong><small>{selectedAssignment.email} · {selectedAssignment.roleLabel || "Papel não informado"} · {selectedAssignment.unitLabel || "Lotação não informada"}</small><small>Estado da atribuição: {selectedAssignment.status}{selectedAssignment.validUntil ? ` · até ${dateLabel(selectedAssignment.validUntil)}` : ""}</small></div>}
    </div>

    {catalogLoading ? <div className="task-grants-loading"><LoaderCircle size={21} className="governance-spin" /> Carregando catálogo de tarefas...</div> : catalogError ? null : grantsLoading ? <div className="task-grants-loading"><LoaderCircle size={21} className="governance-spin" /> Carregando grants desta atribuição...</div> : grantsError ? <div className="task-grants-alert task-grants-alert--error" role="alert"><AlertTriangle size={16} /><span>Falha ao carregar os grants existentes: {grantsError}<button type="button" onClick={() => setGrantReloadVersion((version) => version + 1)}>Tentar novamente</button></span></div> : selectedAssignment && <>
      <div className="task-grants-toolbar"><label className="task-grants-search"><Search size={15} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar tarefa por nome, código ou descrição" aria-label="Buscar tarefas" /></label><button type="button" className="task-grants-group-toggle" disabled={saving || grantsLoading || !activeCatalogTaskIds.length} onClick={() => toggleAllCatalogTasks(!allCatalogTasksSelected)}>{allCatalogTasksSelected ? "Desmarcar todas" : "Marcar todas"}</button><span className="task-grants-count">{normalizedSelectedIds.length} de {activeCatalogTaskIds.length} tarefa(s) ativa(s) selecionada(s)</span></div>

      {staleActiveGrants.length > 0 && <div className="task-grants-alert task-grants-alert--warning" role="status"><AlertTriangle size={16} /><span>{staleActiveGrants.length} grant(s) ativo(s) estão expirados ou não pertencem a tarefas ativas do catálogo. Eles não serão renovados implicitamente; a confirmação de gravação mostrará que serão inativados, salvo seleção explícita de uma tarefa ainda ativa.</span></div>}

      {catalog.length === 0 && <div className="task-grants-empty"><ClipboardList size={22} /><div><strong>O catálogo não possui tarefas para este módulo</strong><p>Não é possível conceder tarefas ausentes do catálogo ativo. Se houver grants antigos, eles poderão ser encerrados após revisão.</p></div></div>}
      {catalog.length > 0 && sortedGroups.length === 0 && <div className="task-grants-empty"><Search size={20} /><div><strong>Nenhuma tarefa corresponde à busca</strong><p>Altere o termo para consultar outras tarefas do catálogo.</p></div></div>}

      <div className="task-grants-groups">{sortedGroups.map((group) => {
        const groupTasks = tasksByGroup[group];
        const activeTasks = groupTasks.filter((task) => task.is_active);
        const allSelected = activeTasks.length > 0 && activeTasks.every((task) => selectedTaskIds.includes(task.id));
        return <section className="task-grants-group" key={group} aria-labelledby={`task-grant-group-${group}`}>
          <header><div><span className="section-kicker">{taskGrantGroupLabel(group)}</span><h3 id={`task-grant-group-${group}`}>{taskGrantGroupLabel(group)}</h3><p>{activeTasks.length} tarefa(s) ativa(s) · {activeTasks.filter((task) => selectedTaskIds.includes(task.id)).length} selecionada(s)</p></div><button type="button" className="task-grants-group-toggle" disabled={saving || grantsLoading || !activeTasks.length} onClick={() => toggleGroup(groupTasks, !allSelected)}>{allSelected ? "Desmarcar grupo" : "Marcar grupo"}</button></header>
          <div className="task-grants-task-list">{groupTasks.map((task) => {
            const selected = selectedTaskIds.includes(task.id);
            const status = taskGrantStatus(task.id, grants);
            return <label className={`task-grants-task${selected ? " is-selected" : ""}${!task.is_active ? " is-inactive" : ""}`} key={task.id}>
              <input type="checkbox" checked={selected} disabled={!task.is_active || saving || grantsLoading} onChange={(event) => toggleTask(task, event.target.checked)} />
              <span className="task-grants-task-copy"><strong>{task.label}</strong><small>{task.description || task.id}</small><span className="task-grants-task-meta"><code>{task.id}</code><em>{task.is_active ? taskRiskLabel(task.risk) : "Tarefa inativa no catálogo"}</em><em>{status}</em></span></span>
              <Check size={16} className="task-grants-task-check" aria-hidden="true" />
            </label>;
          })}</div>
        </section>;
      })}</div>

      <div className="task-grants-footer"><div><strong>{normalizedSelectedIds.length} concessão(ões) selecionada(s)</strong><small>O módulo Compras não concede tarefas automaticamente. A autorização efetiva continua sendo validada pelo backend.</small></div><button type="button" className="governance-primary" disabled={catalogLoading || grantsLoading || saving || !selectedAssignment || !hasPendingChanges} onClick={() => { setError(""); setDialogOpen(true); }}><ShieldCheck size={15} /> Revisar alterações</button></div>
    </>}

    {dialogOpen && selectedAssignment && <div className="governance-assignment-review-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setDialogOpen(false); }}><div className="governance-assignment-review-modal task-grants-review-modal" role="dialog" aria-modal="true" aria-labelledby="task-grants-review-title"><div className="governance-assignment-review-head"><div><span className="section-kicker">Última conferência</span><h2 id="task-grants-review-title">Confirmar grants de tarefas</h2><p>Nenhuma alteração será gravada até confirmar abaixo.</p></div><button type="button" className="governance-modal-close" onClick={() => setDialogOpen(false)} disabled={saving} aria-label="Fechar revisão"><X size={17} /></button></div><div className="task-grants-review-person"><strong>{selectedAssignment.userLabel}</strong><small>{selectedAssignment.email} · {selectedAssignment.roleLabel || "Papel não informado"} · {selectedAssignment.unitLabel || "Lotação não informada"}</small></div>
      {error && <div className="task-grants-alert task-grants-alert--error" role="alert"><AlertTriangle size={16} /><span>{error}</span></div>}
      <div className="governance-review-permissions"><div className="governance-review-permission-header"><div><span className="section-kicker">Conjunto revisado</span><h3>Tarefas selecionadas</h3></div><span>{normalizedSelectedIds.length} selecionada(s)</span></div>{normalizedSelectedIds.length ? normalizedSelectedIds.map((id) => <span className="governance-review-task" key={id}><Check size={13} /> {taskById.get(id)?.label || id}</span>) : <small>Nenhuma tarefa de Compras permanecerá concedida.</small>}</div>
      <div className="governance-impact-dialog-details"><span>Novas concessões ou reativações: {selectionChanges.added.length}</span><span>Concessões desmarcadas: {selectionChanges.removed.length}</span><span>Grants expirados/inativos para encerrar: {staleDeactivationIds.length}</span></div>
      {finiteSelectedGrants.length > 0 && <div className="governance-review-warning"><AlertTriangle size={16} /><span>Há {finiteSelectedGrants.length} concessão(ões) selecionada(s) com data final. A RPC existente remove a data final dos grants selecionados ao salvar. Revise antes de confirmar.</span></div>}
      <div className="governance-review-warning governance-review-warning--soft"><AlertTriangle size={16} /><span><strong>Impacto confirmado pela RPC.</strong> Serão desativados grants de Compras que não estejam selecionados. Tarefas de outros módulos permanecem fora da operação. O servidor verificará novamente a atribuição, o catálogo ativo e a relação entre tarefa e módulo.</span></div>
      <div className="governance-form-actions"><button type="button" onClick={() => setDialogOpen(false)} disabled={saving}>Voltar e revisar</button><button type="button" className="governance-primary" onClick={() => void saveGrants()} disabled={saving || catalogLoading || grantsLoading || Boolean(catalogError) || Boolean(grantsError)}>{saving ? <LoaderCircle size={15} className="governance-spin" /> : <ShieldCheck size={15} />}{saving ? "Salvando…" : "Confirmar e salvar"}</button></div></div></div>}
  </section>;
}
