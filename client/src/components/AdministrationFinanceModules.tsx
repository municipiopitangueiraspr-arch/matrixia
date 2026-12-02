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
  type LucideIcon,
} from "lucide-react";

type FinanceModule = {
  name: string;
  description: string;
  icon: LucideIcon;
  condition: string;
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
          "Organização futura dos instrumentos e da compatibilidade entre metas, diretrizes e orçamento anual.",
        icon: BookOpen,
        condition: "Calendário municipal a validar",
      },
      {
        name: "Execução, programação financeira e tesouraria",
        description:
          "Acompanhamento futuro da programação financeira, do cronograma de desembolso e das fases da despesa.",
        icon: Wallet,
        condition: "LDO 2027 · execução local a confirmar",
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
        condition: "PCASP e MCASP · edição por exercício",
      },
      {
        name: "Relatórios fiscais e prestação de contas",
        description:
          "Referência futura para RREO, RGF, DCA, MSC e obrigações perante os órgãos competentes.",
        icon: ClipboardCheck,
        condition: "Prazos e leiautes variáveis",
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
          "Possível gestão de vínculos e movimentações funcionais, com regras municipais e fonte oficial a validar.",
        icon: UsersRound,
        condition: "Estrutura e fonte interna a confirmar",
      },
      {
        name: "Folha, remuneração e encargos",
        description:
          "Possível organização de folha e eventos remuneratórios, com acesso restrito a dados funcionais e pessoais.",
        icon: FileText,
        condition: "Fluxos e permissões a validar",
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
          "Referência futura para documentos fiscais e informação pública, sem substituir os portais oficiais.",
        icon: FileText,
        condition: "Art. 16 da LDO 2027 · canal a verificar",
      },
      {
        name: "Patrimônio e inventário de bens",
        description:
          "Possível controle de bens permanentes, responsáveis e inventários, vinculado aos registros contábeis.",
        icon: Building2,
        condition: "Sistema e procedimento locais a confirmar",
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
  onModuleNotice,
  onLogout,
}: {
  user: User;
  onBack: () => void;
  onMinutes: () => void;
  onModuleNotice: (moduleName: string) => void;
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
            <p className="eyebrow">Catálogo inicial · disponibilidade futura</p>
            <h1>
              Módulos e serviços da Secretaria de Administração e Finanças
            </h1>
            <p>
              Planejamento orçamentário, gestão financeira, pessoas,
              transparência e patrimônio.
            </p>
          </div>
          <span className="health-access-count">{totalModules + 1} acessos</span>
        </div>

        <p className="admin-finance-context-note">
          <MapPin size={16} />
          <span>
            A LDO de Pitangueiras para 2027 prevê transparência fiscal e
            programação financeira; isso é obrigação normativa, não prova de
            execução ou de sistema implantado. Os oito cards próprios são
            futuros. O único acesso operacional já existente nesta área da
            MatrixIA é a Central compartilhada; links públicos municipais não
            comprovam fluxos internos.
          </span>
        </p>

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
                    <span>{group.modules.length} módulos previstos</span>
                  </div>
                </div>
              </header>
              <div className="health-module-grid">
                {group.modules.map((module) => (
                  <button
                    className="health-module-card admin-finance-module-card"
                    type="button"
                    key={module.name}
                    onClick={() => onModuleNotice(module.name)}
                    aria-label={`Não ativado. Catálogo inicial, disponibilidade futura. ${module.name}`}
                  >
                    <span className="health-module-icon">
                      <module.icon size={24} />
                    </span>
                    <strong>{module.name}</strong>
                    <span className="admin-finance-card-labels">
                      <span className="admin-finance-module-status">
                        Não ativado
                      </span>
                      <span className="admin-finance-module-condition">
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
