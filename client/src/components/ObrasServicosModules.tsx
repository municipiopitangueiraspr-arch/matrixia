import type { User } from "@supabase/supabase-js";
import { SharedCentralGroup } from "@/components/SharedCentralGroup";
import {
  ArrowRight,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Construction,
  Droplets,
  Landmark,
  MapPin,
  ShieldCheck,
  Truck,
  type LucideIcon,
} from "lucide-react";

type ObrasModule = {
  name: string;
  description: string;
  icon: LucideIcon;
  badge?: string;
};

type ObrasGroup = {
  name: string;
  count: number;
  icon: LucideIcon;
  tone: "blue" | "green" | "purple" | "orange";
  modules: ObrasModule[];
};

const obrasGroups: ObrasGroup[] = [
  {
    name: "Engenharia e execução",
    count: 3,
    icon: Construction,
    tone: "blue",
    modules: [
      {
        name: "Projetos, Engenharia e Orçamentos",
        description:
          "Estudos, peças técnicas, cronogramas e estimativas de custos.",
        icon: Landmark,
      },
      {
        name: "Obras, Contratos e Acompanhamento",
        description:
          "Registros de obras, localização, objeto e acompanhamento físico-financeiro.",
        icon: BriefcaseBusiness,
      },
      {
        name: "Fiscalização, Medições e Recebimentos",
        description:
          "Medições, evidências, ocorrências, documentos técnicos e recebimentos.",
        icon: ClipboardCheck,
      },
    ],
  },
  {
    name: "Serviços urbanos",
    count: 2,
    icon: MapPin,
    tone: "green",
    modules: [
      {
        name: "Manutenção Urbana e Zeladoria",
        description:
          "Solicitações internas e ordens de serviço para manutenção de espaços e vias.",
        icon: ClipboardList,
      },
      {
        name: "Saneamento, drenagem e resíduos",
        description:
          "Registros de serviços e infraestrutura de saneamento, drenagem e resíduos.",
        icon: Droplets,
      },
    ],
  },
  {
    name: "Obrigações e recursos",
    count: 2,
    icon: ShieldCheck,
    tone: "purple",
    modules: [
      {
        name: "Prestação de contas e obrigações",
        description:
          "Organização de informações, documentos e evidências relacionadas às obrigações da secretaria.",
        icon: ChartNoAxesCombined,
      },
      {
        name: "Projetos e recursos",
        description:
          "Documentação, acompanhamento e prestação de contas de projetos e instrumentos.",
        icon: Landmark,
      },
    ],
  },
  {
    name: "Ativos municipais",
    count: 1,
    icon: Truck,
    tone: "orange",
    modules: [
      {
        name: "Frota, Máquinas e Equipamentos",
        description:
          "Cadastro de veículos, máquinas, equipamentos, abastecimento e manutenção.",
        icon: Truck,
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

export function ObrasServicosModules({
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
  const totalAccesses =
    obrasGroups.reduce((total, group) => total + group.count, 0) + 1;

  return (
    <div className="dashboard-shell health-shell obras-servicos-shell">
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
            <p className="eyebrow">Áreas de gestão</p>
            <h1>Áreas de gestão da Secretaria de Obras e Serviços Públicos</h1>
            <p>
              Organize projetos, execução de obras e serviços públicos sob
              responsabilidade municipal.
            </p>
          </div>
          <span className="health-access-count">{totalAccesses} áreas</span>
        </div>

        <section
          className="health-groups"
          aria-label="Módulos da Secretaria de Obras e Serviços Públicos"
        >
          {obrasGroups.map((group) => (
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
                      {group.count}{" "}
                      {group.count === 1
                        ? "módulo"
                        : "módulos"}
                    </span>
                  </div>
                </div>
              </header>
              <div className="health-module-grid">
                {group.modules.map((module) => (
                  <article
                    className="health-module-card health-module-card--static obras-servicos-module-card"
                    key={module.name}
                  >
                    <span className="health-module-icon">
                      <module.icon size={24} />
                    </span>
                    <strong>{module.name}</strong>
                    {module.badge && (
                      <span className="obras-servicos-module-badge">
                        {module.badge}
                      </span>
                    )}
                    <small>{module.description}</small>
                  </article>
                ))}
              </div>
            </article>
          ))}
        </section>

        <section
          className="health-groups obras-servicos-shortcut-wrap"
          aria-label="Atalho para a Central compartilhada"
        >
          <SharedCentralGroup>
            <button
              className="health-module-card obras-servicos-module-card culture-module-card--shortcut"
              type="button"
              onClick={onMinutesShortcut}
              aria-label="Abrir Gestão de Saldos, Pedidos e Entregas, módulo compartilhado"
            >
              <span className="health-module-icon">
                <ChartNoAxesCombined size={24} />
              </span>
              <strong>Gestão de Saldos, Pedidos e Entregas</strong>
              <span className="obras-servicos-module-badge">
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
          <span>Secretaria de Obras e Serviços Públicos</span>
          <button type="button" onClick={onLogout}>
            Sair da conta
          </button>
        </footer>
      </main>
    </div>
  );
}
