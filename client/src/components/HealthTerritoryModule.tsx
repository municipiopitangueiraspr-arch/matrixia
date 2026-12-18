import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { LucideIcon } from "lucide-react";
import { BookOpen, Building2, Map, MapPin, Menu, Navigation, UserRound, UsersRound } from "lucide-react";
import { CentralHeader } from "@/components/procurement/central/CentralHeader";

type TerritoryTab = "work" | "map" | "units" | "teams" | "professionals" | "areas" | "catalogs";
type TerritoryNavigationItem = { id: TerritoryTab; label: string; icon: LucideIcon };

const territoryNavigation: TerritoryNavigationItem[] = [
  { id: "work", label: "Mesa de Trabalho", icon: Navigation },
  { id: "map", label: "Mapa territorial", icon: Map },
  { id: "units", label: "Unidades", icon: Building2 },
  { id: "teams", label: "Equipes", icon: UsersRound },
  { id: "professionals", label: "Profissionais", icon: UserRound },
  { id: "areas", label: "Áreas de atuação", icon: MapPin },
  { id: "catalogs", label: "Catálogos", icon: BookOpen },
];

const territoryDescriptions: Record<TerritoryTab, string> = {
  work: "Acompanhe as atividades e pendências do território em uma mesa de trabalho. Esta área será disponibilizada em uma etapa futura.",
  map: "Visualização territorial da Secretaria de Saúde.",
  units: "Unidades vinculadas à rede municipal de Saúde.",
  teams: "Equipes responsáveis pela organização do cuidado no território.",
  professionals: "Profissionais vinculados às unidades e equipes de Saúde.",
  areas: "Áreas de atuação e organização territorial da Saúde.",
  catalogs: "Catálogos de apoio à gestão territorial da Saúde.",
};

export function TerritoryModule({ user, onBack, onLogout }: { user: User; onBack: () => void; onLogout: () => void }) {
  const [tab, setTab] = useState<TerritoryTab>("map");
  const [menuExpanded, setMenuExpanded] = useState(false);
  const activeLabel = territoryNavigation.find((item) => item.id === tab)?.label ?? "Mapa territorial";

  return (
    <div className="dashboard-shell territory-shell">
      <CentralHeader
        user={user}
        onBack={onBack}
        onLogout={onLogout}
        contextArea="Saúde e Vigilância Sanitária"
        contextTitle="Território, Unidades e Equipes"
      />
      <div className={`territory-workspace${menuExpanded ? " is-menu-expanded" : " is-menu-collapsed"}`}>
        <aside className={`territory-sidebar${menuExpanded ? " is-expanded" : ""}`} aria-label="Navegação do módulo territorial">
          <div className="territory-sidebar-head">
            <button
              className="territory-sidebar-toggle"
              type="button"
              aria-label={menuExpanded ? "Recolher menu lateral" : "Expandir menu lateral"}
              aria-expanded={menuExpanded}
              aria-controls="health-territory-navigation"
              onClick={() => setMenuExpanded((expanded) => !expanded)}
            >
              <Menu size={18} aria-hidden="true" />
              <span>{menuExpanded ? "Recolher menu" : "Abrir menu"}</span>
            </button>
            {menuExpanded && <span className="territory-sidebar-label">Navegação</span>}
          </div>
          <nav id="health-territory-navigation" aria-label="Seções de Território, Unidades e Equipes">
            {territoryNavigation.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                title={label}
                aria-label={label}
                aria-current={tab === id ? "page" : undefined}
                className={tab === id ? "active" : ""}
                onClick={() => setTab(id)}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
                {id === "work" && <small>Em preparação</small>}
              </button>
            ))}
          </nav>
        </aside>

        <main className="territory-main">
          <div className="territory-page-heading">
            <div>
              <span className="territory-page-kicker">Saúde e Vigilância Sanitária</span>
              <h1>{activeLabel}</h1>
              <p>{territoryDescriptions[tab]}</p>
            </div>
          </div>

          {tab === "work" ? (
            <section className="territory-work-placeholder" aria-labelledby="territory-work-title">
              <span className="territory-work-placeholder-icon"><Navigation size={25} aria-hidden="true" /></span>
              <div>
                <span className="territory-work-status">Em preparação</span>
                <h2 id="territory-work-title">Mesa de Trabalho</h2>
                <p>A navegação já está disponível. As jornadas e atividades serão incluídas quando esta área for implementada.</p>
              </div>
            </section>
          ) : tab === "map" ? (
            <div className="territory-map-layout">
              <section className="territory-map-card" aria-label="Mapa territorial da Saúde">
                <div className="territory-map-card-head">
                  <div><span>Mapa territorial</span><strong>Território da Saúde</strong></div>
                </div>
                <div className="territory-map-empty" role="status">
                  <Map size={26} aria-hidden="true" />
                  <strong>Nenhum registro territorial cadastrado</strong>
                  <span>Nenhum registro para exibir nesta visualização.</span>
                </div>
              </section>
            </div>
          ) : (
            <section className="territory-list-panel" aria-labelledby="territory-list-title">
              <div className="territory-list-toolbar">
                <div><h2 id="territory-list-title">{activeLabel}</h2><p>Território da Saúde</p></div>
              </div>
              <div className="territory-table-wrap">
                <p className="territory-empty">Nenhum registro para exibir.</p>
              </div>
            </section>
          )}

          <footer className="territory-footer">
            <span>Pitangueiras, Paraná</span>
            <span>Saúde e Vigilância Sanitária</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
