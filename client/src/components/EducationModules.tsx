import type { User } from "@supabase/supabase-js";
import {
  ArrowRight,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  ClipboardCheck,
  Construction,
  GraduationCap,
  Landmark,
  Map,
  MapPin,
  Navigation,
  ShieldCheck,
  ShoppingCart,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

type EducationModule = {
  name: string;
  description: string;
  icon: LucideIcon;
  badge?: string;
  action?: "minutes";
};

type EducationGroup = {
  name: string;
  count: number;
  icon: LucideIcon;
  tone: "blue" | "green" | "purple" | "orange";
  modules: EducationModule[];
};

const educationGroups: EducationGroup[] = [
  {
    name: "Rede escolar e registros",
    count: 4,
    icon: GraduationCap,
    tone: "blue",
    modules: [
      {
        name: "Censo Escolar e Situação do Aluno",
        description:
          "Dados das unidades sob competência municipal nas etapas de matrícula, rendimento e movimento.",
        icon: BookOpen,
        badge: "Por unidade e atribuição",
      },
      {
        name: "Frequência do Bolsa Família — Sistema Presença",
        description:
          "Acompanhamento dos estudantes elegíveis ao PBF, conforme participação e coordenação municipal.",
        icon: CalendarDays,
        badge: "Se houver adesão",
      },
      {
        name: "SERE/SEGEA — matrículas e vagas",
        description:
          "Fluxo estadual somente com autorização ou adesão; GERE+ é consulta, não transmissão municipal.",
        icon: Map,
        badge: "Se autorizado",
      },
      {
        name: "Ensino médio público e EPT",
        description:
          "SGP/Pé-de-Meia e SISTEC são fluxos distintos, conforme oferta, autorização e instrumento aplicáveis.",
        icon: GraduationCap,
        badge: "Conforme oferta",
      },
    ],
  },
  {
    name: "Transporte escolar",
    count: 1,
    icon: Navigation,
    tone: "green",
    modules: [
      {
        name: "Transporte escolar: operação e registros",
        description:
          "Rotas, frota e atendimento sob responsabilidade municipal; SIGET/SETE e recursos de programas são trilhas distintas.",
        icon: MapPin,
        badge: "Por serviço e programa",
      },
    ],
  },
  {
    name: "Financiamento, prestação de contas e planejamento",
    count: 3,
    icon: Landmark,
    tone: "purple",
    modules: [
      {
        name: "SIOPE/MAVS e SisCACS",
        description:
          "SIOPE bimestral; Educação e Finanças/Contabilidade fornecem dados, e o CACS-Fundeb exerce controle social autônomo.",
        icon: ChartNoAxesCombined,
        badge: "Fluxo bimestral",
      },
      {
        name: "PNAE e PDDE: execução e contas",
        description:
          "Trilhas distintas conforme recurso, exercício, entidade e perfil; CAE e CACS-Fundeb têm papéis diferentes.",
        icon: ShoppingCart,
        badge: "Por recurso e perfil",
      },
      {
        name: "Novo PAR/SIMEC e obras pactuadas",
        description:
          "Planejamento e acompanhamento conforme participação e instrumento; diagnóstico ou pedido não garante repasse.",
        icon: Construction,
        badge: "Se houver pactuação",
      },
    ],
  },
  {
    name: "Gestão e integração",
    count: 1,
    icon: BriefcaseBusiness,
    tone: "orange",
    modules: [
      {
        name: "Gestão de Saldos, Pedidos e Entregas",
        description:
          "Atalho para o módulo integrado de Administração e Finanças, compartilhado entre as secretarias.",
        icon: ClipboardCheck,
        badge: "Atalho compartilhado",
        action: "minutes",
      },
    ],
  },
];

function userInitials(user: User) {
  const name =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email ||
    "U";

  return name
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part: string) => part[0].toUpperCase())
    .join("");
}

export function EducationModules({
  user,
  onBack,
  onMinutesShortcut,
  onModuleNotice,
  onLogout,
}: {
  user: User;
  onBack: () => void;
  onMinutesShortcut: () => void;
  onModuleNotice: (moduleName: string) => void;
  onLogout: () => void;
}) {
  const displayName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email?.split("@")[0] ||
    "Usuário";
  const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture;
  const totalAccesses = educationGroups.reduce(
    (total, group) => total + group.count,
    0,
  );

  return (
    <div className="dashboard-shell health-shell education-shell">
      <header className="app-header">
        <button className="header-back-button" type="button" onClick={onBack}>
          <ArrowRight size={16} className="header-back-icon" /> Voltar às secretarias
        </button>
        <div className="user-menu">
          <div className="user-copy">
            <strong>{displayName}</strong>
            <span>{user.email}</span>
          </div>
          {avatarUrl ? (
            <img
              className="user-avatar"
              src={avatarUrl}
              alt={`Foto de ${displayName}`}
            />
          ) : (
            <div
              className="user-avatar user-avatar--initials"
              aria-label={`Avatar de ${displayName}`}
            >
              {userInitials(user)}
            </div>
          )}
          <button
            className="user-menu-button"
            type="button"
            aria-label="Sair da conta"
            onClick={onLogout}
          >
            <ChevronDown size={17} />
          </button>
        </div>
      </header>

      <main className="health-main">
        <div className="health-heading">
          <div>
            <p className="eyebrow">Catálogo operacional</p>
            <h1>Módulos e serviços da Secretaria de Educação</h1>
            <p>Organize os registros da rede e os fluxos da gestão educacional.</p>
          </div>
          <span className="health-access-count">{totalAccesses} acessos</span>
        </div>

        <p className="education-context-note">
          <ShieldCheck size={16} />
          Catálogo inicial, sem dados históricos ou importação. A Secretaria atua
          sobre as unidades e serviços sob sua competência; programas e sistemas
          externos dependem de oferta, adesão, autorização, elegibilidade, recurso
          ou instrumento local. Os cards condicionais não indicam participação ou
          integração já ativa.
        </p>

        <section className="health-groups" aria-label="Módulos da Secretaria de Educação">
          {educationGroups.map((group) => (
            <article
              className={`health-group health-group--${group.tone}`}
              key={group.name}
            >
              <header className="health-group-header">
                <div className="health-group-title">
                  <span className="health-group-icon">
                    <group.icon size={21} />
                  </span>
                  <div>
                    <h2>{group.name}</h2>
                    <span>
                      {group.count} {group.count === 1 ? "módulo" : "módulos"} disponíveis
                    </span>
                  </div>
                </div>
              </header>
              <div className="health-module-grid">
                {group.modules.map((module) => (
                  <button
                    className={`health-module-card education-module-card${module.action === "minutes" ? " culture-module-card--shortcut" : ""}`}
                    type="button"
                    key={module.name}
                    onClick={() =>
                      module.action === "minutes"
                        ? onMinutesShortcut()
                        : onModuleNotice(module.name)
                    }
                    aria-label={`${module.badge ? `${module.badge}: ` : ""}Abrir ${module.name}`}
                  >
                    <span className="health-module-icon">
                      <module.icon size={24} />
                    </span>
                    <strong>{module.name}</strong>
                    {module.badge && (
                      <span className="education-module-badge">{module.badge}</span>
                    )}
                    <small>{module.description}</small>
                    <span className="health-module-action">
                      {module.action === "minutes" ? "Abrir módulo compartilhado" : "Abrir módulo"}
                      <ArrowRight size={14} />
                    </span>
                  </button>
                ))}
              </div>
            </article>
          ))}
        </section>

        <footer className="health-footer">
          <span>
            <MapPin size={14} /> Pitangueiras, Paraná
          </span>
          <span>Secretaria de Educação</span>
          <button type="button" onClick={onLogout}>
            Sair da conta
          </button>
        </footer>
      </main>
    </div>
  );
}
