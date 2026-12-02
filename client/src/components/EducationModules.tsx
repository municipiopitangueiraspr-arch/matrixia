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
        name: "Registros escolares",
        description:
          "Matrícula, rendimento, frequência e movimentação de estudantes.",
        icon: BookOpen,
      },
      {
        name: "Acompanhamento da frequência escolar",
        description:
          "Registro de frequência e acompanhamento de estudantes.",
        icon: CalendarDays,
      },
      {
        name: "Matrículas e vagas escolares",
        description:
          "Acompanhamento de matrículas, disponibilidade e movimentação de vagas.",
        icon: Map,
      },
      {
        name: "Oferta educacional e encaminhamentos",
        description:
          "Referências sobre ofertas de ensino médio e educação profissional.",
        icon: GraduationCap,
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
          "Planejamento de rotas, veículos, atendimentos e registros.",
        icon: MapPin,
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
        name: "Financiamento e prestação de contas",
        description:
          "Organização de informações financeiras e prestações de contas da Educação.",
        icon: ChartNoAxesCombined,
      },
      {
        name: "Alimentação escolar e recursos educacionais",
        description:
          "Acompanhamento de recursos e atividades relacionados à alimentação e ao apoio escolar.",
        icon: ShoppingCart,
      },
      {
        name: "Planejamento e investimentos educacionais",
        description:
          "Registro de propostas, investimentos e acompanhamento de projetos educacionais.",
        icon: Construction,
      },
    ],
  },
  {
    name: "Gestão e Integração",
    count: 1,
    icon: BriefcaseBusiness,
    tone: "blue",
    modules: [
      {
        name: "Gestão de Saldos, Pedidos e Entregas",
        description:
          "Atalho para o módulo integrado de Administração e Finanças, compartilhado entre as secretarias.",
        icon: ClipboardCheck,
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
  onLogout,
}: {
  user: User;
  onBack: () => void;
  onMinutesShortcut: () => void;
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
            <p className="eyebrow">Áreas de gestão</p>
            <h1>Áreas de gestão da Secretaria de Educação</h1>
            <p>Organize os registros da rede e os fluxos da gestão educacional.</p>
          </div>
          <span className="health-access-count">{totalAccesses} áreas</span>
        </div>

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
                      {group.count} {group.count === 1 ? "módulo" : "módulos"}
                    </span>
                  </div>
                </div>
              </header>
              <div className="health-module-grid">
                {group.modules.map((module) => {
                  const cardContent = (
                    <>
                      <span className="health-module-icon">
                        <module.icon size={24} />
                      </span>
                      <strong>{module.name}</strong>
                      {module.badge && (
                        <span className="education-module-badge">{module.badge}</span>
                      )}
                      <small>{module.description}</small>
                    </>
                  );

                  return module.action === "minutes" ? (
                    <button
                      className="health-module-card education-module-card culture-module-card--shortcut"
                      type="button"
                      key={module.name}
                      onClick={onMinutesShortcut}
                      aria-label="Abrir Gestão de Saldos, Pedidos e Entregas, módulo compartilhado"
                    >
                      {cardContent}
                      <span className="health-module-action">
                        Abrir módulo compartilhado <ArrowRight size={14} />
                      </span>
                    </button>
                  ) : (
                    <article
                      className="health-module-card health-module-card--static education-module-card"
                      key={module.name}
                    >
                      {cardContent}
                    </article>
                  );
                })}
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
