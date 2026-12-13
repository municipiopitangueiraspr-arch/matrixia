import type { User } from "@supabase/supabase-js";
import { SharedCentralGroup } from "@/components/SharedCentralGroup";
import {
  ArrowRight,
  BookOpen,
  Building2,
  ChevronDown,
  ClipboardCheck,
  Construction,
  FileText,
  Landmark,
  Map,
  MapPin,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

type PlanningUrbanismModule = {
  name: string;
  description: string;
  icon: LucideIcon;
};

type PlanningUrbanismGroup = {
  name: string;
  icon: LucideIcon;
  tone: "blue" | "green" | "purple" | "orange";
  modules: PlanningUrbanismModule[];
};

const planningUrbanismGroups: PlanningUrbanismGroup[] = [
  {
    name: "Planejamento e participação",
    icon: BookOpen,
    tone: "blue",
    modules: [
      {
        name: "Plano Diretor e marcos de planejamento",
        description:
          "Diretrizes e instrumentos de planejamento do desenvolvimento urbano.",
        icon: BookOpen,
      },
      {
        name: "Participação social e audiências",
        description:
          "Organização de consultas públicas, audiências e registro de contribuições da sociedade.",
        icon: UsersRound,
      },
    ],
  },
  {
    name: "Ordenamento territorial e parcelamento",
    icon: Map,
    tone: "green",
    modules: [
      {
        name: "Zoneamento, perímetros e parâmetros urbanísticos",
        description:
          "Organização de zoneamento, perímetros e parâmetros urbanísticos.",
        icon: Map,
      },
      {
        name: "Parcelamento, desmembramento e remembramento",
        description:
          "Registro de solicitações, análises e atos de parcelamento conforme a legislação urbanística aplicável.",
        icon: MapPin,
      },
    ],
  },
  {
    name: "Edificações e licenciamento urbanístico",
    icon: Construction,
    tone: "purple",
    modules: [
      {
        name: "Aprovação de projetos e atos edilícios",
        description:
          "Análise de projetos e registro de atos urbanísticos e edilícios conforme as regras aplicáveis.",
        icon: Building2,
      },
      {
        name: "Regularização edilícia, vistoria e habite-se",
        description:
          "Registro de vistorias, regularização edilícia e atos relacionados a edificações.",
        icon: ClipboardCheck,
      },
    ],
  },
  {
    name: "Informação territorial e habitação",
    icon: Landmark,
    tone: "orange",
    modules: [
      {
        name: "Mapas e estudos territoriais",
        description:
          "Consulta e organização de mapas e estudos do planejamento urbano.",
        icon: FileText,
      },
      {
        name: "Habitação de interesse social e REURB",
        description:
          "Acompanhamento de iniciativas habitacionais e de regularização fundiária conforme a legislação aplicável.",
        icon: Landmark,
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

export function PlanningUrbanismModules({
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
  const totalModules = planningUrbanismGroups.reduce(
    (total, group) => total + group.modules.length,
    0,
  );
  const totalAccesses = totalModules + 1;

  return (
    <div className="dashboard-shell health-shell planning-urbanism-shell">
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
              Áreas de gestão da Secretaria de Planejamento e Urbanismo
            </h1>
            <p>
              Planejamento territorial, ordenamento urbano, atos edilícios e
              informação da cidade.
            </p>
          </div>
          <span className="health-access-count">{totalAccesses} áreas</span>
        </div>

        <section
          className="health-groups"
          aria-label="Módulos da Secretaria de Planejamento e Urbanismo"
        >
          {planningUrbanismGroups.map((group) => (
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
                  <span>{group.modules.length} módulos</span>
                  </div>
                </div>
              </header>
              <div className="health-module-grid">
                {group.modules.map((module) => (
                  <article
                    className="health-module-card health-module-card--static planning-urbanism-module-card"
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
          className="health-groups planning-urbanism-shortcut-wrap"
          aria-label="Atalho para a Central compartilhada"
        >
          <SharedCentralGroup>
            <button
              className="health-module-card planning-urbanism-module-card culture-module-card--shortcut"
              type="button"
              onClick={onMinutesShortcut}
              aria-label="Abrir Gestão de Saldos, Pedidos e Entregas, módulo compartilhado"
            >
              <span className="health-module-icon">
                <Landmark size={24} />
              </span>
              <strong>Gestão de Saldos, Pedidos e Entregas</strong>
              <span className="planning-urbanism-module-condition">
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
          <span>Secretaria de Planejamento e Urbanismo</span>
          <button type="button" onClick={onLogout}>
            Sair da conta
          </button>
        </footer>
      </main>
    </div>
  );
}
