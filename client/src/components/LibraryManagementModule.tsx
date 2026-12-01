import { FormEvent, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, BarChart3, Bell, BookOpen, Check, ChevronDown, ChevronRight, CircleAlert, ClipboardList, Clock3, Edit3, FileText, Info, Library, Plus, Printer, RefreshCw, Search, Settings2, Shield, UserRound, Users, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getInventoryPage, getInventoryProgress } from "@/lib/libraryInventoryView";
import { buildLibraryCirculationCsv, getLibraryReportData } from "@/lib/libraryReportView";
import { filterAuditRows, filterNotificationRows, getAuditDetailsText, isNotificationRead } from "@/lib/libraryGovernanceView";
import { buildLeitorPayload, buildPessoaPayload, canSubmitReader } from "@/lib/libraryReaderForm";

type Row = Record<string, any>;
type Tab = "painel" | "livros" | "autores" | "editoras" | "categorias" | "exemplares" | "localizacao" | "leitores" | "emprestimos" | "devolucoes" | "reservas" | "bloqueios" | "inventario" | "relatorios" | "configuracoes" | "auditoria" | "ajuda";
type Props = { user: any; onBack: () => void; onLogout: () => void };
const tabs: { key: Tab; label: string; icon: any }[] = [
  { key: "painel", label: "Painel", icon: BarChart3 }, { key: "livros", label: "Livros", icon: BookOpen }, { key: "autores", label: "Autores", icon: UserRound }, { key: "editoras", label: "Editoras", icon: Library }, { key: "categorias", label: "Categorias", icon: ClipboardList }, { key: "exemplares", label: "Exemplares", icon: FileText }, { key: "localizacao", label: "Estantes e prateleiras", icon: Library }, { key: "leitores", label: "Leitores", icon: Users }, { key: "emprestimos", label: "Empréstimos", icon: ChevronRight }, { key: "devolucoes", label: "Devoluções", icon: Check }, { key: "reservas", label: "Reservas", icon: ClipboardList }, { key: "bloqueios", label: "Bloqueios", icon: Shield }, { key: "inventario", label: "Inventário", icon: FileText }, { key: "relatorios", label: "Relatórios", icon: BarChart3 }, { key: "configuracoes", label: "Configurações", icon: Settings2 }, { key: "auditoria", label: "Auditoria", icon: Shield }, { key: "ajuda", label: "Ajuda", icon: CircleAlert },
];
const text = (e: any) => { const message = String(e?.message || ""); return /tenant|saas|backend|legad|supabase|rpc|trigger|rls|sql|schema|permission denied|violates|relation|function .* does not exist/i.test(message) ? "Não foi possível concluir a operação. Verifique os dados informados ou procure a equipe responsável." : message || "Não foi possível concluir a operação."; };
const statusLabel = (value: any) => { const labels: Record<string, string> = { ATIVO: "Ativo", INATIVO: "Inativo", SUSPENSO: "Suspenso", ABERTO: "Em aberto", PARCIAL: "Parcial", ATRASADO: "Atrasado", DEVOLVIDO: "Devolvido", DISPONIVEL: "Disponível", EM_EXECUCAO: "Em andamento", CONCLUIDO: "Concluído", CANCELADO: "Cancelado", PENDENTE: "Pendente", LIDO: "Conferido", RESOLVIDO: "Resolvido" }; return labels[String(value)] || String(value || "—").replaceAll("_", " "); };
const normalizeLibrarySearch = (value: any) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
const reservationStatusText = (value: any) => {
  const status = String(value ?? "").toUpperCase();
  if (status === "ATIVA") return "Ativa";
  if (status === "AGUARDANDO_RETIRADA") return "Aguardando retirada";
  return statusLabel(value);
};
const nameOf = (u: any) => u?.user_metadata?.full_name || u?.user_metadata?.name || u?.email?.split("@")[0] || "Usuário";
const date = (v: any) => v ? new Date(String(v).includes("T") ? v : `${v}T12:00:00`).toLocaleDateString("pt-BR") : "—";
const dayKey = (v: any) => v ? new Date(v).toLocaleDateString("en-CA") : "";
const time = (v: any) => v ? new Date(v).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—";

export function LibraryManagementModule({ user, onBack, onLogout }: Props) {
  const [tab, setTab] = useState<Tab>("painel"); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null); const [search, setSearch] = useState("");
  const [books, setBooks] = useState<Row[]>([]); const [activeReaderCount, setActiveReaderCount] = useState(0); const [readerNames, setReaderNames] = useState<Record<string, string>>({}); const [refreshKey, setRefreshKey] = useState(0); const [copies, setCopies] = useState<Row[]>([]); const [loans, setLoans] = useState<Row[]>([]); const [loanItems, setLoanItems] = useState<Row[]>([]); const [authors, setAuthors] = useState<Row[]>([]); const [publishers, setPublishers] = useState<Row[]>([]); const [categories, setCategories] = useState<Row[]>([]); const [shelves, setShelves] = useState<Row[]>([]); const [racks, setRacks] = useState<Row[]>([]); const [reservations, setReservations] = useState<Row[]>([]); const [inventories, setInventories] = useState<Row[]>([]); const [inventoryItems, setInventoryItems] = useState<Row[]>([]); const [audit, setAudit] = useState<Row[]>([]); const [notifications, setNotifications] = useState<Row[]>([]); const [config, setConfig] = useState<Row>({});
  const [editing, setEditing] = useState<Row | null>(null); const [form, setForm] = useState<string | null>(null); const [initialReaderId, setInitialReaderId] = useState<number | null>(null); const [initialReader, setInitialReader] = useState<Row | null>(null); const [pendingPessoa, setPendingPessoa] = useState<Row | null>(null); const [confirm, setConfirm] = useState<{ title: string; message: string; action: () => Promise<void> } | null>(null); const [bookAuthors, setBookAuthors] = useState<Row[]>([]); const [bookCategories, setBookCategories] = useState<Row[]>([]); const [documents, setDocuments] = useState<Row[]>([]); const [blocks, setBlocks] = useState<Row[]>([]); const [profile, setProfile] = useState<Row | null>(null); const [authorized, setAuthorized] = useState<boolean | null>(null); const setError = (e: any) => setNotice({ kind: "error", text: text(e) });
  const activeTabRef = useRef(tab);
  activeTabRef.current = tab;
  const load = async (options?: { background?: boolean }) => {
    if (!options?.background && activeTabRef.current !== "inventario") setLoading(true);
    const q = async (table: string) => supabase.from(table).select("*").limit(1000);
    const [b, readerSummary, c, l, li, a, p, g, es, pr, rs, bl, inv, invItems, au, nt, docs, la, lc, cf] = await Promise.all([
      q("bib_livros"),
      supabase.rpc("bib_listar_leitores", { p_termo: null, p_status: "ATIVO", p_limite: 1, p_offset: 0 }),
      q("bib_exemplares"), q("bib_emprestimos"), q("bib_emprestimo_itens"), q("bib_autores"), q("bib_editoras"), q("bib_categorias"), q("bib_estantes"), q("bib_prateleiras"), q("bib_reservas"), q("bib_bloqueios"), q("bib_inventarios"), q("bib_inventario_itens"), q("bib_auditoria"), q("bib_notificacoes"), q("bib_documentos"), q("bib_livro_autores"), q("bib_livro_categorias"), q("bib_configuracoes"),
    ]);
    const me = await supabase.from("usuarios").select("id,uuid,perfil,ativo,orgao_id").eq("uuid", user?.id).maybeSingle();
    const access = await supabase.rpc("bib_pode_acessar");
    const readerIds = [...new Set([...(l.data || []), ...(rs.data || []), ...(bl.data || [])].map((row: Row) => Number(row.leitor_id)).filter((id: number) => Number.isInteger(id) && id > 0))];
    const nameBatches: number[][] = [];
    for (let index = 0; index < readerIds.length; index += 500) nameBatches.push(readerIds.slice(index, index + 500));
    const nameResults = await Promise.all(nameBatches.map((ids) => supabase.rpc("bib_resolver_nomes_leitores", { p_leitor_ids: ids })));
    const resolvedNames = Object.fromEntries(nameResults.flatMap((result) => (result.data || []).map((row: Row) => [String(row.leitor_id), String(row.nome_exibicao || "")])));

    setAuthorized(access.data === true);
    setBooks(b.data || []);
    setActiveReaderCount(Number(readerSummary.data?.[0]?.total_count || 0));
    setReaderNames(resolvedNames);
    setCopies(c.data || []); setLoans(l.data || []); setLoanItems(li.data || []); setAuthors(a.data || []); setPublishers(p.data || []); setCategories(g.data || []); setRacks(es.data || []); setShelves(pr.data || []); setReservations(rs.data || []); setBlocks(bl.data || []); setInventories(inv.data || []); setInventoryItems(invItems.data || []); setAudit(au.data || []); setNotifications(nt.data || []); setDocuments(docs.data || []); setBookAuthors(la.data || []); setBookCategories(lc.data || []); setConfig(cf.data?.[0] || {}); setProfile(me.data || null);
    const first = [b, readerSummary, c, l, li, a, p, g, es, pr, rs, bl, inv, invItems, au, nt, docs, la, lc, cf, access, ...nameResults].find((result: any) => result.error);
    if (first?.error) setError(first.error);
    setRefreshKey((value) => value + 1);
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => { setSearch(""); setEditing(null); setForm(null); setNotice(null); setConfirm(null); if (tab !== "emprestimos" && tab !== "devolucoes") { setInitialReaderId(null); setInitialReader(null); } }, [tab]);
  useEffect(() => { const channel = supabase.channel(`biblioteca-circulacao-${user?.id || "session"}`).on("postgres_changes", { event: "*", schema: "public", table: "bib_emprestimos" }, () => void load()).on("postgres_changes", { event: "*", schema: "public", table: "bib_emprestimo_itens" }, () => void load()).on("postgres_changes", { event: "*", schema: "public", table: "bib_exemplares" }, () => void load()).subscribe(); return () => { void supabase.removeChannel(channel); }; }, [user?.id]);
  const canManage = authorized === true; const activeBooks = books.filter((x) => x.ativo !== false); const available = copies.filter((x) => x.situacao === "DISPONIVEL" && x.ativo !== false); const overdue = loans.filter((x) => ["ABERTO", "PARCIAL", "ATRASADO"].includes(x.status) && x.prazo_devolucao && new Date(x.prazo_devolucao) < new Date()); const bookTitle = (id: any) => books.find((x) => x.id === id)?.titulo || `Livro #${id}`; const readerName = (id: any) => id === null || id === undefined ? "" : readerNames[String(id)] || "";
  const save = async (table: string, payload: Row, id?: any) => { if (table === "bib_leitores") return setError({ message: "As inscrições da Biblioteca só podem ser alteradas pela operação autorizada." }); setBusy(true); const r = id ? await supabase.from(table).update(payload).eq("id", id) : await supabase.from(table).insert(payload); setBusy(false); if (r.error) setError(r.error); else { setNotice({ kind: "ok", text: id ? "Cadastro atualizado." : "Cadastro criado." }); setForm(null); setEditing(null); await load(); } };
  const toggle = (table: string, row: Row, field = "ativo") => {
    const next = field === "status" ? (row.status === "ATIVO" ? "INATIVO" : "ATIVO") : (row[field] === false);
    setConfirm({
      title: next === "INATIVO" || next === false ? "Confirmar inativação" : "Confirmar alteração",
      message: "Deseja realmente alterar o status deste cadastro?",
      action: async () => {
        setBusy(true);
        let result: any;
        if (table === "bib_leitores") {
          result = await supabase.rpc("bib_alterar_status_leitor", {
            p_leitor_id: Number(row.id),
            p_status: next,
          });
        } else {
          result = await supabase.from(table).update({ [field]: next }).eq("id", row.id);
        }
        setBusy(false);
        if (result.error) setError(result.error);
        else { setNotice({ kind: "ok", text: "Cadastro alterado com sucesso." }); await load(); }
      },
    });
  };
  const submitBook = async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const d = new FormData(e.currentTarget); const payload = { titulo: String(d.get("titulo") || "").trim(), subtitulo: String(d.get("subtitulo") || "").trim() || null, isbn: String(d.get("isbn") || "").trim() || null, editora_id: d.get("editora_id") ? Number(d.get("editora_id")) : null, ano_publicacao: Number(d.get("ano") || 0) || null, edicao: String(d.get("edicao") || "").trim() || null, idioma: String(d.get("idioma") || "Português"), numero_paginas: Number(d.get("paginas") || 0) || null, sinopse: String(d.get("sinopse") || "").trim() || null, ativo: editing?.ativo !== false }; setBusy(true); const result = editing ? await supabase.from("bib_livros").update(payload).eq("id", editing.id).select("id").single() : await supabase.from("bib_livros").insert(payload).select("id").single(); if (result.error) { setBusy(false); return setError(result.error); } const livroId = result.data.id; const authorIds = d.getAll("autor_id").map(Number).filter(Boolean); const categoryIds = d.getAll("categoria_id").map(Number).filter(Boolean); const oldA = await supabase.from("bib_livro_autores").delete().eq("livro_id", livroId); const oldC = await supabase.from("bib_livro_categorias").delete().eq("livro_id", livroId); if (oldA.error || oldC.error) { setBusy(false); return setError(oldA.error || oldC.error); } if (authorIds.length) { const r = await supabase.from("bib_livro_autores").insert(authorIds.map((autor_id, ordem) => ({ livro_id: livroId, autor_id, ordem: ordem + 1 }))); if (r.error) { setBusy(false); return setError(r.error); } } if (categoryIds.length) { const r = await supabase.from("bib_livro_categorias").insert(categoryIds.map((categoria_id) => ({ livro_id: livroId, categoria_id }))); if (r.error) { setBusy(false); return setError(r.error); } } setBusy(false); setNotice({ kind: "ok", text: editing ? "Livro e associações atualizados." : "Livro e associações cadastrados." }); setForm(null); setEditing(null); await load(); };
  const submitReader = async (d: FormData) => {
    const pessoaId = String(d.get("pessoa_id") || "").trim();
    const payload = buildLeitorPayload(d);
    if (editing?.id) {
      setBusy(true);
      const result = await supabase.rpc("bib_atualizar_leitor", {
        p_leitor_id: Number(editing.id),
        p_codigo_carteirinha: payload.codigo_carteirinha,
        p_tipo_leitor: payload.tipo_leitor,
        p_status: payload.status,
        p_observacoes: payload.observacoes,
        p_telefone: payload.telefone,
        p_email: payload.email,
      });
      setBusy(false);
      if (result.error) return setError(result.error);
      setNotice({ kind: "ok", text: "Inscrição atualizada." });
      setForm(null);
      setEditing(null);
      await load();
      return;
    }
    if (!pessoaId) {
      setNotice({ kind: "error", text: "Selecione uma pessoa do cadastro compartilhado antes de criar a inscrição." });
      return;
    }
    setBusy(true);
    const result = await supabase.rpc("bib_criar_leitor", {
      p_pessoa_id: pessoaId,
      p_codigo_carteirinha: payload.codigo_carteirinha,
      p_tipo_leitor: payload.tipo_leitor,
      p_status: payload.status,
      p_observacoes: payload.observacoes,
      p_telefone: payload.telefone,
      p_email: payload.email,
    });
    setBusy(false);
    if (result.error) return setError(result.error);
    setNotice({ kind: "ok", text: `Inscrição ${result.data?.codigo_carteirinha || `#${result.data?.id}`} criada para ${result.data?.nome || "a pessoa selecionada"}.` });
    setForm(null);
    setEditing(null);
    setPendingPessoa(null);
    await load();
  };
  const openNew = () => { setEditing(null); setPendingPessoa(null); setForm(tab); }; const initials = nameOf(user).split(" ").slice(0, 2).map((x: string) => x[0]).join("").toUpperCase();
  const avatarUrl = user?.user_metadata?.avatar_url || user?.user_metadata?.picture || user?.user_metadata?.picture_url || user?.user_metadata?.photoURL || user?.identities?.[0]?.identity_data?.avatar_url || "";
  return <div className="dashboard-shell library-shell">
      <header className="app-header library-app-header">
        <button className="header-back-button library-header-back" type="button" onClick={onBack}>
          <ArrowLeft size={15} aria-hidden="true" /> Voltar aos módulos
        </button>
        <div className="library-header-context">
          <span>Secretaria de Cultura e Turismo</span>
          <strong>Biblioteca Municipal</strong>
        </div>
        <div className="user-menu">
          <div className="user-copy">
            <strong>{nameOf(user)}</strong>
            <span>{user?.email}</span>
          </div>
          {avatarUrl ? (
            <img className="user-avatar" src={avatarUrl} alt={`Foto de ${nameOf(user)}`} />
          ) : (
            <div className="user-avatar user-avatar--initials" aria-label={`Avatar de ${nameOf(user)}`}>
              {initials}
            </div>
          )}
          <button className="user-menu-button" type="button" aria-label="Sair da conta" onClick={onLogout}>
            <ChevronDown size={17} aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="library-operations-body"><LibrarySidebar tab={tab} setTab={setTab} /><main className="library-main"><div className="library-main-content">
        {tab === "painel" && authorized && (
          <div className="library-dashboard-heading">
            <div>
              <span className="library-page-kicker">Central operacional</span>
              <h1>Visão geral</h1>
            </div>
            <button className="library-refresh" type="button" onClick={() => void load()}>
              <RefreshCw size={15} aria-hidden="true" /> Atualizar painel
            </button>
          </div>
        )}
        {tab === "painel" && authorized && (
          <div className="library-metrics" aria-label="Indicadores da Biblioteca">
            <Metric icon={BookOpen} value={activeBooks.length} label="Livros ativos" tone="purple" />
            <Metric icon={Users} value={activeReaderCount} label="Leitores ativos" tone="blue" />
            <Metric icon={Check} value={available.length} label="Exemplares disponíveis" tone="green" />
            <Metric icon={CircleAlert} value={overdue.length} label="Em atraso" tone="orange" />
          </div>
        )}
        {notice && <FeedbackModal notice={notice} onClose={() => setNotice(null)} />} {confirm && <ConfirmModal confirm={confirm} busy={busy} onCancel={() => setConfirm(null)} onConfirm={async () => { const action = confirm.action; setConfirm(null); await action(); }} />}{loading ? <div className="library-empty"><RefreshCw className="spin" size={22} /> Carregando dados da Biblioteca...</div> : !authorized ? <LibraryAccessDenied onBack={onBack} /> : <Content user={user} tab={tab} setTab={setTab} search={search} setSearch={setSearch} busy={busy} openNew={openNew} form={form} editing={editing} setEditing={setEditing} setForm={setForm} books={books} activeReaderCount={activeReaderCount} refreshKey={refreshKey} initialReaderId={initialReaderId} initialReader={initialReader} setInitialReader={setInitialReader} copies={copies} loans={loans} loanItems={loanItems} authors={authors} publishers={publishers} categories={categories} racks={racks} shelves={shelves} reservations={reservations} inventories={inventories} inventoryItems={inventoryItems} audit={audit} notifications={notifications} documents={documents} blocks={blocks} bookAuthors={bookAuthors} bookCategories={bookCategories} profile={profile} canManage={canManage} config={config} activeBooks={activeBooks} setConfirm={setConfirm} pendingPessoa={pendingPessoa} setPendingPessoa={setPendingPessoa} setInitialReaderId={setInitialReaderId} available={available} overdue={overdue} bookTitle={bookTitle} readerName={readerName} save={save} toggle={toggle} submitBook={submitBook} submitReader={submitReader} setNotice={setNotice} load={load} />}<footer className="library-footer"><span><Settings2 size={14} /> Operações registradas com segurança e histórico completo</span><button type="button" onClick={onLogout}>Sair da conta</button></footer></div></main></div></div>;
}
function LibraryAccessDenied(p: { onBack: () => void }) { return <section className="library-panel library-access-denied"><Shield size={28} /><span className="section-kicker">Acesso institucional</span><h2>Acesso restrito à Biblioteca Municipal</h2><p>Este módulo está disponível apenas para usuários autorizados da Secretaria de Cultura e Turismo.</p><button type="button" onClick={p.onBack}>Voltar às secretarias</button></section>; }

function Content(p: any) {
  const { tab } = p;
  if (tab === "painel") return <Dashboard {...p} />;
  if (tab === "ajuda") return <Help {...p} />;
  if (tab === "configuracoes") return <ConfigPanel {...p} />;
  if (tab === "auditoria") return <AuditPanel {...p} />;
  if (tab === "inventario") return <InventoryPanel {...p} />;
  if (tab === "reservas") return <ReservationsPanel {...p} />;
  if (tab === "bloqueios") return <BlocksPanel {...p} />;
  if (tab === "relatorios") return <ReportsPanel {...p} />;
  if (tab === "localizacao") return <LocationPanel {...p} />;
  if (tab === "emprestimos" || tab === "devolucoes") return <LoansPanel {...p} mode={tab} />;
  if (["autores", "editoras", "categorias"].includes(tab)) return <EntityPanel {...p} kind={tab} />;
  if (tab === "exemplares") return <CopiesPanel {...p} />;
  if (tab === "leitores") return <ReadersPanel {...p} />;
  return <BooksPanel {...p} />;
}
function LibrarySidebar({ tab, setTab }: { tab: Tab; setTab: (tab: Tab) => void }) {
  return (
    <aside className="library-sidebar" aria-label="Navegação da Biblioteca Municipal">
      <div className="library-sidebar-label">Serviços da Biblioteca</div>
      <nav aria-label="Serviços">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            title={label}
            aria-label={label}
            aria-current={tab === key ? "page" : undefined}
            className={tab === key ? "is-active" : ""}
            onClick={() => setTab(key)}
          >
            <Icon size={17} aria-hidden="true" />
            <span><strong>{label}</strong></span>
          </button>
        ))}
      </nav>
    </aside>
  );
}
function Header({ title, description, search, setSearch, action, actionLabel, actionIcon: ActionIcon = Plus, searchLabel, actionDisabled, showSearch = true }: any) {
  return (
    <header className="library-toolbar">
      <div>
        <h1 aria-describedby={description ? "library-screen-description" : undefined}>{title}</h1>
        {description && <p className="library-screen-description" id="library-screen-description">{description}</p>}
      </div>
      {(showSearch || action) && (
        <div className="library-toolbar-actions">
          {showSearch && <label><Search size={15} aria-hidden="true" /><input aria-label={searchLabel || `Buscar ${String(title || "registros").toLowerCase()}`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar..." /></label>}
          {action && <button type="button" className="library-primary" disabled={actionDisabled} onClick={action}><ActionIcon size={15} /> {actionLabel}</button>}
        </div>
      )}
    </header>
  );
}
function Metric({ icon: Icon, value, label, tone }: any) { return <div className={`library-metric library-metric--${tone}`}><span><Icon size={19} /></span><strong>{value}</strong><small>{label}</small></div>; }
function Dashboard(p: any) {
  const recent = p.loans.slice(0, 6);
  const today = dayKey(new Date());
  const loansToday = p.loans.filter((x: Row) => dayKey(x.data_retirada) === today);
  const returnsToday = p.loanItems.filter((x: Row) => dayKey(x.data_devolucao) === today);
  const activeLoans = p.loans.filter((x: Row) => ["ABERTO", "PARCIAL", "ATRASADO"].includes(x.status));
  const liveRows = [
    ...loansToday.map((x: Row) => ({ key: `loan-${x.id}`, label: "Empréstimo registrado", detail: `${p.readerName(x.leitor_id)} · ${time(x.data_retirada)}`, tone: "blue" })),
    ...returnsToday.map((x: Row) => ({ key: `return-${x.id}`, label: "Devolução registrada", detail: `Exemplar #${x.exemplar_id} · ${time(x.data_devolucao)}`, tone: "green" })),
  ].sort((a, b) => b.detail.localeCompare(a.detail)).slice(0, 5);

  return (
    <section className="library-dashboard">
      <div className="library-routine-actions">
        <div className="library-routine-heading"><h2>Atalhos operacionais</h2></div>
        <div className="library-routine-action-list">
          <button type="button" onClick={() => p.setTab("emprestimos")}><Users size={16} /><span><strong>Novo atendimento</strong><small>Empréstimo ou consulta de leitor</small></span><ChevronRight size={15} /></button>
          <button type="button" onClick={() => p.setTab("devolucoes")}><Check size={16} /><span><strong>Registrar devolução</strong><small>Encerrar ou atualizar circulação</small></span><ChevronRight size={15} /></button>
          <button type="button" onClick={() => p.setTab("livros")}><BookOpen size={16} /><span><strong>Gerenciar acervo</strong><small>Obras, exemplares e catálogo</small></span><ChevronRight size={15} /></button>
          <button type="button" onClick={() => p.setTab("inventario")}><ClipboardList size={16} /><span><strong>Iniciar inventário</strong><small>Conferir o acervo físico</small></span><ChevronRight size={15} /></button>
        </div>
      </div>
      <div className="library-live-panel">
        <div className="library-live-heading">
          <div><h2>Circulação em tempo real</h2></div>
          <span className="library-live-status"><i /> Ao vivo</span>
        </div>
        <div className="library-live-grid">
          <LiveMetric icon={ChevronRight} value={loansToday.length} label="Empréstimos hoje" tone="blue" />
          <LiveMetric icon={Check} value={returnsToday.length} label="Devoluções hoje" tone="green" />
          <LiveMetric icon={BookOpen} value={activeLoans.length} label="Em circulação" tone="purple" />
        </div>
        <div className="library-live-activity">
          {liveRows.length ? liveRows.map((row) => <div className="library-live-row" key={row.key}><span className={`library-live-dot library-live-dot--${row.tone}`} /><span><strong>{row.label}</strong><small>{row.detail}</small></span></div>) : <span className="library-muted">Nenhuma movimentação registrada hoje.</span>}
        </div>
      </div>
      <div className="library-dashboard-grid">
        <div className="library-dashboard-card">
          <div className="library-card-heading"><h2>Empréstimos recentes</h2></div>
          {recent.length ? recent.map((x: Row) => <div className="library-activity" key={x.id}><span className="activity-dot" /><div><strong>{p.readerName(x.leitor_id)}</strong><small>{x.codigo || `#${x.id}`} · prazo {date(x.prazo_devolucao)}</small></div><span className="library-pill library-pill--blue">{statusLabel(x.status)}</span></div>) : <p className="library-muted">Nenhum empréstimo registrado.</p>}
        </div>
        <div className="library-dashboard-card">
          <div className="library-card-heading"><h2>Disponibilidade do acervo</h2><BookOpen size={19} aria-hidden="true" /></div>
          <div className="library-progress-row"><span>Exemplares disponíveis</span><strong>{p.available.length} / {p.copies.length}</strong></div>
          <div className="library-progress"><i style={{ width: `${p.copies.length ? Math.round(p.available.length / p.copies.length * 100) : 0}%` }} /></div>
          <p className="library-muted">O inventário e a localização física podem ser acessados nas abas específicas.</p>
        </div>
      </div>
    </section>
  );
}
function LiveMetric(p: any) { const Icon = p.icon; return <div className={`library-live-metric library-live-metric--${p.tone}`}><span><Icon size={17} /></span><strong>{p.value}</strong><small>{p.label}</small></div>; }
function Shortcut({ icon: Icon, title, value }: any) { return <div className="library-shortcut"><span><Icon size={18} /></span><div><strong>{title}</strong><small>{value}</small></div></div>; }
function Pagination({ page, total, onChange, pageSize = 25 }: { page: number; total: number; onChange: (page: number) => void; pageSize?: number }) { const pages = Math.max(1, Math.ceil(total / pageSize)); if (total <= pageSize) return null; return <div className="library-pagination"><span>Mostrando {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} de {total}</span><div><button type="button" disabled={page === 1} onClick={() => onChange(page - 1)}>Anterior</button><strong>Página {page} de {pages}</strong><button type="button" disabled={page === pages} onClick={() => onChange(page + 1)}>Próxima</button></div></div>; }
function BooksPanel(p: any) {
  const [page, setPage] = useState(1);
  const query = String(p.search ?? "").trim().toLowerCase();
  const filtered = p.books.filter((x: Row) =>
    `${x.titulo ?? ""} ${x.isbn ?? ""}`.toLowerCase().includes(query)
  );

  useEffect(() => setPage(1), [query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / 25));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * 25, currentPage * 25);

  return (
    <section className="library-panel library-books-panel">
      <Header
        title="Catálogo bibliográfico"
        description="Obras, dados bibliográficos, editora, autores, categorias e status."
        search={p.search}
        setSearch={p.setSearch}
        action={p.openNew}
        actionLabel="Novo livro"
      />
      {p.form === "livros" && (
        <LibraryModal onClose={() => p.setForm(null)}>
          <BookForm {...p} />
        </LibraryModal>
      )}
      {filtered.length > 0 ? (
        <div className="library-card-grid">
          {rows.map((x: Row) => (
            <article className="library-record-card" key={x.id}>
              <div className="record-icon record-icon--purple"><BookOpen size={21} /></div>
              <div className="record-body">
                <span className="record-chip">#{x.id} · {x.ativo === false ? "Inativo" : "Ativo"}</span>
                <h3>{x.titulo}</h3>
                <p>
                  {[x.subtitulo, x.isbn && `ISBN ${x.isbn}`, x.ano_publicacao, x.idioma]
                    .filter(Boolean)
                    .join(" · ") || "Sem dados complementares"}
                </p>
              </div>
              <div className="record-actions">
                <button type="button" onClick={() => { p.setEditing(x); p.setForm("livros"); }}>
                  <Edit3 size={15} /> Editar
                </button>
                <button type="button" onClick={() => void p.toggle("bib_livros", x)}>
                  {x.ativo === false ? "Reativar" : "Inativar"}
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty
          label={query ? "Nenhum livro corresponde à busca." : "Nenhum livro cadastrado."}
          action={p.openNew}
        />
      )}
      <Pagination page={currentPage} total={filtered.length} onChange={setPage} />
    </section>
  );
}
function BookForm(p: any) { const x = p.editing || {}; return <form className="library-form" onSubmit={p.submitBook}><div className="library-form-head"><div><span className="section-kicker">Catálogo completo</span><h3>{p.editing ? "Editar livro" : "Novo livro"}</h3></div><button type="button" onClick={() => p.setForm(null)}><X size={16} /></button></div><div className="library-form-grid"><label>Título *<input required name="titulo" defaultValue={x.titulo || ""} /></label><label>Subtítulo<input name="subtitulo" defaultValue={x.subtitulo || ""} /></label><label>ISBN<input name="isbn" defaultValue={x.isbn || ""} /></label><label>Editora<select name="editora_id" defaultValue={x.editora_id || ""}><option value="">Não informada</option>{p.publishers.map((v: Row) => <option key={v.id} value={v.id}>{v.nome}</option>)}</select></label><label>Ano<input name="ano" type="number" min="0" defaultValue={x.ano_publicacao || ""} /></label><label>Edição<input name="edicao" defaultValue={x.edicao || ""} /></label><label>Idioma<input name="idioma" defaultValue={x.idioma || "Português"} /></label><label>Páginas<input name="paginas" type="number" min="0" defaultValue={x.numero_paginas || ""} /></label><label className="library-form-wide">Sinopse<textarea name="sinopse" defaultValue={x.sinopse || ""} /></label><label>Autores *<select multiple required name="autor_id" defaultValue={p.bookAuthors.filter((v: Row) => v.livro_id === x.id).map((v: Row) => String(v.autor_id))} size={4}>{p.authors.filter((v: Row) => v.ativo !== false).map((v: Row) => <option key={v.id} value={v.id}>{v.nome}</option>)}</select></label><label>Categorias<select multiple name="categoria_id" defaultValue={p.bookCategories.filter((v: Row) => v.livro_id === x.id).map((v: Row) => String(v.categoria_id))} size={4}>{p.categories.filter((v: Row) => v.ativo !== false).map((v: Row) => <option key={v.id} value={v.id}>{v.nome}</option>)}</select></label></div>{x.id && <AttachmentPanel {...p} entity="LIVRO" entityId={x.id} />}<div className="library-form-actions"><button type="button" onClick={() => p.setForm(null)}>Cancelar</button><button className="library-primary" disabled={p.busy} type="submit"><Check size={15} /> Salvar livro</button></div></form>; }
function ReadersPanel(p: any) {
  const [selectedReader, setSelectedReader] = useState<Row | null>(null);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const query = String(p.search ?? "").trim();
  const currentPage = Math.max(page, 1);

  useEffect(() => setPage(1), [query]);
  useEffect(() => {
    let active = true;
    setListLoading(true);
    setListError(null);
    const timer = window.setTimeout(() => {
      void supabase.rpc("bib_listar_leitores", {
        p_termo: query || null,
        p_status: null,
        p_limite: 25,
        p_offset: (currentPage - 1) * 25,
      }).then(({ data, error }) => {
        if (!active) return;
        const pageRows = (data || []) as Row[];
        setRows(error ? [] : pageRows);
        setTotal(error ? 0 : Number(pageRows[0]?.total_count || 0));
        setListError(error ? text(error) : null);
        setListLoading(false);
      });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, currentPage, p.refreshKey]);

  return (
    <section className="library-panel library-readers-panel">
      <Header
        title="Leitores e atendimento"
        description="Inscrições paginadas com dados essenciais; informações completas só são carregadas ao abrir um leitor."
        search={p.search}
        setSearch={p.setSearch}
        searchLabel="Buscar leitores por nome, CPF ou e-mail"
        action={p.openNew}
        actionLabel="Novo leitor"
      />
      {p.form === "leitores" && (
        <LibraryModal labelledBy="reader-form-title" onClose={() => p.setForm(null)}>
          <ReaderForm {...p} />
        </LibraryModal>
      )}
      {selectedReader && (
        <LibraryModal
          ariaLabel={`Atendimento 360° para ${selectedReader.nome_exibicao}`}
          onClose={() => { setSelectedReader(null); p.setInitialReaderId(null); p.setInitialReader(null); }}
        >
          <Reader360 reader={selectedReader} {...p} close={() => { setSelectedReader(null); p.setInitialReaderId(null); p.setInitialReader(null); }} />
        </LibraryModal>
      )}
      {listError ? <p className="library-flow-empty">{listError}</p> : listLoading ? (
        <div className="library-empty"><RefreshCw className="spin" size={20} /> Carregando leitores…</div>
      ) : rows.length ? (
        <Table headers={["Leitor", "Tipo", "Contato", "Situação", "Ações"]}>
          {rows.map((x: Row) => (
            <tr key={x.id}>
              <td><strong>{x.nome_exibicao}</strong><small>{x.cpf_mascarado || x.codigo_carteirinha || "Sem documento informado"}</small></td>
              <td><span className="library-pill library-pill--blue">{x.tipo_leitor || "—"}</span></td>
              <td>{x.email || x.telefone || "—"}</td>
              <td>
                <span className={`library-pill ${x.status === "ATIVO" ? "library-pill--green" : x.status === "SUSPENSO" ? "library-pill--red" : "library-pill--gray"}`}>
                  {statusLabel(x.status)}
                </span>
              </td>
              <td className="table-actions">
                <button type="button" className="library-attendance-button" onClick={() => {
                  const reader = { ...x, nome: x.nome_exibicao, cpf: x.cpf_mascarado };
                  setSelectedReader(reader);
                  p.setInitialReaderId(x.id);
                  p.setInitialReader(reader);
                }}>
                  <UserRound size={14} /> Atendimento 360°
                </button>
                <button type="button" aria-label={`Editar leitor ${x.nome_exibicao}`} onClick={() => void (async () => {
                  const { data, error } = await supabase.rpc("bib_detalhar_leitor", { p_leitor_id: Number(x.id) });
                  if (error) return p.setNotice({ kind: "error", text: text(error) });
                  const detail = (data || [])[0];
                  if (!detail) return p.setNotice({ kind: "error", text: "Não foi possível localizar a inscrição para edição." });
                  p.setEditing({ ...detail, cpf: detail.cpf_mascarado });
                  p.setForm("leitores");
                })()}>
                  <Edit3 size={14} /> Editar
                </button>
                <button type="button" onClick={() => void p.toggle("bib_leitores", x, "status")}>
                  {x.status === "ATIVO" ? "Inativar" : "Reativar"}
                </button>
              </td>
            </tr>
          ))}
        </Table>
      ) : query ? (
        <div className="library-empty">
          <BookOpen size={30} aria-hidden="true" />
          <strong>Nenhum leitor corresponde à busca.</strong>
          <button className="library-primary" type="button" onClick={() => p.setSearch("")}>
            <X size={15} /> Limpar busca
          </button>
        </div>
      ) : (
        <Empty
          label="Nenhum leitor cadastrado."
          action={p.openNew}
        />
      )}
      <Pagination page={currentPage} total={total} onChange={setPage} />
    </section>
  );
}
function Reader360(p: any) { const reader = p.reader; const loans = p.loans.filter((x: Row) => x.leitor_id === reader.id); const active = loans.filter((x: Row) => ["ABERTO", "PARCIAL", "ATRASADO"].includes(x.status)); const overdue = loans.filter((x: Row) => p.overdue.some((o: Row) => o.id === x.id)); const reservations = p.reservations.filter((x: Row) => x.leitor_id === reader.id); const blocks = p.blocks.filter((x: Row) => x.leitor_id === reader.id && x.ativo); const returns = p.loanItems.filter((item: Row) => loans.some((loan: Row) => loan.id === item.emprestimo_id) && item.data_devolucao).slice(-5).reverse(); const go = (tab: Tab, form?: Tab) => { p.close(); if (form) { p.setInitialReaderId(reader.id); p.setInitialReader(reader); } p.setTab(tab); if (form) { p.setEditing(null); p.setForm(form); } }; return <div className="library-reader360"><div className="library-reader360-head"><div className="library-reader-avatar"><UserRound size={24} /></div><div><span className="section-kicker">Atendimento 360°</span><h2>{reader.nome}</h2><p>{reader.codigo_carteirinha || reader.cpf || "Leitor sem documento informado"} · {reader.tipo_leitor || "Comunidade"}</p></div><span className={`library-pill ${reader.status === "ATIVO" ? "library-pill--green" : "library-pill--red"}`}>{statusLabel(reader.status)}</span></div><div className="library-reader360-actions"><button type="button" className="library-primary" onClick={() => go("emprestimos", "emprestimos")}><BookOpen size={15} /> Novo empréstimo</button><button type="button" onClick={() => go("devolucoes")}><Check size={15} /> Registrar devolução</button><button type="button" onClick={() => go("reservas")}><RefreshCw size={15} /> Ver reservas</button><button type="button" onClick={() => go("leitores")}><Edit3 size={15} /> Editar leitor</button></div><div className="library-reader360-metrics"><Metric icon={BookOpen} value={active.length} label="Em circulação" tone="purple" /><Metric icon={CircleAlert} value={overdue.length} label="Em atraso" tone="orange" /><Metric icon={RefreshCw} value={reservations.length} label="Reservas" tone="blue" /><Metric icon={Shield} value={blocks.length} label="Bloqueios ativos" tone="red" /></div><div className="library-reader360-grid"><section><div className="library-card-heading"><div><span className="section-kicker">Circulação</span><h3>Empréstimos do leitor</h3></div></div>{loans.length ? loans.slice(0, 6).map((loan: Row) => <div className="library-reader360-row" key={loan.id}><span className={`library-live-dot ${overdue.some((x: Row) => x.id === loan.id) ? "library-live-dot--red" : "library-live-dot--blue"}`} /><span><strong>{loan.codigo || `Empréstimo #${loan.id}`}</strong><small>{date(loan.data_retirada)} · prazo {date(loan.prazo_devolucao)}</small></span><span className="library-pill library-pill--blue">{statusLabel(overdue.some((x: Row) => x.id === loan.id) ? "ATRASADO" : loan.status)}</span></div>) : <p className="library-muted">Nenhum empréstimo registrado.</p>}</section><section><div className="library-card-heading"><div><span className="section-kicker">Histórico</span><h3>Últimas devoluções</h3></div></div>{returns.length ? returns.map((item: Row) => <div className="library-reader360-row" key={item.id}><span className="library-live-dot library-live-dot--green" /><span><strong>Exemplar #{item.exemplar_id}</strong><small>Devolvido em {date(item.data_devolucao)}</small></span><Check size={15} color="#3eae82" /></div>) : <p className="library-muted">Nenhuma devolução registrada.</p>}</section></div>{blocks.length > 0 && <div className="library-reader-alert"><CircleAlert size={18} /><span><strong>Leitor com bloqueio ativo.</strong><small>{blocks[0].motivo || "Regularize o bloqueio antes de uma nova circulação."}</small></span><button type="button" onClick={() => go("bloqueios")}>Ver bloqueio</button></div>}</div>; }
const PESSOA_PAGE_SIZE = 12;
function usePessoaBusca(enabled: boolean) {
  const [term, setTermState] = useState("");
  const [offset, setOffset] = useState(0);
  const [results, setResults] = useState<Row[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const setTerm = (value: string) => {
    setTermState(value);
    setOffset(0);
    setResults([]);
    setHasMore(false);
    setSearchError(null);
  };
  const loadMore = () => setOffset((value) => value + PESSOA_PAGE_SIZE);
  useEffect(() => {
    if (!enabled) {
      setResults([]);
      setHasMore(false);
      return;
    }
    const query = term.trim();
    if (query.length < 3) {
      setResults([]);
      setHasMore(false);
      setSearchError(null);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void supabase
        .rpc("bib_buscar_pessoas", { p_termo: query, p_limite: PESSOA_PAGE_SIZE, p_offset: offset })
        .then(({ data, error }) => {
          if (!active) return;
          const rows = error ? [] : ((data || []) as Row[]);
          setSearching(false);
          setSearchError(error ? text(error) : null);
          setHasMore(!error && rows.length === PESSOA_PAGE_SIZE);
          setResults((current) => (offset > 0 ? [...current, ...rows] : rows));
        });
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [enabled, term, offset]);
  return { term, setTerm, results, searching, searchError, hasMore, loadMore };
}

function collectNamedFields(root: HTMLElement | null) {
  const data = new FormData();
  root?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input[name],select[name],textarea[name]").forEach((field) => {
    if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio") && !field.checked) return;
    if (field instanceof HTMLInputElement && field.type === "file") return;
    data.append(field.name, field.value);
  });
  return data;
}

function PessoaResultados(p: any) {
  const { busca, onSelect, emptyText } = p;
  if (busca.searchError) return <p className="library-flow-empty">{busca.searchError}</p>;
  if (busca.term.trim().length < 3) return <p className="library-muted">Digite ao menos 3 letras do nome ou informe o CPF completo para buscar no cadastro compartilhado de Pessoas.</p>;
  if (busca.searching) return <p className="library-muted">Buscando pessoas no cadastro compartilhado…</p>;
  if (!busca.results.length) return <p className="library-flow-empty">{emptyText || "Nenhuma pessoa encontrada."}</p>;
  return (
    <>
    <ul className="library-person-results">
      {busca.results.map((row: Row) => (
        <li key={row.pessoa_id}>
          <button type="button" onClick={() => onSelect(row)}>
            <strong>{row.nome_exibicao}</strong>
            <span>
              {row.cpf_mascarado || "CPF não informado"}
              {row.data_nascimento ? ` · nascimento ${date(row.data_nascimento)}` : ""}
              {row.leitor_id ? ` · inscrição ${row.codigo_carteirinha || `#${row.leitor_id}`} (${statusLabel(row.leitor_status)})` : " · sem inscrição na Biblioteca"}
              {row.bloqueio_ativo ? " · bloqueio ativo" : ""}
            </span>
          </button>
        </li>
      ))}
    </ul>
    {busca.hasMore && <button type="button" className="library-flow-link" onClick={busca.loadMore} disabled={busca.searching}>Carregar mais resultados</button>}
    </>
  );
}

function ReaderForm(p: any) {
  const x = p.editing || {};
  const editing = Boolean(x.id);
  const selected: Row | null = editing
    ? { pessoa_id: x.pessoa_id, nome_exibicao: x.nome, cpf_mascarado: x.cpf, data_nascimento: x.data_nascimento }
    : p.pendingPessoa;
  const busca = usePessoaBusca(!editing && !selected);
  const formRef = useRef<HTMLDivElement>(null);
  const [showNew, setShowNew] = useState(false);
  const [personBusy, setPersonBusy] = useState(false);
  const [personError, setPersonError] = useState<string | null>(null);
  const [personNotice, setPersonNotice] = useState<string | null>(null);
  const createPerson = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setPersonBusy(true);
    setPersonError(null);
    const { data, error } = await supabase.rpc("bib_criar_pessoa", buildPessoaPayload(d));
    setPersonBusy(false);
    if (error) return setPersonError(text(error));
    const person = (data || {}) as Row;
    p.setPendingPessoa({
      pessoa_id: person.pessoa_id,
      nome_exibicao: person.nome,
      cpf_mascarado: person.cpf_mascarado,
      data_nascimento: String(d.get("data_nascimento") || "") || null,
    });
    setPersonNotice(person.existente ? "CPF já cadastrado: a pessoa existente foi selecionada para a inscrição." : "Pessoa cadastrada e selecionada para a inscrição.");
    setShowNew(false);
  };
  return (
    <div className="library-form library-reader-form" ref={formRef}>
      <div className="library-form-head">
        <div>
          <span className="section-kicker">Atendimento</span>
          <h3 id="reader-form-title">{editing ? "Editar inscrição do leitor" : "Nova inscrição de leitor"}</h3>
        </div>
        <button type="button" aria-label="Fechar formulário" title="Fechar formulário" onClick={() => p.setForm(null)}>
          <X size={16} />
        </button>
      </div>
      {selected ? (
        <div className="library-person-card">
          <div>
            <span className="section-kicker">{editing ? "Pessoa vinculada" : "Pessoa selecionada"}</span>
            <strong>{selected.nome_exibicao}</strong>
            <small>
              {selected.cpf_mascarado || "CPF não informado"}
              {selected.data_nascimento ? ` · nascimento ${date(selected.data_nascimento)}` : ""}
              {editing ? " · a identidade é editada no cadastro compartilhado de Pessoas" : ""}
            </small>
          </div>
          {!editing && (
            <button type="button" onClick={() => { p.setPendingPessoa(null); setPersonNotice(null); setShowNew(false); }}>
              Trocar pessoa
            </button>
          )}
        </div>
      ) : (
        <fieldset className="library-person-picker">
          <legend>Pessoa do cadastro compartilhado *</legend>
          {personNotice && <p className="library-muted">{personNotice}</p>}
          <label>
            Buscar por nome ou CPF
            <input value={busca.term} onChange={(e) => busca.setTerm(e.target.value)} placeholder="Nome ou CPF completo" autoComplete="off" />
          </label>
          <PessoaResultados busca={busca} onSelect={(row: Row) => { p.setPendingPessoa(row); setPersonError(null); }} />
          {personError && <p className="library-flow-empty">{personError}</p>}
          {!showNew ? (
            <button type="button" className="library-flow-link" onClick={() => setShowNew(true)}>
              Pessoa não encontrada? Cadastrar nova pessoa
            </button>
          ) : (
            <form className="library-person-new" onSubmit={createPerson}>
              <div className="library-person-new-head">
                <strong>Nova pessoa</strong>
                <button type="button" onClick={() => setShowNew(false)}>Cancelar</button>
              </div>
              <div className="library-form-grid">
                <label>Nome completo *<input required name="nome_completo" autoComplete="name" /></label>
                <label>Nome social<input name="nome_social" /></label>
                <label>Data de nascimento *<input required name="data_nascimento" type="date" max={new Date().toISOString().slice(0, 10)} /></label>
                <label>
                  Sexo *
                  <select required name="sexo" defaultValue="">
                    <option value="" disabled>Selecione</option>
                    <option value="F">Feminino</option>
                    <option value="M">Masculino</option>
                    <option value="O">Outro</option>
                  </select>
                </label>
                <label>Nome da mãe<input name="nome_mae" /></label>
                <label>CPF<input name="cpf" inputMode="numeric" placeholder="000.000.000-00" /></label>
              </div>
              <p className="library-muted">O CPF é validado e armazenado de forma protegida; as listagens mostram apenas a versão mascarada.</p>
              <div className="library-form-actions">
                <button className="library-primary" type="submit" disabled={personBusy}>
                  <Check size={15} /> Cadastrar pessoa
                </button>
              </div>
            </form>
          )}
        </fieldset>
      )}
      <input type="hidden" name="pessoa_id" value={selected?.pessoa_id || ""} />
      <div className="library-form-grid">
        <label>Carteirinha<input name="carteirinha" defaultValue={x.codigo_carteirinha || ""} /></label>
        <label>E-mail<input name="email" type="email" autoComplete="email" defaultValue={x.email || ""} /></label>
        <label>Telefone<input name="telefone" type="tel" autoComplete="tel" defaultValue={x.telefone || ""} /></label>
        <label>
          Tipo de leitor
          <select name="tipo" defaultValue={x.tipo_leitor || "COMUNIDADE"}>
            <option value="COMUNIDADE">Comunidade</option>
            <option value="ESTUDANTE">Estudante</option>
            <option value="SERVIDOR">Servidor</option>
            <option value="PROFESSOR">Professor</option>
          </select>
        </label>
        <label>
          Situação
          <select name="status" defaultValue={x.status || "ATIVO"}>
            <option value="ATIVO">Ativo</option>
            <option value="SUSPENSO">Suspenso</option>
            <option value="INATIVO">Inativo</option>
          </select>
        </label>
        <label className="library-form-wide">Observações<textarea name="observacoes" defaultValue={x.observacoes || ""} /></label>
      </div>
      {x.id && <AttachmentPanel {...p} entity="LEITOR" entityId={x.id} />}
      <div className="library-form-actions">
        <button type="button" onClick={() => p.setForm(null)}>Cancelar</button>
        <button className="library-primary" type="button" disabled={p.busy || !canSubmitReader(editing ? x.id : null, selected?.pessoa_id)} onClick={() => void p.submitReader(collectNamedFields(formRef.current))}>
          <Check size={15} /> {editing ? "Salvar inscrição" : "Criar inscrição"}
        </button>
      </div>
    </div>
  );
}

function EntityPanel(p: any) {
  const map: any = {
    autores: ["Autores", "bib_autores", p.authors, "nome", "nacionalidade"],
    editoras: ["Editoras", "bib_editoras", p.publishers, "nome", "cidade"],
    categorias: ["Categorias", "bib_categorias", p.categories, "nome", "descricao"],
  };
  const [title, table, rows, primary, secondary] = map[p.kind];
  const [page, setPage] = useState(1);
  const filtered = rows.filter((x: Row) =>
    `${x[primary]} ${x[secondary] || ""}`.toLowerCase().includes(p.search.toLowerCase())
  );
  const fields = p.kind === "autores"
    ? ["nome", "nacionalidade", "biografia"]
    : p.kind === "editoras"
      ? ["nome", "cidade", "uf"]
      : ["nome", "descricao", "cor"];
  const formCopy = p.kind === "autores"
    ? {
        createTitle: "Novo autor",
        editTitle: "Editar autor",
        sectionLabel: "Cadastro de autores",
        labels: { nome: "Nome do autor *", nacionalidade: "Nacionalidade", biografia: "Biografia" },
      }
    : p.kind === "editoras"
      ? {
          createTitle: "Nova editora",
          editTitle: "Editar editora",
          sectionLabel: "Cadastro de editoras",
          labels: { nome: "Nome da editora *", cidade: "Cidade", uf: "UF" },
        }
      : p.kind === "categorias"
        ? {
            createTitle: "Nova categoria",
            editTitle: "Editar categoria",
            sectionLabel: "Cadastro de categorias",
            labels: { nome: "Nome da categoria *", descricao: "Descrição", cor: "Cor" },
          }
        : null;

  return (
    <section className={`library-panel library-entity-panel library-entity-panel--${p.kind}`}>
      <Header
        title={title}
        description="Cadastro, edição, ativação e preservação do histórico."
        search={p.search}
        setSearch={p.setSearch}
        action={p.openNew}
        actionLabel={p.kind === "autores" ? "Novo autor" : p.kind === "editoras" ? "Nova editora" : p.kind === "categorias" ? "Nova categoria" : `Novo ${title.slice(0, -1).toLowerCase()}`}
      />
      {p.form === p.kind && (
        <LibraryModal onClose={() => p.setForm(null)}>
          <SimpleForm
            {...p}
            table={table}
            kind={p.kind}
            formCopy={formCopy}
            fields={fields}
          />
        </LibraryModal>
      )}
      {filtered.length ? (
        <Table headers={["Nome", "Informações", "Status", "Ações"]}>
          {filtered.map((x: Row) => (
            <tr key={x.id}>
              <td><strong>{x[primary]}</strong><small>#{x.id}</small></td>
              <td>{x[secondary] || "—"}</td>
              <td>
                <span className={`library-pill ${x.ativo === false ? "library-pill--gray" : "library-pill--green"}`}>
                  {x.ativo === false ? "INATIVO" : "ATIVO"}
                </span>
              </td>
              <td className="table-actions">
                <button type="button" onClick={() => { p.setEditing(x); p.setForm(p.kind); }}>
                  <Edit3 size={14} /> Editar
                </button>
                <button type="button" onClick={() => void p.toggle(table, x)}>
                  {x.ativo === false ? "Reativar" : "Inativar"}
                </button>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty label={`Nenhum registro em ${title.toLowerCase()}`} action={p.openNew} />
      )}
      <Pagination page={page} total={filtered.length} onChange={setPage} />
    </section>
  );
}

function SimpleForm(p: any) {
  const x = p.editing || {};
  const labels = p.formCopy?.labels || {};
  const books = p.kind === "exemplares" && Array.isArray(p.books) ? p.books : [];
  const title = p.editing
    ? p.formCopy?.editTitle || "Editar cadastro"
    : p.formCopy?.createTitle || "Novo cadastro";

  return (
    <form
      className={`library-form${p.kind === "autores" ? " library-author-form" : p.kind === "editoras" ? " library-publisher-form" : p.kind === "categorias" ? " library-category-form" : p.kind === "exemplares" ? " library-copy-form" : ""}`}
      onSubmit={(e: any) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        const payload: Row = { ativo: x.ativo !== false };
        p.fields.forEach((f: string) => payload[f] = String(d.get(f) || "").trim() || null);
        void p.save(p.table, payload, x.id);
      }}
    >
      <div className="library-form-head">
        <div>
          {p.formCopy?.sectionLabel && <span className="section-kicker">{p.formCopy.sectionLabel}</span>}
          <h3>{title}</h3>
        </div>
        <button type="button" aria-label="Fechar formulário" onClick={() => p.setForm(null)}>
          <X size={16} />
        </button>
      </div>
      <div className="library-form-grid">
        {p.fields.map((f: string) => {
          const label = labels[f] || f.replace("_", " ");
          const value = x[f] || "";
          const isBiography = p.kind === "autores" && f === "biografia";
          const isObservations = p.kind === "exemplares" && f === "observacoes";
          const isBookReference = p.kind === "exemplares" && f === "livro_id";
          return (
            <label className={isBiography || isObservations ? "library-form-wide" : undefined} key={f}>
              {label}
              {isBiography || isObservations ? (
                <textarea name={f} rows={5} defaultValue={value} />
              ) : isBookReference ? (
                <select name={f} defaultValue={value === "" ? "" : String(value)}>
                  <option value="">Selecione uma obra</option>
                  {value !== "" && !books.some((book: Row) => String(book.id) === String(value)) && (
                    <option value={String(value)}>Obra #{value} (não encontrada na lista)</option>
                  )}
                  {books.map((book: Row) => (
                    <option key={book.id} value={String(book.id)}>
                      {book.titulo || `Obra #${book.id}`}
                    </option>
                  ))}
                </select>
              ) : (
                <input name={f} required={f === "nome"} defaultValue={value} />
              )}
            </label>
          );
        })}
      </div>
      <div className="library-form-actions">
        <button type="button" onClick={() => p.setForm(null)}>Cancelar</button>
        <button className="library-primary" type="submit" disabled={p.busy}>
          <Check size={15} /> Salvar
        </button>
      </div>
    </form>
  );
}
function CopiesPanel(p: any) {
  const [page, setPage] = useState(1);
  const filtered = p.copies.filter((x: Row) =>
    `${x.codigo} ${p.bookTitle(x.livro_id)} ${x.situacao || ""}`
      .toLowerCase()
      .includes(p.search.toLowerCase())
  );
  const rows = filtered.slice((page - 1) * 25, page * 25);
  const formCopy = {
    createTitle: "Novo exemplar",
    editTitle: "Editar exemplar",
    sectionLabel: "Cadastro de exemplares",
    labels: {
      codigo: "Código do exemplar",
      livro_id: "Obra vinculada",
      estado_conservacao: "Estado de conservação",
      situacao: "Situação",
      observacoes: "Observações",
    },
  };

  return (
    <section className="library-panel library-copies-panel">
      <Header
        title="Exemplares físicos"
        description="Código patrimonial, conservação, situação, aquisição e localização."
        search={p.search}
        setSearch={p.setSearch}
        action={p.openNew}
        actionLabel="Novo exemplar"
      />
      {p.form === "exemplares" && (
        <LibraryModal onClose={() => p.setForm(null)}>
          <SimpleForm
            {...p}
            table="bib_exemplares"
            kind="exemplares"
            formCopy={formCopy}
            fields={["codigo", "livro_id", "estado_conservacao", "situacao", "observacoes"]}
          />
        </LibraryModal>
      )}
      {rows.length ? (
        <Table headers={["Código", "Obra", "Conservação", "Situação", "Ações"]}>
          {rows.map((x: Row) => (
            <tr key={x.id}>
              <td><strong>{x.codigo}</strong><small>Exemplar #{x.id}</small></td>
              <td>{p.bookTitle(x.livro_id)}</td>
              <td>{x.estado_conservacao || "—"}</td>
              <td>
                <span className={`library-pill ${x.situacao === "DISPONIVEL" ? "library-pill--green" : "library-pill--orange"}`}>
                  {x.situacao || "—"}
                </span>
              </td>
              <td className="table-actions">
                <button type="button" onClick={() => { p.setEditing(x); p.setForm("exemplares"); }}>
                  <Edit3 size={14} /> Editar
                </button>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty label="Nenhum exemplar encontrado" action={p.openNew} />
      )}
      <Pagination page={page} total={filtered.length} onChange={setPage} />
    </section>
  );
}
function LocationPanel(p: any) {
  const query = String(p.search ?? "").trim().toLowerCase();
  const racks = p.racks.filter((x: Row) => JSON.stringify(x).toLowerCase().includes(query));
  const shelves = p.shelves.filter((x: Row) => JSON.stringify(x).toLowerCase().includes(query));
  const rackName = (id: any) => {
    if (!id) return "—";
    const rack = p.racks.find((x: Row) => String(x.id) === String(id));
    return rack?.codigo || rack?.nome || `Estante #${id}`;
  };

  return (
    <section className="library-panel library-location-panel">
      <Header
        title="Estantes e prateleiras"
        description="Organização hierárquica da localização física do acervo."
        search={p.search}
        setSearch={p.setSearch}
        searchLabel="Buscar estantes e prateleiras"
      />
      <div className="library-dashboard-grid">
        <div>
          <h3>Estantes</h3>
          <Table headers={["Código", "Setor", "Status"]}>
            {racks.length ? racks.map((x: Row) => (
              <tr key={x.id}>
                <td><strong>{x.codigo || x.nome || `#${x.id}`}</strong></td>
                <td>{x.setor || x.descricao || "—"}</td>
                <td>
                  <span className={`library-pill ${x.ativo === false ? "library-pill--gray" : "library-pill--green"}`}>
                    {x.ativo === false ? "INATIVA" : "ATIVA"}
                  </span>
                </td>
              </tr>
            )) : (
              <tr><td className="library-location-empty" colSpan={3}>{query ? "Nenhuma estante corresponde à busca." : "Nenhuma estante cadastrada."}</td></tr>
            )}
          </Table>
        </div>
        <div>
          <h3>Prateleiras</h3>
          <Table headers={["Número", "Estante", "Posição"]}>
            {shelves.length ? shelves.map((x: Row) => (
              <tr key={x.id}>
                <td><strong>{x.numero || x.codigo || `#${x.id}`}</strong></td>
                <td>{rackName(x.estante_id)}</td>
                <td>{x.posicao_inicial || "—"} – {x.posicao_final || "—"}</td>
              </tr>
            )) : (
              <tr><td className="library-location-empty" colSpan={3}>{query ? "Nenhuma prateleira corresponde à busca." : "Nenhuma prateleira cadastrada."}</td></tr>
            )}
          </Table>
        </div>
      </div>
    </section>
  );
}
function LoansPanel(p: any) {
  const [page, setPage] = useState(1);
  const isReturn = p.mode === "devolucoes";
  const query = String(p.search ?? "").trim().toLowerCase();
  const filtered = p.loans.filter((x: Row) =>
    `${x.codigo ?? ""} ${p.readerName(x.leitor_id)} ${x.status ?? ""}`.toLowerCase().includes(query)
  );

  useEffect(() => setPage(1), [query, p.mode]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / 25));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * 25, currentPage * 25);
  const registerReturn = async (loan: Row) => {
    const { data, error } = await supabase.rpc("bib_registrar_devolucao", { p_emprestimo_id: loan.id, p_itens: null });
    if (error) return p.setNotice({ kind: "error", text: text(error) });
    p.setNotice({ kind: "ok", text: `${data?.itens_devolvidos ?? 0} item(ns) devolvido(s) com sucesso.` });
    await p.load();
  };
  return (
    <section className="library-panel library-circulation-panel">
      <Header
        title={isReturn ? "Devoluções" : "Empréstimos"}
        description={isReturn
          ? "Registre devoluções totais ou parciais dos itens pendentes."
          : "Consulte empréstimos, prazos, atrasos e renovações."}
        search={p.search}
        setSearch={p.setSearch}
        searchLabel={isReturn ? "Buscar empréstimos para devolução" : "Buscar empréstimos"}
        action={() => { p.setEditing(null); p.setForm(p.mode); }}
        actionLabel={isReturn ? "Registrar devolução" : "Novo empréstimo"}
      />
      {p.form === p.mode && (
        <LibraryModal
          labelledBy={isReturn ? "return-flow-title" : "loan-flow-title"}
          onClose={() => p.setForm(null)}
        >
          <CirculationFlow {...p} mode={p.mode} close={() => p.setForm(null)} initialReaderId={p.initialReaderId} />
        </LibraryModal>
      )}
      {rows.length ? (
        <Table headers={["Código", "Leitor", "Retirada", "Prazo", "Status", "Ações"]}>
          {rows.map((x: Row) => {
            const late = p.overdue.some((o: Row) => o.id === x.id);
            return (
              <tr key={x.id}>
                <td><strong>{x.codigo || `#${x.id}`}</strong><small>{x.renovacoes || 0} renovação(ões)</small></td>
                <td>{p.readerName(x.leitor_id)}</td>
                <td>{date(x.data_retirada)}</td>
                <td>{date(x.prazo_devolucao)}</td>
                <td>
                  <span className={`library-pill ${late ? "library-pill--red" : x.status === "DEVOLVIDO" ? "library-pill--gray" : "library-pill--blue"}`}>
                    {statusLabel(late ? "ATRASADO" : x.status)}
                  </span>
                </td>
                <td className="table-actions">
                  {["ABERTO", "PARCIAL"].includes(x.status) && <>
                    {p.mode === "emprestimos" && <button type="button" disabled={p.busy} onClick={async () => {
                      const r = await supabase.rpc("bib_renovar_emprestimo", { p_emprestimo_id: x.id });
                      if (r.error) p.setNotice({ kind: "error", text: text(r.error) });
                      else { p.setNotice({ kind: "ok", text: "Empréstimo renovado com auditoria." }); await p.load(); }
                    }}><RefreshCw size={14} /> Renovar</button>}
                    {p.mode === "devolucoes" && <button type="button" onClick={() => void registerReturn(x)}><Check size={14} /> Devolver</button>}
                  </>}
                </td>
              </tr>
            );
          })}
        </Table>
      ) : (
        <div className="library-empty">
          <BookOpen size={30} aria-hidden="true" />
          <strong>{query
            ? "Nenhum empréstimo corresponde à busca."
            : isReturn ? "Nenhum empréstimo em aberto para devolução." : "Nenhum empréstimo cadastrado."}</strong>
          {query && <button className="library-primary" type="button" onClick={() => p.setSearch("")}><X size={15} /> Limpar busca</button>}
        </div>
      )}
      <Pagination page={currentPage} total={filtered.length} onChange={setPage} />
    </section>
  );
  }
function CirculationFlow(p: any) {
  const isLoan = p.mode === "emprestimos";
  const initialLoan = !isLoan && p.initialReaderId ? p.loans.find((x: Row) => x.leitor_id === p.initialReaderId && ["ABERTO", "PARCIAL", "ATRASADO"].includes(x.status)) : null;
  const [step, setStep] = useState(1);
  const [readerId, setReaderId] = useState<number | null>(p.initialReaderId || null);
  const [selectedReader, setSelectedReader] = useState<Row | null>(() => p.initialReader ? {
    ...p.initialReader,
    id: Number(p.initialReader.id),
    nome: p.initialReader.nome || p.initialReader.nome_exibicao,
    cpf: p.initialReader.cpf || p.initialReader.cpf_mascarado,
  } : null);
  const initialReaderId = Number(p.initialReaderId || 0);
  const [readerSummaryLoading, setReaderSummaryLoading] = useState(Boolean(isLoan && initialReaderId));
  useEffect(() => {
    if (!isLoan || !initialReaderId) return;
    let cancelled = false;
    setReaderSummaryLoading(true);
    void (async () => {
      try {
        const { data, error } = await supabase.rpc("bib_detalhar_leitor", { p_leitor_id: initialReaderId });
        if (cancelled) return;
        const detail = (data || [])[0];
        if (error || !detail) {
          setSelectedReader(null);
          setReaderId(null);
          p.setNotice({ kind: "error", text: error ? text(error) : "Não foi possível carregar o resumo do leitor." });
          return;
        }
        setSelectedReader({
          ...detail,
          nome: detail.nome || p.initialReader?.nome || p.initialReader?.nome_exibicao,
          cpf: detail.cpf_mascarado || p.initialReader?.cpf || p.initialReader?.cpf_mascarado,
        });
      } catch (error) {
        if (cancelled) return;
        setSelectedReader(null);
        setReaderId(null);
        p.setNotice({ kind: "error", text: text(error) });
      } finally {
        if (!cancelled) setReaderSummaryLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isLoan, initialReaderId]);
  const [copyIds, setCopyIds] = useState<number[]>([]);
  const [loanId, setLoanId] = useState<number | null>(initialLoan?.id || null);
  const [itemIds, setItemIds] = useState<number[]>([]);
  const [days, setDays] = useState(Number(p.config?.prazo_padrao_dias || 14));
  const [saving, setSaving] = useState(false);
  const [enabling, setEnabling] = useState<string | null>(null);
  const busca = usePessoaBusca(isLoan && !readerId);
  const reader = selectedReader && Number(selectedReader.id) === Number(readerId) ? selectedReader : null;
  const activeCount = Number(reader?.exemplares_ativos || 0);
  const overdueCount = Number(reader?.atrasados || 0);
  const blocked = reader?.bloqueio_ativo === true;
  const limit = Number(reader?.limite_livros_por_leitor ?? p.config?.limite_livros_por_leitor ?? 3);
  const selectedLoan = p.loans.find((x: Row) => x.id === loanId);
  const pendingItems = p.loanItems.filter((x: Row) => x.emprestimo_id === loanId && !x.data_devolucao);
  const openLoans = p.loans.filter((x: Row) => ["ABERTO", "PARCIAL", "ATRASADO"].includes(x.status));
  const eligibleCopies = p.available.filter((x: Row) => !p.reservations.some((r: Row) => r.exemplar_id === x.id && ["ATIVA", "PENDENTE"].includes(r.status)));
  const canAdvance = isLoan
    ? step === 1
      ? Boolean(!readerSummaryLoading && reader && reader.status === "ATIVO" && !blocked && overdueCount === 0 && activeCount < limit)
      : step === 2
        ? copyIds.length > 0
        : days >= 1 && days <= Number(p.config?.prazo_maximo_dias || 30)
    : step === 1
      ? Boolean(loanId)
      : step === 2
        ? itemIds.length > 0
        : true;
  const next = () => {
    if (!canAdvance) return;
    setStep((value) => value + 1);
  };
  const selectPessoa = async (row: Row) => {
    if (row.leitor_id) {
      if (String(row.leitor_status || "").toUpperCase() !== "ATIVO") {
        p.setNotice({ kind: "error", text: "A inscrição dessa pessoa não está ativa. Regularize o cadastro do leitor antes do empréstimo." });
        return;
      }
      setEnabling(row.pessoa_id);
      const detail = await supabase.rpc("bib_detalhar_leitor", { p_leitor_id: Number(row.leitor_id) });
      setEnabling(null);
      if (detail.error) return p.setNotice({ kind: "error", text: text(detail.error) });
      const current = (detail.data || [])[0];
      if (!current) return p.setNotice({ kind: "error", text: "Não foi possível carregar o resumo do leitor." });
      setSelectedReader({ ...current, nome: current.nome || row.nome_exibicao, cpf: current.cpf_mascarado });
      setReaderId(Number(current.id));
      return;
    }
    setEnabling(row.pessoa_id);
    const { data, error } = await supabase.rpc("bib_criar_leitor", { p_pessoa_id: row.pessoa_id });
    if (error) {
      setEnabling(null);
      return p.setNotice({ kind: "error", text: text(error) });
    }
    await p.load({ background: true });
    const detail = await supabase.rpc("bib_detalhar_leitor", { p_leitor_id: Number(data?.id) });
    setEnabling(null);
    if (detail.error) return p.setNotice({ kind: "error", text: text(detail.error) });
    const current = (detail.data || [])[0];
    if (!current) return p.setNotice({ kind: "error", text: "Inscrição criada, mas não foi possível carregar o resumo do leitor." });
    p.setNotice({ kind: "ok", text: `${row.nome_exibicao} foi habilitado como leitor (${data?.codigo_carteirinha || `#${data?.id}`}).` });
    setSelectedReader({ ...current, nome: current.nome || row.nome_exibicao, cpf: current.cpf_mascarado });
    setReaderId(Number(current.id));
  };
  const finishLoan = async () => {
    if (!readerId || !copyIds.length) return;
    setSaving(true);
    const { data, error } = await supabase.rpc("bib_registrar_emprestimo", { p_leitor_id: readerId, p_exemplares: copyIds, p_dias: days });
    setSaving(false);
    if (error) return p.setNotice({ kind: "error", text: text(error) });
    p.close();
    p.setNotice({ kind: "ok", text: `Empréstimo ${data?.codigo || `#${data?.id}`} registrado com sucesso.` });
    await p.load();
  };
  const finishReturn = async () => {
    if (!loanId) return;
    const ids = itemIds.length ? itemIds : pendingItems.map((x: Row) => x.id);
    setSaving(true);
    const { data, error } = await supabase.rpc("bib_registrar_devolucao", { p_emprestimo_id: loanId, p_itens: ids });
    setSaving(false);
    if (error) return p.setNotice({ kind: "error", text: text(error) });
    p.close();
    p.setNotice({ kind: "ok", text: `${data?.itens_devolvidos ?? ids.length} item(ns) devolvido(s) com sucesso.` });
    await p.load();
  };
  return (
    <div className="library-flow">
      <div className="library-form-head">
        <div>
          <span className="section-kicker">Atendimento · {isLoan ? "Novo empréstimo" : "Registrar devolução"}</span>
          <h3 id={isLoan ? "loan-flow-title" : "return-flow-title"}>{isLoan ? "Fluxo guiado de empréstimo" : "Fluxo guiado de devolução"}</h3>
        </div>
        <button type="button" aria-label={isLoan ? "Fechar fluxo de empréstimo" : "Fechar fluxo de devolução"} title={isLoan ? "Fechar fluxo de empréstimo" : "Fechar fluxo de devolução"} onClick={p.close}>
          <X size={16} />
        </button>
      </div>
      <div className="library-flow-steps">
        <span className={step >= 1 ? "is-active" : ""}>1. {isLoan ? "Leitor" : "Empréstimo"}</span>
        <span className={step >= 2 ? "is-active" : ""}>2. {isLoan ? "Exemplares" : "Itens"}</span>
        <span className={step >= 3 ? "is-active" : ""}>3. Confirmar</span>
      </div>
      {step === 1 && isLoan && (
        <div className="library-flow-content">
          {reader ? (
            <div className="library-person-card">
              <div>
                <span className="section-kicker">Leitor selecionado</span>
                <strong>{reader.nome}</strong>
                <small>{reader.cpf || "CPF não informado"} · {reader.codigo_carteirinha || `#${reader.id}`} · {reader.tipo_leitor || "Comunidade"}</small>
              </div>
              <button type="button" disabled={Boolean(p.initialReaderId)} onClick={() => setReaderId(null)}>Trocar leitor</button>
            </div>
          ) : (
            <fieldset className="library-person-picker">
              <legend>Buscar pessoa no cadastro compartilhado</legend>
              <label>
                Nome ou CPF
                <input value={busca.term} onChange={(e) => busca.setTerm(e.target.value)} placeholder="Nome ou CPF completo" autoComplete="off" />
              </label>
              <PessoaResultados
                busca={busca}
                onSelect={(row: Row) => void selectPessoa(row)}
                emptyText="Nenhuma pessoa encontrada. Cadastre a pessoa na aba Leitores para habilitá-la."
              />
              {busca.term.trim().length >= 3 && !busca.searching && !busca.searchError && busca.results.length === 0 && (
                <p className="library-muted">A pessoa ainda não está no cadastro compartilhado? Cadastre-a em Leitores → Novo leitor.</p>
              )}
              {enabling && <p className="library-muted">Habilitando a pessoa como leitor…</p>}
            </fieldset>
          )}
          {readerSummaryLoading && <p className="library-muted">Carregando situação atual do leitor…</p>}
          {reader && !readerSummaryLoading && (
            <div className="library-flow-reader-summary">
              <strong>{reader.nome}</strong>
              <span>{activeCount} exemplar(es) em circulação · {overdueCount} atraso(s) · limite {limit}</span>
            </div>
          )}
          {reader && !readerSummaryLoading && (reader.status !== "ATIVO" || blocked || overdueCount > 0 || activeCount >= limit) && (
            <div className="library-flow-warning">
              <CircleAlert size={17} />
              <span>
                <strong>Operação não pode avançar</strong>
                <small>{reader.status !== "ATIVO" ? "A inscrição do leitor não está ativa." : blocked ? "O leitor possui bloqueio ativo." : overdueCount > 0 ? "Regularize os empréstimos em atraso." : "O limite de exemplares em circulação foi atingido."}</small>
              </span>
            </div>
          )}
        </div>
      )}
      {step === 1 && !isLoan && (
        <div className="library-flow-content">
          <label className="library-flow-label">
            Selecione o empréstimo
            <select value={loanId || ""} onChange={(e) => { setLoanId(Number(e.target.value) || null); setItemIds([]); }}>
              <option value="">Escolha um empréstimo em aberto</option>
              {openLoans.map((x: Row) => <option key={x.id} value={x.id}>{x.codigo || `#${x.id}`} · {p.readerName(x.leitor_id)} · {statusLabel(x.status)}</option>)}
            </select>
          </label>
          {openLoans.length === 0 && <p className="library-flow-empty">Nenhum empréstimo em aberto está disponível para devolução.</p>}
          {selectedLoan && (
            <div className="library-flow-reader-summary">
              <strong>{p.readerName(selectedLoan.leitor_id)}</strong>
              <span>Prazo: {date(selectedLoan.prazo_devolucao)} · {pendingItems.length} item(ns) pendente(s)</span>
            </div>
          )}
        </div>
      )}
      {step === 2 && isLoan && (
        <div className="library-flow-content">
          <label className="library-flow-label">
            Escolha os exemplares disponíveis
            <select multiple value={copyIds.map(String)} onChange={(e) => setCopyIds(Array.from(e.target.selectedOptions).map((option) => Number(option.value)))} size={Math.min(8, Math.max(4, eligibleCopies.length))}>
              {eligibleCopies.map((x: Row) => <option key={x.id} value={x.id}>{x.codigo} · {p.bookTitle(x.livro_id)}</option>)}
            </select>
          </label>
          {eligibleCopies.length === 0 && <p className="library-flow-empty">Nenhum exemplar elegível está disponível para empréstimo.</p>}
          <p className="library-muted">Somente exemplares disponíveis e não reservados aparecem nesta lista.</p>
        </div>
      )}
      {step === 2 && !isLoan && (
        <div className="library-flow-content">
          <p className="library-flow-label">Selecione os itens que serão devolvidos</p>
          {pendingItems.map((item: Row) => (
            <label className="library-flow-check" key={item.id}>
              <input type="checkbox" checked={itemIds.includes(item.id)} onChange={(e) => setItemIds((current) => e.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} /> Exemplar #{item.exemplar_id}
            </label>
          ))}
          {pendingItems.length === 0 && <p className="library-flow-empty">O empréstimo selecionado não tem itens pendentes para devolver.</p>}
          {pendingItems.length > 0 && <button type="button" className="library-flow-link" onClick={() => setItemIds(pendingItems.map((x: Row) => x.id))}>Selecionar todos</button>}
        </div>
      )}
      {step === 3 && (
        <div className="library-flow-content">
          <div className="library-flow-review">
            <span>
              <strong>{isLoan ? "Leitor" : "Empréstimo"}</strong>
              {isLoan ? reader?.nome : `${p.readerName(selectedLoan?.leitor_id)} · ${selectedLoan?.codigo || `#${selectedLoan?.id}`}`}
            </span>
            <span>
              <strong>{isLoan ? "Itens" : "Devolução"}</strong>
              {isLoan ? `${copyIds.length} exemplar(es)` : `${itemIds.length} item(ns) · estado: bom`}
            </span>
            {isLoan && (
              <label>
                <strong>Prazo</strong>
                <input type="number" min="1" max={p.config?.prazo_maximo_dias || 30} value={days} onChange={(e) => setDays(Number(e.target.value))} /> dias
              </label>
            )}
          </div>
          <p className="library-muted">Revise os dados antes de confirmar. A operação será registrada com histórico e atualizará a situação da circulação.</p>
        </div>
      )}
      <div className="library-form-actions">
        {step > 1 && <button type="button" onClick={() => setStep((value) => value - 1)}>Voltar</button>}
        <button type="button" onClick={step === 3 ? (isLoan ? finishLoan : finishReturn) : next} className="library-primary" disabled={!canAdvance || saving}>
          {step === 3 ? <><Check size={15} /> Confirmar operação</> : <>Continuar <ChevronRight size={15} /></>}
        </button>
      </div>
    </div>
  );
}

function AttachmentPanel(p: any) { const rows = p.documents.filter((x: Row) => x.entidade === p.entity && String(x.entidade_id) === String(p.entityId)); const upload = async (e: any) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (!file) return; if (!p.canManage) return p.setNotice({ kind: "error", text: "Seu perfil não pode anexar documentos." }); if (file.size > 26214400) return p.setNotice({ kind: "error", text: "O limite de anexos é 25 MB." }); const allowed = ["application/pdf", "image/png", "image/jpeg", "image/webp", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.oasis.opendocument.text"]; if (!allowed.includes(file.type)) return p.setNotice({ kind: "error", text: "Tipo de arquivo não permitido." }); const safe = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-"); const path = `${p.entity.toLowerCase()}/${p.entityId}/${crypto.randomUUID()}-${safe}`; const up = await supabase.storage.from("biblioteca-documentos").upload(path, file, { contentType: file.type, upsert: false }); if (up.error) return p.setNotice({ kind: "error", text: text(up.error) }); const reg = await supabase.rpc("bib_registrar_documento", { p_entidade: p.entity, p_entidade_id: String(p.entityId), p_nome_arquivo: file.name, p_storage_path: path, p_mime_type: file.type, p_tamanho_bytes: file.size }); if (reg.error) { await supabase.storage.from("biblioteca-documentos").remove([path]); return p.setNotice({ kind: "error", text: text(reg.error) }); } p.setNotice({ kind: "ok", text: "Documento anexado e auditado." }); await p.load(); }; return <div className="library-attachments"><div className="library-card-heading"><div><span className="section-kicker">Documentos e anexos</span><h4>Anexos desta entidade</h4></div><label className="library-primary library-upload"><Plus size={14} /> Anexar<input type="file" hidden onChange={upload} /></label></div>{rows.length ? rows.map((x: Row) => <div className="library-attachment" key={x.id}><FileText size={15} /><span><strong>{x.nome_arquivo}</strong><small>{Math.round((x.tamanho_bytes || 0) / 1024)} KB · {date(x.created_at)}</small></span><button type="button" onClick={async () => { const r = await supabase.storage.from("biblioteca-documentos").createSignedUrl(x.storage_path, 300); if (r.error) p.setNotice({ kind: "error", text: text(r.error) }); else window.open(r.data.signedUrl, "_blank", "noopener,noreferrer"); }}>Abrir</button></div>) : <p className="library-muted">Nenhum documento anexado.</p>}</div>; }
function BlocksPanel(p: any) {
  const [page, setPage] = useState(1);
  const query = normalizeLibrarySearch(p.search);
  const now = new Date();
  const isCurrentBlock = (block: Row) => block.ativo && (!block.fim || new Date(block.fim) >= now);
  const isExpiredBlock = (block: Row) => {
    if (!block.ativo || !block.fim) return false;
    const end = new Date(block.fim);
    return !Number.isNaN(end.getTime()) && end < now;
  };
  const statusFor = (block: Row) => {
    if (isCurrentBlock(block)) return { label: "Ativo", tone: "red" };
    if (isExpiredBlock(block)) return { label: "Prazo encerrado", tone: "gray" };
    return block.ativo ? { label: "Verificar prazo", tone: "orange" } : { label: "Resolvido", tone: "gray" };
  };
  const active = p.blocks.filter(isCurrentBlock);
  const expired = p.blocks.filter(isExpiredBlock);
  const resolved = p.blocks.filter((block: Row) => !block.ativo);
  const filtered = p.blocks.filter((block: Row) => {
    const status = statusFor(block).label;
    return normalizeLibrarySearch([
      p.readerName(block.leitor_id),
      block.motivo,
      date(block.inicio || block.created_at),
      date(block.fim),
      status,
      block.ativo ? "ativo" : "resolvido",
    ].join(" ")).includes(query);
  });

  useEffect(() => setPage(1), [query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / 25));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * 25, currentPage * 25);
  const candidates = async () => {
    const byReader = new Map<number, { reader: Row; reason: string }>();
    const overdueCounts: Row = {};
    p.overdue.forEach((loan: Row) => { overdueCounts[Number(loan.leitor_id)] = (overdueCounts[Number(loan.leitor_id)] || 0) + 1; });
    Object.entries(overdueCounts).forEach(([readerId, count]) => {
      const id = Number(readerId);
      if (active.some((block: Row) => Number(block.leitor_id) === id)) return;
      const name = p.readerName(id);
      byReader.set(id, { reader: { id, nome: name }, reason: `${count} empréstimo(s) em atraso` });
    });

    let offset = 0;
    while (true) {
      const { data, error } = await supabase.rpc("bib_listar_leitores", {
        p_termo: null,
        p_status: "SUSPENSO",
        p_limite: 50,
        p_offset: offset,
      });
      if (error) throw error;
      const pageRows = (data || []) as Row[];
      pageRows.forEach((row) => {
        const id = Number(row.id);
        if (active.some((block: Row) => Number(block.leitor_id) === id)) return;
        const existing = byReader.get(id);
        byReader.set(id, {
          reader: { ...row, nome: row.nome_exibicao },
          reason: existing ? `${existing.reason}; leitor suspenso por infração` : "Leitor suspenso por infração",
        });
      });
      offset += pageRows.length;
      if (pageRows.length < 50) break;
    }
    return [...byReader.values()];
  };
  const automatic = async (affected: { reader: Row; reason: string }[]) => {
    if (!p.canManage) return p.setNotice({ kind: "error", text: "Seu perfil não pode aplicar bloqueios." });
    let created = 0;
    for (const { reader, reason } of affected) {
      const result = await supabase.rpc("bib_registrar_bloqueio", {
        p_leitor_id: reader.id,
        p_motivo: `Bloqueio automático: ${reason}`,
        p_fim: null,
      });
      if (!result.error) created++;
    }
    p.setNotice({ kind: "ok", text: `${created} bloqueio(s) automático(s) criado(s).` });
    await p.load();
  };
  const requestAutomatic = async () => {
    if (!p.canManage) return p.setNotice({ kind: "error", text: "Seu perfil não pode aplicar bloqueios." });
    let affected: { reader: Row; reason: string }[];
    try {
      affected = await candidates();
    } catch (error) {
      return p.setNotice({ kind: "error", text: text(error) });
    }
    if (!affected.length) return p.setNotice({ kind: "ok", text: "Nenhum leitor precisa de novo bloqueio automático." });
    const names = affected.slice(0, 5).map(({ reader }) => reader.nome).filter(Boolean).join(", ");
    const more = affected.length > 5 ? ` e mais ${affected.length - 5}` : "";
    p.setConfirm({
      title: "Reaplicar bloqueios automáticos?",
      message: `${affected.length} leitor(es) serão afetados${names ? `: ${names}${more}` : more}. Serão considerados empréstimos em atraso e leitores suspensos sem bloqueio vigente. Deseja continuar?`,
      action: () => automatic(affected),
    });
  };
  const resolve = async (id: any) => {
    if (!p.canManage) return p.setNotice({ kind: "error", text: "Seu perfil não pode resolver bloqueios." });
    const result = await supabase.rpc("bib_resolver_bloqueio", {
      p_bloqueio_id: id,
      p_motivo: "Regularização registrada no atendimento",
    });
    if (result.error) p.setNotice({ kind: "error", text: text(result.error) });
    else {
      p.setNotice({ kind: "ok", text: "Bloqueio resolvido." });
      await p.load();
    }
  };

  return (
    <section className="library-panel library-blocks-panel">
      <Header
        title="Bloqueios e regras de circulação"
        description="Consulte bloqueios vigentes, prazos e histórico de regularizações."
        search={p.search}
        setSearch={p.setSearch}
        searchLabel="Buscar bloqueios por leitor, motivo, prazo ou situação"
        action={requestAutomatic}
        actionLabel="Reaplicar bloqueios automáticos"
      />
      <div className="library-blocks-summary" aria-label="Resumo dos bloqueios">
        <div><span>Ativos agora</span><strong>{active.length}</strong></div>
        <div><span>Prazo encerrado</span><strong>{expired.length}</strong></div>
        <div><span>Resolvidos</span><strong>{resolved.length}</strong></div>
      </div>
      <div className="library-blocks-guidance">
        <Shield size={17} aria-hidden="true" />
        <p>A rotina identifica leitores com empréstimos em atraso e leitores suspensos. Nenhum bloqueio é criado ao abrir esta tela; a ação automática solicita confirmação antes de registrar os bloqueios identificados.</p>
      </div>
      {rows.length ? (
        <Table headers={["Leitor", "Motivo", "Início", "Fim", "Status", "Ações"]}>
          {rows.map((block: Row) => {
            const status = statusFor(block);
            return (
              <tr key={block.id}>
                <td><strong>{p.readerName(block.leitor_id)}</strong></td>
                <td>{block.motivo || "—"}</td>
                <td>{date(block.inicio || block.created_at)}</td>
                <td>{date(block.fim)}</td>
                <td><span className={`library-pill library-pill--${status.tone}`}>{status.label}</span></td>
                <td className="table-actions">
                  {block.ativo && (
                    <button
                      type="button"
                      aria-label={`Resolver bloqueio de ${p.readerName(block.leitor_id)}`}
                      title={`Resolver bloqueio de ${p.readerName(block.leitor_id)}`}
                      onClick={() => void resolve(block.id)}
                    >Resolver</button>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      ) : (
        <div className="library-empty library-list-empty" role="status" aria-live="polite">
          <Shield size={30} aria-hidden="true" />
          <strong>{query ? "Nenhum bloqueio corresponde à busca." : "Nenhum bloqueio registrado."}</strong>
          {query && <button className="library-primary" type="button" onClick={() => p.setSearch("")}><X size={15} /> Limpar busca</button>}
        </div>
      )}
      <Pagination page={currentPage} total={filtered.length} onChange={setPage} />
    </section>
  );
}

function ReservationsPanel(p: any) {
  const [page, setPage] = useState(1);
  const query = normalizeLibrarySearch(p.search);
  const filtered = p.reservations.filter((reservation: Row) => normalizeLibrarySearch([
    p.bookTitle(reservation.livro_id),
    p.readerName(reservation.leitor_id),
    reservationStatusText(reservation.status),
    reservation.status,
    reservation.observacoes,
    date(reservation.created_at),
  ].join(" ")).includes(query));

  useEffect(() => setPage(1), [query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / 25));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * 25, currentPage * 25);
  const statusTone = (status: any) => {
    const value = String(status || "").toUpperCase();
    if (value === "ATIVA") return "blue";
    if (["AGUARDANDO_RETIRADA", "PENDENTE"].includes(value)) return "orange";
    return "gray";
  };

  return (
    <section className="library-panel library-reservations-panel">
      <Header
        title="Reservas"
        description="Consulte as reservas registradas, o livro, o leitor e a situação de cada solicitação."
        search={p.search}
        setSearch={p.setSearch}
        searchLabel="Buscar reservas por livro, leitor, status ou observações"
      />
      {rows.length ? (
        <Table headers={["Livro", "Leitor", "Status", "Criada em", "Observações"]}>
          {rows.map((reservation: Row) => (
            <tr key={reservation.id}>
              <td><strong>{p.bookTitle(reservation.livro_id)}</strong></td>
              <td>{p.readerName(reservation.leitor_id)}</td>
              <td><span className={`library-pill library-pill--${statusTone(reservation.status)}`}>{reservationStatusText(reservation.status)}</span></td>
              <td>{date(reservation.created_at)}</td>
              <td>{reservation.observacoes || "—"}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <div className="library-empty library-list-empty" role="status" aria-live="polite">
          <ClipboardList size={30} aria-hidden="true" />
          <strong>{query ? "Nenhuma reserva corresponde à busca." : "Nenhuma reserva cadastrada."}</strong>
          {query && <button className="library-primary" type="button" onClick={() => p.setSearch("")}><X size={15} /> Limpar busca</button>}
        </div>
      )}
      <Pagination page={currentPage} total={filtered.length} onChange={setPage} />
      <p className="library-muted library-reservations-note">As reservas respeitam as regras da biblioteca, a situação do leitor e a disponibilidade do acervo.</p>
    </section>
  );
}

export function InventoryPanel(p: any) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [listPage, setListPage] = useState(1);
  const [itemPage, setItemPage] = useState(1);
  const [pending, setPending] = useState(false);
  const actionLock = useRef(false);
  const active = p.inventories.find((inventory: Row) => inventory.id === selectedId);
  const items: Row[] = p.inventoryItems.filter((item: Row) => item.inventario_id === selectedId);
  const progress = getInventoryProgress(items);
  const copyFor = (item: Row) => p.copies.find((copy: Row) => copy.id === item.exemplar_id);
  const copyCode = (item: Row) => item.codigo_informado || copyFor(item)?.codigo || `Exemplar #${item.exemplar_id}`;
  const copyTitle = (item: Row) => {
    const copy = copyFor(item);
    return copy ? p.bookTitle(copy.livro_id) : "";
  };
  const inventoryTitle = (inventory: Row) => inventory.codigo || inventory.nome || `Inventário #${inventory.id}`;
  const listView = getInventoryPage<Row>(p.inventories, p.search, listPage, (inventory) => [
    inventoryTitle(inventory), inventory.nome, statusLabel(inventory.status), inventory.status,
    inventory.observacoes, inventory.escopo?.descricao, date(inventory.created_at || inventory.data_inicio),
  ].join(" "));
  const itemView = getInventoryPage<Row>(items, p.search, itemPage, (item) => [
    copyCode(item), copyTitle(item), statusLabel(item.situacao_encontrada),
    item.lido_em ? "Conferido" : "Pendente", item.observacao,
  ].join(" "));

  useEffect(() => { setListPage(1); setItemPage(1); }, [p.search, selectedId]);

  const perform = async (action: () => Promise<void>) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setPending(true);
    try { await action(); }
    catch (error) { p.setNotice({ kind: "error", text: text(error) }); }
    finally { actionLock.current = false; setPending(false); }
  };
  const start = () => perform(async () => {
    const result = await supabase.rpc("bib_iniciar_inventario", {
      p_nome: `Inventário físico ${new Date().toLocaleDateString("pt-BR")}`,
      p_escopo: {},
    });
    if (result.error) p.setNotice({ kind: "error", text: text(result.error) });
    else {
      p.setNotice({ kind: "ok", text: "Inventário iniciado com todos os exemplares ativos." });
      await p.load({ background: true });
    }
  });
  const scan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const scanForm = event.currentTarget;
    const data = new FormData(scanForm);
    const codigo = String(data.get("codigo") || "").trim();
    if (!active || !codigo || pending) return;
    await perform(async () => {
      const result = await supabase.rpc("bib_registrar_leitura_inventario", {
        p_inventario_id: active.id,
        p_codigo: codigo,
        p_observacao: String(data.get("observacao") || "").trim() || null,
      });
      if (result.error) p.setNotice({ kind: "error", text: text(result.error) });
      else {
        scanForm.reset();
        p.setNotice({ kind: "ok", text: `Exemplar ${codigo} conferido.` });
        await p.load({ background: true });
      }
    });
  };
  const finish = () => perform(async () => {
    if (!active) return;
    const result = await supabase.rpc("bib_concluir_inventario", {
      p_inventario_id: active.id,
      p_observacao: `Conferência concluída: ${progress.reviewed} de ${progress.total} itens lidos.`,
    });
    if (result.error) p.setNotice({ kind: "error", text: text(result.error) });
    else {
      p.setNotice({ kind: "ok", text: "Inventário concluído e registrado no histórico." });
      setSelectedId(null);
      p.setSearch("");
      await p.load({ background: true });
    }
  });
  const requestFinish = () => {
    if (!active || pending) return;
    p.setConfirm({
      title: "Concluir inventário?",
      message: progress.pending
        ? `Há ${progress.pending} exemplar(es) ainda pendente(s). Deseja concluir mesmo assim?`
        : "Todos os exemplares foram conferidos. Deseja concluir este inventário?",
      action: finish,
    });
  };
  const cancel = () => perform(async () => {
    if (!active) return;
    const result = await supabase.rpc("bib_cancelar_inventario", {
      p_inventario_id: active.id,
      p_motivo: "Cancelado pelo operador no módulo",
    });
    if (result.error) p.setNotice({ kind: "error", text: text(result.error) });
    else {
      p.setNotice({ kind: "ok", text: "Inventário cancelado." });
      setSelectedId(null);
      p.setSearch("");
      await p.load({ background: true });
    }
  });
  const requestCancel = () => {
    if (!active || pending) return;
    p.setConfirm({
      title: "Cancelar inventário?",
      message: "A conferência será encerrada e permanecerá registrada no histórico. Deseja continuar?",
      action: cancel,
    });
  };
  const backToList = () => { setSelectedId(null); p.setSearch(""); };

  return (
    <section className="library-panel library-inventory-panel" aria-busy={pending}>
      <Header
        title="Inventário físico"
        description={active ? "Confira os exemplares e acompanhe os itens pendentes desta conferência." : "Consulte as conferências do acervo e inicie um novo inventário físico."}
        search={p.search}
        setSearch={p.setSearch}
        searchLabel={active ? "Buscar exemplares por código, livro, situação ou observação" : "Buscar inventários por nome, código, status ou observações"}
        action={active ? undefined : start}
        actionDisabled={pending}
        actionLabel={pending ? "Iniciando inventário..." : "Iniciar inventário"}
      />
      {(p.inventories.length >= 1000 || p.inventoryItems.length >= 1000) && (
        <p className="library-inventory-limit" role="status">A visualização atingiu o limite de 1.000 registros carregados. A lista, as contagens e o progresso podem estar incompletos; solicite uma conferência à equipe responsável antes de concluir o inventário.</p>
      )}
      {active ? (
        <div className="library-inventory-workspace">
          <div className="library-inventory-navigation">
            <button type="button" disabled={pending} onClick={backToList}><ArrowLeft size={15} /> Voltar à lista de inventários</button>
            <span>Voltar à lista não cancela a conferência.</span>
          </div>
          <div className="library-inventory-heading">
            <div>
              <span className="section-kicker">Conferência em andamento</span>
              <h3>{inventoryTitle(active)}</h3>
              <p>{progress.reviewed} conferidos de {progress.total} exemplares · {progress.pending} pendentes</p>
            </div>
            <div className="library-form-actions">
              <button type="button" disabled={pending} onClick={requestCancel}>Cancelar inventário</button>
              <button type="button" className="library-primary" disabled={pending || !items.length} onClick={requestFinish}>Concluir inventário</button>
            </div>
          </div>
          <div className="library-inventory-progress-label"><span>Progresso da conferência</span><strong>{progress.percent}%</strong></div>
          <div className="library-inventory-progress" role="progressbar" aria-label="Progresso da conferência" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} aria-valuetext={`${progress.reviewed} de ${progress.total} exemplares conferidos`}>
            <i style={{ width: `${progress.percent}%` }} />
          </div>
          <form className="library-inventory-scan" onSubmit={scan}>
            <label>Código do exemplar<input autoFocus required autoComplete="off" name="codigo" disabled={pending} aria-describedby="inventory-scan-help" placeholder="Digite ou leia o código de barras" /></label>
            <label>Observação<input name="observacao" disabled={pending} placeholder="Opcional: avaria, localização divergente..." /></label>
            <button className="library-primary" disabled={pending || !items.length} type="submit"><Check size={15} /> {pending ? "Processando..." : "Registrar leitura"}</button>
          </form>
          <p id="inventory-scan-help" className="library-muted library-inventory-note">Informe o código e confirme em Registrar leitura. A busca da tabela não altera o total nem o progresso do inventário.</p>
          {itemView.rows.length ? (
            <Table headers={["Exemplar", "Situação", "Leitura", "Observação"]}>
              {itemView.rows.map((item: Row) => (
                <tr key={item.id}>
                  <td><strong>{copyCode(item)}</strong>{copyTitle(item) && <small>{copyTitle(item)}</small>}</td>
                  <td>{statusLabel(item.situacao_encontrada)}</td>
                  <td><span className={`library-pill ${item.lido_em ? "library-pill--green" : "library-pill--orange"}`}>{item.lido_em ? `Conferido às ${time(item.lido_em)}` : "Pendente"}</span></td>
                  <td>{item.observacao || "—"}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <div className="library-empty" role="status">
              <ClipboardList size={30} aria-hidden="true" />
              <strong>{itemView.query ? "Nenhum exemplar corresponde à busca nesta conferência." : "Nenhum exemplar vinculado a este inventário."}</strong>
              {itemView.query && <button className="library-primary" type="button" onClick={() => p.setSearch("")}><X size={15} /> Limpar busca</button>}
            </div>
          )}
          <Pagination page={itemView.currentPage} total={itemView.total} onChange={setItemPage} />
        </div>
      ) : (
        <>
          {listView.rows.length ? (
            <Table headers={["Inventário", "Status", "Início", "Progresso", "Ações"]}>
              {listView.rows.map((inventory: Row) => {
                const total = p.inventoryItems.filter((item: Row) => item.inventario_id === inventory.id);
                const inventoryProgress = getInventoryProgress(total);
                return (
                  <tr key={inventory.id}>
                    <td><strong>{inventoryTitle(inventory)}</strong><small>{inventory.observacoes || inventory.escopo?.descricao || "Conferência do acervo ativo"}</small></td>
                    <td><span className={`library-pill ${inventory.status === "EM_EXECUCAO" ? "library-pill--blue" : inventory.status === "CONCLUIDO" ? "library-pill--green" : "library-pill--gray"}`}>{statusLabel(inventory.status)}</span></td>
                    <td>{date(inventory.created_at || inventory.data_inicio)}</td>
                    <td>{inventoryProgress.reviewed} / {inventoryProgress.total}<small>{inventoryProgress.percent}% conferido</small></td>
                    <td className="table-actions">
                      {inventory.status === "EM_EXECUCAO" && <button type="button" disabled={pending} aria-label={`Abrir conferência: ${inventoryTitle(inventory)}`} onClick={() => { setSelectedId(inventory.id); p.setSearch(""); }}>Abrir conferência</button>}
                    </td>
                  </tr>
                );
              })}
            </Table>
          ) : (
            <div className="library-empty" role="status">
              <ClipboardList size={30} aria-hidden="true" />
              <strong>{listView.query ? "Nenhum inventário corresponde à busca." : "Nenhum inventário cadastrado."}</strong>
              {listView.query && <button className="library-primary" type="button" onClick={() => p.setSearch("")}><X size={15} /> Limpar busca</button>}
            </div>
          )}
          <Pagination page={listView.currentPage} total={listView.total} onChange={setListPage} />
          <p className="library-muted library-inventory-note">Cada inventário mantém o histórico da conferência, dos itens não localizados e das divergências.</p>
        </>
      )}
    </section>
  );
}

function ConfigPanel(p: any) {
  const x = p.config || {};
  const submitConfiguration = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("nome") ?? "").trim();
    if (!name) {
      const nameField = form.elements.namedItem("nome");
      if (nameField instanceof HTMLInputElement) {
        nameField.setCustomValidity("Informe o nome da biblioteca.");
        nameField.reportValidity();
        nameField.setCustomValidity("");
      }
      return;
    }
    if (!p.canManage) {
      p.setNotice({ kind: "error", text: "Seu perfil não pode alterar as configurações da Biblioteca." });
      return;
    }

    const payload = {
      p_nome_biblioteca: name,
      p_prazo_padrao: Number(data.get("padrao")),
      p_prazo_maximo: Number(data.get("maximo")),
      p_renovacoes: Number(data.get("renovacoes")),
      p_limite: Number(data.get("limite")),
      p_dias_alerta: Number(data.get("alerta")),
      p_permite_reserva: data.get("reservas") === "on",
    };

    void (async () => {
      p.setBusy(true);
      try {
        const result = await supabase.rpc("bib_salvar_configuracao", payload);
        if (result.error) {
          p.setNotice({ kind: "error", text: text(result.error) });
          return;
        }
        p.setForm(null);
        p.setNotice({ kind: "ok", text: "Configuração salva com sucesso." });
        await p.load();
      } catch (error) {
        p.setNotice({ kind: "error", text: text(error) });
      } finally {
        p.setBusy(false);
      }
    })();
  };

  return (
    <section className="library-panel library-config-panel">
      <Header
        title="Configurações da Biblioteca"
        description="Identificação, prazos, limites, renovações, alertas e reservas."
        action={() => p.setForm("configuracoes")}
        actionLabel="Editar configurações"
        actionIcon={Settings2}
        actionDisabled={!p.canManage}
        showSearch={false}
      />
      <section className="library-config-overview" aria-label="Resumo das configurações atuais">
        <article className="library-config-card library-config-card--identity">
          <div className="library-config-card-heading"><span><Library size={17} /></span><h3>Identificação</h3></div>
          <strong className="library-config-library-name">{x.nome_biblioteca || x.nome || "Biblioteca Municipal"}</strong>
          <p>Nome exibido nos fluxos de atendimento da Biblioteca.</p>
        </article>
        <article className="library-config-card">
          <div className="library-config-card-heading"><span><Clock3 size={17} /></span><h3>Prazos e limites</h3></div>
          <dl className="library-config-values">
            <div><dt>Prazo padrão</dt><dd>{x.prazo_padrao_dias || 14} dias</dd></div>
            <div><dt>Prazo máximo</dt><dd>{x.prazo_maximo_dias || 30} dias</dd></div>
            <div><dt>Renovações máximas</dt><dd>{x.renovacoes_maximas ?? 1}</dd></div>
            <div><dt>Limite por leitor</dt><dd>{x.limite_livros_por_leitor || 3} livros</dd></div>
          </dl>
        </article>
        <article className="library-config-card">
          <div className="library-config-card-heading"><span><Bell size={17} /></span><h3>Alertas e reservas</h3></div>
          <dl className="library-config-values">
            <div><dt>Alerta de atraso</dt><dd>{x.dias_alerta_atraso ?? 1} dias</dd></div>
            <div><dt>Reservas</dt><dd><span className={`library-config-status ${x.permite_reserva === true ? "is-enabled" : "is-disabled"}`}>{x.permite_reserva === true ? "Permitidas" : "Desativadas"}</span></dd></div>
          </dl>
        </article>
      </section>
      <p className="library-config-note"><Info size={15} /> Os valores exibidos refletem as configurações carregadas; campos sem valor usam os padrões apresentados no formulário.</p>
      {p.form === "configuracoes" && (
        <LibraryModal onClose={() => !p.busy && p.setForm(null)} labelledBy="library-config-form-title">
          <form className="library-form library-config-form" onSubmit={submitConfiguration}>
            <div className="library-form-head">
              <div>
                <span className="section-kicker">Parâmetros de operação</span>
                <h3 id="library-config-form-title">Editar configurações da Biblioteca</h3>
                <p>Atualize os valores usados pelos fluxos atuais de circulação e atendimento.</p>
              </div>
              <button type="button" aria-label="Fechar edição das configurações" disabled={p.busy} onClick={() => p.setForm(null)}><X size={17} /></button>
            </div>
            <div className="library-config-form-grid">
              <section className="library-config-form-group" aria-labelledby="library-config-identification-title">
                <div className="library-config-group-heading"><h4 id="library-config-identification-title">Identificação</h4><p>Como a biblioteca será apresentada à equipe.</p></div>
                <label className="library-config-field"><span>Nome da biblioteca</span><input required name="nome" type="text" autoComplete="off" defaultValue={x.nome_biblioteca || x.nome || "Biblioteca Municipal"} /><small>Informe um nome para identificar esta unidade.</small></label>
              </section>
              <section className="library-config-form-group" aria-labelledby="library-config-circulation-title">
                <div className="library-config-group-heading"><h4 id="library-config-circulation-title">Prazos e limites</h4><p>Parâmetros apresentados durante a circulação de exemplares.</p></div>
                <div className="library-config-fields">
                  <label className="library-config-field"><span>Prazo padrão</span><div className="library-config-input-unit"><input required name="padrao" type="number" min="1" step="1" inputMode="numeric" defaultValue={x.prazo_padrao_dias || 14} /><span>dias</span></div><small>Prazo sugerido ao registrar um empréstimo.</small></label>
                  <label className="library-config-field"><span>Prazo máximo</span><div className="library-config-input-unit"><input required name="maximo" type="number" min="1" step="1" inputMode="numeric" defaultValue={x.prazo_maximo_dias || 30} /><span>dias</span></div><small>Limite exibido no fluxo de empréstimo.</small></label>
                  <label className="library-config-field"><span>Renovações máximas</span><div className="library-config-input-unit"><input required name="renovacoes" type="number" min="0" step="1" inputMode="numeric" defaultValue={x.renovacoes_maximas ?? 1} /><span>renovações</span></div><small>Quantidade máxima de renovações permitidas.</small></label>
                  <label className="library-config-field"><span>Limite por leitor</span><div className="library-config-input-unit"><input required name="limite" type="number" min="1" step="1" inputMode="numeric" defaultValue={x.limite_livros_por_leitor || 3} /><span>livros</span></div><small>Quantidade máxima de empréstimos ativos.</small></label>
                </div>
              </section>
              <section className="library-config-form-group" aria-labelledby="library-config-alerts-title">
                <div className="library-config-group-heading"><h4 id="library-config-alerts-title">Alertas e reservas</h4><p>Preferências adicionais da rotina de atendimento.</p></div>
                <div className="library-config-fields library-config-fields--compact">
                  <label className="library-config-field"><span>Dias para alerta de atraso</span><div className="library-config-input-unit"><input required name="alerta" type="number" min="0" step="1" inputMode="numeric" defaultValue={x.dias_alerta_atraso ?? 1} /><span>dias</span></div><small>Antecedência configurada para os avisos de atraso.</small></label>
                  <label className="library-config-reservations"><input name="reservas" type="checkbox" defaultChecked={x.permite_reserva === true} /><span><strong>Permitir reservas</strong><small>Disponibiliza a opção de reserva nos fluxos da Biblioteca.</small></span></label>
                </div>
              </section>
            </div>
            <div className="library-form-actions">
              <button type="button" disabled={p.busy} onClick={() => p.setForm(null)}>Cancelar</button>
              <button className="library-primary" disabled={p.busy} type="submit"><Check size={15} /> {p.busy ? "Salvando..." : "Salvar configuração"}</button>
            </div>
          </form>
        </LibraryModal>
      )}
    </section>
  );
}

function ReportsPanel(p: any) {
  const [period, setPeriod] = useState("30");
  const [status, setStatus] = useState("TODOS");
  const periodDays = Number(period);
  const report = getLibraryReportData({
    loans: p.loans,
    loanItems: p.loanItems,
    copies: p.copies,
    overdue: p.overdue,
    periodDays,
    status,
  });
  const periodLabel = period === "365" ? "Último ano" : `Últimos ${period} dias`;
  const statusLabels: Record<string, string> = {
    TODOS: "Todos os status",
    ABERTO: "Em aberto",
    PARCIAL: "Parcial",
    ATRASADO: "Atrasado",
    DEVOLVIDO: "Devolvido",
  };

  useEffect(() => {
    const clearPrintMode = () => document.body.classList.remove("library-report-print-mode");
    window.addEventListener("afterprint", clearPrintMode);
    return () => {
      window.removeEventListener("afterprint", clearPrintMode);
      clearPrintMode();
    };
  }, []);

  const exportCsv = () => {
    const csv = buildLibraryCirculationCsv(report.filteredLoans, p.readerName);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `relatorio-circulacao-${period}-dias-${status.toLowerCase()}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const printReport = () => {
    document.body.classList.add("library-report-print-mode");
    window.requestAnimationFrame(() => window.print());
  };

  const maxBookCount = Math.max(1, ...report.topBooks.map((book) => book.count));

  return (
    <section className="library-panel library-report-panel">
      <Header
        title="Relatórios operacionais"
        description="Acompanhe circulação, atrasos, devoluções e livros mais movimentados por período."
        showSearch={false}
      />
      <div className="library-report-filters" role="group" aria-label="Filtros do relatório">
        <label htmlFor="library-report-period">Período</label>
        <select id="library-report-period" value={period} onChange={(event) => setPeriod(event.target.value)}>
          <option value="7">Últimos 7 dias</option>
          <option value="30">Últimos 30 dias</option>
          <option value="90">Últimos 90 dias</option>
          <option value="365">Último ano</option>
        </select>
        <label htmlFor="library-report-status">Status</label>
        <select id="library-report-status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="TODOS">Todos os status</option>
          <option value="ABERTO">Em aberto</option>
          <option value="PARCIAL">Parcial</option>
          <option value="ATRASADO">Atrasado</option>
          <option value="DEVOLVIDO">Devolvido</option>
        </select>
        <div className="library-report-actions">
          <button className="library-primary" type="button" disabled={!report.filteredLoans.length} onClick={exportCsv} title={!report.filteredLoans.length ? "Não há empréstimos para exportar com estes filtros." : undefined}>
            <FileText size={15} /> Exportar CSV
          </button>
          <button type="button" onClick={printReport}><Printer size={15} /> Imprimir relatório</button>
        </div>
      </div>
      <div className="library-report-context" role="status" aria-live="polite">
        <strong>{periodLabel}</strong><span aria-hidden="true">·</span><span>{statusLabels[status]}</span>
      </div>
      <p className="library-report-note"><Info size={15} /> Empréstimos são agrupados pela data de retirada; devoluções, pela data em que cada item foi devolvido. Cada retirada e devolução conta como uma movimentação, e o filtro de status é aplicado aos dois indicadores.</p>
      <div className="library-shortcuts library-report-metrics" role="group" aria-label="Indicadores do período">
        <Shortcut icon={BarChart3} title="Empréstimos" value={`${report.filteredLoans.length} no período`} />
        <Shortcut icon={Check} title="Devoluções" value={`${report.returnedItems.length} itens`} />
        <Shortcut icon={CircleAlert} title="Atrasados" value={`${report.delayedLoans.length} empréstimos`} />
        <Shortcut icon={Users} title="Em circulação" value={`${report.activeLoans.length} empréstimos`} />
      </div>
      <div className="library-report-grid">
        <section className="library-dashboard-card library-report-card" aria-labelledby="library-report-top-books">
          <div className="library-card-heading"><div><span className="section-kicker">Demanda</span><h3 id="library-report-top-books">Livros mais movimentados</h3></div></div>
          {report.topBooks.length ? (
            <ol className="library-report-top-books">
              {report.topBooks.map(({ bookId, count }, index) => (
                <li className="library-report-top-book" key={bookId}>
                  <span className="library-report-rank" aria-hidden="true">{index + 1}</span>
                  <div className="library-report-book-copy"><strong>{p.bookTitle(Number(bookId))}</strong><small>{count} movimentação(ões) no período</small><span className="library-report-bar" role="img" aria-label={`${count} movimentações`}><i style={{ width: `${Math.round((count / maxBookCount) * 100)}%` }} /></span></div>
                  <strong className="library-report-book-count">{count}</strong>
                </li>
              ))}
            </ol>
          ) : (
            <div className="library-report-empty"><BookOpen size={22} /><strong>Nenhuma movimentação encontrada</strong><p>Amplie o período ou altere o filtro de status para consultar outros registros.</p></div>
          )}
        </section>
        <section className="library-dashboard-card library-report-card" aria-labelledby="library-report-collection">
          <div className="library-card-heading"><div><span className="section-kicker">Acervo</span><h3 id="library-report-collection">Visão geral</h3></div></div>
          <dl className="library-report-summary">
            <div><dt>Obras cadastradas</dt><dd>{p.books.length}</dd></div>
            <div><dt>Exemplares físicos</dt><dd>{p.copies.length}</dd></div>
            <div><dt>Disponíveis agora</dt><dd>{p.available.length}</dd></div>
            <div><dt>Reservas registradas</dt><dd>{p.reservations.length}</dd></div>
          </dl>
        </section>
      </div>
    </section>
  );
}
function AuditPanel(p: any) {
  const [notificationFilter, setNotificationFilter] = useState<"TODAS" | "NAO_LIDAS" | "LIDAS">("TODAS");
  const [auditPage, setAuditPage] = useState(1);
  const [notificationPage, setNotificationPage] = useState(1);
  const auditRows = (p.audit || []) as Row[];
  const notificationRows = (p.notifications || []) as Row[];
  const query = String(p.search ?? "");
  const filteredAudit = filterAuditRows(auditRows, query) as Row[];
  const filteredNotifications = filterNotificationRows(notificationRows, query, notificationFilter) as Row[];
  const unreadCount = notificationRows.filter((row) => !isNotificationRead(row)).length;
  const pageSize = 25;
  const auditPageCount = Math.max(1, Math.ceil(filteredAudit.length / pageSize));
  const notificationPageCount = Math.max(1, Math.ceil(filteredNotifications.length / pageSize));
  const currentAuditPage = Math.min(auditPage, auditPageCount);
  const currentNotificationPage = Math.min(notificationPage, notificationPageCount);
  const visibleAudit = filteredAudit.slice((currentAuditPage - 1) * pageSize, currentAuditPage * pageSize);
  const visibleNotifications = filteredNotifications.slice((currentNotificationPage - 1) * pageSize, currentNotificationPage * pageSize);

  useEffect(() => {
    setAuditPage(1);
    setNotificationPage(1);
  }, [query, notificationFilter]);

  const priorityLabel: Record<string, string> = { normal: "Normal", alta: "Alta", critica: "Crítica" };

  return (
    <section className="library-panel library-audit-panel">
      <Header
        title="Auditoria e notificações"
        description="Consulte os registros de operação e os avisos da Biblioteca em um só lugar."
        search={p.search}
        setSearch={p.setSearch}
        searchLabel="Buscar por ação, entidade, usuário, título ou mensagem"
      />

      <section className="library-audit-section" aria-labelledby="library-audit-history-title">
        <div className="library-audit-section-heading">
          <div><h2 id="library-audit-history-title">Histórico de operações</h2></div>
          <span className="library-audit-result-count" role="status" aria-live="polite">{filteredAudit.length} de {auditRows.length} registros</span>
        </div>
        {visibleAudit.length ? (
          <>
            <Table headers={["Data e hora", "Ação", "Entidade", "Usuário", "Dados registrados"]}>
              {visibleAudit.map((row) => {
                const details = getAuditDetailsText(row);
                return (
                  <tr key={row.id}>
                    <td><time className="library-audit-time" dateTime={row.created_at ? String(row.created_at) : undefined}>{date(row.created_at)}<small>{time(row.created_at)}</small></time></td>
                    <td><strong>{row.acao || row.operacao || "—"}</strong></td>
                    <td><strong>{row.entidade || row.tabela || "—"}</strong><small>{row.entidade_id ? `Registro #${row.entidade_id}` : ""}</small></td>
                    <td>{row.usuario_id ? `Usuário #${row.usuario_id}` : "—"}</td>
                    <td className="library-audit-data-cell">{details ? <details className="library-audit-details"><summary>Ver dados</summary><pre>{details}</pre></details> : <span className="library-muted">Sem dados complementares</span>}</td>
                  </tr>
                );
              })}
            </Table>
            <Pagination page={currentAuditPage} total={filteredAudit.length} onChange={setAuditPage} pageSize={pageSize} />
          </>
        ) : (
          <div className="library-audit-empty" role="status">
            <Shield size={24} aria-hidden="true" />
            <strong>{query ? "Nenhum registro corresponde à busca." : "Nenhuma operação registrada ainda."}</strong>
            <p>{query ? "Revise os termos pesquisados ou limpe a busca para ver o histórico completo." : "As ações registradas pela Biblioteca aparecerão aqui."}</p>
            {query && <button type="button" onClick={() => p.setSearch("")}><X size={14} /> Limpar busca</button>}
          </div>
        )}
      </section>

      <section className="library-audit-section library-audit-notifications" aria-labelledby="library-notifications-title">
        <div className="library-audit-section-heading">
          <div><h2 id="library-notifications-title">Notificações</h2></div>
          <span className="library-audit-unread-count">{unreadCount} não {unreadCount === 1 ? "lida" : "lidas"}</span>
        </div>
        <div className="library-audit-notification-toolbar">
          <label htmlFor="library-notification-read-filter">Exibir</label>
          <select id="library-notification-read-filter" value={notificationFilter} onChange={(event) => setNotificationFilter(event.target.value as "TODAS" | "NAO_LIDAS" | "LIDAS")}>
            <option value="TODAS">Todas as notificações</option>
            <option value="NAO_LIDAS">Não lidas</option>
            <option value="LIDAS">Lidas</option>
          </select>
          <span role="status" aria-live="polite">{filteredNotifications.length} de {notificationRows.length} notificações</span>
        </div>
        {visibleNotifications.length ? (
          <>
            <Table headers={["Data e hora", "Notificação", "Mensagem", "Prioridade", "Leitura"]}>
              {visibleNotifications.map((row) => {
                const isRead = isNotificationRead(row);
                const priority = String(row.prioridade || "normal").toLowerCase();
                const priorityTone = priority === "critica" || priority === "alta" ? "library-pill--orange" : "library-pill--gray";
                return (
                  <tr key={row.id}>
                    <td><time className="library-audit-time" dateTime={row.created_at ? String(row.created_at) : undefined}>{date(row.created_at)}<small>{time(row.created_at)}</small></time></td>
                    <td><strong>{row.titulo || "Aviso da Biblioteca"}</strong><small>{row.tipo ? String(row.tipo).replaceAll("_", " ") : ""}</small></td>
                    <td className="library-notification-message">{row.mensagem || row.conteudo || "Sem mensagem."}</td>
                    <td><span className={`library-pill ${priorityTone}`}>{priorityLabel[priority] || statusLabel(priority)}</span></td>
                    <td><span className={`library-pill ${isRead ? "library-pill--green" : "library-pill--orange"}`}>{isRead ? "Lida" : "Não lida"}</span>{isRead && row.lida_em && <small className="library-audit-read-time">Em {date(row.lida_em)} · {time(row.lida_em)}</small>}</td>
                  </tr>
                );
              })}
            </Table>
            <Pagination page={currentNotificationPage} total={filteredNotifications.length} onChange={setNotificationPage} pageSize={pageSize} />
          </>
        ) : (
          <div className="library-audit-empty" role="status">
            <Bell size={24} aria-hidden="true" />
            <strong>{query ? "Nenhuma notificação corresponde aos filtros." : notificationRows.length ? "Não há notificações neste filtro." : "Nenhuma notificação disponível."}</strong>
            <p>{query ? "Tente outro termo ou limpe a busca para consultar os avisos." : "Quando houver avisos para a Biblioteca, eles serão exibidos nesta lista."}</p>
            {query && <button type="button" onClick={() => p.setSearch("")}><X size={14} /> Limpar busca</button>}
          </div>
        )}
      </section>
    </section>
  );
}

function Help(p: any) {
  const topics = [
    {
      number: "01",
      icon: BookOpen,
      title: "Organizar o acervo",
      description: "Monte o catálogo e depois registre cada exemplar físico com código e localização.",
      steps: ["Cadastre obras e associe autores, editoras e categorias.", "Inclua exemplares e informe conservação, estante e prateleira."],
      actions: [{ tab: "livros", label: "Abrir catálogo" }, { tab: "exemplares", label: "Ver exemplares" }],
    },
    {
      number: "02",
      icon: Users,
      title: "Atender leitores",
      description: "Use os fluxos de circulação para registrar retiradas e devoluções com clareza.",
      steps: ["Confira o cadastro e a situação do leitor antes do empréstimo.", "Na devolução, selecione os itens pendentes; a entrega pode ser parcial."],
      actions: [{ tab: "leitores", label: "Abrir leitores" }, { tab: "emprestimos", label: "Novo empréstimo" }, { tab: "devolucoes", label: "Registrar devolução" }],
    },
    {
      number: "03",
      icon: ClipboardList,
      title: "Reservas e conferência",
      description: "Acompanhe reservas, bloqueios e inventários a partir de suas telas específicas.",
      steps: ["Confira em Configurações se as reservas estão habilitadas; a tela Reservas reúne as solicitações registradas.", "O inventário ajuda a conferir exemplares e revisar divergências do acervo."],
      actions: [{ tab: "reservas", label: "Abrir reservas" }, { tab: "inventario", label: "Abrir inventário" }],
    },
    {
      number: "04",
      icon: BarChart3,
      title: "Acompanhar e administrar",
      description: "Consulte indicadores, ajuste parâmetros e confira o histórico das operações.",
      steps: ["Relatórios permitem filtrar por período e status, exportar CSV ou imprimir.", "Auditoria e notificações reúnem registros e avisos da Biblioteca."],
      actions: [{ tab: "relatorios", label: "Abrir relatórios" }, { tab: "configuracoes", label: "Ver configurações" }, { tab: "auditoria", label: "Abrir auditoria" }],
    },
  ];

  return (
    <section className="library-panel library-help-panel">
      <Header title="Ajuda" description="Orientações para as rotinas da Biblioteca Municipal." search={p.search} setSearch={p.setSearch} showSearch={false} />
      <div className="library-help-grid">
        {topics.map((topic) => {
          const Icon = topic.icon;
          return (
            <article className="library-help-card" key={topic.number}>
              <div className="library-help-card-heading">
                <span className="library-help-card-icon"><Icon size={18} aria-hidden="true" /></span>
                <div><span className="library-help-step">ETAPA {topic.number}</span><h3>{topic.title}</h3></div>
              </div>
              <p>{topic.description}</p>
              <ol>{topic.steps.map((step) => <li key={step}>{step}</li>)}</ol>
              <div className="library-help-actions">
                {topic.actions.map((action) => (
                  <button type="button" key={action.tab} onClick={() => p.setTab(action.tab)}>
                    <span>{action.label}</span><ChevronRight size={14} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
function LibraryModal({ children, onClose, labelledBy, ariaLabel }: { children: ReactNode; onClose: () => void; labelledBy?: string; ariaLabel?: string }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.focus();

    const focusableElements = () => Array.from(
      dialog?.querySelectorAll<HTMLElement>(
        'a[href]:not([hidden]),button:not([disabled]):not([hidden]),input:not([disabled]):not([hidden]):not([type="hidden"]),select:not([disabled]):not([hidden]),textarea:not([disabled]):not([hidden]),[tabindex]:not([tabindex="-1"]):not([hidden])'
      ) ?? []
    );
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;

      const focusable = focusableElements();
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialog || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, []);

  return (
    <div className="library-modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div
        ref={dialogRef}
        className="library-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={ariaLabel}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>
  );
}
function FeedbackModal({ notice, onClose }: any) { useEffect(() => { const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; document.addEventListener("keydown", onKeyDown); return () => document.removeEventListener("keydown", onKeyDown); }, [onClose]); return <div className="library-modal-backdrop" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className={`library-modal library-feedback library-feedback--${notice.kind}`} role="dialog" aria-modal="true"><div className="library-feedback-icon">{notice.kind === "ok" ? <Check size={24} /> : <CircleAlert size={24} />}</div><h3>{notice.kind === "ok" ? "Operação concluída" : "Não foi possível concluir"}</h3><p>{notice.text}</p><button className="library-primary" type="button" onClick={onClose}>Entendi</button></div></div>; }
function ConfirmModal({ confirm, busy, onCancel, onConfirm }: any) { return <div className="library-modal-backdrop" role="presentation"><div className="library-modal library-feedback" role="dialog" aria-modal="true"><div className="library-feedback-icon library-feedback-icon--warning"><CircleAlert size={24} /></div><h3>{confirm.title}</h3><p>{confirm.message}</p><div className="library-form-actions"><button type="button" onClick={onCancel}>Cancelar</button><button className="library-primary" type="button" disabled={busy} onClick={onConfirm}>Confirmar</button></div></div></div>; }
function Table({ headers, children }: any) { return <div className="library-table-wrap"><table className="library-table"><thead><tr>{headers.map((x: string) => <th key={x}>{x}</th>)}</tr></thead><tbody>{children}</tbody></table></div>; }
function Empty({ label, action }: any) { return <div className="library-empty"><BookOpen size={30} /><strong>{label}</strong>{action && <button className="library-primary" type="button" onClick={action}><Plus size={15} /> Criar cadastro</button>}</div>; }
