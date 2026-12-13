import type { User } from "@supabase/supabase-js";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  ClipboardCheck,
  Dumbbell,
  HeartHandshake,
  MapPin,
  ShieldCheck,
  Trophy,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

type SportsModule = {
  name: string;
  description: string;
  icon: LucideIcon;
  badge?: string;
  action?: "minutes";
};

type SportsGroup = {
  name: string;
  count: number;
  icon: LucideIcon;
  tone: "blue" | "green" | "purple" | "orange";
  modules: SportsModule[];
};

const sportsGroups: SportsGroup[] = [
  {
    name: "Programas e participação",
    count: 2,
    icon: Dumbbell,
    tone: "green",
    modules: [
      {
        name: "Atividades esportivas",
        description:
          "Organização e acompanhamento de atividades esportivas.",
        icon: Dumbbell,
      },
      {
        name: "Lazer comunitário e esporte inclusivo",
        description:
          "Ações recreativas e inclusivas para diferentes públicos.",
        icon: HeartHandshake,
      },
    ],
  },
  {
    name: "Comunidade esportiva e eventos",
    count: 2,
    icon: UsersRound,
    tone: "blue",
    modules: [
      {
        name: "Atletas, equipes e entidades",
        description:
          "Registros esportivos municipais; pessoas devem usar o cadastro compartilhado Pessoa.",
        icon: UsersRound,
      },
      {
        name: "Eventos e competições municipais",
        description:
          "Calendário, inscrições, resultados e registros de eventos esportivos.",
        icon: Trophy,
      },
    ],
  },
  {
    name: "Estrutura e planejamento",
    count: 2,
    icon: MapPin,
    tone: "purple",
    modules: [
      {
        name: "Espaços, quadras e equipamentos",
        description:
          "Cadastro, inventário e manutenção de espaços, quadras e equipamentos.",
        icon: MapPin,
      },
      {
        name: "Planejamento e indicadores esportivos",
        description:
          "Planos, metas e indicadores esportivos.",
        icon: ChartNoAxesCombined,
      },
    ],
  },
  {
    name: "Fomento e obrigações",
    count: 1,
    icon: ClipboardCheck,
    tone: "orange",
    modules: [
      {
        name: "Projetos, recursos e prestação de contas",
        description:
          "Projetos, recursos e prestações de contas relacionados ao esporte e ao lazer.",
        icon: ClipboardCheck,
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
        icon: CalendarDays,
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

export function SportsLeisureModules({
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
  const totalAccesses = sportsGroups.reduce(
    (total, group) => total + group.count,
    0,
  );

  return (
    <div className="dashboard-shell health-shell sports-leisure-shell">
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
            <h1>Áreas de gestão da Secretaria de Esporte e Lazer</h1>
            <p>Organize programas, participação, estrutura e fomento esportivo.</p>
          </div>
          <span className="health-access-count">{totalAccesses} áreas</span>
        </div>

        <section
          className="health-groups"
          aria-label="Módulos da Secretaria de Esporte e Lazer"
        >
          {sportsGroups.map((group) => (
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
                        <span className="sports-leisure-module-badge">
                          {module.badge}
                        </span>
                      )}
                      <small>{module.description}</small>
                    </>
                  );

                  return module.action === "minutes" ? (
                    <button
                      className="health-module-card sports-leisure-module-card culture-module-card--shortcut"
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
                      className="health-module-card health-module-card--static sports-leisure-module-card"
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
          <span>Secretaria de Esporte e Lazer</span>
          <button type="button" onClick={onLogout}>
            Sair da conta
          </button>
        </footer>
      </main>
    </div>
  );
}
