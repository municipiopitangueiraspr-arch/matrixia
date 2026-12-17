import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardCheck, KeyRound, MailPlus, Search, ShieldAlert, UserPlus, X } from "lucide-react";
import type { GovernanceJourneyContext, GovernanceJourneyType } from "@/lib/governanceJourneys";
import type { GovernanceInvite } from "@/lib/governanceInvites";
import { reconcileActiveTaskIds, reconcileTaskIds, taskRiskLabel, type GovernanceTask } from "@/lib/governanceTasks";

type User = { user_id: number; name?: string | null; email: string; ativo?: boolean; assignments?: Assignment[] };
type Assignment = { id?: string; role_id?: string; role_label?: string; org_unit_id?: string; org_unit_name?: string; module_ids?: string[]; task_ids?: string[]; active?: boolean; valid_from?: string | null; valid_until?: string | null };
type Named = { id: string; label?: string; name?: string; is_active?: boolean; is_ready?: boolean };
type Invite = GovernanceInvite;

type Props = {
  journey: GovernanceJourneyContext;
  users: User[];
  roles: Named[];
  units: Named[];
  modules: Named[];
  tasks: GovernanceTask[];
  catalogReady: boolean;
  catalogError: string;
  invites: Invite[];
  onUpdate: (patch: Partial<GovernanceJourneyContext>) => void;
  onCancel: () => void;
  onInvite: (data: { nome: string; email: string; perfil_municipal: string; role_id: string; org_unit_id: string; module_ids: string[]; task_ids: string[] }) => Promise<boolean>;
  onReviewInvite: (invite: Invite, decision: "approve" | "reject") => Promise<boolean>;
  onSaveAssignment: (data: { id: string; user_id: string; role_id: string; org_unit_id: string; module_ids: string[]; task_ids: string[]; justification: string }) => Promise<boolean>;
  onOpenBackoffice: () => void;
};

const conducted: GovernanceJourneyType[] = ["review-invites", "invite-user", "review-access", "manage-assignment", "manage-task-grants", "consult-effective-access"];
function title(type: GovernanceJourneyType) { return ({ "review-invites": "Revisar solicitações de acesso", "invite-user": "Convidar usuário", "review-access": "Resolver acessos", "manage-assignment": "Conceder ou alterar atribuição", "manage-task-grants": "Revisar permissões por tarefa", "consult-effective-access": "Consultar acessos efetivos" } as Record<string, string>)[type] || "Jornada de Governança"; }
function label(item: Named) { return item.label || item.name || item.id; }

export function GovernanceJourneyConsole({ journey, users, roles, units, modules, tasks, catalogReady, catalogError, invites, onUpdate, onCancel, onInvite, onReviewInvite, onSaveAssignment, onOpenBackoffice }: Props) {
  const [step, setStep] = useState(Number(journey.collectedData.consoleStep || 0));
  const [name, setName] = useState(String(journey.collectedData.nome || ""));
  const [email, setEmail] = useState(String(journey.collectedData.email || ""));
  const [roleId, setRoleId] = useState(String(journey.collectedData.roleId || ""));
  const [unitId, setUnitId] = useState(String(journey.collectedData.unitId || ""));
  const [moduleIds, setModuleIds] = useState<string[]>(Array.isArray(journey.collectedData.moduleIds) ? journey.collectedData.moduleIds.map(String) : []);
  const [taskIds, setTaskIds] = useState<string[]>(Array.isArray(journey.collectedData.taskIds) ? journey.collectedData.taskIds.map(String) : []);
  const [justification, setJustification] = useState(String(journey.collectedData.justification || ""));
  const [selectedInviteId, setSelectedInviteId] = useState(String(journey.selectedIds.invites?.[0] || ""));
  const [selectedUserId, setSelectedUserId] = useState(String(journey.selectedIds.users?.[0] || ""));
  const [selectedAssignmentId, setSelectedAssignmentId] = useState(String(journey.selectedIds.assignments?.[0] || ""));
  const [busy, setBusy] = useState(false);
  const selectedInvite = invites.find((item) => item.id === selectedInviteId);
  const selectedUser = users.find((item) => String(item.user_id) === selectedUserId);
  const selectedAssignment = selectedUser?.assignments?.find((item) => item.id === selectedAssignmentId) || selectedUser?.assignments?.[0];
  const activeInvites = useMemo(() => invites.filter((item) => !item.status || ["PENDING", "PENDENTE", "PENDING_ADMIN_APPROVAL"].includes(item.status)), [invites]);
  const catalogUnavailable = !catalogReady || Boolean(catalogError);
  const selectedModuleRows = modules.filter((module) => moduleIds.includes(module.id));
  const selectedTasks = tasks.filter((task) => taskIds.includes(task.id) && moduleIds.includes(task.module_id));
  if (!conducted.includes(journey.type)) return null;

  function updateModules(nextModuleIds: string[]) {
    setModuleIds(nextModuleIds);
    setTaskIds((current) => current.filter((taskId) => {
      const task = tasks.find((item) => item.id === taskId);
      return Boolean(task && nextModuleIds.includes(task.module_id));
    }));
  }

  function toggleModule(moduleId: string, checked: boolean) {
    updateModules(checked ? [...new Set([...moduleIds, moduleId])] : moduleIds.filter((id) => id !== moduleId));
  }

  function toggleTask(taskId: string, checked: boolean) {
    setTaskIds((current) => checked ? [...new Set([...current, taskId])] : current.filter((id) => id !== taskId));
  }

  function toggleModuleTasks(moduleId: string) {
    const activeIds = tasks.filter((task) => task.module_id === moduleId && task.status === "ATIVA").map((task) => task.id);
    if (!activeIds.length) return;
    const allSelected = activeIds.every((id) => taskIds.includes(id));
    setTaskIds((current) => allSelected ? current.filter((id) => !activeIds.includes(id)) : [...new Set([...current, ...activeIds])]);
  }

  function persist(nextStep: number) {
    setStep(nextStep);
    onUpdate({
      step: `console_${nextStep}`,
      collectedData: { ...journey.collectedData, consoleStep: nextStep, nome: name, email, roleId, unitId, moduleIds, taskIds, justification },
      selectedIds: { ...journey.selectedIds, ...(selectedInviteId ? { invites: [selectedInviteId] } : {}), ...(selectedUserId ? { users: [selectedUserId] } : {}), ...(selectedAssignmentId ? { assignments: [selectedAssignmentId] } : {}) },
    });
  }

  async function submitInvite() {
    if (catalogUnavailable) return;
    setBusy(true);
    const ok = await onInvite({ nome: name.trim(), email: email.trim(), perfil_municipal: "ADMINISTRATIVO", role_id: roleId, org_unit_id: unitId, module_ids: moduleIds, task_ids: reconcileActiveTaskIds(taskIds, moduleIds, tasks) });
    setBusy(false);
    if (ok) persist(4);
  }

  async function review(decision: "approve" | "reject") {
    if (!selectedInvite) return;
    setBusy(true);
    const ok = await onReviewInvite(selectedInvite, decision);
    setBusy(false);
    if (ok) persist(4);
  }

  async function saveAssignment() {
    if (!selectedUserId || catalogUnavailable) return;
    const nextModuleIds = moduleIds.length ? moduleIds : (selectedAssignment?.module_ids || []);
    setBusy(true);
    const ok = await onSaveAssignment({
      id: selectedAssignment?.id || "",
      user_id: selectedUserId,
      role_id: roleId || selectedAssignment?.role_id || "",
      org_unit_id: unitId || selectedAssignment?.org_unit_id || "",
      module_ids: nextModuleIds,
      task_ids: reconcileTaskIds(taskIds, nextModuleIds, tasks),
      justification: justification.trim(),
    });
    setBusy(false);
    if (ok) persist(4);
  }

  function selectUser(item: User) {
    setSelectedUserId(String(item.user_id));
    const assignment = item.assignments?.[0];
    setSelectedAssignmentId(assignment?.id || "");
    setRoleId(assignment?.role_id || "");
    setUnitId(assignment?.org_unit_id || "");
    updateModules(assignment?.module_ids || []);
    setTaskIds(assignment?.task_ids || []);
    setJustification("");
  }

  const stepNames = journey.type === "review-invites" ? ["Escolher", "Conferir", "Confirmar", "Resultado"] : ["Identificar", "Definir acesso", "Revisar", "Confirmar", "Resultado"];

  return <section className="governance-journey-console" aria-labelledby="governance-console-title">
    <header className="governance-journey-console__header"><div><span className="governance-section-kicker">Jornada conduzida</span><h2 id="governance-console-title">{title(journey.type)}</h2><p>Uma decisão por vez. O servidor continua validando autorização, regras e auditoria.</p></div><button type="button" className="governance-icon-button" onClick={onCancel} aria-label="Cancelar jornada"><X size={18} /></button></header>
    <div className="governance-journey-steps">{stepNames.map((item, index) => <span key={item} className={index === step ? "is-current" : index < step ? "is-done" : ""}><b>{index + 1}</b>{item}</span>)}</div>
    {journey.error && <div className="governance-alert governance-alert--error">{journey.error}</div>}
    {catalogUnavailable && <div className="governance-alert governance-alert--error" role="alert">{catalogError || "O catálogo de módulos e tarefas ainda está carregando. Aguarde antes de continuar."}</div>}

    {journey.type === "invite-user" && <>
      {step === 0 && <div className="governance-journey-question"><UserPlus size={22} /><h3>Quem deve receber o acesso?</h3><p>Começaremos pela identidade da pessoa. Os campos são validados antes de avançar.</p><label>Nome completo<input value={name} onChange={(event) => setName(event.target.value)} autoFocus /></label><label>E-mail institucional<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /><small>Informe um endereço de e-mail válido.</small></label><button disabled={!name.trim() || !email.includes("@")} onClick={() => persist(1)}>Continuar <ArrowRight size={16} /></button></div>}
      {step === 1 && <div className="governance-journey-question"><KeyRound size={22} /><h3>Qual acesso inicial deve ser preparado?</h3><label>Papel<select value={roleId} onChange={(event) => setRoleId(event.target.value)}><option value="">Selecione</option>{roles.filter((item) => item.is_active !== false).map((item) => <option key={item.id} value={item.id}>{label(item)}</option>)}</select></label><label>Unidade<select value={unitId} onChange={(event) => setUnitId(event.target.value)}><option value="">Selecione</option>{units.filter((item) => item.is_active !== false).map((item) => <option key={item.id} value={item.id}>{label(item)}</option>)}</select></label><fieldset><legend>Módulos liberados</legend>{modules.filter((item) => item.is_ready !== false).map((item) => <label className="governance-check" key={item.id}><input type="checkbox" checked={moduleIds.includes(item.id)} onChange={(event) => toggleModule(item.id, event.target.checked)} />{label(item)}</label>)}</fieldset><ModuleTaskSelection modules={selectedModuleRows} tasks={tasks} taskIds={taskIds} onToggleTask={toggleTask} onToggleAll={toggleModuleTasks} />{!tasks.length && <p className="governance-muted">O catálogo de tarefas ainda não retornou itens. O convite poderá prosseguir sem tarefas selecionadas.</p>}<div className="governance-journey-actions"><button className="secondary" onClick={() => persist(0)}>Voltar</button><button disabled={!roleId || !unitId || !moduleIds.length || catalogUnavailable} onClick={() => persist(2)}>Revisar <ArrowRight size={16} /></button></div></div>}
      {step === 2 && <ReviewCard title="Confira antes de enviar" rows={[["Pessoa", `${name} · ${email}`],["Papel", label(roles.find((item) => item.id === roleId) || { id: roleId })],["Unidade", label(units.find((item) => item.id === unitId) || { id: unitId })],["Módulos", selectedModuleRows.map(label).join(", ")],["Tarefas", selectedTasks.length ? selectedTasks.map((task) => `${task.label} (${label(modules.find((module) => module.id === task.module_id) || { id: task.module_id })})`).join(", ") : "Nenhuma tarefa selecionada"]]} onBack={() => persist(1)} onNext={() => persist(3)} />}
      {step === 3 && <ReviewCard title="Confirmação explícita" rows={[["Operação", "Enviar convite e registrar atribuição inicial"],["Escopo", `${moduleIds.length} módulo(s) e ${reconcileActiveTaskIds(taskIds, moduleIds, tasks).length} tarefa(s)`],["Consequência", "A pessoa receberá uma solicitação de acesso para aceite"]]} onBack={() => persist(2)} onNext={submitInvite} busy={busy} confirm disabled={catalogUnavailable} nextLabel="Enviar convite" />}
      {step === 4 && <ResultCard text="Convite enviado e registrado pelo servidor." onBack={onCancel} />}
    </>}

    {journey.type === "review-invites" && <>
      {step === 0 && <div className="governance-journey-question"><MailPlus size={22} /><h3>Qual solicitação será revisada?</h3>{activeInvites.length === 0 ? <p>Não há solicitações pendentes.</p> : <div className="governance-choice-list">{activeInvites.map((item) => <button key={item.id} className={selectedInviteId === item.id ? "is-selected" : ""} onClick={() => setSelectedInviteId(item.id)}><strong>{item.invitee_name}</strong><small>{item.invitee_email} · {[...new Set(item.accesses.map((access) => access.role_label || access.role_id).filter(Boolean))].join(", ") || "Papel não informado"}</small></button>)}</div>}<button disabled={!selectedInviteId} onClick={() => persist(1)}>Conferir <ArrowRight size={16} /></button></div>}
      {step === 1 && selectedInvite && <ReviewCard title="Dados da solicitação" rows={[["Pessoa", `${selectedInvite.invitee_name} · ${selectedInvite.invitee_email}`],["Módulos", selectedInvite.accesses.map((access) => access.module_label || access.module_id).join(", ") || "Não informado"],["Papel", [...new Set(selectedInvite.accesses.map((access) => access.role_label || access.role_id).filter(Boolean))].join(", ") || "Não informado"],["Unidade", [...new Set(selectedInvite.accesses.map((access) => access.org_unit_name || access.org_unit_id).filter(Boolean))].join(", ") || "Não informada"],["Tarefas", String(selectedInvite.requested_tasks.length)]]} onBack={() => persist(0)} onNext={() => persist(2)} />}
      {step === 2 && selectedInvite && <div className="governance-journey-question"><ShieldAlert size={22} /><h3>Qual decisão deve ser registrada?</h3><p>A decisão será enviada à RPC existente e ficará na auditoria de Governança.</p><div className="governance-journey-actions"><button className="secondary" onClick={() => persist(1)}>Voltar</button><button disabled={busy} onClick={() => review("reject")} className="danger">Rejeitar</button><button disabled={busy} onClick={() => review("approve")}>Aprovar <CheckCircle2 size={16} /></button></div></div>}
      {step === 4 && <ResultCard text="Decisão registrada com sucesso." onBack={onCancel} />}
    </>}

    {(journey.type === "review-access" || journey.type === "consult-effective-access") && <>
      {step === 0 && <div className="governance-journey-question"><Search size={22} /><h3>Quem você quer analisar?</h3><div className="governance-choice-list">{users.map((item) => <button key={item.user_id} className={selectedUserId === String(item.user_id) ? "is-selected" : ""} onClick={() => setSelectedUserId(String(item.user_id))}><strong>{item.name || item.email}</strong><small>{item.email} · {item.assignments?.length || 0} atribuição(ões)</small></button>)}</div><button disabled={!selectedUserId} onClick={() => persist(1)}>Analisar acesso <ArrowRight size={16} /></button></div>}
      {step === 1 && selectedUser && <ReviewCard title="Leitura do acesso efetivo" rows={[["Pessoa", `${selectedUser.name || "Sem nome"} · ${selectedUser.email}`],["Estado", selectedUser.ativo === false ? "Usuário inativo" : "Usuário ativo"],["Atribuições", selectedUser.assignments?.map((assignment) => `${assignment.role_label || assignment.role_id || "papel"} · ${assignment.org_unit_name || assignment.org_unit_id || "unidade"}`).join("; ") || "Nenhuma atribuição"]]} onBack={() => persist(0)} onNext={() => persist(4)} nextLabel="Concluir consulta" />}
      {step === 4 && <ResultCard text="Consulta concluída. Nenhuma alteração foi gravada." onBack={onCancel} />}
    </>}

    {journey.type === "manage-assignment" && <>
      {step === 0 && <div className="governance-journey-question"><KeyRound size={22} /><h3>Para quem será alterada a atribuição?</h3><div className="governance-choice-list">{users.filter((item) => item.ativo !== false).map((item) => <button key={item.user_id} className={selectedUserId === String(item.user_id) ? "is-selected" : ""} onClick={() => selectUser(item)}><strong>{item.name || item.email}</strong><small>{item.email}</small></button>)}</div><button disabled={!selectedUserId} onClick={() => persist(1)}>Definir atribuição <ArrowRight size={16} /></button></div>}
      {step === 1 && <div className="governance-journey-question"><h3>Defina o novo acesso</h3><label>Papel<select value={roleId} onChange={(event) => setRoleId(event.target.value)}><option value="">Selecione</option>{roles.filter((item) => item.is_active !== false).map((item) => <option key={item.id} value={item.id}>{label(item)}</option>)}</select></label><label>Unidade<select value={unitId} onChange={(event) => setUnitId(event.target.value)}><option value="">Selecione</option>{units.filter((item) => item.is_active !== false).map((item) => <option key={item.id} value={item.id}>{label(item)}</option>)}</select></label><fieldset><legend>Módulos</legend>{modules.map((item) => <label className="governance-check" key={item.id}><input type="checkbox" checked={moduleIds.includes(item.id)} onChange={(event) => toggleModule(item.id, event.target.checked)} />{label(item)}</label>)}</fieldset><ModuleTaskSelection modules={selectedModuleRows} tasks={tasks} taskIds={taskIds} onToggleTask={toggleTask} onToggleAll={toggleModuleTasks} /><label>Justificativa<textarea value={justification} onChange={(event) => setJustification(event.target.value)} /></label><div className="governance-journey-actions"><button className="secondary" onClick={() => persist(0)}>Voltar</button><button disabled={!roleId || !unitId || !moduleIds.length || !justification.trim() || catalogUnavailable} onClick={() => persist(2)}>Revisar <ArrowRight size={16} /></button></div></div>}
      {step === 2 && <ReviewCard title="Atribuição pronta para gravação" rows={[["Pessoa", selectedUser?.name || selectedUser?.email || "—"],["Papel", label(roles.find((item) => item.id === roleId) || { id: roleId })],["Unidade", label(units.find((item) => item.id === unitId) || { id: unitId })],["Módulos", selectedModuleRows.map(label).join(", ")],["Tarefas", selectedTasks.length ? selectedTasks.map((task) => `${task.label} (${label(modules.find((module) => module.id === task.module_id) || { id: task.module_id })})`).join(", ") : "Nenhuma tarefa selecionada"],["Justificativa", justification]]} onBack={() => persist(1)} onNext={() => persist(3)} />}
      {step === 3 && <ReviewCard title="Confirmação explícita" rows={[["Operação", selectedAssignment ? "Alterar atribuição existente" : "Criar atribuição"],["Escopo", `${moduleIds.length} módulo(s) e ${reconcileTaskIds(taskIds, moduleIds, tasks).length} tarefa(s)`],["Impacto", "O acesso efetivo será recalculado pelo servidor."]]} onBack={() => persist(2)} onNext={saveAssignment} busy={busy} confirm disabled={catalogUnavailable} nextLabel="Gravar atribuição" />}
      {step === 4 && <ResultCard text="Atribuição gravada e auditada pelo servidor." onBack={onCancel} />}
    </>}

    {journey.type === "manage-task-grants" && <div className="governance-journey-question"><ClipboardCheck size={22} /><h3>As permissões por tarefa usam validação específica</h3><p>O painel de grants continua como retaguarda orientada para preservar a seleção por atribuição e o catálogo de tarefas.</p><button onClick={onOpenBackoffice}>Abrir painel de permissões <ArrowRight size={16} /></button></div>}
  </section>;
}

function ModuleTaskSelection({ modules, tasks, taskIds, onToggleTask, onToggleAll }: { modules: Named[]; tasks: GovernanceTask[]; taskIds: string[]; onToggleTask: (taskId: string, checked: boolean) => void; onToggleAll: (moduleId: string) => void }) {
  if (!modules.length) return null;
  return <section className="governance-journey-task-selection" aria-label="Tarefas dos módulos selecionados">
    <div><h4>Tarefas dos módulos selecionados</h4><p>O módulo não concede tarefas automaticamente. Escolha as capacidades necessárias para cada módulo.</p></div>
    {modules.map((module) => {
      const moduleTasks = tasks.filter((task) => task.module_id === module.id && task.status === "ATIVA");
      const allSelected = moduleTasks.length > 0 && moduleTasks.every((task) => taskIds.includes(task.id));
      return <fieldset key={module.id}>
        <legend>{label(module)}</legend>
        {moduleTasks.length ? <>
          <button type="button" className="governance-link-button" onClick={() => onToggleAll(module.id)}>{allSelected ? "Desmarcar todas" : "Marcar todas as tarefas ativas"}</button>
          <div className="governance-journey-task-options">{moduleTasks.map((task) => <label className="governance-check" key={task.id}>
            <input type="checkbox" checked={taskIds.includes(task.id)} onChange={(event) => onToggleTask(task.id, event.target.checked)} />
            <span><strong>{task.label}</strong><small>{task.description || "Tarefa do módulo"} · {taskRiskLabel(task.risk)}</small></span>
          </label>)}</div>
        </> : <p className="governance-muted">Não há tarefas ativas no catálogo para este módulo.</p>}
      </fieldset>;
    })}
  </section>;
}

function ReviewCard({ title, rows, onBack, onNext, nextLabel = "Continuar", busy = false, confirm = false, disabled = false }: { title: string; rows: string[][]; onBack: () => void; onNext: () => void | Promise<void>; nextLabel?: string; busy?: boolean; confirm?: boolean; disabled?: boolean }) {
  return <div className="governance-journey-question"><CheckCircle2 size={22} /><h3>{title}</h3><dl className="governance-review-list">{rows.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value || "—"}</dd></div>)}</dl><div className="governance-journey-actions"><button className="secondary" onClick={onBack}>Voltar</button><button disabled={busy || disabled} onClick={onNext}>{busy ? "Executando…" : nextLabel}{confirm ? <CheckCircle2 size={16} /> : <ArrowRight size={16} />}</button></div></div>;
}

function ResultCard({ text, onBack }: { text: string; onBack: () => void }) {
  return <div className="governance-journey-result"><CheckCircle2 size={34} /><h3>Jornada concluída</h3><p>{text}</p><button onClick={onBack}>Voltar à Mesa <ArrowLeft size={16} /></button></div>;
}
