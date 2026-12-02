import type { ReactNode } from "react";
import { BriefcaseBusiness } from "lucide-react";

type SharedCentralGroupProps = {
  children: ReactNode;
};

export function SharedCentralGroup({ children }: SharedCentralGroupProps) {
  return (
    <article className="health-group health-group--blue shared-central-group">
      <header className="health-group-header">
        <div className="health-group-title">
          <span className="health-group-icon">
            <BriefcaseBusiness size={21} />
          </span>
          <div>
            <h2>Gestão e Integração</h2>
            <span>1 módulo disponível</span>
          </div>
        </div>
      </header>
      <div className="health-module-grid">{children}</div>
    </article>
  );
}
