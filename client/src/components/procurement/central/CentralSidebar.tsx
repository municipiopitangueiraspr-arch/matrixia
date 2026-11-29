import { Activity, AlertTriangle, BarChart3, BookOpen, ClipboardList, FilePlus2, Heart, LayoutDashboard, PackageCheck, RefreshCw, ShoppingCart, SlidersHorizontal, Truck, WalletCards, type LucideIcon } from "lucide-react";
import type { ProcurementOperationsScreen } from "../CentralFluxosComprasModule";

export type { ProcurementOperationsScreen };

export const procurementNav: Array<{ id: ProcurementOperationsScreen; label: string; description: string; icon: LucideIcon }> = [
  { id: "inicio", label: "Visão geral", description: "Resumo do domínio", icon: LayoutDashboard },
  { id: "consulta", label: "Consulta de Atas", description: "Cards, favoritas e detalhe", icon: ClipboardList },
  { id: "cadastro", label: "Cadastrar Ata", description: "Ata, itens e importação", icon: FilePlus2 },
  { id: "saude", label: "Saúde das Atas", description: "Riscos e indicadores", icon: Activity },
  { id: "saldos", label: "Saldos e consumo", description: "Execução contratual", icon: WalletCards },
  { id: "carrinho", label: "Meu Carrinho", description: "Itens e finalização", icon: ShoppingCart },
  { id: "solicitacoes", label: "Solicitações", description: "Pedidos e correções", icon: FilePlus2 },
  { id: "aprovacoes", label: "Aprovações", description: "Decisões pendentes", icon: ClipboardList },
  { id: "recebimentos", label: "Recebimentos", description: "Entregas e conferência", icon: Truck },
  { id: "pendencias", label: "Pendências", description: "Divergências e resoluções", icon: AlertTriangle },
  { id: "pedidos", label: "Todos os pedidos", description: "Visão completa do fluxo", icon: PackageCheck },
  { id: "relatorios", label: "Relatórios", description: "Índices e exportação", icon: BarChart3 },
  { id: "aditivos", label: "Aditivos", description: "Alterações contratuais", icon: SlidersHorizontal },
  { id: "faq", label: "FAQ e manual", description: "Orientação operacional", icon: BookOpen },
];

type Props = { screen: ProcurementOperationsScreen; onNavigate: (screen: ProcurementOperationsScreen) => void; onBack: () => void; onRefresh: () => void; busy: boolean };

export function CentralSidebar({ screen, onNavigate, onBack, onRefresh, busy }: Props) {
  return <aside className="proc-sidebar" aria-label="Fluxos do módulo">
    <button className="proc-sidebar-back" type="button" onClick={onBack}>Voltar aos módulos</button>
    <div className="proc-sidebar-label">Fluxos do módulo</div>
    {procurementNav.map(({ id, label, description, icon: Icon }) => <button key={id} title={label} aria-label={label} className={screen === id ? "active" : ""} type="button" onClick={() => onNavigate(id)}><Icon size={17} /><span><strong>{label}</strong><small>{description}</small></span></button>)}
    <div className="proc-sidebar-footer"><span><Heart size={14} /> Fonte única: Supabase</span><button type="button" onClick={onRefresh} disabled={busy} title="Atualizar dados"><RefreshCw size={13} className={busy ? "proc-spin" : ""} /> Atualizar dados</button></div>
  </aside>;
}
