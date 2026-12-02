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
          "Estudos, peças técnicas, cronogramas e custos, com consulta às referências SINAPI quando cabível.",
        icon: Landmark,
        badge: "Referência de custos",
      },
      {
        name: "Obras, Contratos e Acompanhamento",
        description:
          "Carteira de obras, localização, objeto e acompanhamento físico-financeiro, conforme cada contratação.",
        icon: BriefcaseBusiness,
        badge: "Por obra e contrato",
      },
      {
        name: "Fiscalização, Medições e Recebimentos",
        description:
          "Medições, evidências, ocorrências, documentos técnicos e recebimento conforme contrato e atribuição formal.",
        icon: ClipboardCheck,
        badge: "Por contrato",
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
          "Solicitações internas e ordens de serviço para espaços, vias e estruturas sob responsabilidade municipal.",
        icon: ClipboardList,
        badge: "Conforme atribuição",
      },
      {
        name: "Saneamento, Drenagem e Resíduos",
        description:
          "Apoio aos dados de serviços e infraestrutura; SINISA, SINIR e declarações estaduais conforme o papel local.",
        icon: Droplets,
        badge: "Por serviço e titularidade",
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
        name: "Registros e Obrigações do TCE-PR",
        description:
          "Organização de evidências para SIM-AM e Mural; regras, leiautes, prazos e responsáveis devem ser confirmados.",
        icon: ChartNoAxesCombined,
        badge: "SIM-AM / Mural",
      },
      {
        name: "Transferências e Obras Pactuadas",
        description:
          "Dossiês e prestação por instrumento em SIT, Transferegov ou Obrasgov/CIPI, quando aplicáveis.",
        icon: Landmark,
        badge: "Conforme instrumento",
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
          "Veículos, máquinas, abastecimento e manutenção somente quando vinculados à Secretaria e autorizados.",
        icon: Truck,
        badge: "Conforme vínculo local",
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
            <p className="eyebrow">Catálogo operacional</p>
            <h1>Módulos e serviços da Secretaria de Obras e Serviços Públicos</h1>
            <p>
              Organize projetos, execução de obras e serviços públicos sob
              responsabilidade municipal.
            </p>
          </div>
          <span className="health-access-count">{totalAccesses} acessos</span>
        </div>

        <p className="obras-servicos-context-note">
          <ShieldCheck size={16} />
          <span>
            Catálogo inicial, sem dados históricos ou importação. Os módulos
            próprios serão disponibilizados futuramente; não indicam obras,
            contratos, serviços, sistemas, repasses ou integrações ativos. SIM-AM
            e Mural seguem a competência, os responsáveis, os leiautes e os
            prazos vigentes do TCE-PR. SIT, Transferegov, Obrasgov/CIPI, SINISA e
            SINIR dependem do instrumento, serviço e papel municipal aplicáveis;
            SINAPI é referência de custos. Planejamento territorial e
            licenciamento permanecem em Planejamento e Urbanismo. Obras de
            Educação e Saúde exigem coordenação com as secretarias setoriais.
            Segurança/Trânsito, Transporte, Cultura e Turismo e Esporte e Lazer
            preservam seus escopos próprios. Pessoas físicas devem usar o
            cadastro compartilhado Pessoa.
          </span>
        </p>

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
                        ? "módulo previsto"
                        : "módulos previstos"}
                    </span>
                  </div>
                </div>
              </header>
              <div className="health-module-grid">
                {group.modules.map((module) => (
                  <button
                    className="health-module-card obras-servicos-module-card"
                    type="button"
                    key={module.name}
                    onClick={() => onModuleNotice(module.name)}
                    aria-label={`${module.badge ? `${module.badge}: ` : ""}Abrir ${module.name}`}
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
                    <span className="health-module-action">
                      Disponível futuramente
                      <ArrowRight size={14} />
                    </span>
                  </button>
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
