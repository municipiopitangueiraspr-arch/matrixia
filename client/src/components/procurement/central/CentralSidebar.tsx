import { Activity, AlertTriangle, BarChart3, BookOpen, ClipboardList, FilePlus2, Heart, LayoutDashboard, PackageCheck, RefreshCw, ShoppingCart, Sparkles, Truck, WalletCards, type LucideIcon } from "lucide-react";
import type { ProcurementOperationsScreen } from "../CentralFluxosComprasModule";

export type { ProcurementOperationsScreen };

export const procurementNav: Array<{ id: ProcurementOperationsScreen; label: string; icon: LucideIcon }> = [
  { id: "balcao", label: "Mesa de trabalho", icon: Sparkles },
  { id: "inicio", label: "Visão geral", icon: LayoutDashboard },
  { id: "consulta", label: "Consulta de Atas", icon: ClipboardList },
  { id: "cadastro", label: "Cadastrar Ata", icon: FilePlus2 },
  { id: "saude", label: "Saúde das Atas", icon: Activity },
  { id: "saldos", label: "Saldos e consumo", icon: WalletCards },
  { id: "carrinho", label: "Meu Carrinho", icon: ShoppingCart },
  { id: "solicitacoes", label: "Solicitações", icon: FilePlus2 },
  { id: "aprovacoes", label: "Aprovações", icon: ClipboardList },
  { id: "recebimentos", label: "Recebimentos", icon: Truck },
  { id: "pendencias", label: "Pendências", icon: AlertTriangle },
  { id: "pedidos", label: "Todos os pedidos", icon: PackageCheck },
  { id: "relatorios", label: "Relatórios", icon: BarChart3 },
  { id: "faq", label: "FAQ e manual", icon: BookOpen },
];

type Props = { screen: ProcurementOperationsScreen; onNavigate: (screen: ProcurementOperationsScreen) => void; onBack: () => void; onRefresh: () => void; busy: boolean };

export function CentralSidebar({ screen, onNavigate, onBack, onRefresh, busy }: Props) {
  return <aside className="proc-sidebar" aria-label="Fluxos do módulo">
    <button className="proc-sidebar-back" type="button" onClick={onBack}>Voltar aos módulos</button>
    {procurementNav.map(({ id, label, icon: Icon }) => <button key={id} title={label} aria-label={label} className={screen === id ? "active" : ""} type="button" onClick={() => onNavigate(id)}><Icon size={17} /><span><strong>{label}</strong></span></button>)}
    <div className="proc-sidebar-footer"><span><Heart size={14} /> Fonte única: Supabase</span><button type="button" onClick={onRefresh} disabled={busy} title="Atualizar dados"><RefreshCw size={13} className={busy ? "proc-spin" : ""} /> Atualizar dados</button></div>
  </aside>;
}
