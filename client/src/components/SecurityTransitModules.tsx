import type { User } from "@supabase/supabase-js";
import { SharedCentralGroup } from "@/components/SharedCentralGroup";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  ChevronDown,
  ClipboardCheck,
  Construction,
  LifeBuoy,
  MapPin,
  Navigation,
  ShieldCheck,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

type SecurityTransitModule = {
  name: string;
  description: string;
  icon: LucideIcon;
};

type SecurityTransitGroup = {
  name: string;
  icon: LucideIcon;
  tone: "blue" | "green" | "purple" | "orange";
  modules: SecurityTransitModule[];
};

const securityTransitGroups: SecurityTransitGroup[] = [
  {
    name: "Segurança cidadã e prevenção",
    icon: ShieldCheck,
    tone: "blue",
    modules: [
      {
        name: "Segurança cidadã e prevenção",
        description:
          "Prevenção e proteção de bens, serviços e instalações.",
        icon: ShieldCheck,
      },
    ],
  },
  {
    name: "Gestão de riscos e proteção civil",
    icon: LifeBuoy,
    tone: "green",
    modules: [
      {
        name: "Gestão de riscos e redução de desastres",
        description:
          "Prevenção, preparação e redução de riscos e desastres.",
        icon: AlertTriangle,
      },
      {
        name: "Contingência e resposta a eventos adversos",
        description:
          "Planos de contingência, alertas e acompanhamento de respostas a eventos adversos.",
        icon: LifeBuoy,
      },
    ],
  },
  {
    name: "Trânsito e segurança viária",
    icon: Navigation,
    tone: "orange",
    modules: [
      {
        name: "Gestão de trânsito e circulação",
        description:
          "Registros e planejamento de trânsito, circulação e segurança viária.",
        icon: Navigation,
      },
      {
        name: "Engenharia e sinalização viária",
        description:
          "Estudos, projetos e sinalização viária.",
        icon: Construction,
      },
      {
        name: "Registros e processos de trânsito",
        description:
          "Registros, análise de processos e acompanhamento de recursos de trânsito.",
        icon: ClipboardCheck,
      },
      {
        name: "Educação e segurança viária",
        description:
          "Ações educativas e materiais de orientação para mobilidade segura.",
        icon: BookOpen,
      },
    ],
  },
  {
    name: "Articulação institucional",
    icon: UsersRound,
    tone: "purple",
    modules: [
      {
        name: "Cooperação e prevenção integrada",
        description:
          "Organização de ações integradas de prevenção e troca de informações, respeitando as competências de cada órgão.",
        icon: BriefcaseBusiness,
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

export function SecurityTransitModules({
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
  const totalModules = securityTransitGroups.reduce(
    (total, group) => total + group.modules.length,
    0,
  );
  const totalAccesses = totalModules + 1;

  return (
    <div className="dashboard-shell health-shell security-transit-shell">
      <header className="app-header">
        <button className="header-back-button" type="button" onClick={onBack}>
          <ArrowRight size={16} className="header-back-icon" />
          Voltar às secretarias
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
            <p className="eyebrow">Gestão municipal</p>
            <h1>
              Áreas de gestão da Secretaria de Segurança Pública e Trânsito
            </h1>
            <p>Prevenção, proteção civil e segurança viária no âmbito municipal.</p>
          </div>
          <span className="health-access-count">{totalAccesses} áreas</span>
        </div>

        <section
          className="health-groups"
          aria-label="Módulos da Secretaria de Segurança Pública e Trânsito"
        >
          {securityTransitGroups.map((group) => (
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
                      {group.modules.length} {group.modules.length === 1 ? "módulo" : "módulos"}
                    </span>
                  </div>
                </div>
              </header>
              <div className="health-module-grid">
                {group.modules.map((module) => (
                  <article
                    className="health-module-card health-module-card--static security-transit-module-card"
                    key={module.name}
                  >
                    <span className="health-module-icon">
                      <module.icon size={24} />
                    </span>
                    <strong>{module.name}</strong>
                    <small>{module.description}</small>
                  </article>
                ))}
              </div>
            </article>
          ))}
        </section>

        <section
          className="health-groups security-transit-shortcut-wrap"
          aria-label="Atalho para a Central compartilhada"
        >
          <SharedCentralGroup>
            <button
              className="health-module-card security-transit-module-card culture-module-card--shortcut"
              type="button"
              onClick={onMinutesShortcut}
              aria-label="Abrir Gestão de Saldos, Pedidos e Entregas, módulo compartilhado"
            >
              <span className="health-module-icon">
                <ChartNoAxesCombined size={24} />
              </span>
              <strong>Gestão de Saldos, Pedidos e Entregas</strong>
              <span className="security-transit-module-condition">
                Atalho compartilhado
              </span>
              <small>
                Atalho para a Central integrada de Administração e Finanças,
                compartilhada entre as secretarias.
              </small>
              <span className="health-module-action">
                Abrir módulo compartilhado <ArrowRight size={14} />
              </span>
            </button>
          </SharedCentralGroup>
        </section>

        <footer className="health-footer">
          <span>
            <MapPin size={14} /> Pitangueiras, Paraná
          </span>
          <span>Secretaria de Segurança Pública e Trânsito</span>
          <button type="button" onClick={onLogout}>
            Sair da conta
          </button>
        </footer>
      </main>
    </div>
  );
}
