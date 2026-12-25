import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardCheck, KeyRound, MailPlus, Power, Search, ShieldAlert, UserPlus, X } from "lucide-react";
import type { GovernanceJourneyContext, GovernanceJourneyType } from "@/lib/governanceJourneys";
import type { GovernanceInvite } from "@/lib/governanceInvites";
import { reconcileActiveTaskIds, reconcileTaskIds, taskRiskLabel, type GovernanceTask } from "@/lib/governanceTasks";

type User = { user_id: number; name?: string | null; email: string; ativo?: boolean; assignments?: Assignment[] };
type Assignment = { id?: string; role_id?: string; role_label?: string; org_unit_id?: string; org_unit_name?: string; module_ids?: string[]; task_ids?: string[]; active?: boolean; valid_from?: string | null; valid_until?: string | null };
type Named = { id: string; label?: string; name?: string; is_active?: boolean; is_ready?: boolean };
type Invite = GovernanceInvite;
type InlineUnitDraft = { id: string; name: string; code: string; unit_type: string; parent_id: string };
type AssignmentScope = { scope_type: string; scope_key: string };
type AssignmentSaveResult = { ok: boolean; assignmentId?: string; partial?: boolean; retryBlocked?: boolean };

type Props = {
  journey: GovernanceJourneyContext;
  users: User[];
  roles: Named[];
  units: Named[];
  modules: Named[];
  tasks: GovernanceTask[];
  scopes: Array<{ assignment_id: string; scope_type?: string | null; scope_key?: string | null }>;
  catalogReady: boolean;
  catalogError: string;
  invites: Invite[];
  onUpdate: (patch: Partial<GovernanceJourneyContext>) => void;
  onCancel: () => void;
  onInvite: (data: { nome: string; email: string; perfil_municipal: string; role_id: string; org_unit_id: string; module_ids: string[]; task_ids: string[]; creation_mode:"CONVITE"|"TEMPORARIA" }) => Promise<boolean>;
  onReviewInvite: (invite: Invite, decision: "approve" | "reject") => Promise<boolean>;
  onSaveAssignment: (data: { id: string; user_id: string; role_id: string; org_unit_id: string; module_ids: string[]; task_ids: string[]; active: boolean; valid_from: string; valid_until: string | null; justification: string; scopes: AssignmentScope[]; assignmentAlreadySaved: boolean }) => Promise<AssignmentSaveResult>;
  onCreateUnit: (data: { id: string; name: string; code: string; unit_type: string; parent_id: string }) => Promise<Named | null>;
  onSetUserActive: (data: { user_id: number; active: boolean }) => Promise<boolean>;
  onManageAssignments: (userId: number) => void;
  onOpenBackoffice: () => void;
};

const conducted: GovernanceJourneyType[] = ["review-invites", "invite-user", "review-access", "manage-assignment", "manage-user-state", "manage-task-grants", "consult-effective-access"];
function title(type: GovernanceJourneyType) { return ({ "review-invites": "Revisar solicitações de acesso", "invite-user": "Convidar usuário", "review-access": "Resolver acessos", "manage-assignment": "Conceder ou alterar atribuição", "manage-user-state": "Ativar, inativar ou reativar usuário", "manage-task-grants": "Revisar permissões por tarefa", "consult-effective-access": "Consultar acessos efetivos" } as Record<string, string>)[type] || "Jornada de Governança"; }
function label(item: Named) { return item.label || item.name || item.id; }

export function GovernanceJourneyConsole({ journey, users, roles, units, modules, tasks, scopes, catalogReady, catalogError, invites, onUpdate, onCancel, onInvite, onReviewInvite, onSaveAssignment, onCreateUnit, onSetUserActive, onManageAssignments, onOpenBackoffice }: Props) {
  const [step, setStep] = useState(Number(journey.collectedData.consoleStep || 0));
  const [name, setName] = useState(String(journey.collectedData.nome || ""));
  const [email, setEmail] = useState(String(journey.collectedData.email || ""));
  const [creationMode,setCreationMode]=useState<"CONVITE"|"TEMPORARIA">(journey.collectedData.creationMode==="TEMPORARIA"?"TEMPORARIA":"CONVITE");
  const [roleId, setRoleId] = useState(String(journey.collectedData.roleId || ""));
  const [unitId, setUnitId] = useState(String(journey.collectedData.unitId || ""));
  const [moduleIds, setModuleIds] = useState<string[]>(Array.isArray(journey.collectedData.moduleIds) ? journey.collectedData.moduleIds.map(String) : []);
  const [taskIds, setTaskIds] = useState<string[]>(Array.isArray(journey.collectedData.taskIds) ? journey.collectedData.taskIds.map(String) : []);
  const [justification, setJustification] = useState(String(journey.collectedData.justification || ""));
  const [validFrom, setValidFrom] = useState(String(journey.collectedData.validFrom || ""));
  const [validUntil, setValidUntil] = useState(String(journey.collectedData.validUntil || ""));
  const [assignmentActive, setAssignmentActive] = useState(typeof journey.collectedData.assignmentActive === "boolean" ? journey.collectedData.assignmentActive : true);
  const [assignmentMode, setAssignmentMode] = useState<"new" | "existing">(journey.collectedData.assignmentMode === "existing" || journey.selectedIds.assignments?.[0] ? "existing" : "new");
  const [scopeDraft, setScopeDraft] = useState<AssignmentScope[]>(() => {
    const saved = journey.collectedData.scopeDraft;
    if (Array.isArray(saved)) return saved.filter((item): item is AssignmentScope => Boolean(item && typeof item === "object" && typeof (item as AssignmentScope).scope_type === "string" && typeof (item as AssignmentScope).scope_key === "string")).map((item) => ({ scope_type: item.scope_type, scope_key: item.scope_key }));
    const assignmentId = journey.selectedIds.assignments?.[0];
    return scopes.filter((item) => item.assignment_id === assignmentId).map((item) => ({ scope_type: item.scope_type || "ORG_UNIT", scope_key: item.scope_key || "" }));
  });
  const [scopeTypeInput, setScopeTypeInput] = useState(String(journey.collectedData.scopeTypeInput || "ORG_UNIT"));
  const [scopeKeyInput, setScopeKeyInput] = useState(String(journey.collectedData.scopeKeyInput || ""));
  const [savedAssignmentId, setSavedAssignmentId] = useState(String(journey.collectedData.savedAssignmentId || ""));
  const [saveRetryBlocked, setSaveRetryBlocked] = useState(Boolean(journey.collectedData.saveRetryBlocked));
  const [inlineUnitOpen, setInlineUnitOpen] = useState(Boolean(journey.collectedData.inlineUnitOpen));
  const [inlineUnitReview, setInlineUnitReview] = useState(Boolean(journey.collectedData.inlineUnitReview));
  const [inlineUnit, setInlineUnit] = useState<InlineUnitDraft>(() => {
    const saved = journey.collectedData.inlineUnit && typeof journey.collectedData.inlineUnit === "object" ? journey.collectedData.inlineUnit as Partial<InlineUnitDraft> : {};
    return { id: typeof saved.id === "string" ? saved.id : crypto.randomUUID(), name: typeof saved.name === "string" ? saved.name : "", code: typeof saved.code === "string" ? saved.code : "", unit_type: typeof saved.unit_type === "string" ? saved.unit_type : "SECRETARIA", parent_id: typeof saved.parent_id === "string" ? saved.parent_id : "" };
  });
  const [inlineCreatedUnits, setInlineCreatedUnits] = useState<Named[]>([]);
  const [createdInlineUnitId, setCreatedInlineUnitId] = useState(String(journey.collectedData.createdInlineUnitId || ""));
  const [creatingUnit, setCreatingUnit] = useState(false);
  const [selectedInviteId, setSelectedInviteId] = useState(String(journey.selectedIds.invites?.[0] || ""));
  const [selectedUserId, setSelectedUserId] = useState(String(journey.selectedIds.users?.[0] || ""));
  const [selectedAssignmentId, setSelectedAssignmentId] = useState(String(journey.selectedIds.assignments?.[0] || ""));
  const [accessResolution, setAccessResolution] = useState<"reactivate" | "maintenance" | "">(journey.collectedData.accessResolution === "reactivate" || journey.collectedData.accessResolution === "maintenance" ? journey.collectedData.accessResolution : "");
  const [busy, setBusy] = useState(false);
  const selectedInvite = invites.find((item) => item.id === selectedInviteId);
  const selectedUser = users.find((item) => String(item.user_id) === selectedUserId);
  const selectedAssignment = assignmentMode === "existing" ? selectedUser?.assignments?.find((item) => item.id === selectedAssignmentId) : undefined;
  const activeInvites = useMemo(() => invites.filter((item) => !item.status || ["PENDING", "PENDENTE", "PENDING_ADMIN_APPROVAL"].includes(item.status)), [invites]);
  const catalogUnavailable = !catalogReady || Boolean(catalogError);
  const catalogRequired = journey.type === "invite-user" || journey.type === "manage-assignment";
  const selectedModuleRows = modules.filter((module) => moduleIds.includes(module.id));
  const selectedTasks = tasks.filter((task) => taskIds.includes(task.id) && moduleIds.includes(task.module_id));
  const scopeAssignmentId = savedAssignmentId || selectedAssignment?.id || (assignmentMode === "existing" ? selectedAssignmentId : "");
  const currentAssignmentScopes = scopes.filter((scope) => scope.assignment_id === scopeAssignmentId).map((scope) => ({ scope_type: scope.scope_type || "ORG_UNIT", scope_key: scope.scope_key || "" }));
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

  function toggleAllSelectedModuleTasks() {
    const activeIds = tasks.filter((task) => moduleIds.includes(task.module_id) && task.status === "ATIVA").map((task) => task.id);
    if (!activeIds.length) return;
    const allSelected = activeIds.every((id) => taskIds.includes(id));
    setTaskIds((current) => allSelected ? current.filter((id) => !activeIds.includes(id)) : [...new Set([...current, ...activeIds])]);
  }

  function updateScopeDraft(next: AssignmentScope[]) {
    setScopeDraft(next);
    persist(step, { scopeDraft: next });
  }

  function addScope() {
    const scope = { scope_type: scopeTypeInput.trim(), scope_key: scopeKeyInput.trim() };
    if (!scope.scope_type || !scope.scope_key || scopeDraft.some((item) => item.scope_type === scope.scope_type && item.scope_key === scope.scope_key)) return;
    const next = [...scopeDraft, scope];
    setScopeDraft(next);
    setScopeKeyInput("");
    persist(step, { scopeDraft: next, scopeKeyInput: "" });
  }

  function removeScope(scope: AssignmentScope) {
    updateScopeDraft(scopeDraft.filter((item) => item.scope_type !== scope.scope_type || item.scope_key !== scope.scope_key));
  }

  function persist(nextStep: number, overrides: { unitId?: string; inlineUnit?: InlineUnitDraft; inlineUnitOpen?: boolean; inlineUnitReview?: boolean; createdInlineUnitId?: string; scopeDraft?: AssignmentScope[]; scopeTypeInput?: string; scopeKeyInput?: string; savedAssignmentId?: string; saveRetryBlocked?: boolean; accessResolution?: "reactivate" | "maintenance" | "" } = {}) {
    const nextUnitId = overrides.unitId ?? unitId;
    setStep(nextStep);
    onUpdate({
      step: `console_${nextStep}`,
      collectedData: { ...journey.collectedData, consoleStep: nextStep, nome: name, email, creationMode, roleId, unitId: nextUnitId, moduleIds, taskIds, justification, validFrom, validUntil, assignmentActive, assignmentMode, accessResolution: overrides.accessResolution ?? accessResolution, scopeDraft: overrides.scopeDraft ?? scopeDraft, scopeTypeInput: overrides.scopeTypeInput ?? scopeTypeInput, scopeKeyInput: overrides.scopeKeyInput ?? scopeKeyInput, savedAssignmentId: overrides.savedAssignmentId ?? savedAssignmentId, saveRetryBlocked: overrides.saveRetryBlocked ?? saveRetryBlocked, inlineUnit: overrides.inlineUnit || inlineUnit, inlineUnitOpen: overrides.inlineUnitOpen ?? inlineUnitOpen, inlineUnitReview: overrides.inlineUnitReview ?? inlineUnitReview, createdInlineUnitId: overrides.createdInlineUnitId ?? createdInlineUnitId },
      selectedIds: { ...journey.selectedIds, invites: selectedInviteId ? [selectedInviteId] : [], users: selectedUserId ? [selectedUserId] : [], assignments: selectedAssignmentId ? [selectedAssignmentId] : [] },
    });
  }

  async function submitInvite() {
    if (catalogUnavailable) return;
    setBusy(true);
    const ok = await onInvite({ nome: name.trim(), email: email.trim(), creation_mode:creationMode, perfil_municipal: "ADMINISTRATIVO", role_id: roleId, org_unit_id: unitId, module_ids: moduleIds, task_ids: reconcileActiveTaskIds(taskIds, moduleIds, tasks) });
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
    const nextModuleIds = moduleIds;
    setBusy(true);
    const result = await onSaveAssignment({
      id: savedAssignmentId || selectedAssignment?.id || "",
      user_id: selectedUserId,
      role_id: roleId || selectedAssignment?.role_id || "",
      org_unit_id: unitId || selectedAssignment?.org_unit_id || "",
      module_ids: nextModuleIds,
      task_ids: reconcileTaskIds(taskIds, nextModuleIds, tasks),
      active: assignmentActive,
      valid_from: validFrom,
      valid_until: validUntil || null,
      justification: justification.trim(),
      scopes: scopeDraft,
      assignmentAlreadySaved: Boolean(savedAssignmentId),
    });
    setBusy(false);
    if (result.ok) persist(7, { savedAssignmentId: result.assignmentId || savedAssignmentId, saveRetryBlocked: false });
    else if (result.partial && result.assignmentId) {
      setSavedAssignmentId(result.assignmentId);
      setSaveRetryBlocked(false);
      setAssignmentMode("existing");
      setSelectedAssignmentId(result.assignmentId);
      persist(6, { savedAssignmentId: result.assignmentId, saveRetryBlocked: false });
    } else if (result.partial && result.retryBlocked) {
      setSaveRetryBlocked(true);
      persist(6, { saveRetryBlocked: true });
    }
  }

  function selectUser(item: User) {
    setSelectedUserId(String(item.user_id));
    const assignment = item.assignments?.[0];
    setAssignmentMode(assignment ? "existing" : "new");
    setSelectedAssignmentId(assignment?.id || "");
    setRoleId(assignment?.role_id || "");
    setUnitId(assignment?.org_unit_id || "");
    updateModules(assignment?.module_ids || []);
    setTaskIds(assignment?.task_ids || []);
    setValidFrom(assignment?.valid_from || new Date().toISOString().slice(0, 10));
    setValidUntil(assignment?.valid_until || "");
    setAssignmentActive(assignment?.active !== false);
    setJustification("");
    setScopeDraft(assignment?.id ? scopes.filter((scope) => scope.assignment_id === assignment.id).map((scope) => ({ scope_type: scope.scope_type || "ORG_UNIT", scope_key: scope.scope_key || "" })) : []);
    setSavedAssignmentId("");
    setSaveRetryBlocked(false);
  }

  function selectAssignment(assignment?: Assignment) {
    setAssignmentMode(assignment ? "existing" : "new");
    setSelectedAssignmentId(assignment?.id || "");
    setRoleId(assignment?.role_id || "");
    setUnitId(assignment?.org_unit_id || "");
    updateModules(assignment?.module_ids || []);
    setTaskIds(assignment?.task_ids || []);
    setValidFrom(assignment?.valid_from || new Date().toISOString().slice(0, 10));
    setValidUntil(assignment?.valid_until || "");
    setAssignmentActive(assignment?.active !== false);
    setJustification("");
    setScopeDraft(assignment?.id ? scopes.filter((scope) => scope.assignment_id === assignment.id).map((scope) => ({ scope_type: scope.scope_type || "ORG_UNIT", scope_key: scope.scope_key || "" })) : []);
    setSavedAssignmentId("");
    setSaveRetryBlocked(false);
  }

  function updateInlineUnit(patch: Partial<InlineUnitDraft>) {
    const next = { ...inlineUnit, ...patch };
    setInlineUnit(next);
    persist(step, { inlineUnit: next, inlineUnitOpen: true });
  }

  function toggleInlineUnitForm() {
    const nextOpen = !inlineUnitOpen;
    setInlineUnitOpen(nextOpen);
    setInlineUnitReview(false);
    persist(step, { inlineUnitOpen: nextOpen, inlineUnitReview: false });
  }

  async function createUnitInline() {
    if (!inlineUnit.name.trim() || !inlineUnit.code.trim()) return;
    setCreatingUnit(true);
    const created = await onCreateUnit({ ...inlineUnit, name: inlineUnit.name.trim(), code: inlineUnit.code.trim() });
    setCreatingUnit(false);
    if (!created) return;
    setInlineCreatedUnits((current) => [...current.filter((item) => item.id !== created.id), created]);
    setUnitId(created.id);
    setTaskIds([]);
    setCreatedInlineUnitId(created.id);
    setInlineUnitOpen(false);
    setInlineUnitReview(false);
    const nextDraft: InlineUnitDraft = { id: crypto.randomUUID(), name: "", code: "", unit_type: "SECRETARIA", parent_id: "" };
    setInlineUnit(nextDraft);
    persist(step, { unitId: created.id, inlineUnit: nextDraft, inlineUnitOpen: false, inlineUnitReview: false, createdInlineUnitId: created.id });
  }

  const stepNames = journey.type === "review-invites" ? ["Escolher", "Conferir", "Confirmar", "Resultado"] : journey.type === "manage-assignment" ? ["Pessoa", "Atribuição", "Lotação e papel", "Módulos, tarefas e escopos", "Vigência", "Revisão", "Confirmação", "Resultado"] : journey.type === "manage-user-state" ? ["Pessoa", "Atribuições", "Revisão", "Confirmação", "Resultado"] : journey.type === "review-access" ? ["Identificar", "Diagnóstico", "Resolução", "Confirmação", "Resultado"] : ["Identificar", "Definir acesso", "Revisar", "Confirmar", "Resultado"];

  function describeModules(ids: string[]) {
    return ids.length ? ids.map((id) => label(modules.find((item) => item.id === id) || { id })).join(", ") : "Nenhum módulo";
  }

  function describeTasks(ids: string[]) {
    return ids.length ? ids.map((id) => tasks.find((item) => item.id === id)?.label || id).join(", ") : "Nenhuma tarefa";
  }

  function describeScopes(items: AssignmentScope[]) {
    return items.length ? items.map((item) => `${item.scope_type}: ${item.scope_key}`).join("; ") : "Sem escopos específicos cadastrados";
  }

  function describeAssignmentValidity(assignment?: Assignment) {
    if (!assignment) return "Sem atribuição anterior";
    return `${assignment.active === false ? "Inativa" : "Ativa"} · ${assignment.valid_from || "início não informado"} até ${assignment.valid_until || "sem data final"}`;
  }

  const unitOptions = [...new Map([...units.filter((item) => item.is_active !== false), ...inlineCreatedUnits].map((item) => [item.id, item])).values()];
  const inlineUnitReviewRows: string[][] = createdInlineUnitId === unitId ? [["Unidade criada nesta jornada", label(unitOptions.find((item) => item.id === unitId) || { id: unitId })]] : [];

  return <section className="governance-journey-console" aria-labelledby="governance-console-title">
    <header className="governance-journey-console__header"><div><span className="governance-section-kicker">Jornada conduzida</span><h2 id="governance-console-title">{title(journey.type)}</h2><p>Uma decisão por vez. O servidor continua validando autorização, regras e auditoria.</p></div><button type="button" className="governance-icon-button" onClick={onCancel} aria-label="Cancelar jornada"><X size={18} /></button></header>
    <div className="governance-journey-steps">{stepNames.map((item, index) => <span key={item} className={index === step ? "is-current" : index < step ? "is-done" : ""}><b>{index + 1}</b>{item}</span>)}</div>
    {journey.error && <div className="governance-alert governance-alert--error">{journey.error}</div>}
    {catalogRequired && catalogUnavailable && <div className="governance-alert governance-alert--error" role="alert">{catalogError || "O catálogo de módulos e tarefas ainda está carregando. Aguarde antes de continuar."}</div>}

    {journey.type === "invite-user" && <>
      {step === 0 && <div className="governance-journey-question"><UserPlus size={22} /><h3>Quem deve receber o acesso?</h3><p>Começaremos pela identidade da pessoa. Os campos são validados antes de avançar.</p><label>Nome completo<input value={name} onChange={(event) => setName(event.target.value)} autoFocus /></label><label>E-mail institucional<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /><small>Informe um endereço de e-mail válido.</small></label><label>Como a pessoa receberá o acesso?<select value={creationMode} onChange={event=>setCreationMode(event.target.value as "CONVITE"|"TEMPORARIA")}><option value="CONVITE">Convite por e-mail</option><option value="TEMPORARIA">Senha provisória (24 horas)</option></select></label><button disabled={!name.trim() || !email.includes("@")} onClick={() => persist(1)}>Continuar <ArrowRight size={16} /></button></div>}
      {step === 1 && <div className="governance-journey-question"><KeyRound size={22} /><h3>Qual acesso inicial deve ser preparado?</h3><label>Papel<select value={roleId} onChange={(event) => {setRoleId(event.target.value);setTaskIds([]);}}><option value="">Selecione</option>{roles.filter((item) => item.is_active !== false).map((item) => <option key={item.id} value={item.id}>{label(item)}</option>)}</select></label><label>Unidade<select value={unitId} onChange={(event) => {setUnitId(event.target.value);setTaskIds([]);}}><option value="">Selecione</option>{units.filter((item) => item.is_active !== false).map((item) => <option key={item.id} value={item.id}>{label(item)}</option>)}</select></label><fieldset><legend>Módulos liberados</legend>{modules.filter((item) => item.is_ready !== false).map((item) => <label className="governance-check" key={item.id}><input type="checkbox" checked={moduleIds.includes(item.id)} onChange={(event) => toggleModule(item.id, event.target.checked)} />{label(item)}</label>)}</fieldset><ModuleTaskSelection modules={selectedModuleRows} tasks={tasks} taskIds={taskIds} onToggleTask={toggleTask} onToggleAll={toggleModuleTasks} onToggleAllModules={toggleAllSelectedModuleTasks} />{!tasks.length && <p className="governance-muted">O catálogo de tarefas ainda não retornou itens. O convite poderá prosseguir sem tarefas selecionadas.</p>}<div className="governance-journey-actions"><button className="secondary" onClick={() => persist(0)}>Voltar</button><button disabled={!roleId || !unitId || !moduleIds.length || catalogUnavailable} onClick={() => persist(2)}>Revisar <ArrowRight size={16} /></button></div></div>}
      {step === 2 && <ReviewCard title="Confira antes de enviar" rows={[["Pessoa", `${name} · ${email}`],["Papel", label(roles.find((item) => item.id === roleId) || { id: roleId })],["Unidade", label(units.find((item) => item.id === unitId) || { id: unitId })],["Módulos", selectedModuleRows.map(label).join(", ")],["Tarefas", selectedTasks.length ? selectedTasks.map((task) => `${task.label} (${label(modules.find((module) => module.id === task.module_id) || { id: task.module_id })})`).join(", ") : "Nenhuma tarefa selecionada"]]} onBack={() => persist(1)} onNext={() => persist(3)} />}
      {step === 3 && <ReviewCard title="Confirmação explícita" rows={[["Operação", creationMode==="TEMPORARIA"?"Criar conta e exibir senha provisória uma única vez":"Enviar convite e registrar atribuição inicial"],["Escopo", `${moduleIds.length} módulo(s) e ${reconcileActiveTaskIds(taskIds, moduleIds, tasks).length} tarefa(s)`],["Consequência", "A pessoa deverá completar o primeiro acesso para obter as permissões atribuídas."]]} onBack={() => persist(2)} onNext={submitInvite} busy={busy} confirm disabled={catalogUnavailable} nextLabel={creationMode==="TEMPORARIA"?"Criar usuário":"Enviar convite"} />}
      {step === 4 && <ResultCard text="Cadastro criado. O usuário deve concluir o primeiro acesso antes de acessar os módulos." onBack={onCancel} />}
    </>}

    {journey.type === "review-invites" && <>
      {step === 0 && <div className="governance-journey-question"><MailPlus size={22} /><h3>Qual solicitação será revisada?</h3>{activeInvites.length === 0 ? <p>Não há solicitações pendentes.</p> : <div className="governance-choice-list">{activeInvites.map((item) => <button key={item.id} className={selectedInviteId === item.id ? "is-selected" : ""} onClick={() => setSelectedInviteId(item.id)}><strong>{item.invitee_name}</strong><small>{item.invitee_email} · {[...new Set(item.accesses.map((access) => access.role_label || access.role_id).filter(Boolean))].join(", ") || "Papel não informado"}</small></button>)}</div>}<button disabled={!selectedInviteId} onClick={() => persist(1)}>Conferir <ArrowRight size={16} /></button></div>}
      {step === 1 && selectedInvite && <ReviewCard title="Dados da solicitação" rows={[["Pessoa", `${selectedInvite.invitee_name} · ${selectedInvite.invitee_email}`],["Módulos", selectedInvite.accesses.map((access) => access.module_label || access.module_id).join(", ") || "Não informado"],["Papel", [...new Set(selectedInvite.accesses.map((access) => access.role_label || access.role_id).filter(Boolean))].join(", ") || "Não informado"],["Unidade", [...new Set(selectedInvite.accesses.map((access) => access.org_unit_name || access.org_unit_id).filter(Boolean))].join(", ") || "Não informada"],["Tarefas", String(selectedInvite.requested_tasks.length)]]} onBack={() => persist(0)} onNext={() => persist(2)} />}
      {step === 2 && selectedInvite && <div className="governance-journey-question"><ShieldAlert size={22} /><h3>Qual decisão deve ser registrada?</h3><p>A aprovação administrativa efetiva o acesso solicitado pelo fluxo delegado; o aceite do convite continua sendo um estado separado. A decisão será enviada à RPC existente e ficará na auditoria de Governança.</p><div className="governance-journey-actions"><button className="secondary" onClick={() => persist(1)}>Voltar</button><button disabled={busy} onClick={() => review("reject")} className="danger">Rejeitar</button><button disabled={busy} onClick={() => review("approve")}>Aprovar <CheckCircle2 size={16} /></button></div></div>}
      {step === 4 && <ResultCard text="Decisão registrada com sucesso." onBack={onCancel} />}
    </>}

    {journey.type === "review-access" && <>
      {step === 0 && <div className="governance-journey-question"><Search size={22} /><h3>Quem você quer analisar?</h3><div className="governance-choice-list">{users.map((item) => <button key={item.user_id} className={selectedUserId === String(item.user_id) ? "is-selected" : ""} onClick={() => setSelectedUserId(String(item.user_id))}><strong>{item.name || item.email}</strong><small>{item.email} · {item.assignments?.length || 0} atribuição(ões)</small></button>)}</div><button disabled={!selectedUserId} onClick={() => persist(1)}>Analisar acesso <ArrowRight size={16} /></button></div>}
      {step === 1 && selectedUser && <div className="governance-journey-question"><h3>Diagnóstico do acesso</h3><p>Confira a conta, a origem das atribuições e a validade antes de escolher uma resolução.</p><div className="governance-card-list"><article className="governance-list-card"><div><strong>{selectedUser.name || "Sem nome"}</strong><small>{selectedUser.email}</small><small>Conta: {selectedUser.ativo === false ? "Inativa — não libera acesso efetivo" : "Ativa"}</small><small>Atribuições: {selectedUser.assignments?.length || 0}</small></div><span className={`governance-pill ${selectedUser.ativo === false ? "governance-pill--amber" : "governance-pill--green"}`}>{selectedUser.ativo === false ? "Conta inativa" : "Conta ativa"}</span></article>{(selectedUser.assignments || []).map((assignment, index) => { const modulesText = (assignment.module_ids || []).map((id) => label(modules.find((item) => item.id === id) || { id })).join(", ") || "Nenhum módulo"; const tasksText = (assignment.task_ids || []).map((id) => label(tasks.find((item) => item.id === id) || { id })).join(", ") || "Nenhuma tarefa"; const inactive = assignment.active === false; const expired = Boolean(assignment.valid_until && assignment.valid_until < new Date().toISOString().slice(0, 10)); return <article className="governance-list-card" key={assignment.id || `diagnosis-${index}`}><div><strong>{assignment.role_label || assignment.role_id || "Papel não identificado"}</strong><small>Unidade: {assignment.org_unit_name || assignment.org_unit_id || "não identificada"}</small><small>Módulos: {modulesText}</small><small>Tarefas: {tasksText}</small><small>Vigência: {assignment.valid_from || "início não informado"} até {assignment.valid_until || "sem data final"}</small><small>Escopos: a atribuição não informa escopo específico nesta consulta.</small>{(inactive || expired || !assignment.module_ids?.length) && <small className="governance-consistency-warning">Problema: {inactive ? "atribuição inativa" : expired ? "vigência encerrada" : "nenhum módulo vinculado"}.</small>}</div><span className={`governance-pill ${inactive || expired || !assignment.module_ids?.length ? "governance-pill--amber" : "governance-pill--green"}`}>{inactive || expired || !assignment.module_ids?.length ? "Revisar" : "Configurada"}</span></article>; })}{(selectedUser.assignments || []).length === 0 && <p className="governance-muted">Nenhuma atribuição encontrada. A conta não possui origem de acesso para revisar.</p>}</div><div className="governance-journey-actions"><button className="secondary" onClick={() => persist(0)}>Voltar</button><button onClick={() => persist(2)}>Ver próximo passo <ArrowRight size={16} /></button></div></div>}
      {step === 2 && selectedUser && <div className="governance-journey-question"><h3>Próximo passo recomendado</h3><p>{selectedUser.ativo === false ? "A conta está inativa; reativá-la é uma alteração sensível e exige confirmação explícita." : (selectedUser.assignments || []).length === 0 ? "Não há atribuição para produzir acesso. A manutenção deve definir papel, unidade, módulos, tarefas e vigência." : "A conta está ativa. Se o acesso esperado não aparece, revise a atribuição, sua validade e seus módulos antes de qualquer nova concessão."}</p><div className="governance-journey-actions"><button className="secondary" onClick={() => persist(1)}>Voltar</button>{selectedUser.ativo === false && <button onClick={() => { setAccessResolution("reactivate"); persist(3, { accessResolution: "reactivate" }); }}>Preparar reativação <ArrowRight size={16} /></button>}<button onClick={() => { setAccessResolution("maintenance"); persist(3, { accessResolution: "maintenance" }); }}>{(selectedUser.assignments || []).length ? "Corrigir atribuições" : "Configurar atribuição"} <ArrowRight size={16} /></button></div></div>}
      {step === 3 && selectedUser && accessResolution === "reactivate" && <ReviewCard title="Confirmação explícita" rows={[["Ação", "Reativar usuário"],["Pessoa", `${selectedUser.name || selectedUser.email} · ${selectedUser.email}`],["Impacto", `A RPC atualizará a conta e as ${selectedUser.assignments?.length || 0} atribuições vinculadas.`],["Auditoria", "A alteração será registrada pelo callback server-side de Governança."]]} onBack={() => persist(2)} onNext={async () => { setBusy(true); const ok = await onSetUserActive({ user_id: selectedUser.user_id, active: true }); setBusy(false); if (ok) persist(4); }} busy={busy} confirm nextLabel="Confirmar e reativar usuário" />}
      {step === 3 && selectedUser && accessResolution === "maintenance" && <ReviewCard title="Encaminhar para manutenção" rows={[["Pessoa", `${selectedUser.name || selectedUser.email} · ${selectedUser.email}`],["Próximo passo", "Abrir a retaguarda de atribuições para corrigir papel, unidade, módulos, tarefas, escopos ou vigência."],["Gravação", "Nenhuma alteração será gravada nesta confirmação."],["Retomada", "A seleção e o diagnóstico permanecem serializados na jornada."]]} onBack={() => persist(2)} onNext={() => { persist(4); onManageAssignments(selectedUser.user_id); }} confirm nextLabel="Abrir manutenção de atribuições" />}
      {step === 4 && selectedUser && <ResultCard text={accessResolution === "reactivate" ? "Reativação concluída pelo servidor. A conta e as atribuições serão recarregadas." : "Diagnóstico concluído e encaminhado para a manutenção de atribuições. Nenhuma alteração foi gravada nesta jornada."} onBack={onCancel} />}
    </>}

    {journey.type === "consult-effective-access" && <>
      {step === 0 && <div className="governance-journey-question"><Search size={22} /><h3>Quem você quer analisar?</h3><div className="governance-choice-list">{users.map((item) => <button key={item.user_id} className={selectedUserId === String(item.user_id) ? "is-selected" : ""} onClick={() => setSelectedUserId(String(item.user_id))}><strong>{item.name || item.email}</strong><small>{item.email} · {item.assignments?.length || 0} atribuição(ões)</small></button>)}</div><button disabled={!selectedUserId} onClick={() => persist(1)}>Analisar acesso <ArrowRight size={16} /></button></div>}
      {step === 1 && selectedUser && <ReviewCard title="Leitura do acesso efetivo" rows={[["Pessoa", `${selectedUser.name || "Sem nome"} · ${selectedUser.email}`],["Estado", selectedUser.ativo === false ? "Usuário inativo" : "Usuário ativo"],["Atribuições", selectedUser.assignments?.map((assignment) => `${assignment.role_label || assignment.role_id || "papel"} · ${assignment.org_unit_name || assignment.org_unit_id || "unidade"}`).join("; ") || "Nenhuma atribuição"]]} onBack={() => persist(0)} onNext={() => persist(4)} nextLabel="Concluir consulta" />}
      {step === 4 && <ResultCard text="Consulta concluída. Nenhuma alteração foi gravada." onBack={onCancel} />}
    </>}


    {journey.type === "manage-user-state" && <>
      {step === 0 && <div className="governance-journey-question"><Power size={22} /><h3>Qual conta será ativada ou inativada?</h3><p>O estado da conta e o estado das atribuições são exibidos separadamente. A operação altera a conta e as atribuições vinculadas pelo contrato server-side existente.</p><div className="governance-choice-list">{users.map((item) => <button key={item.user_id} className={selectedUserId === String(item.user_id) ? "is-selected" : ""} onClick={() => setSelectedUserId(String(item.user_id))}><strong>{item.name || item.email}</strong><small>{item.email} · {item.ativo === false ? "Conta inativa" : "Conta ativa"} · {item.assignments?.length || 0} atribuição(ões)</small></button>)}</div><button disabled={!selectedUserId} onClick={() => persist(1)}>Conferir atribuições <ArrowRight size={16} /></button></div>}
      {step === 1 && selectedUser && <div className="governance-journey-question"><h3>Atribuições que acompanham a mudança de estado</h3><p>{selectedUser.ativo === false ? "A conta está inativa. Reativá-la também altera o estado das atribuições vinculadas conforme a RPC existente." : "Inativar a conta também altera o estado das atribuições vinculadas conforme a RPC existente."} A lista abaixo será atualizada novamente após a gravação.</p><div className="governance-card-list">{(selectedUser.assignments || []).map((assignment, index) => <article className="governance-list-card" key={assignment.id || `lifecycle-${index}`}><div><strong>{assignment.role_label || roles.find((item) => item.id === assignment.role_id)?.label || "Atribuição sem papel identificado"}</strong><small>{assignment.org_unit_name || units.find((item) => item.id === assignment.org_unit_id)?.name || "Unidade não identificada"} · {(assignment.module_ids || []).map((id) => label(modules.find((item) => item.id === id) || { id })).join(", ") || "Nenhum módulo"}</small><small>{assignment.valid_from || "Início não informado"} até {assignment.valid_until || "sem data final"}</small></div><span className={`governance-pill ${assignment.active === false ? "governance-pill--gray" : "governance-pill--green"}`}>{assignment.active === false ? "Atribuição inativa" : "Atribuição ativa"}</span></article>)}{(selectedUser.assignments || []).length === 0 && <p className="governance-muted">Nenhuma atribuição está vinculada a esta conta.</p>}</div><div className="governance-journey-actions"><button className="secondary" onClick={() => persist(0)}>Voltar</button><button onClick={() => persist(2)}>Revisar mudança de estado <ArrowRight size={16} /></button></div></div>}
      {step === 2 && selectedUser && <ReviewCard title="Revise a alteração proposta" rows={[["Pessoa", `${selectedUser.name || selectedUser.email} · ${selectedUser.email}`],["Estado atual", selectedUser.ativo === false ? "Inativo" : "Ativo"],["Estado proposto", selectedUser.ativo === false ? "Ativo · reativação" : "Inativo · suspensão"],["Atribuições vinculadas", `${selectedUser.assignments?.length || 0} registro(s); ${(selectedUser.assignments || []).filter((assignment) => assignment.active !== false).length} atualmente ativo(s) e ${(selectedUser.assignments || []).filter((assignment) => assignment.active === false).length} inativo(s)`],["Preservação", "A jornada não encerra nem exclui atribuições. Ela usa a RPC de estado existente; os vínculos permanecem associados e serão recarregados pelo servidor."],["Validação", "Proteções contra auto-inativação e desativação do último administrador continuam no servidor."]]} onBack={() => persist(1)} onNext={() => persist(3)} nextLabel="Continuar para confirmação" />}
      {step === 3 && selectedUser && <ReviewCard title="Confirmação explícita" rows={[["Ação", selectedUser.ativo === false ? "Reativar usuário" : "Inativar usuário"],["Pessoa", `${selectedUser.name || selectedUser.email} · ${selectedUser.email}`],["Estado novo", selectedUser.ativo === false ? "Ativo" : "Inativo"],["Impacto confirmado", `A RPC atualiza o estado da conta e das ${selectedUser.assignments?.length || 0} atribuições vinculadas. A operação não remove os registros.`],["Próximo passo", "Após confirmar, os dados serão recarregados. Você poderá revisar cada atribuição na jornada de manutenção."]]} onBack={() => persist(2)} onNext={async () => { setBusy(true); const ok = await onSetUserActive({ user_id: selectedUser.user_id, active: selectedUser.ativo === false }); setBusy(false); if (ok) persist(4); }} busy={busy} confirm nextLabel={selectedUser.ativo === false ? "Confirmar e reativar usuário" : "Confirmar e inativar usuário"} />}
      {step === 4 && selectedUser && <div className="governance-journey-result"><CheckCircle2 size={34} /><h3>Estado atualizado pelo servidor</h3><p>A conta e as atribuições vinculadas foram atualizadas e recarregadas. Você pode revisar ou manter cada atribuição sem encerrar o histórico.</p><div className="governance-journey-actions"><button type="button" className="secondary" onClick={onCancel}>Voltar à Mesa <ArrowLeft size={16} /></button><button type="button" onClick={() => onManageAssignments(selectedUser.user_id)}>Manter atribuições <ArrowRight size={16} /></button></div></div>}
    </>}

    {journey.type === "manage-assignment" && <>
      {step === 0 && <div className="governance-journey-question"><KeyRound size={22} /><h3>Quem receberá a configuração de acesso?</h3><p>Selecione uma pessoa. Contas inativas podem ter atribuições existentes mantidas, mas não recebem acesso efetivo enquanto a conta permanecer inativa.</p><div className="governance-choice-list">{users.map((item) => <button key={item.user_id} className={selectedUserId === String(item.user_id) ? "is-selected" : ""} onClick={() => selectUser(item)}><strong>{item.name || item.email}</strong><small>{item.email} · {item.ativo === false ? "Conta inativa · " : "Conta ativa · "}{item.assignments?.length || 0} atribuição(ões)</small></button>)}</div><button disabled={!selectedUserId || (selectedUser?.ativo === false && !(selectedUser.assignments || []).length)} onClick={() => persist(1)}>Continuar <ArrowRight size={16} /></button></div>}
      {step === 1 && selectedUser && <div className="governance-journey-question"><h3>Qual atribuição será configurada?</h3><p>Escolha uma atribuição existente para alterá-la ou inicie uma nova. A conta inativa não libera acesso efetivo; alterações só persistem após a confirmação final.</p><div className="governance-choice-list">{(selectedUser.assignments || []).map((assignment, index) => <button key={assignment.id || `assignment-${index}`} className={assignmentMode === "existing" && selectedAssignmentId === assignment.id ? "is-selected" : ""} onClick={() => selectAssignment(assignment)}><strong>{assignment.role_label || roles.find((item) => item.id === assignment.role_id)?.label || "Atribuição existente"}</strong><small>{assignment.org_unit_name || units.find((item) => item.id === assignment.org_unit_id)?.name || "Unidade não identificada"} · {describeAssignmentValidity(assignment)} · {(assignment.module_ids || []).length} módulo(s)</small></button>)}<button className={assignmentMode === "new" ? "is-selected" : ""} onClick={() => selectAssignment()} disabled={selectedUser.ativo === false}><strong>Criar nova atribuição</strong><small>{selectedUser.ativo === false ? "Reative a conta antes de criar uma nova atribuição." : "Definir novo vínculo organizacional, módulos, tarefas e vigência."}</small></button></div><div className="governance-journey-actions"><button className="secondary" onClick={() => persist(0)}>Voltar</button><button disabled={!selectedUserId || (assignmentMode === "existing" && !selectedAssignment)} onClick={() => persist(2)}>Definir lotação e papel <ArrowRight size={16} /></button></div></div>}
      {step === 2 && <div className="governance-journey-question">
        <h3>Onde a pessoa trabalha e qual papel exerce?</h3>
        <p>A lotação organizacional não restringe automaticamente os módulos que podem ser selecionados na próxima etapa.</p>
        <label>Papel organizacional<select value={roleId} onChange={(event) => {setRoleId(event.target.value);setTaskIds([]);}}><option value="">Selecione</option>{roles.filter((item) => item.is_active !== false).map((item) => <option key={item.id} value={item.id}>{label(item)}</option>)}</select></label>
        <label>Secretaria, departamento ou unidade<select value={unitId} onChange={(event) => {setUnitId(event.target.value);setTaskIds([]);}}><option value="">Selecione</option>{unitOptions.map((item) => <option key={item.id} value={item.id}>{label(item)}</option>)}</select></label>
        <button type="button" className="governance-link-button" onClick={toggleInlineUnitForm}>{inlineUnitOpen ? "Fechar criação de unidade" : "A unidade não existe? Criar sem sair da jornada"}</button>
        {inlineUnitOpen && !inlineUnitReview && <fieldset>
          <legend>Nova unidade organizacional</legend>
          <label>Nome da unidade<input value={inlineUnit.name} onChange={(event) => updateInlineUnit({ name: event.target.value })} /></label>
          <label>Código da unidade<input value={inlineUnit.code} onChange={(event) => updateInlineUnit({ code: event.target.value })} /></label>
          <label>Tipo<select value={inlineUnit.unit_type} onChange={(event) => updateInlineUnit({ unit_type: event.target.value })}><option value="SECRETARIA">Secretaria</option><option value="DEPARTAMENTO">Departamento</option><option value="DIVISAO">Divisão</option><option value="UNIDADE">Unidade</option></select></label>
          <label>Unidade superior<select value={inlineUnit.parent_id} onChange={(event) => updateInlineUnit({ parent_id: event.target.value })}><option value="">Sem unidade superior</option>{unitOptions.map((item) => <option key={item.id} value={item.id}>{label(item)}</option>)}</select></label>
          <p className="governance-muted">A RPC validará o tipo e a unidade superior. A nova unidade será selecionada automaticamente e os demais dados da jornada permanecerão no formulário.</p>
          <button type="button" disabled={!inlineUnit.name.trim() || !inlineUnit.code.trim()} onClick={() => { setInlineUnitReview(true); persist(step, { inlineUnitReview: true }); }}>Revisar criação da unidade <ArrowRight size={16} /></button>
        </fieldset>}
        {inlineUnitOpen && inlineUnitReview && <ReviewCard title="Confirme a criação da unidade" rows={[["Nome", inlineUnit.name.trim()], ["Código", inlineUnit.code.trim()], ["Tipo", ({ SECRETARIA: "Secretaria", DEPARTAMENTO: "Departamento", DIVISAO: "Divisão", UNIDADE: "Unidade" } as Record<string, string>)[inlineUnit.unit_type] || inlineUnit.unit_type], ["Unidade superior", inlineUnit.parent_id ? label(unitOptions.find((item) => item.id === inlineUnit.parent_id) || { id: inlineUnit.parent_id }) : "Nenhuma"], ["Persistência", "Esta confirmação gravará a unidade imediatamente por uma RPC separada. Se a atribuição falhar depois, a unidade continuará cadastrada."]]} onBack={() => { setInlineUnitReview(false); persist(step, { inlineUnitReview: false }); }} onNext={createUnitInline} busy={creatingUnit} confirm disabled={!inlineUnit.name.trim() || !inlineUnit.code.trim()} nextLabel="Confirmar e criar unidade" />}
        <p className="governance-muted">A hierarquia e a validade da unidade serão validadas pelo servidor ao gravar a atribuição.</p>
        <div className="governance-journey-actions"><button className="secondary" onClick={() => persist(1)}>Voltar</button><button disabled={!roleId || !unitId} onClick={() => persist(3)}>Escolher módulos <ArrowRight size={16} /></button></div>
      </div>}
      {step === 3 && <div className="governance-journey-question"><h3>Quais módulos, tarefas e áreas serão concedidos?</h3><p>Escolher um módulo não concede tarefas automaticamente. Você pode selecionar tarefas individualmente, por módulo ou todas as tarefas ativas dos módulos escolhidos.</p><fieldset><legend>Módulos disponíveis</legend>{modules.filter((item) => item.is_ready !== false || moduleIds.includes(item.id)).map((item) => <label className="governance-check" key={item.id}><input type="checkbox" checked={moduleIds.includes(item.id)} disabled={item.is_ready === false && moduleIds.includes(item.id)} onChange={(event) => toggleModule(item.id, event.target.checked)} />{label(item)}{item.is_ready === false && <small> · legado, preservado nesta atribuição</small>}</label>)}</fieldset><ModuleTaskSelection modules={selectedModuleRows} tasks={tasks} taskIds={taskIds} onToggleTask={toggleTask} onToggleAll={toggleModuleTasks} onToggleAllModules={toggleAllSelectedModuleTasks} />{!moduleIds.length && <p className="governance-muted">Selecione pelo menos um módulo. Nenhuma tarefa será concedida implicitamente.</p>}
        <fieldset className="governance-assignment-scope-editor"><legend>Escopo opcional da atribuição</legend><p className="governance-muted">Cada escopo será validado pelo servidor. Sem itens, nenhum escopo específico será incluído nesta proposta.</p><div className="governance-form-grid"><label>Tipo de escopo<select value={scopeTypeInput} onChange={(event) => { setScopeTypeInput(event.target.value); persist(step, { scopeTypeInput: event.target.value }); }}><option value="ORG_UNIT">Unidade organizacional</option><option value="SECRETARIAT">Secretaria</option><option value="MODULE">Módulo</option><option value="CUSTOM">Personalizado</option></select></label><label>Chave do escopo<input value={scopeKeyInput} onChange={(event) => { setScopeKeyInput(event.target.value); persist(step, { scopeKeyInput: event.target.value }); }} placeholder="Código ou identificador validado pelo servidor" /></label><button type="button" disabled={!scopeTypeInput.trim() || !scopeKeyInput.trim()} onClick={addScope}>Adicionar escopo</button></div><div className="governance-scope-list">{scopeDraft.map((scope) => <div className="governance-list-card" key={`${scope.scope_type}:${scope.scope_key}`}><span>{scope.scope_type} · {scope.scope_key}</span><button type="button" className="governance-link-button" onClick={() => removeScope(scope)}>Remover da proposta</button></div>)}{scopeDraft.length === 0 && <small className="governance-muted">Nenhum escopo específico proposto.</small>}</div></fieldset>
        {selectedAssignment&&!moduleIds.length&&<p className="governance-feedback governance-feedback--warning">Todos os módulos e tarefas serão retirados se o papel permitir. Se exigir módulo, encerre a atribuição para manter o histórico.</p>}<div className="governance-journey-actions"><button className="secondary" onClick={() => persist(2)}>Voltar</button><button disabled={(!selectedAssignment&&!moduleIds.length) || catalogUnavailable} onClick={() => persist(4)}>Definir vigência <ArrowRight size={16} /></button></div></div>}
      {step === 4 && <div className="governance-journey-question"><h3>Quando a atribuição deve valer?</h3><label>Início da vigência<input type="date" value={validFrom} onChange={(event) => setValidFrom(event.target.value)} /></label><label>Fim da vigência <small>(opcional)</small><input type="date" value={validUntil} min={validFrom || undefined} onChange={(event) => setValidUntil(event.target.value)} /></label><label className="governance-check"><input type="checkbox" checked={assignmentActive} onChange={(event) => setAssignmentActive(event.target.checked)} />Atribuição ativa</label><label>Justificativa administrativa<textarea value={justification} onChange={(event) => setJustification(event.target.value)} placeholder="Explique o motivo da concessão ou alteração." /></label>{selectedUser?.ativo === false && <p className="governance-alert governance-alert--error">A conta está inativa. A alteração desta atribuição não libera acesso efetivo até a reativação da conta pelo fluxo de estado.</p>}<p className="governance-muted">A justificativa é obrigatória. O servidor validará vigência, unidade, papel, módulos e tarefas antes de persistir.</p><div className="governance-journey-actions"><button className="secondary" onClick={() => persist(3)}>Voltar</button><button disabled={!validFrom || Boolean(validUntil && validUntil < validFrom) || !justification.trim() || catalogUnavailable} onClick={() => persist(5)}>Revisar alterações <ArrowRight size={16} /></button></div></div>}
      {step === 5 && <ReviewCard title="Compare o estado atual com a alteração proposta" rows={[["Pessoa", `${selectedUser?.name || selectedUser?.email || "—"} · ${selectedUser?.email || ""}`],["Operação", selectedAssignment ? "Alterar atribuição existente" : "Criar nova atribuição"],["Papel", `${selectedAssignment?.role_label || roles.find((item) => item.id === selectedAssignment?.role_id)?.label || "Sem atribuição"} → ${label(roles.find((item) => item.id === roleId) || { id: roleId })}`],["Lotação", `${selectedAssignment?.org_unit_name || units.find((item) => item.id === selectedAssignment?.org_unit_id)?.name || "Sem atribuição"} → ${label(units.find((item) => item.id === unitId) || { id: unitId })}`],...inlineUnitReviewRows,["Módulos", `${describeModules(selectedAssignment?.module_ids || [])} → ${describeModules(moduleIds)}`],["Tarefas", `${describeTasks(selectedAssignment?.task_ids || [])} → ${describeTasks(reconcileTaskIds(taskIds, moduleIds, tasks))}`],["Escopos", `${describeScopes(currentAssignmentScopes)} → ${describeScopes(scopeDraft)}`],["Estado e vigência", `${describeAssignmentValidity(selectedAssignment)} → ${assignmentActive ? "Ativa" : "Inativa"} · ${validFrom} até ${validUntil || "sem data final"}`],["Justificativa", justification]]} onBack={() => persist(4)} onNext={() => persist(6)} nextLabel="Continuar para confirmação" />}
      {step === 6 && <ReviewCard
        title="Confirmação explícita da alteração"
        rows={[
          ["Ação", selectedAssignment ? "Gravar alterações nesta atribuição" : "Criar e gravar uma nova atribuição"],
          ["Pessoa", `${selectedUser?.name || selectedUser?.email || "—"} (${selectedUser?.email || ""})`],
          ["Papel e lotação", `${label(roles.find((item) => item.id === roleId) || { id: roleId })} · ${label(unitOptions.find((item) => item.id === unitId) || { id: unitId })}`],
          ["Módulos", describeModules(moduleIds)],
          ["Tarefas", describeTasks(reconcileTaskIds(taskIds, moduleIds, tasks))],
          ["Escopos propostos", describeScopes(scopeDraft)],
          ["Estado e vigência", `${assignmentActive ? "Ativa" : "Inativa"} · de ${validFrom} até ${validUntil || "sem data final"}`],
          ["Unidade criada nesta jornada", createdInlineUnitId ? (createdInlineUnitId === unitId ? "Já criada e selecionada; não faz parte da gravação atômica da atribuição." : "Uma unidade foi criada anteriormente, mas não está selecionada nesta atribuição.") : "Nenhuma nova unidade foi criada nesta jornada."],
          ["Impacto", "A RPC protegida validará e persistirá atribuição, módulos, tarefas, vigência e justificativa; o acesso efetivo depende do resultado do servidor."],
          ["Gravação dos escopos", saveRetryBlocked ? "A atribuição foi salva, mas a resposta não trouxe seu ID. A repetição está bloqueada para evitar duplicidade; confira a retaguarda." : "Os escopos são alterados por RPC protegida separada após salvar a atribuição. Se uma chamada falhar, a jornada preserva o ID e permite retomar sem recriar a atribuição."],
        ]}
        onBack={() => persist(5)} onNext={saveAssignment} busy={busy} confirm disabled={catalogUnavailable || saveRetryBlocked} disableBack={Boolean(savedAssignmentId) || saveRetryBlocked}
        nextLabel={saveRetryBlocked ? "Repetição bloqueada" : savedAssignmentId ? "Tentar novamente a sincronização" : selectedAssignment ? "Confirmar e salvar alterações" : "Confirmar e criar atribuição"}
      />}
      {step === 7 && <ResultCard text="O servidor confirmou a atribuição e as alterações de escopo propostas (se houver). Consulte os acessos efetivos após o recarregamento para verificar o resultado calculado." onBack={onCancel} />}
    </>}

    {journey.type === "manage-task-grants" && <div className="governance-journey-question"><ClipboardCheck size={22} /><h3>As permissões por tarefa usam validação específica</h3><p>O painel de grants continua como retaguarda orientada para preservar a seleção por atribuição e o catálogo de tarefas.</p><button onClick={onOpenBackoffice}>Abrir painel de permissões <ArrowRight size={16} /></button></div>}
  </section>;
}

function ModuleTaskSelection({ modules, tasks, taskIds, onToggleTask, onToggleAll, onToggleAllModules }: { modules: Named[]; tasks: GovernanceTask[]; taskIds: string[]; onToggleTask: (taskId: string, checked: boolean) => void; onToggleAll: (moduleId: string) => void; onToggleAllModules: () => void }) {
  if (!modules.length) return null;
  const activeTaskIds = tasks.filter((task) => modules.some((module) => module.id === task.module_id) && task.status === "ATIVA").map((task) => task.id);
  const allSelected = activeTaskIds.length > 0 && activeTaskIds.every((id) => taskIds.includes(id));
  return <section className="governance-journey-task-selection" aria-label="Tarefas dos módulos selecionados">
    <div><h4>Tarefas dos módulos selecionados</h4><p>O módulo não concede tarefas automaticamente. Escolha as capacidades necessárias para cada módulo.</p><button type="button" className="governance-link-button" disabled={!activeTaskIds.length} onClick={onToggleAllModules}>{allSelected ? "Desmarcar todas as tarefas ativas dos módulos" : "Marcar todas as tarefas ativas dos módulos"}</button></div>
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

function ReviewCard({ title, rows, onBack, onNext, nextLabel = "Continuar", busy = false, confirm = false, disabled = false, disableBack = false }: { title: string; rows: string[][]; onBack: () => void; onNext: () => void | Promise<void>; nextLabel?: string; busy?: boolean; confirm?: boolean; disabled?: boolean; disableBack?: boolean }) {
  return <div className="governance-journey-question"><CheckCircle2 size={22} /><h3>{title}</h3><dl className="governance-review-list">{rows.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value || "—"}</dd></div>)}</dl><div className="governance-journey-actions"><button className="secondary" onClick={onBack} disabled={disableBack}>{disableBack ? "Atribuição salva" : "Voltar"}</button><button disabled={busy || disabled} onClick={onNext}>{busy ? "Executando…" : nextLabel}{confirm ? <CheckCircle2 size={16} /> : <ArrowRight size={16} />}</button></div></div>;
}

function ResultCard({ text, onBack }: { text: string; onBack: () => void }) {
  return <div className="governance-journey-result"><CheckCircle2 size={34} /><h3>Jornada concluída</h3><p>{text}</p><button onClick={onBack}>Voltar à Mesa <ArrowLeft size={16} /></button></div>;
}
