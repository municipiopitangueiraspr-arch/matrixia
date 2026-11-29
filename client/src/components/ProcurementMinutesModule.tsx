import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  FileSearch,
  History,
  LayoutGrid,
  List,
  PackageCheck,
  PackageSearch,
  Paperclip,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Star,
  Store,
  Trash2,
  Truck,
  Undo2,
  Upload,
  UsersRound,
  X,
} from "lucide-react";
import {
  Ata,
  AtaHistorico,
  AtasWorkspaceData,
  formatDate,
  formatMoney,
  formatNumber,
  isExpiring,
  loadAtasWorkspace,
} from "@/lib/atas";
import { supabase } from "@/lib/supabase";
import { pedidoEstado } from "@/lib/procurementStates";
import { ProcurementMinuteDetailPage } from "./ProcurementMinuteDetailPage";
import "./ProcurementMinutesModule.css";

type Props = { onBack: () => void; onLogout: () => void };
type StatusFilter =
  | "TODAS"
  | "ATIVA"
  | "PROXIMA"
  | "SUSPENSA"
  | "ENCERRADA"
  | "VENCIDA"
  | "CANCELADA";
function statusLabel(value: string | null | undefined) {
  return (value || "SEM SITUAÇÃO").replaceAll("_", " ");
}
function statusClass(value: string | null | undefined) {
  return `minutes-status minutes-status--${(value || "sem").toLowerCase()}`;
}
function SectionTitle({
  icon: Icon,
  eyebrow,
  title,
  count,
}: {
  icon: typeof Search;
  eyebrow: string;
  title: string;
  count?: number;
}) {
  return (
    <div className="minutes-section-title">
      <div className="minutes-section-icon">
        <Icon size={17} />
      </div>
      <div>
        <span>{eyebrow}</span>
        <h3>{title}</h3>
      </div>
      {count !== undefined && <b>{count}</b>}
    </div>
  );
}
function EmptyState({ text }: { text: string }) {
  return (
    <div className="minutes-empty">
      <PackageSearch size={22} />
      <span>{text}</span>
    </div>
  );
}
function askText(label: string, initial = "") {
  const value = window.prompt(label, initial);
  return value === null ? null : value.trim();
}
function ataSnapshot(ata: Ata) {
  return {
    numero_ata: ata.numero_ata,
    objeto: ata.objeto,
    processo_administrativo: ata.processo_administrativo,
    numero_pregao: ata.numero_pregao,
    data_assinatura: ata.data_assinatura,
    data_inicio_vigencia: ata.data_inicio_vigencia,
    data_fim_vigencia: ata.data_fim_vigencia,
    valor_global: ata.valor_global,
  };
}
function itemSnapshot(item: AtasWorkspaceData["itens"][number]) {
  return {
    item_numero: item.item_numero,
    descricao: item.descricao,
    unidade_medida: item.unidade_medida,
    quantidade_contratada: item.quantidade_contratada,
    valor_unitario: item.valor_unitario,
    valor_total: item.valor_total,
  };
}

export function ProcurementMinutesModule({ onBack, onLogout }: Props) {
  const [data, setData] = useState<AtasWorkspaceData | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailMode, setDetailMode] = useState(false);
  const [detailTab, setDetailTab] = useState<
    | "itens"
    | "consumo"
    | "departamentos"
    | "pedidos"
    | "documentos"
    | "historico"
  >("itens");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("TODAS");
  const [fornecedorFilter, setFornecedorFilter] = useState("TODOS");
  const [orgaoFilter, setOrgaoFilter] = useState("TODOS");
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [favoriteView, setFavoriteView] = useState<"FAVORITAS" | "TODAS">(
    "FAVORITAS"
  );
  const [viewMode, setViewMode] = useState<"CARDS" | "LISTA">("CARDS");
  const [favoriteUserId, setFavoriteUserId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [itemsEditorPedidoId, setItemsEditorPedidoId] = useState<number | null>(
    null
  );
  const [itemsEditorRows, setItemsEditorRows] = useState<
    Array<{ itemAtaId: number; quantidade: number; lote: string }>
  >([]);
  const [returnEditorPedidoId, setReturnEditorPedidoId] = useState<
    number | null
  >(null);
  const [returnRows, setReturnRows] = useState<
    Array<{ itemPedidoId: number; quantidadeSugerida: number }>
  >([]);
  const [returnJustification, setReturnJustification] = useState("");
  const [deliveryEditorPedidoId, setDeliveryEditorPedidoId] = useState<
    number | null
  >(null);
  const [deliveryRows, setDeliveryRows] = useState<
    Array<{ itemPedidoId: number; quantidade: number }>
  >([]);
  const [deliveryType, setDeliveryType] = useState<"PARCIAL" | "FINAL">(
    "PARCIAL"
  );
  const [deliveryDate, setDeliveryDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [deliveryDocument, setDeliveryDocument] = useState("");
  const [deliveryObservation, setDeliveryObservation] = useState("");
  const [newOrderEditorOpen, setNewOrderEditorOpen] = useState(false);
  const [newOrderNumber, setNewOrderNumber] = useState("");
  const [newOrderOrgaoId, setNewOrderOrgaoId] = useState("");
  const [newOrderUnitId, setNewOrderUnitId] = useState("");
  const [newOrderRows, setNewOrderRows] = useState<
    Array<{ itemAtaId: number; quantidade: number; lote: string }>
  >([]);
  const load = async (keepSelection = true) => {
    setLoading(true);
    setError("");
    try {
      const next = await loadAtasWorkspace();
      const { data: auth } = await supabase.auth.getUser();
      let nextFavoriteIds: number[] = [];
      if (auth.user?.id) {
        const profile = await supabase
          .from("usuarios")
          .select("id")
          .eq("uuid", auth.user.id)
          .maybeSingle();
        if (profile.error) throw profile.error;
        const profileUserId = profile.data?.id || null;
        setFavoriteUserId(profileUserId);
        const favorites =
          profileUserId === null
            ? null
            : await supabase
                .from("atas_favoritas")
                .select("ata_id")
                .eq("usuario_id", profileUserId)
                .limit(500);
        if (favorites?.error) throw favorites.error;
        nextFavoriteIds = (favorites?.data || [])
          .map(item => Number(item.ata_id))
          .filter(Number.isFinite);
      }
      setFavoriteIds(nextFavoriteIds);
      setData(next);
      if (
        !keepSelection ||
        (selectedId && !next.atas.some(ata => ata.id === selectedId))
      )
        setSelectedId(next.atas[0]?.id ?? null);
      else if (!selectedId) setSelectedId(next.atas[0]?.id ?? null);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Não foi possível carregar os dados autorizados."
      );
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load(false);
  }, []);
  const fornecedores = data?.fornecedores || [],
    orgaos = data?.orgaos || [],
    atas = data?.atas || [];
  const supplierName = (id: number | null) =>
    fornecedores.find(item => item.id === id)?.nome_fantasia ||
    fornecedores.find(item => item.id === id)?.razao_social ||
    "Fornecedor não informado";
  const orgaoName = (id: number | null) =>
    orgaos.find(item => item.id === id)?.nome || "Órgão não informado";
  const filtered = useMemo(
    () =>
      atas.filter(ata => {
        const needle = search.trim().toLocaleLowerCase("pt-BR");
        const matches =
          !needle ||
          [
            ata.numero_ata,
            ata.processo_administrativo,
            ata.numero_pregao,
            ata.objeto,
            supplierName(ata.fornecedor_id),
          ]
            .join(" ")
            .toLocaleLowerCase("pt-BR")
            .includes(needle);
        const matchesStatus = status === "TODAS" || ata.situacao === status;
        const matchesFornecedor =
          fornecedorFilter === "TODOS" ||
          String(ata.fornecedor_id || "") === fornecedorFilter;
        const matchesOrgao =
          orgaoFilter === "TODOS" ||
          String(ata.orgao_responsavel_id || "") === orgaoFilter;
        const hasFavorites = favoriteIds.length > 0;
        const matchesFavoriteView =
          !hasFavorites ||
          favoriteView === "TODAS" ||
          favoriteIds.includes(ata.id);
        return (
          matches &&
          matchesStatus &&
          matchesFornecedor &&
          matchesOrgao &&
          matchesFavoriteView
        );
      }),
    [atas, search, status, fornecedores, favoriteIds, favoriteView]
  );
  const selected =
    filtered.find(ata => ata.id === selectedId) || filtered[0] || null;
  const openDetail = (ataId: number) => {
    setSelectedId(ataId);
    setDetailTab("itens");
    setDetailMode(true);
  };
  const selectedItems =
    data?.itens.filter(item => item.ata_id === selected?.id) || [];
  const selectedPedidos =
    data?.pedidos.filter(item => item.ata_id === selected?.id) || [];
  const selectedOrgaos =
    data?.atasOrgaos.filter(
      item => item.ata_id === selected?.id && item.ativo
    ) || [];
  const selectedHistory =
    data?.historico.filter(item => item.ata_id === selected?.id).slice(0, 12) ||
    [];
  const counts = {
    total: atas.length,
    ativas: atas.filter(ata => ata.situacao === "ATIVA").length,
    proximas: atas.filter(ata => ata.situacao === "PROXIMA").length,
    expirando: atas.filter(isExpiring).length,
  };
  const deliveredQuantity = (itemPedidoId: number) =>
    data?.entregasItens
      .filter(item => item.item_pedido_id === itemPedidoId)
      .reduce((total, item) => total + Number(item.quantidade || 0), 0) || 0;
  const deliverySummary = (pedidoId: number) => {
    const items =
      data?.itensPedidos.filter(item => item.pedido_id === pedidoId) || [];
    const requested = items.reduce(
      (total, item) => total + Number(item.quantidade_solicitada || 0),
      0
    );
    const delivered = items.reduce(
      (total, item) => total + deliveredQuantity(item.id),
      0
    );
    return {
      items,
      requested,
      delivered,
      remaining: Math.max(requested - delivered, 0),
      complete:
        items.length > 0 &&
        items.every(
          item =>
            deliveredQuantity(item.id) >=
            Number(item.quantidade_solicitada || 0)
        ),
    };
  };
  const operation = async (
    label: string,
    action: () => Promise<unknown>
  ): Promise<boolean> => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(label);
      await load();
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "A operação foi recusada pelo Supabase."
      );
      return false;
    } finally {
      setBusy(false);
    }
  };
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const { data: result, error: rpcError } = await supabase.rpc(name, args);
    if (rpcError) throw rpcError;
    return result;
  };
  const pedidoAction = async (
    pedidoId: number,
    action: string,
    args: Record<string, unknown> = {},
    label: string
  ) => operation(label, () => rpc(action, { p_pedido_id: pedidoId, ...args }));
  const startNewOrder = () => {
    const unit = data?.unidades[0];
    const orgaoId = String(
      selected?.orgao_responsavel_id || data?.orgaos[0]?.id || ""
    );
    setNewOrderEditorOpen(true);
    setNewOrderNumber(
      `PED-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}`
    );
    setNewOrderOrgaoId(orgaoId);
    setNewOrderUnitId(unit?.id || "");
    setNewOrderRows(
      selectedItems[0]
        ? [{ itemAtaId: selectedItems[0].id, quantidade: 1, lote: "" }]
        : []
    );
    setItemsEditorPedidoId(null);
    setReturnEditorPedidoId(null);
    setDeliveryEditorPedidoId(null);
  };
  const addNewOrderRow = () =>
    setNewOrderRows(rows => [
      ...rows,
      { itemAtaId: selectedItems[0]?.id || 0, quantidade: 1, lote: "" },
    ]);
  const submitNewOrder = async () => {
    if (!data || !selected) return;
    if (!newOrderNumber.trim() || !newOrderOrgaoId || !newOrderUnitId)
      return setError(
        "Informe número, órgão solicitante e unidade organizacional."
      );
    if (
      !newOrderRows.length ||
      newOrderRows.some(
        row =>
          !row.itemAtaId ||
          !Number.isFinite(row.quantidade) ||
          row.quantidade <= 0
      )
    )
      return setError("Inclua ao menos um item com quantidade válida.");
    if (
      new Set(newOrderRows.map(row => row.itemAtaId)).size !==
      newOrderRows.length
    )
      return setError("Não repita o mesmo item no pedido.");
    const unit = data.unidades.find(item => item.id === newOrderUnitId);
    if (!unit) return setError("Unidade organizacional inválida.");
    const completed = await operation(
      "Rascunho e itens registrados atomicamente; nenhuma reserva é criada antes da aprovação.",
      async () => {
        await rpc("compras_criar_pedido_rascunho_com_itens", {
          p_numero_pedido: newOrderNumber.trim(),
          p_ata_id: selected.id,
          p_orgao_solicitante_id: Number(newOrderOrgaoId),
          p_fornecedor_id: selected.fornecedor_id,
          p_data_solicitacao: new Date().toISOString().slice(0, 10),
          p_unidade_id: unit.legacy_unidade_id || unit.id,
          p_unidade_organizacional_id: unit.id,
          p_itens: newOrderRows.map(row => ({
            item_ata_id: row.itemAtaId,
            quantidade: row.quantidade,
            lote_numero: row.lote.trim() || null,
          })),
          p_numero_requisicao: null,
          p_observacoes: "Criado pela Central de Compras.",
          p_justificativa: null,
          p_local_entrega: null,
        });
      }
    );
    if (completed) {
      setNewOrderEditorOpen(false);
      setNewOrderRows([]);
    }
  };
  const startItemsEditor = (pedido: (typeof selectedPedidos)[number]) => {
    const rows =
      data?.itensPedidos
        .filter(item => item.pedido_id === pedido.id)
        .map(item => ({
          itemAtaId: item.item_ata_id,
          quantidade: Number(item.quantidade_solicitada),
          lote: "",
        })) || [];
    setItemsEditorPedidoId(pedido.id);
    setItemsEditorRows(
      rows.length
        ? rows
        : [{ itemAtaId: selectedItems[0]?.id || 0, quantidade: 1, lote: "" }]
    );
    setReturnEditorPedidoId(null);
  };
  const addItemsEditorRow = () =>
    setItemsEditorRows(rows => [
      ...rows,
      { itemAtaId: selectedItems[0]?.id || 0, quantidade: 1, lote: "" },
    ]);
  const saveItemsEditor = (pedido: (typeof selectedPedidos)[number]) => {
    if (
      !itemsEditorRows.length ||
      itemsEditorRows.some(
        row =>
          !row.itemAtaId ||
          !Number.isFinite(row.quantidade) ||
          row.quantidade <= 0
      )
    )
      return setError(
        "Informe um item da ata e uma quantidade válida em todas as linhas."
      );
    const state = pedidoEstado(pedido);
    const action = ["ENVIADO_PARA_ANALISE", "EM_ANALISE", "DEVOLVIDO"].includes(
      state
    )
      ? "compras_ajustar_itens_pedido"
      : "compras_substituir_itens_pedido";
    const pItens =
      action === "compras_ajustar_itens_pedido"
        ? itemsEditorRows
            .map(row => ({
              item_pedido_id:
                data?.itensPedidos.find(
                  item =>
                    item.pedido_id === pedido.id &&
                    item.item_ata_id === row.itemAtaId
                )?.id || null,
              quantidade: row.quantidade,
            }))
            .filter(
              (row): row is { item_pedido_id: number; quantidade: number } =>
                row.item_pedido_id !== null
            )
        : itemsEditorRows.map(row => ({
            item_ata_id: row.itemAtaId,
            quantidade: row.quantidade,
            lote_numero: row.lote || null,
          }));
    const adjustmentJustification =
      action === "compras_ajustar_itens_pedido"
        ? askText(
            "Justificativa do ajuste dos itens (mínimo de 10 caracteres)",
            "Itens revisados no formulário contextual."
          )
        : null;
    if (
      action === "compras_ajustar_itens_pedido" &&
      (!adjustmentJustification || adjustmentJustification.length < 10)
    )
      return setError(
        "A justificativa do ajuste deve ter pelo menos 10 caracteres."
      );
    const args = {
      p_itens: pItens,
      ...(action === "compras_ajustar_itens_pedido"
        ? { p_justificativa: adjustmentJustification }
        : {}),
    };
    void pedidoAction(pedido.id, action, args, "Itens do pedido atualizados.");
    setItemsEditorPedidoId(null);
    setItemsEditorRows([]);
  };
  const startReturnEditor = (pedido: (typeof selectedPedidos)[number]) => {
    const rows =
      data?.itensPedidos
        .filter(item => item.pedido_id === pedido.id)
        .map(item => ({
          itemPedidoId: item.id,
          quantidadeSugerida: Number(item.quantidade_solicitada),
        })) || [];
    setReturnEditorPedidoId(pedido.id);
    setReturnRows(rows);
    setReturnJustification("");
    setItemsEditorPedidoId(null);
  };
  const submitReturn = (pedidoId: number) => {
    if (returnJustification.trim().length < 10)
      return setError(
        "A justificativa da devolução deve ter pelo menos 10 caracteres."
      );
    if (
      !returnRows.length ||
      returnRows.some(
        row =>
          !Number.isFinite(row.quantidadeSugerida) || row.quantidadeSugerida < 0
      )
    )
      return setError("Informe quantidades sugeridas válidas.");
    void pedidoAction(
      pedidoId,
      "compras_devolver_pedido",
      {
        p_itens: returnRows.map(row => ({
          item_pedido_id: row.itemPedidoId,
          quantidade_sugerida: row.quantidadeSugerida,
        })),
        p_justificativa: returnJustification.trim(),
      },
      "Pedido devolvido para ajuste com sugestões registradas."
    );
    setReturnEditorPedidoId(null);
    setReturnRows([]);
    setReturnJustification("");
  };
  const sendPedido = (id: number) =>
    pedidoAction(
      id,
      "compras_enviar_pedido_aprovacao",
      {},
      "Pedido enviado para aprovação."
    );
  const approvePedido = (id: number) => {
    const pedido = selectedPedidos.find(item => item.id === id);
    if (!pedido || pedido.status_aprovacao !== "AGUARDANDO_APROVACAO")
      return setError(
        "A aprovação só está disponível quando o Supabase indica AGUARDANDO_APROVACAO."
      );
    const number = pedido.numero_pedido || `Pedido #${id}`;
    if (
      !window.confirm(
        `Aprovar ${number}? O backend validará o saldo e criará uma reserva ativa. A aprovação não reduz o saldo nem registra consumo; o consumo e o encerramento dependem de uma etapa posterior. Prossiga somente com um pedido de teste autorizado.`
      )
    )
      return;
    return pedidoAction(
      id,
      "compras_aprovar_pedido",
      {},
      "Pedido aprovado; reserva ativa registrada, sem baixa de saldo."
    );
  };
  const rejectPedido = (id: number) => {
    const text = askText(
      "Justificativa obrigatória para reprovar (mínimo de 10 caracteres)"
    );
    if (!text || text.length < 10)
      return setError(
        "A justificativa da reprovação deve ter pelo menos 10 caracteres."
      );
    void pedidoAction(
      id,
      "compras_rejeitar_pedido",
      { p_justificativa: text },
      "Pedido reprovado pela RPC atual."
    );
  };
  const cancelPedido = (id: number) => {
    const text = askText("Justificativa obrigatória para cancelar");
    if (text)
      void pedidoAction(
        id,
        "compras_cancelar_pedido",
        { p_justificativa: text },
        "Pedido cancelado."
      );
  };
  const startDeliveryEditor = (pedido: (typeof selectedPedidos)[number]) => {
    const rows =
      data?.itensPedidos
        .filter(item => item.pedido_id === pedido.id)
        .map(item => ({ itemPedidoId: item.id, quantidade: 0 })) || [];
    setDeliveryEditorPedidoId(pedido.id);
    setDeliveryRows(rows);
    setDeliveryType("PARCIAL");
    setDeliveryDate(new Date().toISOString().slice(0, 10));
    setDeliveryDocument("");
    setDeliveryObservation("");
    setItemsEditorPedidoId(null);
    setReturnEditorPedidoId(null);
  };
  const submitDelivery = (pedidoId: number) => {
    const rows = deliveryRows.filter(
      row => Number.isFinite(row.quantidade) && row.quantidade > 0
    );
    if (!rows.length)
      return setError("Informe a quantidade entregue em pelo menos um item.");
    if (!deliveryDate || deliveryDate > new Date().toISOString().slice(0, 10))
      return setError("A data da entrega não pode ser futura.");
    void pedidoAction(
      pedidoId,
      "compras_registrar_entrega",
      {
        p_itens: rows.map(row => ({
          item_pedido_id: row.itemPedidoId,
          quantidade: row.quantidade,
        })),
        p_tipo: deliveryType,
        p_data_entrega: deliveryDate,
        p_documento: deliveryDocument.trim() || null,
        p_observacao: deliveryObservation.trim() || null,
      },
      "Entrega registrada para os itens informados."
    );
    setDeliveryEditorPedidoId(null);
    setDeliveryRows([]);
  };
  const requestReversal = (pedidoId: number) => {
    const pedidoItems =
      data?.itensPedidos.filter(item => item.pedido_id === pedidoId) || [];
    const justification = askText(
      "Justificativa do estorno (mínimo de 10 caracteres)"
    );
    if (!justification || justification.length < 10)
      return setError(
        "A justificativa do estorno deve ter pelo menos 10 caracteres."
      );
    const rows = pedidoItems
      .map(item => ({
        item_pedido_id: item.id,
        quantidade: Number(
          askText(
            `Quantidade a estornar para o item ${item.item_ata_id}`,
            String(item.quantidade_solicitada)
          ) || 0
        ),
      }))
      .filter(item => item.quantidade > 0);
    if (rows.length)
      void pedidoAction(
        pedidoId,
        "compras_solicitar_estorno",
        { p_itens: rows, p_justificativa: justification },
        "Solicitação de estorno enviada."
      );
  };
  const approveReversal = (estornoId: number) =>
    void operation("Estorno aprovado.", () =>
      rpc("compras_aprovar_estorno", {
        p_estorno_id: estornoId,
        p_aprovar: true,
        p_observacao: askText("Observação da decisão", "") || null,
      })
    );
  const reconcileConsumption = (pedidoId: number) => {
    const pedidoItems =
      data?.itensPedidos.filter(item => item.pedido_id === pedidoId) || [];
    const rows = pedidoItems
      .map(item => {
        const delivered =
          data?.entregasItens
            .filter(delivery => delivery.item_pedido_id === item.id)
            .reduce(
              (sum, delivery) => sum + Number(delivery.quantidade || 0),
              0
            ) || 0;
        const consumed =
          data?.consumos
            .filter(consumo => consumo.item_pedido_id === item.id)
            .reduce(
              (sum, consumo) => sum + Number(consumo.quantidade || 0),
              0
            ) || 0;
        const remaining = Math.max(
          0,
          Math.min(delivered, Number(item.quantidade_solicitada || 0)) -
            consumed
        );
        if (!remaining) return null;
        const quantity = Number(
          askText(
            `Quantidade consumida para o item ${item.item_ata_id}`,
            String(remaining)
          ) || 0
        );
        if (quantity <= 0) return null;
        const deliveryItem = data?.entregasItens
          .filter(delivery => delivery.item_pedido_id === item.id)
          .at(-1);
        return {
          item_pedido_id: item.id,
          quantidade: quantity,
          entrega_item_id: deliveryItem?.id || null,
        };
      })
      .filter(
        (
          item
        ): item is {
          item_pedido_id: number;
          quantidade: number;
          entrega_item_id: string | null;
        } => Boolean(item)
      );
    if (rows.length)
      void pedidoAction(
        pedidoId,
        "compras_conciliar_consumo_pedido",
        {
          p_lancamentos: rows,
          p_observacao: askText("Observação da conciliação", "") || null,
          p_data_consumo: new Date().toISOString().slice(0, 10),
        },
        "Consumo conciliado por pedido e entrega."
      );
  };
  const closePedido = (id: number) => {
    const pedido = selectedPedidos.find(item => item.id === id);
    const items =
      data?.itensPedidos.filter(item => item.pedido_id === id) || [];
    const completeConsumption = items.every(
      item =>
        (data?.consumos
          .filter(consumo => consumo.item_pedido_id === item.id)
          .reduce((sum, consumo) => sum + Number(consumo.quantidade || 0), 0) ||
          0) >= Number(item.quantidade_solicitada || 0)
    );
    const blockingIssue = data?.ocorrencias.some(
      issue => issue.pedido_id === id && issue.bloqueante && !issue.resolvida
    );
    if (
      !pedido ||
      pedidoEstado(pedido) !== "RECEBIDO" ||
      !completeConsumption ||
      blockingIssue
    )
      return setError(
        "O encerramento exige recebimento, consumo integral e ausência de pendência bloqueante."
      );
    return pedidoAction(
      id,
      "compras_encerrar_pedido",
      { p_observacao: askText("Observação de encerramento", "") || null },
      "Pedido encerrado."
    );
  };
  const adjustBalance = (itemId: number, current: number) => {
    const value = Number(askText("Novo saldo de quantidade", String(current)));
    if (!Number.isFinite(value) || value < 0) return;
    const justification = askText("Justificativa (mínimo de 10 caracteres)");
    if (justification)
      void operation("Saldo ajustado com auditoria.", () =>
        rpc("gestao_atas_ajustar_saldo", {
          p_item_ata_id: itemId,
          p_saldo_novo: value,
          p_justificativa: justification,
        })
      );
  };
  const toggleFavorite = async (ataId: number) => {
    if (!favoriteUserId)
      return setError(
        "Não foi possível identificar o usuário municipal para salvar a favorita."
      );
    const ata = data?.atas.find(item => item.id === ataId);
    if (!ata)
      return setError(
        "Não foi possível identificar o município da ata selecionada."
      );
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (favoriteIds.includes(ataId)) {
        const result = await supabase
          .from("atas_favoritas")
          .delete()
          .eq("ata_id", ataId)
          .eq("usuario_id", favoriteUserId);
        if (result.error) throw result.error;
        setFavoriteIds(ids => ids.filter(id => id !== ataId));
        setNotice("Ata removida das suas favoritas.");
      } else {
        const result = await supabase.from("atas_favoritas").insert({
          ata_id: ataId,
          usuario_id: favoriteUserId,
          municipio_id: ata.municipio_id,
        });
        if (result.error) throw result.error;
        setFavoriteIds(ids => [...ids, ataId]);
        setFavoriteView("TODAS");
        setNotice("Ata adicionada às suas favoritas.");
      }
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Não foi possível atualizar sua favorita."
      );
    } finally {
      setBusy(false);
    }
  };
  const uploadAtaDocument = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !selected) return;
    const allowed = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "image/png",
      "image/jpeg",
    ];
    if (file.size <= 0 || file.size > 25 * 1024 * 1024)
      return setError("O arquivo deve ter até 25 MB.");
    if (file.type && !allowed.includes(file.type))
      return setError(
        "Formato não permitido. Use PDF, Word, Excel, PNG ou JPEG."
      );
    const safeName = file.name.replace(/[^\w.\-]+/g, "_");
    const path = `${selected.municipio_id}/ATA/${selected.id}/${crypto.randomUUID()}-${safeName}`;
    await operation(
      "Arquivo original preservado; revisão humana pendente.",
      async () => {
        const upload = await supabase.storage
          .from("compras-documentos")
          .upload(path, file, {
            upsert: false,
            contentType: file.type || "application/octet-stream",
          });
        if (upload.error) throw upload.error;
        try {
          await rpc("compras_registrar_documento", {
            p_entidade: "ATA",
            p_entidade_id: String(selected.id),
            p_nome_arquivo: file.name,
            p_storage_path: path,
            p_mime_type: file.type || "application/octet-stream",
            p_tamanho_bytes: file.size,
          });
        } catch (reason) {
          await supabase.storage.from("compras-documentos").remove([path]);
          throw reason;
        }
      }
    );
  };
  const openAtaDocument = async (path: string) => {
    const result = await supabase.storage
      .from("compras-documentos")
      .createSignedUrl(path, 300);
    if (result.error) setError(result.error.message);
    else window.open(result.data.signedUrl, "_blank", "noopener,noreferrer");
  };
  const createImportDraft = (documentId: string) => {
    if (!data || !selected) return;
    const ataItems = data.itens
      .filter(item => item.ata_id === selected.id)
      .map(item => ({
        item_ata_id: item.id,
        ...itemSnapshot(item),
        saldo_quantidade: item.saldo_quantidade,
        _base: itemSnapshot(item),
      }));
    const dados = {
      ...ataSnapshot(selected),
      fonte: "cadastro atual + documento original",
      observacao:
        "Confirme cada campo contra o arquivo original antes de validar.",
      _base_ata: ataSnapshot(selected),
    };
    void operation("Rascunho de importação criado para revisão humana.", () =>
      rpc("compras_criar_rascunho_ata_importacao", {
        p_documento_id: documentId,
        p_ata_id: selected.id,
        p_dados: dados,
        p_itens: ataItems,
        p_pendencias: [
          "Confirmar os campos extraídos contra o arquivo original.",
        ],
      })
    );
  };
  const editImportDraft = (draft: AtasWorkspaceData["importacoes"][number]) => {
    const currentItems =
      data?.itens.filter(item => item.ata_id === selected?.id) || [];
    const dados = {
      ...draft.dados,
      numero_ata:
        askText(
          "Número da ata no documento",
          String(draft.dados.numero_ata || "")
        ) ||
        draft.dados.numero_ata ||
        null,
      objeto:
        askText(
          "Objeto da ata no documento",
          String(draft.dados.objeto || "")
        ) ||
        draft.dados.objeto ||
        null,
      _base_ata:
        draft.dados._base_ata || (selected ? ataSnapshot(selected) : undefined),
    };
    const itens = draft.itens.map(item =>
      item._base
        ? item
        : {
            ...item,
            _base: item.item_ata_id
              ? itemSnapshot(
                  currentItems.find(
                    current => current.id === Number(item.item_ata_id)
                  ) || currentItems[0]
                )
              : undefined,
          }
    );
    const pendenciasText = askText(
      "Pendências restantes, separadas por ponto e vírgula (vazio = nenhuma)",
      Array.isArray(draft.pendencias) ? draft.pendencias.join("; ") : ""
    );
    const pendencias = (pendenciasText || "")
      .split(";")
      .map(item => item.trim())
      .filter(Boolean);
    void operation("Rascunho salvo em revisão.", () =>
      rpc("compras_salvar_rascunho_ata_importacao", {
        p_importacao_id: draft.id,
        p_dados: dados,
        p_itens: itens,
        p_pendencias: pendencias,
        p_status: "EM_REVISAO",
      })
    );
  };
  const validateImportDraft = (
    draft: AtasWorkspaceData["importacoes"][number]
  ) => {
    if (
      draft.pendencias.length ||
      !window.confirm(
        "Validar este rascunho? A validação registra a revisão humana, mas não publica alterações na ata."
      )
    )
      return;
    void operation("Rascunho validado; publicação ainda não realizada.", () =>
      rpc("compras_salvar_rascunho_ata_importacao", {
        p_importacao_id: draft.id,
        p_dados: draft.dados,
        p_itens: draft.itens,
        p_pendencias: [],
        p_status: "VALIDADO",
      })
    );
  };
  const publishImportDraft = async (
    draft: AtasWorkspaceData["importacoes"][number]
  ) => {
    try {
      setBusy(true);
      setError("");
      setNotice("");
      const analysis = (await rpc(
        "compras_analisar_publicacao_ata_importacao",
        { p_importacao_id: draft.id }
      )) as { ok: boolean; conflitos?: Array<Record<string, unknown>> };
      const conflicts = analysis.conflitos || [];
      if (conflicts.some(item => item.tipo === "SNAPSHOT_AUSENTE"))
        throw new Error(
          "Este rascunho não possui snapshot-base. Crie uma nova revisão para publicar com segurança."
        );
      const summary = conflicts.length
        ? `Foram detectados ${conflicts.length} conflito(s) desde a revisão. Confirmar publicação mesmo assim?\n\n${conflicts.map(item => `${String(item.campo)}: atual=${String(item.atual ?? "vazio")} → proposto=${String(item.proposto ?? "vazio")}`).join("\n")}`
        : "Publicar os dados revisados na ata e nos itens vinculados? Esta ação é transacional e não altera saldos.";
      if (!window.confirm(summary)) return;
      await rpc("compras_publicar_ata_importacao", {
        p_importacao_id: draft.id,
        p_confirmar: true,
        p_conflitos_confirmados: conflicts,
      });
      setNotice(
        "Importação publicada; ata e itens atualizados com confirmação humana."
      );
      await load();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "A publicação reconciliada foi recusada pelo Supabase."
      );
    } finally {
      setBusy(false);
    }
  };
  const actionButtons = (pedido: (typeof selectedPedidos)[number]) => {
    const state = pedidoEstado(pedido);
    const summary = deliverySummary(pedido.id);
    const hasActiveReservation =
      data?.reservas.some(
        reserve => reserve.pedido_id === pedido.id && reserve.status === "ATIVA"
      ) ?? false;
    return (
      <div className="minutes-actions">
        {["RASCUNHO", "DEVOLVIDO"].includes(state) && (
          <>
            <button
              type="button"
              onClick={() => startItemsEditor(pedido)}
              disabled={busy}
            >
              <PackageSearch size={13} /> Editar itens
            </button>
            <button
              type="button"
              onClick={() => void sendPedido(pedido.id)}
              disabled={busy}
            >
              <Check size={13} /> Enviar
            </button>
          </>
        )}
        {["ENVIADO_PARA_ANALISE", "EM_ANALISE"].includes(state) && (
          <>
            <button
              type="button"
              onClick={() => startItemsEditor(pedido)}
              disabled={
                busy || pedido.status_aprovacao !== "AGUARDANDO_APROVACAO"
              }
            >
              <PackageSearch size={13} /> Ajustar itens
            </button>
            <button
              type="button"
              onClick={() => startReturnEditor(pedido)}
              disabled={
                busy || pedido.status_aprovacao !== "AGUARDANDO_APROVACAO"
              }
            >
              <Undo2 size={13} /> Devolver para ajuste
            </button>
            <button
              type="button"
              onClick={() => void approvePedido(pedido.id)}
              disabled={
                busy || pedido.status_aprovacao !== "AGUARDANDO_APROVACAO"
              }
            >
              <CheckCircle2 size={13} /> Aprovar
            </button>
            <button
              type="button"
              onClick={() => rejectPedido(pedido.id)}
              disabled={
                busy || pedido.status_aprovacao !== "AGUARDANDO_APROVACAO"
              }
            >
              Reprovar
            </button>
          </>
        )}
        {[
          "APROVADO",
          "EM_RECEBIMENTO",
          "PARCIALMENTE_RECEBIDO",
          "COM_DIVERGENCIA",
          "RECEBIDO",
        ].includes(state) && (
          <>
            {state !== "RECEBIDO" && (
              <button
                type="button"
                onClick={() => startDeliveryEditor(pedido)}
                disabled={busy}
              >
                <Truck size={13} /> Registrar entrega
              </button>
            )}
            {["PARCIALMENTE_RECEBIDO", "RECEBIDO"].includes(state) && (
              <button
                type="button"
                onClick={() => reconcileConsumption(pedido.id)}
                disabled={busy}
              >
                Conciliar consumo
              </button>
            )}
            {state === "APROVADO" && (
              <button
                type="button"
                onClick={() => requestReversal(pedido.id)}
                disabled={busy}
              >
                Solicitar estorno
              </button>
            )}
            {state === "RECEBIDO" && (
              <button
                type="button"
                onClick={() => void closePedido(pedido.id)}
                disabled={busy || !summary.complete || hasActiveReservation}
                title={
                  hasActiveReservation
                    ? "Concilie o consumo antes de encerrar"
                    : "Encerrar após consumo integral e sem pendências"
                }
              >
                Encerrar
              </button>
            )}
            {(data?.estornos || [])
              .filter(
                item =>
                  item.pedido_id === pedido.id && item.status === "PENDENTE"
              )
              .map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void approveReversal(item.id)}
                  disabled={busy}
                >
                  Aprovar estorno #{item.id}
                </button>
              ))}
          </>
        )}
        {[
          "RASCUNHO",
          "ENVIADO_PARA_ANALISE",
          "EM_ANALISE",
          "DEVOLVIDO",
        ].includes(state) && (
          <button
            type="button"
            onClick={() => cancelPedido(pedido.id)}
            disabled={busy}
          >
            Cancelar
          </button>
        )}
      </div>
    );
  };
  const itemsEditor = (pedido: (typeof selectedPedidos)[number]) => {
    if (itemsEditorPedidoId !== pedido.id) return null;
    const canChooseNewItems = pedidoEstado(pedido) === "RASCUNHO";
    return (
      <div className="minutes-inline-editor">
        <div className="minutes-inline-editor-head">
          <strong>
            {canChooseNewItems
              ? "Editar itens do rascunho"
              : "Ajustar quantidades do pedido"}
          </strong>
          <button
            type="button"
            onClick={() => setItemsEditorPedidoId(null)}
            aria-label="Fechar editor"
          >
            <X size={14} />
          </button>
        </div>
        {itemsEditorRows.map((row, index) => (
          <div className="minutes-inline-row" key={`${pedido.id}-${index}`}>
            <select
              value={row.itemAtaId}
              disabled={!canChooseNewItems}
              onChange={event =>
                setItemsEditorRows(current =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, itemAtaId: Number(event.target.value) }
                      : item
                  )
                )
              }
            >
              {selectedItems.map(item => (
                <option key={item.id} value={item.id}>
                  {item.item_numero} · {item.descricao}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="0.0001"
              step="any"
              value={row.quantidade}
              onChange={event =>
                setItemsEditorRows(current =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, quantidade: Number(event.target.value) }
                      : item
                  )
                )
              }
              aria-label="Quantidade"
            />
            <input
              value={row.lote}
              onChange={event =>
                setItemsEditorRows(current =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, lote: event.target.value }
                      : item
                  )
                )
              }
              placeholder="Lote (opcional)"
              aria-label="Lote"
            />
            {canChooseNewItems && (
              <button
                type="button"
                onClick={() =>
                  setItemsEditorRows(current =>
                    current.filter((_, itemIndex) => itemIndex !== index)
                  )
                }
                disabled={itemsEditorRows.length === 1}
                aria-label="Remover item"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
        {canChooseNewItems && (
          <button
            type="button"
            className="minutes-inline-add"
            onClick={addItemsEditorRow}
          >
            <Plus size={14} /> Adicionar outro item
          </button>
        )}
        <div className="minutes-inline-footer">
          <button type="button" onClick={() => setItemsEditorPedidoId(null)}>
            Cancelar
          </button>
          <button
            type="button"
            className="minutes-primary"
            onClick={() => saveItemsEditor(pedido)}
            disabled={busy}
          >
            <Save size={14} /> Salvar itens
          </button>
        </div>
      </div>
    );
  };
  const returnEditor = (pedido: (typeof selectedPedidos)[number]) =>
    returnEditorPedidoId !== pedido.id ? null : (
      <div className="minutes-inline-editor minutes-inline-editor--warning">
        <div className="minutes-inline-editor-head">
          <strong>Devolver pedido para ajuste</strong>
          <button
            type="button"
            onClick={() => setReturnEditorPedidoId(null)}
            aria-label="Fechar devolução"
          >
            <X size={14} />
          </button>
        </div>
        <p>
          Sugira as quantidades que devem retornar ao solicitante. A devolução
          libera o pedido para edição e registra a justificativa.
        </p>
        {returnRows.map((row, index) => {
          const item = data?.itensPedidos.find(
            current => current.id === row.itemPedidoId
          );
          const ataItem = selectedItems.find(
            current => current.id === item?.item_ata_id
          );
          return (
            <label className="minutes-inline-row" key={row.itemPedidoId}>
              <span>{ataItem?.item_numero || `Item ${item?.item_ata_id}`}</span>
              <input
                type="number"
                min="0"
                step="any"
                value={row.quantidadeSugerida}
                onChange={event =>
                  setReturnRows(current =>
                    current.map((entry, entryIndex) =>
                      entryIndex === index
                        ? {
                            ...entry,
                            quantidadeSugerida: Number(event.target.value),
                          }
                        : entry
                    )
                  )
                }
                aria-label={`Quantidade sugerida para ${ataItem?.descricao || "item"}`}
              />
            </label>
          );
        })}
        <textarea
          value={returnJustification}
          onChange={event => setReturnJustification(event.target.value)}
          placeholder="Justificativa obrigatória (mínimo de 10 caracteres)"
          rows={3}
        />
        <div className="minutes-inline-footer">
          <button type="button" onClick={() => setReturnEditorPedidoId(null)}>
            Cancelar
          </button>
          <button
            type="button"
            className="minutes-warning-button"
            onClick={() => submitReturn(pedido.id)}
            disabled={busy}
          >
            <Undo2 size={14} /> Confirmar devolução
          </button>
        </div>
      </div>
    );

  const newOrderEditor = () =>
    !newOrderEditorOpen ? null : (
      <div className="minutes-inline-editor minutes-inline-editor--new-order">
        <div className="minutes-inline-editor-head">
          <strong>Novo pedido em rascunho</strong>
          <button
            type="button"
            onClick={() => setNewOrderEditorOpen(false)}
            aria-label="Fechar novo pedido"
          >
            <X size={14} />
          </button>
        </div>
        <p>
          Monte o pedido antes de enviar para aprovação. O rascunho e os itens
          são gravados na mesma transação; nenhuma reserva é criada até a
          aprovação.
        </p>
        <div className="minutes-new-order-fields">
          <label>
            Número do pedido
            <input
              value={newOrderNumber}
              onChange={event => setNewOrderNumber(event.target.value)}
            />
          </label>
          <label>
            Órgão solicitante
            <select
              value={newOrderOrgaoId}
              onChange={event => setNewOrderOrgaoId(event.target.value)}
            >
              <option value="">Selecione</option>
              {orgaos.map(orgao => (
                <option key={orgao.id} value={orgao.id}>
                  {orgao.nome}
                </option>
              ))}
            </select>
          </label>
          <label>
            Unidade organizacional
            <select
              value={newOrderUnitId}
              onChange={event => setNewOrderUnitId(event.target.value)}
            >
              <option value="">Selecione</option>
              {(data?.unidades || []).map(unit => (
                <option key={unit.id} value={unit.id}>
                  {unit.nome}
                  {unit.sigla ? ` · ${unit.sigla}` : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        {newOrderRows.map((row, index) => (
          <div className="minutes-inline-row" key={`new-${index}`}>
            <select
              value={row.itemAtaId}
              onChange={event =>
                setNewOrderRows(current =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, itemAtaId: Number(event.target.value) }
                      : item
                  )
                )
              }
            >
              {selectedItems.map(item => (
                <option key={item.id} value={item.id}>
                  {item.item_numero} · {item.descricao}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="0.0001"
              step="any"
              value={row.quantidade}
              onChange={event =>
                setNewOrderRows(current =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, quantidade: Number(event.target.value) }
                      : item
                  )
                )
              }
              aria-label="Quantidade do item"
            />
            <input
              value={row.lote}
              onChange={event =>
                setNewOrderRows(current =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, lote: event.target.value }
                      : item
                  )
                )
              }
              placeholder="Lote (opcional)"
              aria-label="Lote do item"
            />
            {newOrderRows.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setNewOrderRows(current =>
                    current.filter((_, itemIndex) => itemIndex !== index)
                  )
                }
                aria-label="Remover item"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          className="minutes-inline-add"
          onClick={addNewOrderRow}
        >
          <Plus size={14} /> Adicionar item
        </button>
        <div className="minutes-inline-footer">
          <button type="button" onClick={() => setNewOrderEditorOpen(false)}>
            Cancelar
          </button>
          <button
            type="button"
            className="minutes-primary"
            onClick={submitNewOrder}
            disabled={busy}
          >
            <Save size={14} /> Criar rascunho
          </button>
        </div>
      </div>
    );
  const deliveryEditor = (pedido: (typeof selectedPedidos)[number]) =>
    deliveryEditorPedidoId !== pedido.id ? null : (
      <div className="minutes-inline-editor minutes-inline-editor--delivery">
        <div className="minutes-inline-editor-head">
          <strong>Registrar entrega</strong>
          <button
            type="button"
            onClick={() => setDeliveryEditorPedidoId(null)}
            aria-label="Fechar entrega"
          >
            <X size={14} />
          </button>
        </div>
        <p>
          Informe somente os itens recebidos nesta entrega. A RPC impede exceder
          a quantidade solicitada e valida o recebimento final.
        </p>
        {deliveryRows.map(row => {
          const item = data?.itensPedidos.find(
            current => current.id === row.itemPedidoId
          );
          const ataItem = selectedItems.find(
            current => current.id === item?.item_ata_id
          );
          const remaining = Math.max(
            Number(item?.quantidade_solicitada || 0) -
              deliveredQuantity(row.itemPedidoId),
            0
          );
          return (
            <label className="minutes-inline-row" key={row.itemPedidoId}>
              <span>
                {ataItem?.item_numero || `Item ${item?.item_ata_id}`} · restante{" "}
                {formatNumber(remaining)}
              </span>
              <input
                type="number"
                min="0"
                max={remaining}
                step="any"
                value={row.quantidade}
                onChange={event =>
                  setDeliveryRows(current =>
                    current.map(entry =>
                      entry.itemPedidoId === row.itemPedidoId
                        ? { ...entry, quantidade: Number(event.target.value) }
                        : entry
                    )
                  )
                }
              />
            </label>
          );
        })}
        <div className="minutes-delivery-fields">
          <label>
            Tipo
            <select
              value={deliveryType}
              onChange={event =>
                setDeliveryType(event.target.value as "PARCIAL" | "FINAL")
              }
            >
              <option value="PARCIAL">Parcial</option>
              <option value="FINAL">Final</option>
            </select>
          </label>
          <label>
            Data
            <input
              type="date"
              value={deliveryDate}
              max={new Date().toISOString().slice(0, 10)}
              onChange={event => setDeliveryDate(event.target.value)}
            />
          </label>
          <label>
            Documento de referência
            <input
              value={deliveryDocument}
              onChange={event => setDeliveryDocument(event.target.value)}
              placeholder="NF, protocolo ou documento"
            />
          </label>
        </div>
        <textarea
          value={deliveryObservation}
          onChange={event => setDeliveryObservation(event.target.value)}
          placeholder="Observação da entrega (opcional)"
          rows={2}
        />
        <div className="minutes-inline-footer">
          <button type="button" onClick={() => setDeliveryEditorPedidoId(null)}>
            Cancelar
          </button>
          <button
            type="button"
            className="minutes-primary"
            onClick={() => submitDelivery(pedido.id)}
            disabled={busy}
          >
            <Save size={14} /> Registrar entrega
          </button>
        </div>
      </div>
    );
  return detailMode && selected && data ? (
    <ProcurementMinuteDetailPage
      ata={selected}
      data={data}
      onBack={() => setDetailMode(false)}
      onLogout={onLogout}
    />
  ) : (
    <div className="minutes-shell">
      <header className="minutes-header">
        <button type="button" className="minutes-back" onClick={onBack}>
          <ArrowLeft size={16} /> Voltar ao catálogo
        </button>
        <div className="minutes-header-title">
          <span>Administração e Finanças</span>
          <strong>Gestão de Pedidos, Saldos e Entregas</strong>
        </div>
        <div className="minutes-user">
          <span>Supabase · Etapa E reconciliada</span>
          <button type="button" onClick={onLogout} aria-label="Sair da conta">
            <ShieldCheck size={17} />
          </button>
        </div>
      </header>
      <main className="minutes-main">
        <div className="minutes-heading">
          <div>
            <h1>Atas, saldos e pedidos</h1>
          </div>
          <div className="minutes-heading-actions">
            <button
              className="minutes-refresh"
              type="button"
              onClick={() => void load()}
              disabled={loading || busy}
            >
              <RefreshCw size={16} className={loading ? "minutes-spin" : ""} />{" "}
              Atualizar
            </button>
            {selected && (
              <button
                className="minutes-primary"
                type="button"
                onClick={startNewOrder}
                disabled={busy}
              >
                <ClipboardList size={15} /> Novo pedido
              </button>
            )}
          </div>
        </div>
        <section className="minutes-metrics" aria-label="Resumo de atas">
          <div>
            <span>
              <ClipboardList size={16} /> Total de atas
            </span>
            <strong>{counts.total}</strong>
            <small>retornadas pela RLS</small>
          </div>
          <div>
            <span>
              <CheckCircle2 size={16} /> Ativas
            </span>
            <strong>{counts.ativas}</strong>
            <small>em operação</small>
          </div>
          <div>
            <span>
              <CalendarDays size={16} /> Próximas
            </span>
            <strong>{counts.proximas}</strong>
            <small>vigência futura</small>
          </div>
          <div className={counts.expirando ? "minutes-metric-warning" : ""}>
            <span>
              <AlertTriangle size={16} /> Vencendo
            </span>
            <strong>{counts.expirando}</strong>
            <small>até 90 dias</small>
          </div>
        </section>
        {(error || notice) && (
          <div
            className={`minutes-alert ${notice && !error ? "minutes-alert--success" : ""}`}
            role="status"
          >
            <AlertTriangle size={18} />
            <div>
              <strong>
                {notice && !error
                  ? "Operação concluída"
                  : "A operação não foi concluída"}
              </strong>
              <span>{notice && !error ? notice : error}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setError("");
                setNotice("");
              }}
            >
              Fechar
            </button>
          </div>
        )}
        <section className="minutes-workspace minutes-consultation-workspace">
          <div className="minutes-list-panel">
            <div className="minutes-toolbar">
              <div>
                <h2>Atas cadastradas</h2>
              </div>
              <span className="minutes-result-count">
                {filtered.length} resultado(s)
              </span>
            </div>
            <div className="minutes-filters">
              <label className="minutes-search">
                <Search size={16} />
                <input
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Buscar ata, objeto ou fornecedor"
                />
              </label>
              <select
                value={status}
                onChange={event =>
                  setStatus(event.target.value as StatusFilter)
                }
                aria-label="Filtrar por situação"
              >
                <option value="TODAS">Todas as situações</option>
                {[
                  "ATIVA",
                  "PROXIMA",
                  "SUSPENSA",
                  "ENCERRADA",
                  "VENCIDA",
                  "CANCELADA",
                ].map(item => (
                  <option key={item} value={item}>
                    {statusLabel(item)}
                  </option>
                ))}
              </select>
              <select
                value={fornecedorFilter}
                onChange={event => setFornecedorFilter(event.target.value)}
                aria-label="Filtrar por fornecedor"
              >
                <option value="TODOS">Todos os fornecedores</option>
                {fornecedores.map(fornecedor => (
                  <option key={fornecedor.id} value={fornecedor.id}>
                    {fornecedor.nome_fantasia || fornecedor.razao_social}
                  </option>
                ))}
              </select>
              <select
                value={orgaoFilter}
                onChange={event => setOrgaoFilter(event.target.value)}
                aria-label="Filtrar por órgão responsável"
              >
                <option value="TODOS">Todos os órgãos</option>
                {orgaos.map(orgao => (
                  <option key={orgao.id} value={orgao.id}>
                    {orgao.nome}
                  </option>
                ))}
              </select>
              <div
                className="minutes-view-toggle"
                aria-label="Modo de visualização"
              >
                <button
                  type="button"
                  className={viewMode === "CARDS" ? "is-active" : ""}
                  onClick={() => setViewMode("CARDS")}
                >
                  <LayoutGrid size={14} /> Cards
                </button>
                <button
                  type="button"
                  className={viewMode === "LISTA" ? "is-active" : ""}
                  onClick={() => setViewMode("LISTA")}
                >
                  <List size={14} /> Lista
                </button>
              </div>
            </div>
            <div
              className="minutes-favorite-toggle"
              role="group"
              aria-label="Escopo das atas"
            >
              <button
                type="button"
                className={
                  favoriteView === "FAVORITAS" && favoriteIds.length > 0
                    ? "is-active"
                    : ""
                }
                disabled={favoriteIds.length === 0}
                onClick={() => setFavoriteView("FAVORITAS")}
              >
                <Star size={14} /> Minhas favoritas <b>{favoriteIds.length}</b>
              </button>
              <button
                type="button"
                className={
                  favoriteView === "TODAS" || favoriteIds.length === 0
                    ? "is-active"
                    : ""
                }
                onClick={() => setFavoriteView("TODAS")}
              >
                Todas as atas
              </button>
              {favoriteIds.length > 0 && favoriteView === "FAVORITAS" && (
                <span>Exibindo sua carteira personalizada</span>
              )}
            </div>
            {loading && !data ? (
              <EmptyState text="Carregando dados do Supabase…" />
            ) : filtered.length === 0 ? (
              <EmptyState
                text={
                  atas.length
                    ? "Nenhuma ata corresponde aos filtros."
                    : "Nenhuma ata autorizada para este usuário."
                }
              />
            ) : (
              <div
                className={
                  viewMode === "CARDS" ? "minutes-card-grid" : "minutes-list"
                }
              >
                {filtered.map(ata => {
                  const itemsCount =
                    data?.itens.filter(item => item.ata_id === ata.id).length ||
                    0;
                  const totals = data?.itens
                    .filter(item => item.ata_id === ata.id)
                    .reduce(
                      (acc, item) => ({
                        contratado:
                          acc.contratado + Number(item.valor_total || 0),
                        saldo: acc.saldo + Number(item.saldo_valor || 0),
                      }),
                      { contratado: 0, saldo: 0 }
                    ) || { contratado: 0, saldo: 0 };
                  const consumed = Math.max(
                    totals.contratado - totals.saldo,
                    0
                  );
                  const consumedPercent =
                    totals.contratado > 0
                      ? Math.min(
                          Math.round((consumed / totals.contratado) * 100),
                          100
                        )
                      : 0;
                  const expiring = isExpiring(ata);
                  const favorite = favoriteIds.includes(ata.id);
                  return viewMode === "CARDS" ? (
                    <article
                      className={`minutes-ata-card ${selected?.id === ata.id ? "is-selected" : ""}`}
                      key={ata.id}
                      onClick={() => openDetail(ata.id)}
                    >
                      <div className="minutes-ata-card-top">
                        <span className="minutes-card-overline">
                          Gestão de atas
                        </span>
                        <button
                          type="button"
                          className={`minutes-favorite-button ${favorite ? "is-favorite" : ""}`}
                          onClick={event => {
                            event.stopPropagation();
                            void toggleFavorite(ata.id);
                          }}
                          aria-label={
                            favorite
                              ? "Remover ata das favoritas"
                              : "Adicionar ata às favoritas"
                          }
                          aria-pressed={favorite}
                        >
                          <Star
                            size={18}
                            fill={favorite ? "currentColor" : "none"}
                          />
                        </button>
                      </div>
                      <div className="minutes-ata-card-title">
                        <div className="minutes-ata-mark">
                          <FileSearch size={17} />
                        </div>
                        <div>
                          <h3>Ata {ata.numero_ata || "sem número"}</h3>
                          <p>{supplierName(ata.fornecedor_id)}</p>
                        </div>
                      </div>
                      <span className={statusClass(ata.situacao)}>
                        {statusLabel(ata.situacao)}
                      </span>
                      {expiring && (
                        <div className="minutes-expiry-alert">
                          <AlertTriangle size={14} /> Vence nos próximos 90 dias
                        </div>
                      )}
                      <p className="minutes-card-object">
                        {ata.objeto || "Objeto não informado."}
                      </p>
                      <div className="minutes-card-meta">
                        <span>
                          <strong>{itemsCount}</strong> item(ns)
                        </span>
                        <span>
                          Vigência até{" "}
                          <strong>{formatDate(ata.data_fim_vigencia)}</strong>
                        </span>
                      </div>
                      <div className="minutes-card-balance">
                        <div>
                          <span>Saldo disponível</span>
                          <strong>{formatMoney(totals.saldo)}</strong>
                        </div>
                        <div>
                          <span>Consumido</span>
                          <strong>{formatMoney(consumed)}</strong>
                        </div>
                      </div>
                      <div className="minutes-balance-bar">
                        <span style={{ width: `${consumedPercent}%` }} />
                      </div>
                      <div className="minutes-card-footer">
                        <span>{formatMoney(ata.valor_global)} contratado</span>
                        <button
                          type="button"
                          onClick={event => {
                            event.stopPropagation();
                            openDetail(ata.id);
                          }}
                        >
                          Ver detalhes <ChevronRight size={14} />
                        </button>
                      </div>
                    </article>
                  ) : (
                    <article
                      key={ata.id}
                      className={`minutes-list-row ${selected?.id === ata.id ? "is-selected" : ""}`}
                      onClick={() => openDetail(ata.id)}
                    >
                      <div className="minutes-list-row-main">
                        <div className="minutes-ata-mark">
                          <FileSearch size={17} />
                        </div>
                        <div>
                          <strong>Ata {ata.numero_ata || "sem número"}</strong>
                          <span>{supplierName(ata.fornecedor_id)}</span>
                          <small>{ata.objeto || "Objeto não informado"}</small>
                        </div>
                      </div>
                      <div className="minutes-list-row-side">
                        <button
                          type="button"
                          className={`minutes-favorite-button ${favorite ? "is-favorite" : ""}`}
                          onClick={event => {
                            event.stopPropagation();
                            void toggleFavorite(ata.id);
                          }}
                          aria-label={
                            favorite
                              ? "Remover ata das favoritas"
                              : "Adicionar ata às favoritas"
                          }
                        >
                          <Star
                            size={16}
                            fill={favorite ? "currentColor" : "none"}
                          />
                        </button>
                        <span className={statusClass(ata.situacao)}>
                          {statusLabel(ata.situacao)}
                        </span>
                        <small>
                          Vigência até {formatDate(ata.data_fim_vigencia)}
                        </small>
                        <ChevronRight size={16} />
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
