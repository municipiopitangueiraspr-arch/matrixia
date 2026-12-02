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
  condition: string;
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
          "Diretrizes, revisão e articulação das normas de desenvolvimento urbano, conforme a legislação consolidada.",
        icon: BookOpen,
        condition: "Revisão e vigência a confirmar",
      },
      {
        name: "Participação e Conselho da Cidade",
        description:
          "Consultas, audiências e encaminhamentos somente com composição, atos e funcionamento oficial confirmados.",
        icon: UsersRound,
        condition: "Composição e funcionamento a confirmar",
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
          "Referência a leis, mapas e parâmetros oficiais, considerando as atualizações municipais publicadas em 2026.",
        icon: Map,
        condition: "LC 019/2023 · LC 027/2026",
      },
      {
        name: "Parcelamento, desmembramento e remembramento",
        description:
          "Acompanhamento urbanístico futuro conforme a lei municipal vigente, seus anexos e a competência responsável.",
        icon: MapPin,
        condition: "LC 028/2026 · texto consolidado",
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
          "Análise de projeto e atos urbanísticos e edilícios, após confirmar regras atuais, responsáveis e canais.",
        icon: Building2,
        condition: "Competência e redação vigentes",
      },
      {
        name: "Regularização edilícia, vistoria e habite-se",
        description:
          "Referência futura para atos relativos a edificações; não substitui a execução ou fiscalização de obras.",
        icon: ClipboardCheck,
        condition: "Fluxo municipal a validar",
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
          "Consulta futura a mapas e estudos urbanísticos com fonte e atualização oficiais; sem duplicar lotes e endereços.",
        icon: FileText,
        condition: "Fontes e camadas oficiais a confirmar",
      },
      {
        name: "Habitação de interesse social e REURB",
        description:
          "Atuação condicionada à legislação, competência, elegibilidade da área e confirmação de programa e operação locais.",
        icon: Landmark,
        condition: "Área, elegibilidade e programa",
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
            <p className="eyebrow">Catálogo inicial · disponibilidade futura</p>
            <h1>
              Módulos e serviços da Secretaria de Planejamento e Urbanismo
            </h1>
            <p>
              Planejamento territorial, ordenamento urbano, atos edilícios e
              informação da cidade.
            </p>
          </div>
          <span className="health-access-count">{totalAccesses} acessos</span>
        </div>

        <p className="planning-urbanism-context-note">
          <MapPin size={16} />
          <span>
            Catálogo inicial, sem dados históricos ou importação. Os cards não
            comprovam serviços ou estruturas ativos. A LC 027/2026 revoga a LC
            021/2023; a LC 028/2026 revoga a LC 020/2023; a Lei 491/2012 consta
            ativa na Câmara e precisa ser conciliada com normas posteriores. O
            Projeto de Lei Complementar 0006/2026 sobre Código de Obras consta
            como “aprovado com adendo”, mas isso não comprova lei publicada; a
            redação vigente deve ser confirmada antes de automatizar atos. O
            Plano Diretor prevê CMC e SIG, mas não comprova operação; a
            denominação CMC/CONCIDADE também precisa ser confirmada. Mapas e
            estudos não duplicam lotes ou endereços do Território Integrado;
            diretrizes viárias não ativam a operação de trânsito e atos
            edilícios não duplicam execução de Obras. Habitação e REURB
            dependem de confirmação local de competência, área, elegibilidade,
            programa e operação.
          </span>
        </p>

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
                    <span>{group.modules.length} módulos previstos</span>
                  </div>
                </div>
              </header>
              <div className="health-module-grid">
                {group.modules.map((module) => (
                  <button
                    className="health-module-card planning-urbanism-module-card"
                    type="button"
                    key={module.name}
                    onClick={() => onModuleNotice(module.name)}
                    aria-label={`Não ativado. Catálogo inicial, disponibilidade futura. ${module.name}`}
                  >
                    <span className="health-module-icon">
                      <module.icon size={24} />
                    </span>
                    <strong>{module.name}</strong>
                    <span className="planning-urbanism-card-labels">
                      <span className="planning-urbanism-module-status">
                        Não ativado
                      </span>
                      <span className="planning-urbanism-module-condition">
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
