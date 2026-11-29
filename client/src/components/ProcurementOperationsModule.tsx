import type { User } from "@supabase/supabase-js";
import { CentralFluxosComprasModule, type ProcurementOperationsScreen } from "./procurement/CentralFluxosComprasModule";

export type { ProcurementOperationsScreen };

type Props = { user: User; onBack: () => void; onLogout: () => void; initialScreen?: ProcurementOperationsScreen };

/** Adaptador temporário: integra consumidores antigos ao shell do item 12. */
export function ProcurementOperationsModule(props: Props) {
  return <CentralFluxosComprasModule {...props} />;
}
