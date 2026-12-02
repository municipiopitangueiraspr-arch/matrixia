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
  condition: string;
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
        name: "Guarda Municipal e segurança cidadã",
        description:
          "Prevenção e proteção de bens, serviços e instalações municipais somente se houver Guarda instituída e atribuições formalizadas.",
        icon: ShieldCheck,
        condition: "Se houver Guarda instituída",
      },
    ],
  },
  {
    name: "Proteção e Defesa Civil",
    icon: LifeBuoy,
    tone: "green",
    modules: [
      {
        name: "Gestão de riscos e redução de desastres",
        description:
          "Prevenção, preparação e gestão de riscos conforme a estrutura municipal de Defesa Civil formalmente definida.",
        icon: AlertTriangle,
        condition: "Conforme estrutura local",
      },
      {
        name: "Contingência e resposta a eventos adversos",
        description:
          "Planos de contingência, alertas oficiais e coordenação de resposta, sem substituir os serviços setoriais.",
        icon: LifeBuoy,
        condition: "Coordenação intersetorial",
      },
    ],
  },
  {
    name: "Trânsito e segurança viária",
    icon: Navigation,
    tone: "orange",
    modules: [
      {
        name: "Gestão municipal de trânsito e SNT",
        description:
          "Competências operacionais somente após confirmar integração ao SNT, circunscrição, autoridade e estrutura locais.",
        icon: Navigation,
        condition: "Após integração ao SNT",
      },
      {
        name: "Engenharia e sinalização viária",
        description:
          "Estudos e sinalização de trânsito conforme a circunscrição e em coordenação com Obras e Serviços Públicos.",
        icon: Construction,
        condition: "Por circunscrição",
      },
      {
        name: "Fiscalização, processos e JARI",
        description:
          "Processos administrativos de trânsito somente com autoridade competente e JARI formalmente instituída.",
        icon: ClipboardCheck,
        condition: "Autoridade e JARI formalizadas",
      },
      {
        name: "Educação e segurança viária",
        description:
          "Ações educativas planejadas com a Secretaria de Educação e conforme o calendário e as responsabilidades locais.",
        icon: BookOpen,
        condition: "Em articulação com Educação",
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
          "Organização futura de fluxos de cooperação previstos no SUSP, conforme aplicabilidade local, sem transferir atribuições estaduais ou federais.",
        icon: BriefcaseBusiness,
        condition: "Conforme instrumentos",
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
            <p className="eyebrow">Catálogo inicial · disponibilidade futura</p>
            <h1>
              Módulos e serviços da Secretaria de Segurança Pública e Trânsito
            </h1>
            <p>Prevenção, proteção civil e segurança viária no âmbito municipal.</p>
          </div>
          <span className="health-access-count">{totalAccesses} acessos</span>
        </div>

        <p className="security-transit-context-note">
          <ShieldCheck size={16} />
          <span>
            Catálogo inicial · disponibilidade futura. Os oito módulos próprios
            não estão ativados e não indicam serviços, estruturas, convênios ou
            integrações existentes. A página municipal identifica a Secretaria,
            mas não comprova Guarda Municipal, COMPDEC/COMDEC, JARI, autoridade de
            trânsito ou integração ao SNT. Trânsito permanece não operacional até
            confirmar integração, circunscrição, autoridade, estrutura e
            instrumentos. A lista SENATRAN/PR consultada em 29/04/2026 não
            relacionava Pitangueiras, sem excluir atos posteriores. A atuação
            municipal não substitui competências policiais; Defesa Civil não
            substitui Saúde, Educação, Obras ou Planejamento e Urbanismo.
          </span>
        </p>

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
                      {group.modules.length} {group.modules.length === 1 ? "módulo previsto" : "módulos previstos"}
                    </span>
                  </div>
                </div>
              </header>
              <div className="health-module-grid">
                {group.modules.map((module) => (
                  <button
                    className="health-module-card security-transit-module-card"
                    type="button"
                    key={module.name}
                    onClick={() => onModuleNotice(module.name)}
                    aria-label={`Não ativado. Catálogo inicial, disponibilidade futura. ${module.name}`}
                  >
                    <span className="health-module-icon">
                      <module.icon size={24} />
                    </span>
                    <strong>{module.name}</strong>
                    <span className="security-transit-card-labels">
                      <span className="security-transit-module-status">
                        Não ativado
                      </span>
                      <span className="security-transit-module-condition">
                        {module.condition}
                      </span>
                    </span>
                    <small>{module.description}</small>
                    <span className="health-module-action">
                      Catálogo inicial · disponibilidade futura
                      <ArrowRight size={14} />
                    </span>
                  </button>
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
