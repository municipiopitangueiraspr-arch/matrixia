import { ArrowRight, CheckCircle2, Clock3, RotateCcw } from "lucide-react";
import {
  createGovernanceJourney,
  governanceJourneyCatalog,
  type GovernanceJourneyContext,
  type GovernanceJourneyCounts,
  type GovernanceJourneyType,
  type GovernanceTab,
} from "@/lib/governanceJourneys";

const conductedJourneyTypes: GovernanceJourneyType[] = ["review-invites", "invite-user", "review-access", "manage-assignment", "manage-user-state", "manage-task-grants", "consult-effective-access"];

type Props = {
  counts: GovernanceJourneyCounts;
  activeJourney: GovernanceJourneyContext | null;
  loadState: "loading" | "ready" | "error" | "unavailable";
  loadError?: string;
  onStartJourney: (journey: GovernanceJourneyContext) => void;
  onNavigate: (tab: GovernanceTab) => void;
};

export function GovernanceWorkDesk({ counts, activeJourney, loadState, loadError, onStartJourney, onNavigate }: Props) {
  function startJourney(type: GovernanceJourneyType, targetTab: GovernanceTab) {
    const journey = createGovernanceJourney(type);
    const focusByJourney: Partial<Record<GovernanceJourneyType, string>> = {
      "invite-user": "form",
      "review-invites": "queue",
      "review-access": "diagnosis",
      "manage-assignment": "assignment",
      "manage-user-state": "user-state",
      "manage-task-grants": "grants",
      "consult-effective-access": "effective-access",
      "manage-org-units": "org-units",
      "manage-module-catalog": "module-catalog",
      "publish-notice": "notice",
      "investigate-audit": "audit",
    };
    const focus = focusByJourney[type];
    if (focus) journey.collectedData = { focus };
    onStartJourney(journey);
    if (!conductedJourneyTypes.includes(type)) onNavigate(targetTab);
  }

  const activeItem = activeJourney ? governanceJourneyCatalog.find((item) => item.type === activeJourney.type) : null;
  const indicatorsAvailable = loadState === "ready";
  const stateLabel = loadState === "loading" ? "Carregando indicadores…" : loadState === "error" ? "Indicadores indisponíveis" : loadState === "unavailable" ? "Fonte não disponível" : "Indicadores atualizados pela consulta autorizada";

  return (
    <section className="governance-workdesk" aria-labelledby="governance-workdesk-title">
      <div className="governance-workdesk-intro">
        <div>
          <span className="governance-section-kicker">Mesa de trabalho</span>
          <h1 id="governance-workdesk-title">O que precisa ser resolvido agora?</h1>
          <p>Escolha uma jornada. A Governança conduz a decisão e abre o painel apropriado para concluir a operação com validação e auditoria.</p>
        </div>
        <div className="governance-workdesk-status">
          <Clock3 size={17} />
          <span>{activeJourney ? "Jornada em andamento" : stateLabel}</span>
        </div>
      </div>

      {loadState === "error" && <div className="governance-notice governance-notice--error" role="alert">Não foi possível carregar as prioridades desta Mesa. {loadError || "Tente atualizar os dados antes de tomar uma decisão."}</div>}
      {loadState === "unavailable" && <div className="governance-impact-note governance-impact-note--warning" role="status">A fonte dos indicadores ainda não está disponível. As pendências não serão apresentadas como zero.</div>}
      {loadState === "loading" && <div className="governance-empty governance-empty--small" role="status">Carregando prioridades e fontes server-side…</div>}

      {activeJourney && activeItem && (
        <div className="governance-journey-resume" role="status">
          <span className="governance-journey-resume-icon"><activeItem.icon size={17} /></span>
          <div>
            <strong>{activeItem.title}</strong>
            <small>Contexto preservado nesta sessão · etapa inicial</small>
          </div>
          <button type="button" onClick={() => onNavigate(conductedJourneyTypes.includes(activeJourney.type) ? "mesa" : activeItem.targetTab)}>
            Retomar <ArrowRight size={15} />
          </button>
        </div>
      )}

      <div className="governance-workdesk-grid">
        {governanceJourneyCatalog.map((item) => {
          const Icon = item.icon;
          const count = item.count(counts);
          const isActive = activeJourney?.type === item.type;
          return (
            <article className={`governance-journey-card governance-journey-card--${item.tone}${isActive ? " is-active" : ""}`} key={item.type}>
              <div className="governance-journey-card-head">
                <span className="governance-journey-card-icon"><Icon size={19} /></span>
                {indicatorsAvailable && count > 0 && <strong>{count}</strong>}
              </div>
              <h2>{item.title}</h2>
              <p>{item.description}</p>
              <div className="governance-journey-card-foot">
                <small>{indicatorsAvailable ? item.countLabel(count) : stateLabel}</small>
                <button type="button" disabled={!indicatorsAvailable} onClick={() => startJourney(item.type, item.targetTab)}>
                  {item.actionLabel} <ArrowRight size={14} />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="governance-workdesk-note">
        <CheckCircle2 size={17} />
        <p>As jornadas usam os painéis atuais nesta primeira onda. O servidor continua responsável por autorização, validação, idempotência e auditoria.</p>
        {activeJourney && <button type="button" onClick={() => onStartJourney(createGovernanceJourney(activeJourney.type))}><RotateCcw size={14} /> Reiniciar jornada</button>}
      </div>
    </section>
  );
}
