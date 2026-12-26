import {prepareHall, HALL_MEDIA_TIMEOUT_MS} from "../mia/prepareHall";
import {useRef,useCallback, useContext} from "react";
import {LoginTransition, NoticeReady} from "../mia/LoginTransition";
import {Mia} from "../mia/Mia";
import {rememberLogin} from "../mia/session";
import {rememberedOfflineOwner,forgetOfflineOwner,lockOfflineVault} from "@/lib/acsSecureOffline";
import type { FirstAccessState } from "@/components/GovernanceFirstAccess";
import {GovernancePendingAssignment,isAwaitingAssignments} from "@/components/GovernancePendingAssignment";
import {canOpenDemandInbox} from "@/lib/healthDemands";
import {canOpenSectorNeeds} from "@/lib/healthSearch";
import { lazy, FormEvent, useEffect, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Activity, AlertTriangle, ArrowLeft, ArrowRight, BarChart3, Baby, BookOpen, BriefcaseBusiness, ChartNoAxesCombined, CalendarDays, Check, ChevronDown, ClipboardCheck, ClipboardList, Construction, Dna, Dumbbell, Edit3, Eye, EyeOff, FileText, GraduationCap, HandHeart, HeartPulse, Landmark, Library, LockKeyhole, LogOut, Map, MapPin, Mail, Navigation, Pencil, Pill, Plus, Search, Share2, ShieldCheck, ShoppingCart, Sprout, Syringe, UserRound, UsersRound } from "lucide-react";
import { Droplets, Recycle } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type { ProcurementOperationsScreen } from "@/components/procurement/CentralFluxosComprasModule";
import { parseProcurementJourneyUrl } from "@/lib/procurementJourney";
import { useDialog } from "@/contexts/DialogContext";
import { SharedCentralGroup } from "@/components/SharedCentralGroup";
import {acsEntryPolicy,type AcsEntryPolicy} from "@/lib/acsEntryPolicy";
import {useMiaAccess} from "@/mia/space/useMiaAccess";
import type {MiaIntent,MiaParameters} from "@/mia/space/contracts";
import {ModuleLoading} from "@/components/ModuleLoading";
const MiaSpace=lazy(()=>import("@/mia/space/MiaSpace").then(m=>({default:m.MiaSpace})));
const MiaDestinationView=lazy(()=>import("@/mia/space/MiaDestinationView").then(m=>({default:m.MiaDestinationView})));
const MiaCompact=lazy(()=>import("@/mia/space/MiaSpace").then(m=>({default:m.MiaCompact})));

// Operational bundles are requested only when the user opens an authorized module.
const GovernanceFirstAccess = lazy(() => import("@/components/GovernanceFirstAccess").then(m => ({ default: m.GovernanceFirstAccess })));
const SectorNeedsPanel = lazy(() => import("@/components/acs/AcsSearchPanel").then(m => ({ default: m.SectorNeedsPanel })));
const HealthDemandList = lazy(() => import("@/components/acs/HealthDemandPanel").then(m => ({ default: m.HealthDemandList })));
const IntegratedTerritoryModule = lazy(() => import("@/components/IntegratedTerritoryModule").then(m => ({ default: m.IntegratedTerritoryModule })));
const TerritoryModule = lazy(() => import("@/components/HealthTerritoryModule").then(m => ({ default: m.TerritoryModule })));
const HealthObligationsModule = lazy(() => import("@/components/HealthObligationsModule").then(m => ({ default: m.HealthObligationsModule })));
const HealthQuestionnairesModule = lazy(() => import("@/components/HealthQuestionnairesModule").then(m => ({ default: m.HealthQuestionnairesModule })));
const LibraryManagementModule = lazy(() => import("@/components/LibraryManagementModule").then(m => ({ default: m.LibraryManagementModule })));
const EducationModules = lazy(() => import("@/components/EducationModules").then(m => ({ default: m.EducationModules })));
const ObrasServicosModules = lazy(() => import("@/components/ObrasServicosModules").then(m => ({ default: m.ObrasServicosModules })));
const SecurityTransitModules = lazy(() => import("@/components/SecurityTransitModules").then(m => ({ default: m.SecurityTransitModules })));
const PlanningUrbanismModules = lazy(() => import("@/components/PlanningUrbanismModules").then(m => ({ default: m.PlanningUrbanismModules })));
const AdministrationFinanceModules = lazy(() => import("@/components/AdministrationFinanceModules").then(m => ({ default: m.AdministrationFinanceModules })));
const SportsLeisureModules = lazy(() => import("@/components/SportsLeisureModules").then(m => ({ default: m.SportsLeisureModules })));
const GovernanceModule = lazy(() => import("@/components/GovernanceModule").then(m => ({ default: m.GovernanceModule })));
const CentralFluxosComprasModule = lazy(() => import("@/components/procurement/CentralFluxosComprasModule").then(m => ({ default: m.CentralFluxosComprasModule })));
const ReceivingAlmoxarifadoModule = lazy(() => import("@/components/procurement/receiving/ReceivingAlmoxarifadoModule").then(m => ({ default: m.ReceivingAlmoxarifadoModule })));
const AcsModuleShell = lazy(() => import("@/components/acs/AcsModuleShell").then(m => ({ default: m.AcsModuleShell })));

type View = "login" | "forgot" | "reset";
type SecretariatArt = "administracao" | "agricultura" | "assistencia" | "cultura" | "economico" | "educacao" | "esporte" | "obras" | "saude" | "seguranca" | "planejamento" | "governanca" | "territorio";
type Secretariat = { name: string; description: string; art: SecretariatArt; tone: string; category: "secretariat" | "shared" };

const secretariats: Secretariat[] = [
  { name: "Administração e Finanças", description: "Gestão administrativa, orçamentária e financeira", art: "administracao", tone: "blue", category: "secretariat" },
  { name: "Agricultura e Meio Ambiente", description: "Desenvolvimento rural, sustentabilidade e território", art: "agricultura", tone: "green", category: "secretariat" },
  { name: "Assistência Social", description: "Proteção social, famílias e cidadania", art: "assistencia", tone: "rose", category: "secretariat" },
  { name: "Cultura e Turismo", description: "Patrimônio, eventos, cultura e experiências", art: "cultura", tone: "purple", category: "secretariat" },
  { name: "Desenvolvimento Econômico", description: "Emprego, inovação e fortalecimento local", art: "economico", tone: "orange", category: "secretariat" },
  { name: "Educação", description: "Rede municipal, aprendizagem e comunidade escolar", art: "educacao", tone: "indigo", category: "secretariat" },
  { name: "Esporte e Lazer", description: "Atividade física, recreação e qualidade de vida", art: "esporte", tone: "cyan", category: "secretariat" },
  { name: "Obras e Serviços Públicos", description: "Infraestrutura, manutenção e serviços urbanos", art: "obras", tone: "amber", category: "secretariat" },
  { name: "Saúde e Vigilância Sanitária", description: "Atenção à saúde, cuidado e vigilância", art: "saude", tone: "teal", category: "secretariat" },
  { name: "Segurança Pública e Trânsito", description: "Prevenção, mobilidade e segurança viária", art: "seguranca", tone: "slate", category: "secretariat" },
  { name: "Planejamento e Urbanismo", description: "Planejamento territorial, ordenamento urbano e desenvolvimento da cidade", art: "planejamento", tone: "sky", category: "secretariat" },
  { name: "Governança", description: "Usuários, acessos, auditoria e integridade", art: "governanca", tone: "navy", category: "shared" },
  { name: "Território", description: "Base cartográfica, camadas e versões de mapas da Prefeitura", art: "territorio", tone: "sky", category: "shared" },
];

function BrandMark({ compact = false }: { compact?: boolean }) {
  return <div className={`brand ${compact ? "brand--compact" : ""}`} aria-label="MatrixIA"><div className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></div><div className="brand-wordmark"><strong>Matrix</strong><em>IA</em><small>inteligência municipal</small></div></div>;
}

function Field({ label, icon: Icon, type = "text", value, onChange, placeholder, autoComplete, disabled, suffix }: any) {
  return <label className="field"><span>{label}</span><div className="field-control"><Icon size={18} strokeWidth={1.8} aria-hidden="true" /><input type={type} value={value} onChange={onChange} placeholder={placeholder} autoComplete={autoComplete} disabled={disabled} required />{suffix}</div></label>;
}

function initials(user: User) {
  const name = user.user_metadata?.full_name || user.user_metadata?.name || user.email || "U";
  return name.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part: string) => part[0].toUpperCase()).join("");
}

type HealthModule = { name: string; description: string; icon: LucideIcon };
type HealthGroup = { name: string; count: number; icon: LucideIcon; tone: "blue" | "green" | "purple" | "orange"; modules: HealthModule[] };
type CultureModule = HealthModule & { action?: "library" | "minutes"; badge?: string };
type CultureGroup = Omit<HealthGroup, "modules"> & { modules: CultureModule[] };
type CatalogCardModule = { name: string; description: string; icon: LucideIcon; action?: "library" | "minutes"; badge?: string };

function CatalogModuleCards({ modules, cardClass, badgeClass, onLibrary, onMinutesShortcut }: {
  modules: CatalogCardModule[];
  cardClass: string;
  badgeClass?: string;
  onLibrary?: () => void;
  onMinutesShortcut?: () => void;
}) {
  return (
    <>
      {modules.map((module) => {
        const onOpen = module.action === "library"
          ? onLibrary
          : module.action === "minutes"
            ? onMinutesShortcut
            : undefined;
        const cardContent = (
          <>
            <span className="health-module-icon"><module.icon size={24} /></span>
            <strong>{module.name}</strong>
            {module.badge && badgeClass && <span className={badgeClass}>{module.badge}</span>}
            <small>{module.description}</small>
          </>
        );

        if (onOpen) {
          return (
            <button
              className={`health-module-card ${cardClass}${module.action === "minutes" ? " culture-module-card--shortcut" : ""}`}
              type="button"
              key={module.name}
              onClick={onOpen}
              aria-label={module.action === "minutes" ? "Abrir Gestão de Saldos, Pedidos e Entregas, módulo compartilhado" : `Abrir ${module.name}`}
            >
              {cardContent}
              <span className="health-module-action">
                {module.action === "minutes" ? "Abrir módulo compartilhado" : "Abrir módulo"}
                <ArrowRight size={14} />
              </span>
            </button>
          );
        }

        return (
          <article className={`health-module-card health-module-card--static ${cardClass}`} key={module.name}>
            {cardContent}
          </article>
        );
      })}
    </>
  );
}

const cultureGroups: CultureGroup[] = [
  { name: "Gestão Cultural", count: 2, icon: Library, tone: "purple", modules: [
    { name: "Gestão Cultural", description: "Planejamento, políticas e atividades culturais.", icon: BookOpen },
    { name: "Gestão de Biblioteca", description: "Acervo, leitores, circulação, reservas e serviços.", icon: Library, action: "library" },
  ] },
  { name: "Agentes e Fomento", count: 2, icon: UsersRound, tone: "orange", modules: [
    { name: "Agentes, Entidades e Espaços", description: "Cadastro de agentes culturais, organizações e espaços.", icon: UsersRound },
    { name: "Editais e Fomento", description: "Chamamentos, inscrições e acompanhamento de projetos.", icon: FileText },
  ] },
  { name: "Turismo e Eventos", count: 2, icon: MapPin, tone: "green", modules: [
    { name: "Turismo", description: "Atrativos, roteiros, serviços e informações turísticas.", icon: Navigation },
    { name: "Eventos e Agenda", description: "Calendário cultural, programação e divulgação.", icon: CalendarDays },
  ] },
  { name: "Gestão e Integração", count: 2, icon: BriefcaseBusiness, tone: "blue", modules: [
    { name: "Obrigações e Prestação de Contas", description: "Organização de exigências, sistemas e prestações de contas.", icon: ClipboardCheck },
    { name: "Gestão de Saldos, Pedidos e Entregas", description: "Atalho para o módulo integrado de Administração e Finanças.", icon: ChartNoAxesCombined, action: "minutes" },
  ] },
];

type SocialModule = HealthModule & { badge?: string; action?: "minutes" };
type SocialGroup = Omit<HealthGroup, "modules"> & { modules: SocialModule[] };

const socialGroups: SocialGroup[] = [
  { name: "Gestão do SUAS", count: 2, icon: UsersRound, tone: "blue", modules: [
    { name: "Rede Socioassistencial", description: "Cadastros de unidades, equipes e entidades da rede socioassistencial.", icon: UsersRound },
    { name: "Vigilância Socioassistencial", description: "Indicadores socioassistenciais e acompanhamento de informações e prazos.", icon: ChartNoAxesCombined },
  ] },
  { name: "Proteção Social Básica", count: 2, icon: HandHeart, tone: "green", modules: [
    { name: "Acompanhamento familiar", description: "Registros de atendimentos, planos de acompanhamento e encaminhamentos.", icon: HandHeart },
    { name: "Grupos e atividades socioassistenciais", description: "Organização de grupos, participantes e atividades socioassistenciais.", icon: CalendarDays },
  ] },
  { name: "Proteção Especial e Benefícios", count: 2, icon: ShieldCheck, tone: "purple", modules: [
    { name: "Acompanhamento especializado", description: "Registros de atendimentos especializados e articulação de encaminhamentos.", icon: ShieldCheck },
    { name: "Benefícios Eventuais", description: "Registro e acompanhamento de solicitações e concessões.", icon: HeartPulse },
  ] },
  { name: "Programas e Recursos", count: 2, icon: BriefcaseBusiness, tone: "orange", modules: [
    { name: "Cadastros e programas sociais", description: "Acompanhamento de cadastros, condicionalidades e encaminhamentos relacionados a programas sociais.", icon: ClipboardList },
    { name: "Cofinanciamento e Prestação de Contas", description: "Organização de recursos, instrumentos e prestações de contas.", icon: ClipboardCheck },
  ] },
  { name: "Gestão e Integração", count: 1, icon: BriefcaseBusiness, tone: "blue", modules: [
    { name: "Gestão de Saldos, Pedidos e Entregas", description: "Atalho para o módulo integrado de Administração e Finanças.", icon: ChartNoAxesCombined, action: "minutes" },
  ] },
];

type AgricultureModule = HealthModule & { badge?: string; action?: "minutes" };
type AgricultureGroup = Omit<HealthGroup, "modules"> & { modules: AgricultureModule[] };

const agricultureGroups: AgricultureGroup[] = [
  { name: "Desenvolvimento Rural", count: 2, icon: Sprout, tone: "green", modules: [
    { name: "Produtores e atividade rural", description: "Registros de produtores, propriedades e demandas relacionadas à atividade rural.", icon: Sprout },
    { name: "Agricultura familiar e compras públicas", description: "Organização de cadastros e acompanhamento de compras de alimentos.", icon: ShoppingCart },
  ] },
  { name: "Inspeção e Sanidade Agroalimentar", count: 2, icon: ShieldCheck, tone: "orange", modules: [
    { name: "Inspeção e agroindústrias", description: "Cadastros de estabelecimentos, produtos e atividades de inspeção.", icon: ShieldCheck },
    { name: "Sanidade agropecuária", description: "Registro de ocorrências e encaminhamentos de sanidade animal e vegetal.", icon: Activity },
  ] },
  { name: "Gestão Ambiental e Recursos Naturais", count: 2, icon: Map, tone: "purple", modules: [
    { name: "Processos ambientais", description: "Registro de solicitações, análises e acompanhamentos ambientais.", icon: ClipboardCheck },
    { name: "Áreas Protegidas e Recursos Hídricos", description: "Cadastros de áreas, atos e informações sobre recursos hídricos.", icon: Map },
  ] },
  { name: "Resíduos e Saneamento", count: 2, icon: Recycle, tone: "blue", modules: [
    { name: "Gestão de resíduos", description: "Registros e acompanhamento de resíduos sólidos.", icon: Recycle },
  { name: "Saneamento e Drenagem", description: "Informações de saneamento, drenagem e infraestrutura relacionada.", icon: Droplets },
  ] },
  { name: "Gestão e Integração", count: 1, icon: BriefcaseBusiness, tone: "blue", modules: [
    { name: "Gestão de Saldos, Pedidos e Entregas", description: "Atalho para o módulo integrado de Administração e Finanças.", icon: ChartNoAxesCombined, action: "minutes" },
  ] },
];

type EconomicModule = HealthModule & { badge?: string; action?: "minutes" };
type EconomicGroup = Omit<HealthGroup, "modules"> & { modules: EconomicModule[] };

const economicGroups: EconomicGroup[] = [
  { name: "Formalização e Apoio Empresarial", count: 2, icon: BriefcaseBusiness, tone: "orange", modules: [
    { name: "Viabilidade e formalização de empresas", description: "Consulta de atividade e endereço e acompanhamento de solicitações.", icon: MapPin },
    { name: "Orientação a empreendedores", description: "Informações sobre formalização, simplificação e pequenos negócios.", icon: UsersRound },
  ] },
  { name: "Trabalho e Qualificação", count: 2, icon: GraduationCap, tone: "green", modules: [
    { name: "Intermediação de mão de obra", description: "Acompanhamento de oportunidades, candidaturas e encaminhamentos de trabalho.", icon: BriefcaseBusiness },
    { name: "Qualificação e Inclusão Produtiva", description: "Planejamento e acompanhamento de ações de qualificação profissional.", icon: GraduationCap },
  ] },
  { name: "Inteligência e Desenvolvimento Local", count: 2, icon: BarChart3, tone: "purple", modules: [
    { name: "Inteligência Econômica", description: "Indicadores socioeconômicos para apoiar análises e diagnósticos locais.", icon: ChartNoAxesCombined },
    { name: "Investimentos e Incentivos", description: "Organização de propostas, investimentos e incentivos econômicos.", icon: Landmark },
  ] },
  { name: "Compras Públicas e Pequenos Negócios", count: 1, icon: ShoppingCart, tone: "blue", modules: [
    { name: "Participação de ME/EPP em compras públicas", description: "Informações sobre oportunidades e regras aplicáveis às compras públicas.", icon: ShoppingCart },
  ] },
  { name: "Gestão e Integração", count: 1, icon: BriefcaseBusiness, tone: "blue", modules: [
    { name: "Gestão de Saldos, Pedidos e Entregas", description: "Atalho para o módulo integrado de Administração e Finanças.", icon: ChartNoAxesCombined, action: "minutes" },
  ] },
];

const healthGroups: HealthGroup[] = [
  { name: "Gestão e Administração", count: 6, icon: BarChart3, tone: "blue", modules: [
    { name: "Obrigações e Prazos", description: "Catálogo, competências, status e prazos da Saúde.", icon: ClipboardCheck },
    { name: "Questionários", description: "Criação, versões, respostas e histórico local.", icon: ClipboardList },
    { name: "Território, Unidades e Equipes", description: "Rede municipal, áreas de atuação e equipes.", icon: Map },
    { name: "Resumo e Prioridades", description: "Indicadores, prioridades e próximos passos.", icon: ChartNoAxesCombined },
    { name: "Solicitações Administrativas", description: "Demandas, encaminhamentos e prazos.", icon: FileText },
    { name: "Ações e Registros", description: "Atualizações locais da secretaria.", icon: BookOpen },
  ] },
  { name: "Atenção à Saúde", count: 7, icon: Activity, tone: "green", modules: [
    { name: "Mesa de Trabalho ACS", description: "Jornadas conduzidas para o trabalho do agente no território.", icon: Navigation },
    { name: "Pessoas, Famílias e Domicílios", description: "Cadastro compartilhado e relações territoriais.", icon: UsersRound },
    { name: "Visitas e Ações no Território", description: "Roteiros, visitas ACS/ACE, domicílios e pendências.", icon: Navigation },
    { name: "Atendimentos e Produção Assistencial", description: "Atendimentos, procedimentos, atividades coletivas e produção.", icon: HeartPulse },
    { name: "Encaminhamentos e Regulação", description: "Fila, ofertas, retornos e desfechos.", icon: Share2 },
    { name: "Exames e Medicamentos", description: "Pedidos, procedimentos e resultados.", icon: ClipboardCheck },
    { name: "Assistência Farmacêutica", description: "Estoques, lotes e movimentações por unidade.", icon: Pill },
  ] },
  { name: "Vigilância em Saúde", count: 3, icon: ShieldCheck, tone: "purple", modules: [
    { name: "Vigilância Sanitária", description: "Estabelecimentos, licenças e inspeções.", icon: ShieldCheck },
    { name: "Vigilância Epidemiológica", description: "Acompanhamento administrativo de agravos.", icon: Dna },
    { name: "Imunização e Vacinação", description: "Esquemas vacinais, doses e acompanhamentos.", icon: Syringe },
  ] },
  { name: "Saúde Especializada", count: 2, icon: UserRound, tone: "orange", modules: [
    { name: "Saúde da Mulher", description: "Pré-natal, puerpério e acompanhamentos.", icon: UserRound },
    { name: "Acompanhamento da Criança", description: "Transição administrativa para a APS.", icon: Baby },
  ] },
];

function HealthModules({ user, onBack, onLogout, onTerritory, onObligations, onQuestionnaires, onMinutesShortcut, onAcs,acsAllowed }: { user: User; acsAllowed:boolean; onBack: () => void; onLogout: () => void; onTerritory: () => void; onObligations: () => void; onQuestionnaires: () => void; onMinutesShortcut: () => void; onAcs: () => void }) {
  const [demandInbox,setDemandInbox]=useState(false);
  const [demandAllowed,setDemandAllowed]=useState(false);
  const [sectorNeedsAllowed,setSectorNeedsAllowed]=useState(false);
  useEffect(()=>{
    let live=true;
    const check=async()=>{try{const [ok,clinical]=await Promise.all([canOpenDemandInbox(),canOpenSectorNeeds()]);if(live){setDemandAllowed(ok);setSectorNeedsAllowed(clinical);if(!ok)setDemandInbox(false);}}catch{if(live){setDemandAllowed(false);setSectorNeedsAllowed(false);setDemandInbox(false);}}};
    void check();const timer=window.setInterval(check,60000);window.addEventListener("focus",check);
    return()=>{live=false;window.clearInterval(timer);window.removeEventListener("focus",check);};
  },[user.id]);
  const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "Usuário";
  const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture;

  return (
    <div className="dashboard-shell health-shell">
      <header className="app-header">
        <button className="header-back-button" type="button" onClick={demandInbox?()=>setDemandInbox(false):onBack}>
          <ArrowRight size={16} className="header-back-icon" /> {demandInbox?"Voltar à Saúde":"Voltar às secretarias"}
        </button>
        <div className="user-menu">
          <div className="user-copy"><strong>{displayName}</strong><span>{user.email}</span></div>
          {avatarUrl ? <img className="user-avatar" src={avatarUrl} alt={`Foto de ${displayName}`} /> : <div className="user-avatar user-avatar--initials" aria-label={`Avatar de ${displayName}`}>{initials(user)}</div>}
          <button className="user-menu-button" type="button" aria-label="Sair da conta" onClick={onLogout}><ChevronDown size={17} /></button>
        </div>
      </header>
      <main className="health-main">
        {demandInbox?<><HealthDemandList inbox/>{sectorNeedsAllowed&&<SectorNeedsPanel/>}</>:<>
        <div className="health-heading">
          <div><p className="eyebrow">Áreas de gestão</p><h1>Áreas de gestão da Secretaria de Saúde</h1></div>
          <span className="health-access-count">{healthGroups.reduce((n,g)=>n+g.modules.filter(m=>m.name!=="Mesa de Trabalho ACS"||acsAllowed).length,0)} áreas</span>
        </div>
        {demandAllowed&&<button className="health-module-card" type="button" onClick={()=>setDemandInbox(true)}>Central interna de demandas da Saúde · Recebimentos</button>}
        <section className="health-groups" aria-label="Módulos da Secretaria de Saúde">
          {healthGroups.map((group) => (
            <article className={`health-group health-group--${group.tone}`} key={group.name}>
              <header className="health-group-header">
                <div className="health-group-title">
                  <span className="health-group-icon"><group.icon size={21} /></span>
                  <div><h2>{group.name}</h2><span>{group.modules.filter(m=>m.name!=="Mesa de Trabalho ACS"||acsAllowed).length} módulos</span></div>
                </div>
              </header>
              <div className="health-module-grid">
                {group.modules.filter(module=>module.name!=="Mesa de Trabalho ACS"||acsAllowed).map((module) => {
                  const onOpen = module.name === "Território, Unidades e Equipes"
                    ? onTerritory
                    : module.name === "Obrigações e Prazos"
                      ? onObligations
                      : module.name === "Questionários"
                        ? onQuestionnaires
                        : module.name === "Mesa de Trabalho ACS"
                          ? onAcs
                        : undefined;
                  const cardContent = (
                    <>
                      <span className="health-module-icon"><module.icon size={24} /></span>
                      <strong>{module.name}</strong>
                      <small>{module.description}</small>
                    </>
                  );

                  return onOpen ? (
                    <button className="health-module-card" type="button" key={module.name} onClick={onOpen} aria-label={`Abrir ${module.name}`}>
                      {cardContent}
                      <span className="health-module-action">Abrir <ArrowRight size={14} /></span>
                    </button>
                  ) : (
                    <article className="health-module-card health-module-card--static" key={module.name}>
                      {cardContent}
                    </article>
                  );
                })}
              </div>
            </article>
          ))}
          <SharedCentralGroup>
            <button className="health-module-card culture-module-card--shortcut" type="button" onClick={onMinutesShortcut} aria-label="Abrir Gestão de Saldos, Pedidos e Entregas, módulo compartilhado">
              <span className="health-module-icon"><ChartNoAxesCombined size={24} /></span>
              <strong>Gestão de Saldos, Pedidos e Entregas</strong>
              <span className="shared-module-badge">Atalho compartilhado</span>
              <small>Atalho para a Central integrada de Administração e Finanças, compartilhada entre as secretarias.</small>
              <span className="health-module-action">Abrir módulo compartilhado <ArrowRight size={14} /></span>
            </button>
          </SharedCentralGroup>
        </section></>}
        <footer className="health-footer">
          <span><MapPin size={14} /> Pitangueiras, Paraná</span>
          <span>Saúde e Vigilância Sanitária</span>
          <button type="button" onClick={onLogout}>Sair da conta</button>
        </footer>
      </main>
    </div>
  );
}

function AdministrationModules({ user, onBack, onMinutes, onReceiving, onLogout }: { user: User; onBack: () => void; onMinutes: (screen?: ProcurementOperationsScreen) => void; onReceiving: () => void; onLogout: () => void }) {

  return <AdministrationFinanceModules user={user} onBack={onBack} onMinutes={() => onMinutes("balcao")} onReceiving={onReceiving} onLogout={onLogout} />;

}

function CultureModules({ user, onBack, onLibrary, onMinutesShortcut, onLogout }: {
  user: User;
  onBack: () => void;
  onLibrary: () => void;
  onMinutesShortcut: () => void;
  onLogout: () => void;
}) {
  const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "Usuário";
  const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture;
  const totalModules = cultureGroups.reduce((total, group) => total + group.count, 0);

  return (
    <div className="dashboard-shell health-shell culture-shell">
      <header className="app-header">
        <button className="header-back-button" type="button" onClick={onBack}>
          <ArrowRight size={16} className="header-back-icon" /> Voltar às secretarias
        </button>
        <div className="user-menu">
          <div className="user-copy"><strong>{displayName}</strong><span>{user.email}</span></div>
          {avatarUrl ? <img className="user-avatar" src={avatarUrl} alt={`Foto de ${displayName}`} /> : <div className="user-avatar user-avatar--initials" aria-label={`Avatar de ${displayName}`}>{initials(user)}</div>}
          <button className="user-menu-button" type="button" aria-label="Sair da conta" onClick={onLogout}><ChevronDown size={17} /></button>
        </div>
      </header>
      <main className="health-main">
        <div className="health-heading">
          <div>
            <p className="eyebrow">Áreas de gestão</p>
            <h1>Áreas de gestão da Secretaria de Cultura e Turismo</h1>
            <p>Escolha um módulo para iniciar a gestão da área.</p>
          </div>
          <span className="health-access-count">{totalModules} módulos</span>
        </div>
        <section className="health-groups" aria-label="Módulos da Secretaria de Cultura e Turismo">
          {cultureGroups.map((group) => (
            <article className={`health-group health-group--${group.tone}`} key={group.name}>
              <header className="health-group-header">
                <div className="health-group-title">
                  <span className="health-group-icon"><group.icon size={21} /></span>
                  <div>
                    <h2>{group.name}</h2>
                    <span>{group.count} módulos</span>
                  </div>
                </div>
              </header>
              <div className="health-module-grid">
                <CatalogModuleCards modules={group.modules} cardClass="culture-module-card" badgeClass="culture-module-badge" onLibrary={onLibrary} onMinutesShortcut={onMinutesShortcut} />
              </div>
            </article>
          ))}
        </section>
        <footer className="health-footer">
          <span><MapPin size={14} /> Pitangueiras, Paraná</span>
          <span>Secretaria de Cultura e Turismo</span>
          <button type="button" onClick={onLogout}>Sair da conta</button>
        </footer>
      </main>
    </div>
  );
}

function SocialAssistanceModules({ user, onBack, onMinutesShortcut, onLogout }: {
  user: User;
  onBack: () => void;
  onMinutesShortcut: () => void;
  onLogout: () => void;
}) {
  const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "Usuário";
  const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture;
  const totalModules = socialGroups.reduce((total, group) => total + group.count, 0);

  return (
    <div className="dashboard-shell health-shell social-shell">
      <header className="app-header">
        <button className="header-back-button" type="button" onClick={onBack}>
          <ArrowRight size={16} className="header-back-icon" /> Voltar às secretarias
        </button>
        <div className="user-menu">
          <div className="user-copy"><strong>{displayName}</strong><span>{user.email}</span></div>
          {avatarUrl ? <img className="user-avatar" src={avatarUrl} alt={`Foto de ${displayName}`} /> : <div className="user-avatar user-avatar--initials" aria-label={`Avatar de ${displayName}`}>{initials(user)}</div>}
          <button className="user-menu-button" type="button" aria-label="Sair da conta" onClick={onLogout}><ChevronDown size={17} /></button>
        </div>
      </header>
      <main className="health-main">
        <div className="health-heading">
          <div>
            <p className="eyebrow">Áreas de gestão</p>
            <h1>Áreas de gestão da Secretaria de Assistência Social</h1>
            <p>Organize a rede, os atendimentos e os fluxos de gestão socioassistencial.</p>
          </div>
          <span className="health-access-count">{totalModules} módulos</span>
        </div>
        <section className="health-groups" aria-label="Módulos da Secretaria de Assistência Social">
          {socialGroups.map((group) => (
            <article className={`health-group health-group--${group.tone}`} key={group.name}>
              <header className="health-group-header">
                <div className="health-group-title">
                  <span className="health-group-icon"><group.icon size={21} /></span>
                  <div><h2>{group.name}</h2><span>{group.count} módulos</span></div>
                </div>
              </header>
              <div className="health-module-grid">
                <CatalogModuleCards modules={group.modules} cardClass="social-module-card" badgeClass="social-module-badge" onMinutesShortcut={onMinutesShortcut} />
              </div>
            </article>
          ))}
        </section>
        <footer className="health-footer">
          <span><MapPin size={14} /> Pitangueiras, Paraná</span>
          <span>Secretaria de Assistência Social</span>
          <button type="button" onClick={onLogout}>Sair da conta</button>
        </footer>
      </main>
    </div>
  );
}

function AgricultureEnvironmentModules({ user, onBack, onMinutesShortcut, onLogout }: {
  user: User;
  onBack: () => void;
  onMinutesShortcut: () => void;
  onLogout: () => void;
}) {
  const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "Usuário";
  const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture;
  const totalModules = agricultureGroups.reduce((total, group) => total + group.count, 0);

  return (
    <div className="dashboard-shell health-shell agriculture-shell">
      <header className="app-header">
        <button className="header-back-button" type="button" onClick={onBack}>
          <ArrowRight size={16} className="header-back-icon" /> Voltar às secretarias
        </button>
        <div className="user-menu">
          <div className="user-copy"><strong>{displayName}</strong><span>{user.email}</span></div>
          {avatarUrl ? <img className="user-avatar" src={avatarUrl} alt={`Foto de ${displayName}`} /> : <div className="user-avatar user-avatar--initials" aria-label={`Avatar de ${displayName}`}>{initials(user)}</div>}
          <button className="user-menu-button" type="button" aria-label="Sair da conta" onClick={onLogout}><ChevronDown size={17} /></button>
        </div>
      </header>
      <main className="health-main">
        <div className="health-heading">
          <div>
            <p className="eyebrow">Áreas de gestão</p>
            <h1>Áreas de gestão da Secretaria de Agricultura e Meio Ambiente</h1>
            <p>Organize o atendimento rural e os fluxos ambientais da Prefeitura.</p>
          </div>
          <span className="health-access-count">{totalModules} módulos</span>
        </div>
        <section className="health-groups" aria-label="Módulos da Secretaria de Agricultura e Meio Ambiente">
          {agricultureGroups.map((group) => (
            <article className={`health-group health-group--${group.tone}`} key={group.name}>
              <header className="health-group-header">
                <div className="health-group-title">
                  <span className="health-group-icon"><group.icon size={21} /></span>
                  <div><h2>{group.name}</h2><span>{group.count} módulos</span></div>
                </div>
              </header>
              <div className="health-module-grid">
                <CatalogModuleCards modules={group.modules} cardClass="agriculture-module-card" badgeClass="agriculture-module-badge" onMinutesShortcut={onMinutesShortcut} />
              </div>
            </article>
          ))}
        </section>
        <footer className="health-footer">
          <span><MapPin size={14} /> Pitangueiras, Paraná</span>
          <span>Secretaria de Agricultura e Meio Ambiente</span>
          <button type="button" onClick={onLogout}>Sair da conta</button>
        </footer>
      </main>
    </div>
  );
}

function EconomicDevelopmentModules({ user, onBack, onMinutesShortcut, onLogout }: {
  user: User;
  onBack: () => void;
  onMinutesShortcut: () => void;
  onLogout: () => void;
}) {
  const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "Usuário";
  const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture;
  const totalModules = economicGroups.reduce((total, group) => total + group.count, 0);

  return (
    <div className="dashboard-shell health-shell economic-shell">
      <header className="app-header">
        <button className="header-back-button" type="button" onClick={onBack}>
          <ArrowRight size={16} className="header-back-icon" /> Voltar às secretarias
        </button>
        <div className="user-menu">
          <div className="user-copy"><strong>{displayName}</strong><span>{user.email}</span></div>
          {avatarUrl ? <img className="user-avatar" src={avatarUrl} alt={`Foto de ${displayName}`} /> : <div className="user-avatar user-avatar--initials" aria-label={`Avatar de ${displayName}`}>{initials(user)}</div>}
          <button className="user-menu-button" type="button" aria-label="Sair da conta" onClick={onLogout}><ChevronDown size={17} /></button>
        </div>
      </header>
      <main className="health-main">
        <div className="health-heading">
          <div>
            <p className="eyebrow">Áreas de gestão</p>
            <h1>Áreas de gestão da Secretaria de Desenvolvimento Econômico</h1>
            <p>Organize o apoio empresarial, o trabalho e as iniciativas de desenvolvimento local.</p>
          </div>
          <span className="health-access-count">{totalModules} módulos</span>
        </div>
        <section className="health-groups" aria-label="Módulos da Secretaria de Desenvolvimento Econômico">
          {economicGroups.map((group) => (
            <article className={`health-group health-group--${group.tone}`} key={group.name}>
              <header className="health-group-header">
                <div className="health-group-title">
                  <span className="health-group-icon"><group.icon size={21} /></span>
                  <div><h2>{group.name}</h2><span>{group.count} módulos</span></div>
                </div>
              </header>
              <div className="health-module-grid">
                <CatalogModuleCards modules={group.modules} cardClass="economic-module-card" badgeClass="economic-module-badge" onMinutesShortcut={onMinutesShortcut} />
              </div>
            </article>
          ))}
        </section>
        <footer className="health-footer">
          <span><MapPin size={14} /> Pitangueiras, Paraná</span>
          <span>Secretaria de Desenvolvimento Econômico</span>
          <button type="button" onClick={onLogout}>Sair da conta</button>
        </footer>
      </main>
    </div>
  );
}

function SecretariatIllustration({ art }: { art: SecretariatArt }) {
  const palette: Record<SecretariatArt, { sky: string; ground: string; accent: string; accent2: string }> = {
    administracao: { sky: "#dff3f8", ground: "#8fc6b5", accent: "#2b78a0", accent2: "#f2b45b" },
    agricultura: { sky: "#dff4ee", ground: "#8cbd68", accent: "#4d8b54", accent2: "#f4bf52" },
    assistencia: { sky: "#fde5e9", ground: "#efaaac", accent: "#b75a70", accent2: "#f17679" },
    cultura: { sky: "#eee5f6", ground: "#baa3cc", accent: "#73599a", accent2: "#e4a353" },
    economico: { sky: "#fff0d9", ground: "#e0b875", accent: "#c47737", accent2: "#4d91a1" },
    educacao: { sky: "#fff0d9", ground: "#e4c879", accent: "#5974a5", accent2: "#d47758" },
    esporte: { sky: "#e2f3db", ground: "#8dbb6e", accent: "#4b8a55", accent2: "#ef9e52" },
    obras: { sky: "#e8eef1", ground: "#c4a274", accent: "#ba793f", accent2: "#e4a841" },
    saude: { sky: "#def4f4", ground: "#9ed5ca", accent: "#268b8a", accent2: "#df7f7d" },
    seguranca: { sky: "#e4edf6", ground: "#91a8bf", accent: "#416c93", accent2: "#e6b254" },
    planejamento: { sky: "#e1eff8", ground: "#93b8c8", accent: "#39789e", accent2: "#dd9b59" },
    governanca: { sky: "#e8edfa", ground: "#a3b4d5", accent: "#4d6299", accent2: "#edaa68" },
    territorio: { sky: "#e2f2f6", ground: "#99c1c6", accent: "#347d8e", accent2: "#dfaa5e" },
  };
  const c = palette[art];
  const person = (x: number, y: number, shirt: string, skin = "#c98666") => <g transform={`translate(${x} ${y})`}><circle cx="0" cy="-14" r="7" fill={skin} /><path d="M-11 17c1-17 5-24 11-24s10 7 11 24Z" fill={shirt} /><path d="M-7 17v9M7 17v9" stroke="#344b59" strokeWidth="3" strokeLinecap="round" /></g>;
  return <div className="secretariat-visual" aria-hidden="true" style={{ "--scene-sky": c.sky, "--scene-ground": c.ground, "--scene-accent": c.accent, "--scene-accent-2": c.accent2 } as React.CSSProperties}><svg viewBox="0 0 360 142" role="presentation">
    <rect width="360" height="142" fill="var(--scene-sky)" />
    <circle cx="303" cy="29" r="16" fill="#f6c960" className="scene-sun" />
    <path d="M0 97c45-28 76-19 112-2 41 19 66 11 101-5 53-24 92-10 147 9v43H0Z" fill="var(--scene-ground)" opacity=".72" />
    <path d="M0 120c65-14 102-5 153 5 58 12 112-14 207-7v24H0Z" fill="var(--scene-ground)" opacity=".52" />
    <g className="scene-float">
      {art === "administracao" && <><rect x="30" y="54" width="74" height="49" rx="3" fill="#f6faf8" stroke={c.accent} strokeWidth="3" /><path d="M24 55 67 30l43 25M39 55v48m18-48v48m20-48v48m18-48v48" stroke={c.accent} strokeWidth="4" fill="none" /><rect x="159" y="70" width="34" height="25" rx="3" fill="#f2b45b" /><path d="M167 76h18M167 83h12" stroke="#fff" strokeWidth="3" />{person(239,101,"#4f9ca9")}</>}
      {art === "agricultura" && <><path d="M25 101c35-26 69-28 101-7s70 25 104 4 69-25 105-3v47H25Z" fill="#6ea95d" /><path d="M53 101c28-17 56-14 81 0m28 1c27-20 57-19 84-2" stroke="#397a4b" strokeWidth="3" fill="none" /><path d="M93 92V52c12 9 22 19 24 36M93 73C78 59 65 59 55 67c11 13 23 17 38 13M99 63c11-17 25-20 37-15-5 15-17 24-38 27" fill="#5d9f58" stroke="#397a4b" strokeWidth="3" />{person(231,102,"#df9550", "#9b674c")}<path d="M216 78h31l-7-12h-17Z" fill="#e0a64e" /></>}
      {art === "assistencia" && <><path d="M24 98c8-26 25-37 45-37s35 11 42 37M247 98c8-26 25-37 45-37s35 11 42 37" fill="#f3a4a9" /><circle cx="76" cy="55" r="14" fill="#b97a5d" /><circle cx="284" cy="55" r="14" fill="#5a3d35" />{person(143,101,"#77a9b4")} {person(184,101,"#8e6bb0", "#6b463c")}<path d="M179 39c-11-13-31 3 0 28 31-25 11-41 0-28Z" fill="#ef6f83" /></>}
      {art === "cultura" && <><path d="M26 102V73h31v29m7 0V55h36v47m8 0V68h31v34" fill="#d7b17d" stroke={c.accent} strokeWidth="3" /><path d="M20 73h43L42 50 20 73m40-18h50L85 31 60 55m47 13h39l-20-22-19 22" fill="#f8d29a" stroke={c.accent} strokeWidth="3" /><path d="M227 43h53v59h-53Z" fill="#e9c487" stroke="#925c75" strokeWidth="3" /><path d="M233 51h41v25h-41Z" fill="#a7d0d2" />{person(315,105,"#bf6a50")}</>}
      {art === "economico" && <><path d="M25 102h103V64H25Z" fill="#f2d09a" stroke={c.accent} strokeWidth="3" /><path d="M19 64h115l-12-16H31Z" fill="#e88958" stroke={c.accent} strokeWidth="3" /><path d="M42 73v29m25-29v29m25-29v29" stroke="#fff" strokeWidth="5" />{person(176,102,"#4d91a1")}<path d="m228 98 16-29 14 14 31-37" stroke={c.accent} strokeWidth="5" fill="none" /><path d="m283 45 12 1-4 11" fill="none" stroke={c.accent} strokeWidth="4" /></>}
      {art === "educacao" && <><path d="M23 97h132M34 97V58h112v39" fill="#e4b76e" stroke={c.accent} strokeWidth="3" /><path d="M25 58h130L90 33Z" fill="#f6ce7f" stroke={c.accent} strokeWidth="3" /><path d="M55 68v29m39-29v29m38-29v29" stroke="#fff" strokeWidth="5" />{person(219,101,"#db7b61")}<path d="M242 65h66v39h-66Z" fill="#8ebabe" stroke="#416c78" strokeWidth="3" /><circle cx="262" cy="79" r="8" fill="#f2d07c" /></>}
      {art === "esporte" && <><path d="M25 111c29-32 54-32 81 0s54 32 82 0 57-31 91 0" fill="none" stroke="#438658" strokeWidth="7" />{person(81,97,"#d46d60")} {person(166,101,"#edb14e", "#8a5b43")}<circle cx="255" cy="69" r="15" fill="#fff" stroke="#df8951" strokeWidth="4" /><path d="m246 61 10 4 8-5m-19 10 10 1 6 8" stroke="#6d8390" strokeWidth="2" fill="none" /></>}
      {art === "obras" && <><path d="M19 107h322" stroke="#b48252" strokeWidth="9" /><path d="M42 89h85V53H42Z" fill="#f2cb86" stroke={c.accent} strokeWidth="3" /><path d="M34 53h101l-14-17H48Z" fill="#d98e59" stroke={c.accent} strokeWidth="3" /><path d="M166 100V52h45v48m-22-48V31h67v69" fill="#e1b56e" stroke="#b97943" strokeWidth="4" />{person(282,106,"#e4a841", "#9b684c")}</>}
      {art === "saude" && <><rect x="34" y="48" width="92" height="57" rx="5" fill="#fff" stroke={c.accent} strokeWidth="3" /><path d="M58 48v-13h44v13M27 105h108" stroke={c.accent} strokeWidth="4" fill="none" /><path d="M70 68h20v13h13v20H90v13H70v-13H57V81h13Z" fill="#ef7e7e" />{person(202,102,"#77b8bd")}<path d="M192 84h20l5-13 7 23 9-15 7 9h22" stroke="#e07878" strokeWidth="3" fill="none" /></>}
      {art === "seguranca" && <><path d="M30 102h109V67H30Z" fill="#e8c682" stroke={c.accent} strokeWidth="3" /><path d="M22 67h125l-16-18H39Z" fill="#6f9bb2" stroke={c.accent} strokeWidth="3" /><path d="M196 101 229 42l33 59Z" fill="#f1c45f" stroke="#59738b" strokeWidth="3" /><path d="M229 53v38m-20-17h40" stroke="#59738b" strokeWidth="3" />{person(302,103,"#4c78a3", "#8f624c")}</>}
      {art === "planejamento" && <><path d="M24 104h110V62H24Z" fill="#d7ebef" stroke={c.accent} strokeWidth="3" /><path d="M16 62h126l-18-19H35Z" fill="#80b6c3" stroke={c.accent} strokeWidth="3" /><path d="M175 101 209 49l37 52m-57-22h39m-26-21 14 43" stroke="#df9d5f" strokeWidth="5" fill="none" /><path d="M278 51c-11 0-18 8-18 18 0 15 18 31 18 31s18-16 18-31c0-10-7-18-18-18Z" fill="#df7f7f" /><circle cx="278" cy="69" r="6" fill="#fff" /></>}
      {art === "governanca" && <><path d="M43 101V58h95v43M31 58h119L90 30Z" fill="#d8e2f4" stroke={c.accent} strokeWidth="3" /><path d="M60 66v35m30-35v35m30-35v35" stroke="#7187b4" strokeWidth="5" />{person(209,102,"#e29c63")}<path d="M259 67h54v39h-54Z" fill="#fff" stroke={c.accent} strokeWidth="3" /><circle cx="276" cy="82" r="7" fill="#edaf71" /><circle cx="298" cy="82" r="7" fill="#77a7bb" /><path d="M277 96h21" stroke={c.accent} strokeWidth="3" /></>}
      {art === "territorio" && <><path d="M24 103 75 56l51 24 59-32 69 28v29H24Z" fill="#c7e1dc" stroke={c.accent} strokeWidth="3" /><path d="M34 93h214M62 73l34 30m44-41 44 41m-21-52 40 50" stroke="#75a9aa" strokeWidth="3" fill="none" />{person(291,102,"#3e8c9a")}<path d="M288 67c-10 0-17 8-17 17 0 13 17 28 17 28s17-15 17-28c0-9-7-17-17-17Z" fill="#e1a55d" /><circle cx="288" cy="84" r="5" fill="#fff" /></>}
    </g>
    <g className="scene-sparkles"><circle cx="15" cy="27" r="3" fill="#fff" /><circle cx="345" cy="48" r="3" fill="#fff" /><path d="m174 18 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#fff" opacity=".78" /></g>
  </svg></div>;
}

const secretariatIcons: Record<SecretariatArt, LucideIcon> = {
  administracao: Landmark,
  agricultura: Sprout,
  assistencia: HandHeart,
  cultura: Library,
  economico: BriefcaseBusiness,
  educacao: BookOpen,
  esporte: Dumbbell,
  obras: Construction,
  saude: HeartPulse,
  seguranca: LockKeyhole,
  planejamento: Map,
  governanca: ShieldCheck,
  territorio: Map,
};

type ActiveNotice = { id: string; title: string; body: string; image_path: string; image_alt: string; sort_order: number; valid_from: string; valid_until?: string | null };

function InstitutionalCarousel({ avatarFallback, onAvatarUnavailable }: { avatarFallback: boolean; onAvatarUnavailable: () => void }) {
  const notifyReady = useContext(NoticeReady);
  const carousel = useRef<HTMLElement>(null);
  const mediaDeadline = useRef<number|null>(null);
  const [failed,setFailed]=useState<Set<string>>(()=>new Set());
  const [items, setItems] = useState<ActiveNotice[]>([]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [attempt, retry] = useState(0);
  const loadNotices = () => retry(n=>n+1);
  useEffect(() => {
    let live=true;
    const controller = new AbortController();
    const unavailable = () => {
      setItems([]);
      setLoadError("Não foi possível carregar os informativos institucionais.");
      setLoading(false);
    };
    setLoading(true); setLoadError(""); setFailed(new Set()); setIndex(0); setItems([]);
    const timer = window.setTimeout(() => {
      if (!live) return;
      controller.abort();
      unavailable();
    }, HALL_MEDIA_TIMEOUT_MS);
    const request = async () => {
      try {
        const rpc = supabase.rpc("municipal_governance_list_active_internal_notices");
        // Abort the real Supabase PostgREST request when supported; ignore
        // any late result even if the server or adapter cannot cancel it.
        const {data,error} = await (typeof rpc.abortSignal === "function" ? rpc.abortSignal(controller.signal) : rpc);
        if (error) throw error;
        if (live && !controller.signal.aborted) {
          setItems(Array.isArray(data) ? data as ActiveNotice[] : data ? [data as ActiveNotice] : []);
          setLoading(false);
        }
      } catch {
        if (live && !controller.signal.aborted) unavailable();
      } finally {
        window.clearTimeout(timer);
      }
    };
    void request();
    return () => { live=false; window.clearTimeout(timer); controller.abort(); };
  },[attempt]);
  useEffect(() => {
    if (items.length < 2 || paused || notifyReady) return;
    const timer = window.setInterval(() => setIndex(current => (current + 1) % items.length), 5000);
    return () => window.clearInterval(timer);
  }, [items.length, paused, notifyReady]);
  useEffect(() => {
    if (loading || !notifyReady) { mediaDeadline.current = null; return; }
    mediaDeadline.current ??= performance.now() + HALL_MEDIA_TIMEOUT_MS;
    const remaining = Math.max(0, mediaDeadline.current - performance.now());
    const controller = new AbortController();
    const images = Array.from(carousel.current?.closest(".dashboard-shell")?.querySelectorAll("img") ?? []);
    let frame = 0;
    void prepareHall(images,controller.signal,remaining).then(unavailable => {
      if (controller.signal.aborted) return;
      const posters = unavailable.map(image => image.dataset.miaNotice).filter((id): id is string => !!id);
      const avatar = unavailable.some(image => image.hasAttribute("data-mia-avatar"));
      if (posters.length || avatar) {
        if (posters.length) setFailed(previous => new Set([...previous, ...posters]));
        if (avatar) onAvatarUnavailable();
        // The failure placeholders must be rendered before the hall is
        // released. Their state changes restart this effect.
        return;
      }
      frame = requestAnimationFrame(() => {
        if (controller.signal.aborted) return;
        frame = requestAnimationFrame(() => {
          if (!controller.signal.aborted) notifyReady();
        });
      });
    });
    return () => { controller.abort(); cancelAnimationFrame(frame); };
  }, [loading, items, notifyReady, failed, avatarFallback, onAvatarUnavailable]);
  if (loading) return <section ref={carousel} className="institutional-carousel institutional-carousel--empty" aria-label="Informativos institucionais"><span>Carregando informativos institucionais…</span></section>;
  if (loadError) return <section ref={carousel} className="institutional-carousel institutional-carousel--empty" aria-label="Informativos institucionais"><AlertTriangle size={22} /><div><strong>Informativos indisponíveis</strong><span>{loadError}</span><button type="button" className="institutional-carousel-retry" onClick={loadNotices}>Tentar novamente</button></div></section>;
  if (!items.length) return <section ref={carousel} className="institutional-carousel institutional-carousel--empty" aria-label="Informativos institucionais"><ShieldCheck size={22} /><div><strong>Apresentação institucional</strong><span>Nenhum informativo está vigente neste momento.</span></div></section>;
  const current = items[index] ?? items[0];
  return <section ref={carousel} className="institutional-carousel institutional-carousel--public" aria-live="polite" aria-label="Informativos institucionais" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setPaused(false); }}>{items.map(item => failed.has(item.id) ? null : <img key={item.id} data-mia-notice={item.id}
      style={item===current ? undefined : {display:"none"}}
      src={supabase.storage.from("municipal-informativos").getPublicUrl(item.image_path).data.publicUrl}
      fetchPriority={item===current?"high":"low"} loading="eager"
      onError={()=>setFailed(previous=>new Set(previous).add(item.id))} alt={item.image_alt} />)}
    {failed.has(current.id) && <p role="status">Imagem indisponível. {current.image_alt}</p>}<div className="institutional-carousel-content"><span className="section-kicker">Informativo institucional</span><h1>{current.title}</h1></div>{items.length > 1 && <><button type="button" className="institutional-carousel-arrow institutional-carousel-arrow--prev" onClick={() => setIndex((index - 1 + items.length) % items.length)} aria-label="Informativo anterior"><ArrowLeft size={17} /></button><button type="button" className="institutional-carousel-arrow institutional-carousel-arrow--next" onClick={() => setIndex((index + 1) % items.length)} aria-label="Próximo informativo"><ArrowRight size={17} /></button></>}<div className="institutional-carousel-dots" role="tablist" aria-label="Selecionar informativo">{items.map((item, itemIndex) => <button key={item.id} type="button" role="tab" aria-selected={itemIndex === index} className={itemIndex === index ? "is-active" : ""} onClick={() => setIndex(itemIndex)} aria-label={`Exibir informativo ${itemIndex + 1}`} />)}</div></section>;
}


function Dashboard({ user, onLogout, onOpen, onHome, visibleArts }: { user: User; onLogout: () => void; onOpen: (item: Secretariat) => void; onHome?: () => void; visibleArts?: ReadonlySet<SecretariatArt> }) {
  const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "Usuário";
  const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture;
  const [failedAvatar,setFailedAvatar] = useState<string|null>(null);
  const avatarFallback = !avatarUrl || failedAvatar === avatarUrl;
  const onAvatarUnavailable = useCallback(() => setFailedAvatar(avatarUrl ?? null), [avatarUrl]);
  const renderCards = (category: Secretariat["category"]) => secretariats.filter((item) => item.category === category && (!visibleArts||visibleArts.has(item.art))).map((item) => { const Icon = secretariatIcons[item.art]; return <button key={item.name} className="secretariat-card" type="button" onClick={() => onOpen(item)}><div className="secretariat-card-main"><span className="secretariat-icon" aria-hidden="true"><Icon size={30} strokeWidth={1.8} /></span><div className="secretariat-card-copy"><span className="secretariat-card-type">{category === "shared" ? "Núcleo compartilhado" : "Secretaria municipal"}</span><h2>{item.name}</h2>{item.art === "territorio" && <p className="territory-card-description">{item.description}</p>}<p><strong>Status:</strong> Disponível <span aria-hidden="true">·</span> Acesso institucional</p></div></div><span className="card-link">Acessar a área <ArrowRight size={15} /></span></button>; });
  return <div className="dashboard-shell"><header className="app-header">{onHome?<button className="header-back-button" type="button" onClick={onHome}>Voltar ao Espaço MIA</button>:<a className="header-brand" href="/matrixia/" aria-label="Voltar ao início"><BrandMark compact /></a>}<div className="user-menu"><div className="user-copy"><strong>{displayName}</strong><span>{user.email}</span></div>{!avatarFallback ? <img className="user-avatar" data-mia-avatar src={avatarUrl} onError={onAvatarUnavailable} alt={`Foto de ${displayName}`} /> : <div className="user-avatar user-avatar--initials" aria-label={`Avatar de ${displayName}`}>{initials(user)}</div>}<button className="user-menu-button" type="button" aria-label="Opções da conta" onClick={onLogout}><ChevronDown size={17} /></button></div></header><main className="dashboard-main"><InstitutionalCarousel avatarFallback={avatarFallback} onAvatarUnavailable={onAvatarUnavailable} /><section className="dashboard-section" aria-labelledby="secretarias-heading"><div className="dashboard-section-heading"><div><span className="section-kicker">Áreas finalísticas</span><h2 id="secretarias-heading">Secretarias municipais</h2></div><span>Selecione para ver os módulos</span></div><div className="secretariat-grid">{renderCards("secretariat")}</div></section><section className="dashboard-section dashboard-section--shared" aria-labelledby="shared-heading"><div className="dashboard-section-heading"><div><span className="section-kicker">Estrutura transversal</span><h2 id="shared-heading">Núcleos compartilhados</h2></div><span>Dados que apoiam várias áreas</span></div><div className="secretariat-grid">{renderCards("shared")}</div></section><footer className="dashboard-footer"><span><ShieldCheck size={15} /> Ambiente protegido pelo Supabase</span><button type="button" onClick={onLogout}><LogOut size={15} /> Sair da conta</button></footer></main></div>;
}

export default function Home() {
  const { alert, confirm } = useDialog();
  const [view, setView] = useState<View>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [connectionOnline,setConnectionOnline]=useState(navigator.onLine);
  useEffect(()=>{const change=()=>setConnectionOnline(navigator.onLine);window.addEventListener("online",change);window.addEventListener("offline",change);return()=>{window.removeEventListener("online",change);window.removeEventListener("offline",change)}},[]);
  const offlineLink=rememberedOfflineOwner()&&(!user||rememberedOfflineOwner()===user.id)?<a className="primary-button" href={import.meta.env.BASE_URL+"acs-offline"}>Trabalhar offline ACS</a>:null;

  const [identity, setIdentity] = useState<{uid:string; state:FirstAccessState|null; error:boolean}|null>(null);
  const [identityRetry,setIdentityRetry]=useState(0);
  useEffect(()=>{
    if(!user?.id){setIdentity(null);return;}
    let cancelled=false; const uid=user.id;
    setIdentity(null);
    Promise.resolve(supabase.rpc("municipal_governance_first_access_status")).then(({data,error})=>{
      if(!cancelled)setIdentity({uid,state:error?null:(data as FirstAccessState),error:!!error});
    }).catch(()=>{if(!cancelled)setIdentity({uid,state:null,error:true});});
    return ()=>{cancelled=true;};
  },[user?.id,identityRetry]);
  const [healthScreen, setHealthScreen] = useState(false);
  const [acsScreen, setAcsScreen] = useState(false);
  const [entry,setEntry]=useState<{uid:string;policy:AcsEntryPolicy;context:unknown}|null>(null);
  const mia=useMiaAccess(user?.id??null,entry?.uid===user?.id&&entry?.policy.contextValid?entry.context:null,connectionOnline);
  const [legacyHall,setLegacyHall]=useState(false);
  const [fieldMia,setFieldMia]=useState(false);
  const [miaLaunch,setMiaLaunch]=useState<{uid:string;scopeKey:string|null;key:string;intent:MiaIntent;parameters:MiaParameters;parked:boolean}|null>(null);
  const userIdRef=useRef<string|null>(null);
  const launchPending=useRef(false);
  const currentLaunch=miaLaunch?.uid===user?.id?miaLaunch:null;
  const canOpenLegacy=mia.access.online&&mia.access.capabilities.has("mia.legacy");
  const legacyArts=useMemo(()=>{
    const c=mia.access.capabilities,arts=new Set<SecretariatArt>();
    if(c.has("mia.admin.governance"))arts.add("governanca");
    if(c.has("mia.admin.territory"))arts.add("territorio");
    if(Array.from(c).some(v=>v.startsWith("acs.")||v.startsWith("mia.admin.health-")||v.startsWith("ops.saude.")))arts.add("saude");
    if(Array.from(c).some(v=>v.startsWith("ops.compras.")||v==="ops.recebimentos"))arts.add("administracao");
    if(c.has("ops.biblioteca"))arts.add("cultura");
    return arts;
  },[mia.access.capabilities]);
  const parkActivity=()=>setMiaLaunch(prev=>prev?{...prev,parked:true}:null);
  useEffect(()=>{
    if(!user?.id||identity?.uid!==user.id||identity.state?.status!=="LIBERADO"){setEntry(null);return;}
    let live=true; const uid=user.id; setEntry(null);
    const check=async()=>{
      try{
        const [context,field]=await Promise.all([supabase.rpc("municipal_governance_get_my_context"),supabase.rpc("health_acs_entry_profile")]);
        if(!live)return;
        const policy=acsEntryPolicy(context.error||field.error?null:context.data,field.data===true);
        setEntry({uid,policy,context:context.error?null:context.data});
        if(policy.fieldOnly&&policy.acsModule)setAcsScreen(true);
      }catch{if(live)setEntry({uid,policy:acsEntryPolicy(null),context:null});}
    };
    void check(); return()=>{live=false;};
  },[user?.id,identity?.uid,identity?.state?.status,identityRetry]);

  const [healthObligationsScreen, setHealthObligationsScreen] = useState(false);
  const [healthQuestionnairesScreen, setHealthQuestionnairesScreen] = useState(false);
  const [territoryScreen, setTerritoryScreen] = useState(false);
  const [integratedTerritoryScreen, setIntegratedTerritoryScreen] = useState(false);
  const [cultureScreen, setCultureScreen] = useState(false);
  const [agricultureEnvironmentScreen, setAgricultureEnvironmentScreen] = useState(false);
  const [economicDevelopmentScreen, setEconomicDevelopmentScreen] = useState(false);
  const [educationScreen, setEducationScreen] = useState(false);
  const [sportsLeisureScreen, setSportsLeisureScreen] = useState(false);
  const [obrasScreen, setObrasScreen] = useState(false);
  const [securityTransitScreen, setSecurityTransitScreen] = useState(false);
  const [planningUrbanismScreen, setPlanningUrbanismScreen] = useState(false);
  const [socialAssistanceScreen, setSocialAssistanceScreen] = useState(false);
  const [libraryScreen, setLibraryScreen] = useState(false);
  const [directProcurementJourney] = useState(() =>
    parseProcurementJourneyUrl(window.location.pathname, window.location.search)
  );
  const [directRequestConfirmed,setDirectRequestConfirmed]=useState(false);
  const [minutesScreen, setMinutesScreen] = useState<ProcurementOperationsScreen | false>(
    () => directProcurementJourney ? (directProcurementJourney.type === "entrega" ? "recebimentos" : "balcao") : false
  );
  const [returnToCultureAfterMinutes, setReturnToCultureAfterMinutes] = useState(false);
  const [returnToSocialAfterMinutes, setReturnToSocialAfterMinutes] = useState(false);
  const [returnToAgricultureAfterMinutes, setReturnToAgricultureAfterMinutes] = useState(false);
  const [returnToEconomicAfterMinutes, setReturnToEconomicAfterMinutes] = useState(false);
  const [returnToEducationAfterMinutes, setReturnToEducationAfterMinutes] = useState(false);
  const [returnToSportsAfterMinutes, setReturnToSportsAfterMinutes] = useState(false);
  const [returnToObrasAfterMinutes, setReturnToObrasAfterMinutes] = useState(false);
  const [returnToSecurityTransitAfterMinutes, setReturnToSecurityTransitAfterMinutes] = useState(false);
  const [returnToPlanningAfterMinutes, setReturnToPlanningAfterMinutes] = useState(false);
  const [returnToHealthAfterMinutes, setReturnToHealthAfterMinutes] = useState(false);
  const [administrationScreen, setAdministrationScreen] = useState(false);
  const [receivingScreen, setReceivingScreen] = useState(false);
  const [governanceScreen, setGovernanceScreen] = useState(() => window.location.pathname.endsWith("/governanca"));
  const title = useMemo(() => ({ login: "Acesse o MatrixIA", forgot: "Recupere seu acesso", reset: "Crie uma nova senha" }[view]), [view]);

  const resetNavigation=useCallback(()=>{
    setMiaLaunch(null);setLegacyHall(false);setFieldMia(false);setDirectRequestConfirmed(false);setAcsScreen(false);setHealthScreen(false);setHealthObligationsScreen(false);setHealthQuestionnairesScreen(false);setTerritoryScreen(false);setIntegratedTerritoryScreen(false);setCultureScreen(false);setAgricultureEnvironmentScreen(false);setEconomicDevelopmentScreen(false);setEducationScreen(false);setSportsLeisureScreen(false);setObrasScreen(false);setSecurityTransitScreen(false);setPlanningUrbanismScreen(false);setSocialAssistanceScreen(false);setLibraryScreen(false);setMinutesScreen(false);setReceivingScreen(false);setReturnToCultureAfterMinutes(false);setReturnToSocialAfterMinutes(false);setReturnToAgricultureAfterMinutes(false);setReturnToEconomicAfterMinutes(false);setReturnToEducationAfterMinutes(false);setReturnToSportsAfterMinutes(false);setReturnToObrasAfterMinutes(false);setReturnToSecurityTransitAfterMinutes(false);setReturnToPlanningAfterMinutes(false);setReturnToHealthAfterMinutes(false);setAdministrationScreen(false);setGovernanceScreen(false);
    void import("@/mia/space/contextualData").then(m=>m.clearMiaActivityHistory()).catch(()=>{});
  },[]);
  useEffect(() => {
    let live = true;
    let eventReceived = false;
    const acceptUser=(u:User|null)=>{
      if(!live)return;
      const previous=userIdRef.current; const next=u?.id??null;userIdRef.current=next;
      if(previous&&previous!==next){resetNavigation();setEntry(null);setIdentity(null);}
      const owner=rememberedOfflineOwner();if(u&&owner&&owner!==u.id)forgetOfflineOwner();if(!u)lockOfflineVault();setUser(u);
    };
    void supabase.auth.getSession().then(({ data }) => {
      if (live && !eventReceived) acceptUser(data.session?.user ?? null);
    }).catch(() => { if (live && !eventReceived) acceptUser(null); });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!live || (event === "INITIAL_SESSION" && eventReceived)) return;
      eventReceived = true;
      if (event === "PASSWORD_RECOVERY") setView("reset");
      if (event === "SIGNED_OUT") {
        setLoginStarted(null); setLoading(false); rememberLogin(false); setPassword("");
      }
      acceptUser(session?.user ?? null);
    });
    return () => { live = false; listener.subscription.unsubscribe(); };
  }, [resetNavigation]);

  const openProcurementFrom = (origin: "culture" | "social" | "agriculture" | "economic" | "education" | "sports" | "obras" | "security-transit" | "planning" | "health") => {
    setReturnToCultureAfterMinutes(origin === "culture");
    setReturnToSocialAfterMinutes(origin === "social");
    setReturnToAgricultureAfterMinutes(origin === "agriculture");
    setReturnToEconomicAfterMinutes(origin === "economic");
    setReturnToEducationAfterMinutes(origin === "education");
    setReturnToSportsAfterMinutes(origin === "sports");
    setReturnToObrasAfterMinutes(origin === "obras");
    setReturnToSecurityTransitAfterMinutes(origin === "security-transit");
    setReturnToPlanningAfterMinutes(origin === "planning");
    setReturnToHealthAfterMinutes(origin === "health");
    if (origin === "social") setSocialAssistanceScreen(false);
    if (origin === "agriculture") setAgricultureEnvironmentScreen(false);
    if (origin === "economic") setEconomicDevelopmentScreen(false);
    if (origin === "education") setEducationScreen(false);
    if (origin === "sports") setSportsLeisureScreen(false);
    if (origin === "obras") setObrasScreen(false);
    if (origin === "security-transit") setSecurityTransitScreen(false);
    if (origin === "planning") setPlanningUrbanismScreen(false);
    if (origin === "health") setHealthScreen(false);
    setMinutesScreen("balcao");
  };

  const returnFromMinutes = () => {
    setMinutesScreen(false);
    if (directProcurementJourney) window.history.replaceState({}, "", "/matrixia/");
    if (returnToCultureAfterMinutes) {
      setReturnToCultureAfterMinutes(false);
      setCultureScreen(true);
    } else if (returnToHealthAfterMinutes) {
      setReturnToHealthAfterMinutes(false);
      setHealthScreen(true);
    } else if (returnToSocialAfterMinutes) {
      setReturnToSocialAfterMinutes(false);
      setSocialAssistanceScreen(true);
    } else if (returnToAgricultureAfterMinutes) {
      setReturnToAgricultureAfterMinutes(false);
      setAgricultureEnvironmentScreen(true);
    } else if (returnToEconomicAfterMinutes) {
      setReturnToEconomicAfterMinutes(false);
      setEconomicDevelopmentScreen(true);
    } else if (returnToEducationAfterMinutes) {
      setReturnToEducationAfterMinutes(false);
      setEducationScreen(true);
    } else if (returnToSportsAfterMinutes) {
      setReturnToSportsAfterMinutes(false);
      setSportsLeisureScreen(true);
    } else if (returnToObrasAfterMinutes) {
      setReturnToObrasAfterMinutes(false);
      setObrasScreen(true);
    } else if (returnToSecurityTransitAfterMinutes) {
      setReturnToSecurityTransitAfterMinutes(false);
      setSecurityTransitScreen(true);
    } else if (returnToPlanningAfterMinutes) {
      setReturnToPlanningAfterMinutes(false);
      setPlanningUrbanismScreen(true);
    } else {
      setAdministrationScreen(true);
    }
  };

  const [loginStarted,setLoginStarted] = useState<number|null>(null);
  const finishTransition = useCallback(() => setLoginStarted(null), []);
  const [loginError, setLoginError] = useState("");
  const submitLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setLoginStarted(performance.now());
    rememberLogin(new FormData(event.currentTarget).has("remember"));
    setLoginError("");
    setLoading(true);
    try {
      const {error} = await supabase.auth.signInWithPassword({email:email.trim(), password});
      if (error) { finishTransition(); setLoginError("Não foi possível entrar. Confira o e-mail e a senha e tente novamente."); }
      else setPassword("");
    } catch {
      finishTransition();
      setLoginError("Não foi possível conectar. Confira sua conexão e tente novamente.");
    } finally {
      rememberLogin(false);
      setLoading(false);
    }
  };
  const submitForgot = async (event: FormEvent) => { event.preventDefault(); setLoading(true); const redirectTo = `${window.location.origin}${window.location.pathname}`; const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo }); setLoading(false); if (error) await alert("Não foi possível enviar o e-mail agora. Verifique o endereço e tente novamente.", { kind: "error", title: "Falha na recuperação" }); else await alert("Se este e-mail estiver cadastrado, você receberá as instruções de redefinição em instantes.", { kind: "success", title: "E-mail enviado" }); };
  const submitReset = async (event: FormEvent) => { event.preventDefault(); if (newPassword.length < 8) { await alert("A nova senha deve ter pelo menos 8 caracteres.", { kind: "warning", title: "Senha muito curta" }); return; } setLoading(true); const { error } = await supabase.auth.updateUser({ password: newPassword }); setLoading(false); if (error) await alert("Não foi possível atualizar a senha. Solicite um novo link.", { kind: "error", title: "Falha ao atualizar senha" }); else { await alert("Senha atualizada. Você já pode acessar a plataforma.", { kind: "success", title: "Senha alterada" }); setView("login"); setPassword(""); setNewPassword(""); } };
  const logout = async () => { if (await confirm("Deseja realmente sair da sua conta?", { title: "Confirmar saída", kind: "warning", confirmLabel: "Sair" })) { forgetOfflineOwner(); try{for(const k of Object.keys(sessionStorage))if(k.startsWith("matrixia-governance-journey"))sessionStorage.removeItem(k);}catch{} await supabase.auth.signOut(); userIdRef.current=null;setUser(null);resetNavigation(); } };

  const onMiaOpen=async(requested:MiaIntent,requestedParameters:MiaParameters):Promise<boolean>=>{
    if(!user||!navigator.onLine||launchPending.current)return false;
    const uid=user.id;launchPending.current=true;
    try{
      const service=await import("@/mia/space/access");
      const fresh=await mia.verify(true);
      if(!fresh||userIdRef.current!==uid||!navigator.onLine)return false;
      const intent=service.canonicalMiaIntent(requested.id,fresh.access);
      if(!intent)return false;
      const parameters=service.sanitizeMiaParameters(intent,requestedParameters);
      if(currentLaunch?.parked){
        const same=currentLaunch.intent.id===intent.id&&Object.keys(parameters).length===0&&currentLaunch.scopeKey===fresh.municipalityKey;
        if(same){setMiaLaunch({...currentLaunch,parked:false});return true;}
        if(!await confirm("Você tem uma atividade aberta. Os rascunhos já salvos serão preservados, mas dados não salvos na tela anterior podem ser perdidos. Abrir outra atividade?",{title:"Trocar de atividade",confirmLabel:"Abrir outra",kind:"warning"}))return false;
      }
      if(intent.confirmation==="explicit"&&!await confirm("Deseja abrir esta atividade? Nenhum registro será alterado automaticamente.",{title:intent.label,confirmLabel:"Abrir",kind:"warning"}))return false;
      if(userIdRef.current!==uid||!navigator.onLine)return false;
      setLegacyHall(false);setMiaLaunch({uid,scopeKey:fresh.municipalityKey,key:crypto.randomUUID(),intent,parameters,parked:false});return true;
    }catch{return false;}finally{launchPending.current=false}
  };
  const resumeMia=async()=>{
    if(!currentLaunch?.parked)return false;
    return onMiaOpen(currentLaunch.intent,{});
  };
  const enterLegacy=async()=>{
    if(!user||launchPending.current||!navigator.onLine)return;
    const uid=user.id;launchPending.current=true;
    try{
      const fresh=await mia.verify(true);
      if(!fresh?.access.capabilities.has("mia.legacy")||userIdRef.current!==uid||!navigator.onLine)return;
      if(currentLaunch&&!await confirm("Há uma atividade aberta. Os rascunhos já salvos serão preservados, mas dados não salvos na tela anterior podem ser perdidos. Abrir a navegação tradicional?",{title:"Trocar de atividade",confirmLabel:"Abrir navegação",kind:"warning"}))return;
      if(userIdRef.current!==uid||!navigator.onLine)return;
      setMiaLaunch(null);setAcsScreen(false);setHealthScreen(false);setHealthObligationsScreen(false);setHealthQuestionnairesScreen(false);setTerritoryScreen(false);setIntegratedTerritoryScreen(false);setCultureScreen(false);setAgricultureEnvironmentScreen(false);setEconomicDevelopmentScreen(false);setEducationScreen(false);setSportsLeisureScreen(false);setObrasScreen(false);setSecurityTransitScreen(false);setPlanningUrbanismScreen(false);setSocialAssistanceScreen(false);setLibraryScreen(false);setMinutesScreen(false);setReceivingScreen(false);setAdministrationScreen(false);setGovernanceScreen(false);setLegacyHall(true);
    }finally{launchPending.current=false}
  };
  // Revalidation of an open, MIA-selected destination. A revoked capability
  // removes the private work area; the actual server remains the authority.
  useEffect(()=>{
    if(!currentLaunch||!connectionOnline||!mia.ready||mia.refreshing)return;
    const permitted=currentLaunch.scopeKey===mia.snapshot.municipalityKey&&currentLaunch.intent.requiredCapabilities.every(cap=>mia.access.capabilities.has(cap));
    if(!permitted){setMiaLaunch(null);void alert("A autorização desta atividade não está mais disponível. Rascunhos já salvos permanecem no sistema.",{title:"Acesso atualizado",kind:"warning"});}
  },[currentLaunch,mia.ready,mia.refreshing,mia.access.capabilities,mia.snapshot.municipalityKey,connectionOnline,alert]);
  useEffect(()=>{if(legacyHall&&mia.ready&&!mia.refreshing&&connectionOnline&&!canOpenLegacy){resetNavigation();}},[legacyHall,canOpenLegacy,mia.ready,mia.refreshing,connectionOnline,resetNavigation]);

  const renderMiaSpace=()=>user?<MiaSpace key={user.id} user={user} access={mia.access} municipalityKey={mia.snapshot.municipalityKey}
     enableGovernanceJourney onOpen={onMiaOpen} onLogout={logout} onLegacyHall={()=>void enterLegacy()} canOpenLegacy={canOpenLegacy}
     parkedActivity={currentLaunch?.parked?{label:currentLaunch.intent.label,intentId:currentLaunch.intent.id}:undefined} onResume={resumeMia}
     accessRefreshing={mia.refreshing} accessIncomplete={mia.snapshot.incomplete} onRefreshAccess={mia.refresh}/>:null;


  const checkingAccess = user && view==="login" && !(!connectionOnline && offlineLink && !acsScreen) &&
    (identity?.uid !== user.id || (!identity.error && identity.state?.status==="LIBERADO" && (entry?.uid!==user.id ||
      (entry.policy.contextValid && !entry.policy.fieldOnly && !mia.ready))));
  const renderPage = () => {
  if (user && view === "login" && !connectionOnline && offlineLink && !acsScreen) return <main className="app-shell"><section className="acs-entry-card"><h1>Trabalho de campo sem conexão</h1><p>Abra somente as atividades preparadas neste dispositivo.</p>{offlineLink}<button onClick={()=>void logout()}>Sair</button></section></main>;
  if (user && view === "login") {
    if(identity?.uid!==user.id) return <main className="app-shell"><p role="status">Verificando seu acesso…</p>{offlineLink}</main>;
    if(identity.error || !identity.state) return <main className="app-shell"><p role="alert">Não foi possível verificar suas permissões.</p>{offlineLink}<button onClick={()=>setIdentityRetry(n=>n+1)}>Tentar novamente</button><button onClick={()=>void logout()}>Sair</button></main>;
    if(identity.state.status==="PENDENTE") return <GovernanceFirstAccess key={user.id} state={identity.state} onLogout={logout} onDone={async()=>{await supabase.auth.signOut();setUser(null);setPassword("");setView("login");await alert("Primeiro acesso concluído. Entre com sua nova senha.",{kind:"success",title:"Cadastro concluído"});}}/>;
    if(identity.state.status==="CREDENCIAL_EXPIRADA") return <main className="app-shell"><p role="alert">Sua senha provisória expirou. Peça ao administrador uma nova credencial.</p><button onClick={()=>void logout()}>Sair</button></main>;
    if(identity.state.status==="NOVA_SESSAO") return <main className="app-shell"><p role="alert">Sua sessão anterior não é mais válida. Entre novamente com a senha atual.</p><button onClick={()=>void logout()}>Entrar novamente</button></main>;
    if(identity.state.status!=="LIBERADO") return <main className="app-shell"><p role="alert">Seu acesso institucional ainda não está liberado. Procure o administrador.</p><button onClick={()=>void logout()}>Sair</button></main>;
  }

  if(user&&view==="login"&&entry?.uid!==user.id)return <main className="app-shell"><p role="status">Verificando os módulos disponíveis…</p>{offlineLink}</main>;
  if(user&&view==="login"&&!entry?.policy.contextValid)return <main className="app-shell"><p role="alert">Não foi possível confirmar os módulos liberados. Confira a conexão antes de continuar.</p>{offlineLink}<button onClick={()=>setIdentityRetry(n=>n+1)}>Tentar novamente</button><button onClick={()=>void logout()}>Sair</button></main>;
  // An identity-only account can finish onboarding without acquiring any
  // operational capability. This card is only a projection of its verified
  // current context and offers a new lookup, never a grant or fallback.
  if(user&&view==="login"&&entry?.policy.contextValid&&!entry.policy.fieldOnly&&isAwaitingAssignments(entry.context,user.id))
    return <GovernancePendingAssignment onRefresh={()=>setIdentityRetry(n=>n+1)} onLogout={()=>void logout()}/>;
  if(user&&view==="login"&&currentLaunch){
    return <>{<div hidden={currentLaunch.parked} style={currentLaunch.parked?{display:"none"}:undefined} inert={currentLaunch.parked} aria-hidden={currentLaunch.parked||undefined}>
      <MiaDestinationView key={currentLaunch.key} user={user} intent={currentLaunch.intent} parameters={currentLaunch.parameters} onBack={parkActivity} onLogout={logout}/>
      {!currentLaunch.parked&&<MiaCompact onHome={parkActivity}/>}
    </div>}{currentLaunch.parked&&renderMiaSpace()}</>;
  }
  if(user&&view==="login"&&entry?.policy.fieldOnly){
    if(acsScreen&&entry.policy.acsModule&&!fieldMia)return <AcsModuleShell key={user.id} user={user} onBack={()=>{setAcsScreen(false);setFieldMia(true);}} onLogout={logout}/>;
    if(fieldMia&&entry.policy.acsModule)return mia.ready?renderMiaSpace():<ModuleLoading label="Preparando seu ambiente…"/>;
    return <main className="app-shell"><section className="acs-entry-card"><h1>Área de trabalho do ACS</h1>
      {entry.policy.acsModule?<><p>Abra suas atividades na microárea autorizada.</p><button type="button" onClick={()=>setAcsScreen(true)}>Abrir mesa de trabalho</button></>:<p role="status">Seu módulo ACS ainda não foi liberado. Procure a Governança da Secretaria de Saúde para conferir sua configuração.</p>}
      <button type="button" onClick={()=>void logout()}>Sair</button></section></main>;
  }
  if(user&&view==="login"&&!mia.ready&&!legacyHall)return <ModuleLoading label="Preparando seu ambiente…"/>;
  if(user&&view==="login"&&!legacyHall){
    if(governanceScreen&&mia.access.capabilities.has("mia.admin.governance"))return <GovernanceModule user={user} onBack={()=>{setGovernanceScreen(false);window.history.replaceState({}, "", "/matrixia/");}} onLogout={logout}/>;
    if(minutesScreen&&directProcurementJourney){
      const allowed=directProcurementJourney.type==="entrega"?mia.access.capabilities.has("ops.recebimentos"):mia.access.capabilities.has("ops.compras.mesa");
      const back=()=>{setDirectRequestConfirmed(false);setMinutesScreen(false);window.history.replaceState({}, "", "/matrixia/");};
      if(!allowed)return <main className="app-shell"><p role="alert">Esta atividade do link não está disponível para o seu acesso atual.</p><button onClick={back}>Voltar ao Espaço MIA</button></main>;
      if(!directRequestConfirmed)return <main className="app-shell"><section className="acs-entry-card"><h1>Continuar a atividade de compras</h1><p>Você abriu um link para uma atividade do módulo. Confirme para continuar com o contexto solicitado.</p><button type="button" onClick={async()=>{const uid=user.id;const latest=await mia.verify(true);if(uid===userIdRef.current&&latest&&(directProcurementJourney.type==="entrega"?latest.access.capabilities.has("ops.recebimentos"):latest.access.capabilities.has("ops.compras.mesa")))setDirectRequestConfirmed(true)}}>Abrir atividade</button><button type="button" onClick={back}>Voltar ao Espaço MIA</button></section></main>;
      return <CentralFluxosComprasModule user={user} initialScreen={minutesScreen} initialRequest={directProcurementJourney.type==="entrega"?null:directProcurementJourney} onBack={back} onLogout={logout}/>;
    }
    return renderMiaSpace();
  }
  if (user && view === "login" && economicDevelopmentScreen) return <EconomicDevelopmentModules user={user} onBack={() => setEconomicDevelopmentScreen(false)} onMinutesShortcut={() => openProcurementFrom("economic")} onLogout={logout} />;

  if (user && view === "login" && agricultureEnvironmentScreen) return <AgricultureEnvironmentModules user={user} onBack={() => setAgricultureEnvironmentScreen(false)} onMinutesShortcut={() => openProcurementFrom("agriculture")} onLogout={logout} />;

  if (user && view === "login" && educationScreen) return <EducationModules user={user} onBack={() => setEducationScreen(false)} onMinutesShortcut={() => openProcurementFrom("education")} onLogout={logout} />;

  if (user && view === "login" && obrasScreen) return <ObrasServicosModules user={user} onBack={() => setObrasScreen(false)} onMinutesShortcut={() => openProcurementFrom("obras")} onLogout={logout} />;
  if (user && view === "login" && sportsLeisureScreen) return <SportsLeisureModules user={user} onBack={() => setSportsLeisureScreen(false)} onMinutesShortcut={() => openProcurementFrom("sports")} onLogout={logout} />;

  if (user && view === "login" && securityTransitScreen) return <SecurityTransitModules user={user} onBack={() => setSecurityTransitScreen(false)} onMinutesShortcut={() => openProcurementFrom("security-transit")} onLogout={logout} />;

  if (user && view === "login" && planningUrbanismScreen) return <PlanningUrbanismModules user={user} onBack={() => setPlanningUrbanismScreen(false)} onMinutesShortcut={() => openProcurementFrom("planning")} onLogout={logout} />;


  if (user && view === "login") return acsScreen && entry?.policy.acsModule ? <AcsModuleShell key={user.id} user={user} onBack={() => setAcsScreen(false)} onLogout={logout} /> : socialAssistanceScreen ? <SocialAssistanceModules user={user} onBack={() => setSocialAssistanceScreen(false)} onMinutesShortcut={() => openProcurementFrom("social")} onLogout={logout} /> : governanceScreen ? <GovernanceModule user={user} onBack={() => { setGovernanceScreen(false); window.history.pushState({}, "", "/matrixia/"); }} onLogout={logout} /> : receivingScreen ? <ReceivingAlmoxarifadoModule user={user} onBack={() => { setReceivingScreen(false); setAdministrationScreen(true); }} onLogout={logout} /> : minutesScreen ? <CentralFluxosComprasModule user={user} initialScreen={minutesScreen || "balcao"} initialRequest={directProcurementJourney?.type === "entrega" ? null : directProcurementJourney} onBack={returnFromMinutes} onLogout={logout} /> : administrationScreen ? <AdministrationModules user={user} onBack={() => setAdministrationScreen(false)} onMinutes={(screen) => { setReturnToCultureAfterMinutes(false); setReturnToSocialAfterMinutes(false); setReturnToAgricultureAfterMinutes(false); setReturnToEconomicAfterMinutes(false); setReturnToEducationAfterMinutes(false); setReturnToSportsAfterMinutes(false); setReturnToObrasAfterMinutes(false); setReturnToSecurityTransitAfterMinutes(false); setReturnToPlanningAfterMinutes(false); setReturnToHealthAfterMinutes(false); setAdministrationScreen(false); setMinutesScreen(screen || "balcao"); }} onReceiving={() => { setAdministrationScreen(false); setReceivingScreen(true); }} onLogout={logout} /> : libraryScreen ? <LibraryManagementModule user={user} onBack={() => { setLibraryScreen(false); setCultureScreen(true); }} onLogout={logout} /> : cultureScreen ? <CultureModules user={user} onBack={() => setCultureScreen(false)} onLibrary={() => { setCultureScreen(false); setLibraryScreen(true); }} onMinutesShortcut={() => openProcurementFrom("culture")} onLogout={logout} /> : integratedTerritoryScreen ? <IntegratedTerritoryModule user={user} onBack={() => setIntegratedTerritoryScreen(false)} onLogout={logout} /> : territoryScreen ? <TerritoryModule user={user} onBack={() => setTerritoryScreen(false)} onLogout={logout} /> : healthQuestionnairesScreen ? <HealthQuestionnairesModule user={user} onBack={() => setHealthQuestionnairesScreen(false)} onLogout={logout} /> : healthObligationsScreen ? <HealthObligationsModule user={user} onBack={() => setHealthObligationsScreen(false)} onLogout={logout} /> : healthScreen ? <HealthModules acsAllowed={entry?.policy.acsModule===true} user={user} onBack={() => setHealthScreen(false)} onTerritory={() => setTerritoryScreen(true)} onObligations={() => setHealthObligationsScreen(true)} onQuestionnaires={() => setHealthQuestionnairesScreen(true)} onMinutesShortcut={() => openProcurementFrom("health")} onAcs={() => { if(entry?.policy.acsModule){setHealthScreen(false); setAcsScreen(true);} }} onLogout={logout} /> : <Dashboard key={user.id} user={user} onLogout={logout} onHome={()=>setLegacyHall(false)} visibleArts={legacyArts} onOpen={(item) => item.name === "Planejamento e Urbanismo" ? setPlanningUrbanismScreen(true) : item.name === "Segurança Pública e Trânsito" ? setSecurityTransitScreen(true) : item.name === "Governança" ? (() => { setGovernanceScreen(true); window.history.pushState({}, "", "/matrixia/governanca"); })() : item.name === "Agricultura e Meio Ambiente" ? setAgricultureEnvironmentScreen(true) : item.name === "Desenvolvimento Econômico" ? setEconomicDevelopmentScreen(true) : item.name === "Assistência Social" ? setSocialAssistanceScreen(true) : item.art === "territorio" ? setIntegratedTerritoryScreen(true) : item.name === "Saúde e Vigilância Sanitária" ? setHealthScreen(true) : item.name === "Cultura e Turismo" ? setCultureScreen(true) : item.name === "Educação" ? setEducationScreen(true) : item.name === "Esporte e Lazer" ? setSportsLeisureScreen(true) : item.name === "Obras e Serviços Públicos" ? setObrasScreen(true) : item.name === "Administração e Finanças" ? setAdministrationScreen(true) : undefined} />;

  return <main className="mia-access" data-error={!!loginError && view==="login"} data-busy={loading}>
    {loginStarted === null && <Mia />}
    <section className="mia-box" aria-labelledby="mia-heading">
    <h1 id="mia-heading">{title}</h1>
    {view === "login" && <form onSubmit={submitLogin} onInput={()=>setLoginError("")} className="auth-form"><Field label="E-mail institucional" icon={Mail} type="email" value={email} onChange={(e: any) => setEmail(e.target.value)} placeholder="" autoComplete="email" disabled={loading} /><Field label="Senha" icon={LockKeyhole} type={showPassword ? "text" : "password"} value={password} onChange={(e: any) => setPassword(e.target.value)} placeholder="" autoComplete="current-password" disabled={loading} suffix={<button type="button" className="icon-button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>} />{loginError && <p className="mia-error" role="alert">{loginError}</p>}<div className="form-meta"><label className="remember"><input type="checkbox" name="remember" /> <span>Manter conectado</span></label><button type="button" className="link-button" disabled={loading} onClick={() => {setLoginError("");setView("forgot")}}>Esqueci minha senha</button></div><button className="primary-button" disabled={loading}>{loading ? "Entrando..." : <>Entrar <ArrowRight size={18} /></>}</button></form>}{view === "forgot" && <div className="recovery-screen"><div className="recovery-intro"><div className="recovery-icon"><Mail size={23} /></div><p>Digite o e-mail associado à sua conta. Enviaremos um link seguro para criar uma nova senha.</p></div><form onSubmit={submitForgot} className="auth-form"><Field label="E-mail cadastrado" icon={Mail} type="email" value={email} onChange={(e: any) => setEmail(e.target.value)} placeholder="seu.nome@municipio.pr.gov.br" autoComplete="email" disabled={loading} /><button className="primary-button" disabled={loading}>{loading ? "Enviando..." : <>Enviar link de recuperação <ArrowRight size={18} /></>}</button><button type="button" className="back-button" onClick={() => setView("login")}>Voltar para o login</button></form><div className="recovery-steps"><span>1</span><p>Confira sua caixa de entrada e a pasta de spam.</p><span>2</span><p>Abra o link e defina uma nova senha.</p></div></div>}{view === "reset" && <form onSubmit={submitReset} className="auth-form"><Field label="Nova senha" icon={LockKeyhole} type={showPassword ? "text" : "password"} value={newPassword} onChange={(e: any) => setNewPassword(e.target.value)} placeholder="Mínimo de 8 caracteres" autoComplete="new-password" disabled={loading} suffix={<button type="button" className="icon-button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Ocultar senha":"Mostrar senha"}><Eye size={18} /></button>} /><button className="primary-button" disabled={loading}>{loading ? "Salvando..." : <>Salvar nova senha <ArrowRight size={18} /></>}</button></form>}{view==="login" && offlineLink}
    </section>
  </main>;
  };
  const page=renderPage();
  return <LoginTransition destination={checkingAccess ? "pending" : (page?.type===Dashboard || page?.type===MiaSpace) ? "hall" : "screen"} started={loginStarted} authenticated={!!user} done={finishTransition}>
    {page}
  </LoginTransition>;
}
