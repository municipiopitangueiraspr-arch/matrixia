import type { User } from "@supabase/supabase-js";
import { SharedCentralGroup } from "@/components/SharedCentralGroup";
import {
  ArrowRight,
  BookOpen,
  Building2,
  Calculator,
  ChartNoAxesCombined,
  ChevronDown,
  ClipboardCheck,
  FileText,
  Landmark,
  MapPin,
  UsersRound,
  Wallet,
  Warehouse,
  type LucideIcon,
} from "lucide-react";

type FinanceModule = {
  name: string;
  description: string;
  icon: LucideIcon;
  action?: "receiving";
};

type FinanceGroup = {
  name: string;
  icon: LucideIcon;
  tone: "blue" | "green" | "purple" | "orange";
  modules: FinanceModule[];
};

const administrationFinanceGroups: FinanceGroup[] = [
  {
    name: "Planejamento e orçamento",
    icon: BookOpen,
    tone: "blue",
    modules: [
      {
        name: "PPA, LDO e LOA",
        description:
          "Metas do PPA, diretrizes da LDO e organização do orçamento anual da LOA.",
        icon: BookOpen,
      },
      {
        name: "Execução, programação financeira e tesouraria",
        description:
          "Programação financeira, cronograma de desembolso e acompanhamento das fases da despesa.",
        icon: Wallet,
      },
    ],
  },
  {
    name: "Contabilidade e prestação de contas",
    icon: Calculator,
    tone: "green",
    modules: [
      {
        name: "Contabilidade pública e demonstrações",
        description:
          "Registros e demonstrações contábeis conforme as normas e referências aplicáveis ao exercício.",
        icon: Calculator,
      },
      {
        name: "Relatórios fiscais e prestação de contas",
        description:
          "Organização de RREO, RGF, DCA, MSC e prestações de contas conforme as obrigações aplicáveis.",
        icon: ClipboardCheck,
      },
    ],
  },
  {
    name: "Gestão de pessoas",
    icon: UsersRound,
    tone: "purple",
    modules: [
      {
        name: "Gestão da vida funcional",
        description:
          "Gestão de vínculos, movimentações e histórico da vida funcional.",
        icon: UsersRound,
      },
      {
        name: "Folha, remuneração e encargos",
        description:
          "Organização de folha, remuneração e encargos com acesso restrito a dados funcionais e pessoais.",
        icon: FileText,
      },
    ],
  },
  {
    name: "Compras, recebimento e almoxarifado",
    icon: Warehouse,
    tone: "blue",
    modules: [
      {
        name: "Recebimento e Almoxarifado",
        description:
          "Mesa de trabalho para acompanhar pedidos aprovados, cobrar entregas e registrar recebimentos parciais ou integrais.",
        icon: Warehouse,
        action: "receiving",
      },
    ],
  },
  {
    name: "Transparência e patrimônio",
    icon: Landmark,
    tone: "orange",
    modules: [
      {
        name: "Transparência fiscal e acesso à informação",
        description:
          "Organização e consulta de documentos fiscais e informações públicas.",
        icon: FileText,
      },
      {
        name: "Patrimônio e inventário de bens",
        description:
          "Cadastro de bens permanentes, responsáveis e inventários patrimoniais.",
        icon: Building2,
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

export function AdministrationFinanceModules({
  user,
  onBack,
  onMinutes,
  onReceiving,
  onLogout,
}: {
  user: User;
  onBack: () => void;
  onMinutes: () => void;
  onReceiving: () => void;
  onLogout: () => void;
}) {
  const displayName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email?.split("@")[0] ||
    "Usuário";
  const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture;
  const totalModules = administrationFinanceGroups.reduce(
    (total, group) => total + group.modules.length,
    0,
  );

  return (
    <div className="dashboard-shell health-shell admin-finance-shell">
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
              Áreas de gestão da Secretaria de Administração e Finanças
            </h1>
            <p>
              Planejamento orçamentário, gestão financeira, pessoas,
              transparência e patrimônio.
            </p>
          </div>
          <span className="health-access-count">{totalModules + 1} áreas</span>
        </div>

        <section
          className="health-groups"
          aria-label="Módulos da Secretaria de Administração e Finanças"
        >
          {administrationFinanceGroups.map((group) => (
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
                  module.action === "receiving" ? (
                    <button
                      className="health-module-card admin-finance-module-card"
                      type="button"
                      key={module.name}
                      onClick={onReceiving}
                      aria-label="Abrir Recebimento e Almoxarifado"
                    >
                      <span className="health-module-icon">
                        <module.icon size={24} />
                      </span>
                      <strong>{module.name}</strong>
                      <small>{module.description}</small>
                      <span className="health-module-action">
                        Abrir mesa de trabalho <ArrowRight size={14} />
                      </span>
                    </button>
                  ) : (
                    <article
                      className="health-module-card health-module-card--static admin-finance-module-card"
                      key={module.name}
                    >
                      <span className="health-module-icon">
                        <module.icon size={24} />
                      </span>
                      <strong>{module.name}</strong>
                      <small>{module.description}</small>
                    </article>
                  )
                ))}
              </div>
            </article>
          ))}
        </section>

        <section
          className="health-groups admin-finance-shortcut-wrap"
          aria-label="Atalho para a Central compartilhada"
        >
          <SharedCentralGroup>
            <button
              className="health-module-card admin-finance-module-card culture-module-card--shortcut"
              type="button"
              onClick={onMinutes}
              aria-label="Abrir o módulo compartilhado Gestão de Saldos, Pedidos e Entregas"
            >
              <span className="health-module-icon">
                <ChartNoAxesCombined size={24} />
              </span>
              <strong>Gestão de Saldos, Pedidos e Entregas</strong>
              <span className="admin-finance-module-condition">
                Atalho compartilhado · módulo existente
              </span>
              <small>
                Central compartilhada existente na MatrixIA, com atas, saldos,
                pedidos, aprovações, recebimentos, entregas, relatórios e
                auditoria.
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
          <span>Secretaria de Administração e Finanças</span>
          <button type="button" onClick={onLogout}>
            Sair da conta
          </button>
        </footer>
      </main>
    </div>
  );
}
