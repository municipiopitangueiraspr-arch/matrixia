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
        name: "Atividades e programas esportivos",
        description:
          "Organização de atividades e atendimento conforme oferta e responsabilidade municipal.",
        icon: Dumbbell,
        badge: "Conforme oferta",
      },
      {
        name: "Lazer comunitário e esporte inclusivo",
        description:
          "Ações recreativas e inclusivas conforme público, estrutura e programação local.",
        icon: HeartHandshake,
        badge: "Conforme programação",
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
        badge: "Pessoa compartilhada",
      },
      {
        name: "Eventos e competições municipais",
        description:
          "Calendário, inscrições e resultados de eventos sob organização ou apoio local.",
        icon: Trophy,
        badge: "Conforme organização",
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
          "Inventário e manutenção limitados aos bens e espaços sob responsabilidade municipal.",
        icon: MapPin,
        badge: "Responsabilidade municipal",
      },
      {
        name: "Planejamento e indicadores esportivos",
        description:
          "Planos e indicadores locais; Sinesp, SNIIE e GEEM somente após confirmação de adesão formal.",
        icon: ChartNoAxesCombined,
        badge: "Adesão formal, se aplicável",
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
          "PROESPORTE depende de edital e projeto; SIT se aplica a transferências voluntárias e ao instrumento correspondente.",
        icon: ClipboardCheck,
        badge: "Por edital ou instrumento",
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

export function SportsLeisureModules({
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
            <p className="eyebrow">Catálogo operacional</p>
            <h1>Módulos e serviços da Secretaria de Esporte e Lazer</h1>
            <p>Organize programas, participação, estrutura e fomento esportivo.</p>
          </div>
          <span className="health-access-count">{totalAccesses} acessos</span>
        </div>

        <p className="sports-leisure-context-note">
          <ShieldCheck size={16} />
          <span>
            Catálogo inicial, sem dados históricos ou importação. Os módulos
            próprios ainda não operacionais serão disponibilizados futuramente;
            este catálogo não indica integrações, adesões, editais, repasses ou
            recursos ativos. Sinesp/SNIIE/GEEM dependem de adesão municipal formal;
            PROESPORTE depende de edital e projeto; SIT se aplica a transferência
            voluntária e instrumento correspondente. Pessoas são compartilhadas
            entre as secretarias pelo cadastro Pessoa.
          </span>
        </p>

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
                      {group.count} {group.count === 1 ? "módulo" : "módulos"} disponíveis
                    </span>
                  </div>
                </div>
              </header>
              <div className="health-module-grid">
                {group.modules.map((module) => (
                  <button
                    className={`health-module-card sports-leisure-module-card${module.action === "minutes" ? " culture-module-card--shortcut" : ""}`}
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
                      <span className="sports-leisure-module-badge">
                        {module.badge}
                      </span>
                    )}
                    <small>{module.description}</small>
                    <span className="health-module-action">
                      {module.action === "minutes"
                        ? "Abrir módulo compartilhado"
                        : "Disponível futuramente"}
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
          <span>Secretaria de Esporte e Lazer</span>
          <button type="button" onClick={onLogout}>
            Sair da conta
          </button>
        </footer>
      </main>
    </div>
  );
}
