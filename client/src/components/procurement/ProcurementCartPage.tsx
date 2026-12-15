import { AlertTriangle, ClipboardList, Minus, Plus, ShoppingCart, Trash2, CheckCircle2, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Ata, AtasWorkspaceData, ItemAta } from "@/lib/atas";
import { formatMoney, formatNumber } from "@/lib/atas";
import { finalizeCart } from "@/lib/atasOperations";
import { loadScalePage } from "@/lib/procurementScale";

type CartRow = { itemId: number; quantidade: number };
type Props = { data: AtasWorkspaceData; busy: boolean; onRefresh: () => void; onFeedback: (message: string, error?: boolean) => void };
type ResolvedRow = { row: CartRow; item: ItemAta; ata: Ata };

export function ProcurementCartPage({ data, busy, onRefresh, onFeedback }: Props) {
  const [rows, setRows] = useState<CartRow[]>([]);
  const [ataId, setAtaId] = useState("");
  const [itemId, setItemId] = useState("");
  const [orgaoId, setOrgaoId] = useState(String(data.orgaos[0]?.id || ""));
  const [unitId, setUnitId] = useState(data.unidades[0]?.id || "");
  const [number, setNumber] = useState(`PED-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}`);
  const [local, setLocal] = useState("");
  const [dataPrevistaEntrega, setDataPrevistaEntrega] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [itemSearch, setItemSearch] = useState("");
  const [serverItems, setServerItems] = useState<ItemAta[]>([]);
  const [serverItemTotal, setServerItemTotal] = useState(0);
  const [serverItemLoading, setServerItemLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setServerItemLoading(true);
    void loadScalePage({
      resource: "itens",
      page: 1,
      pageSize: 100,
      search: itemSearch,
    }).then(result => {
      if (!active) return;
      setServerItems(result.rows);
      setServerItemTotal(result.total);
    }).catch(() => {
      if (active) {
        setServerItems([]);
        setServerItemTotal(0);
      }
    }).finally(() => {
      if (active) setServerItemLoading(false);
    });
    return () => { active = false; };
  }, [itemSearch]);

  const itemSource = useMemo(() => {
    const selected = data.itens.filter(item => rows.some(row => row.itemId === item.id));
    return Array.from(new Map([...serverItems, ...selected].map(item => [item.id, item])).values());
  }, [data.itens, rows, serverItems]);
  const availableItems = itemSource.filter((item) => !ataId || String(item.ata_id) === ataId);
  const selectedItems = useMemo<ResolvedRow[]>(() => rows.flatMap((row) => {
    const item = itemSource.find((value) => value.id === row.itemId);
    const ata = item && data.atas.find((value) => value.id === item.ata_id);
    return item && ata ? [{ row, item, ata }] : [];
  }), [data.atas, itemSource, rows]);
  const grouped = useMemo(() => Array.from(new Map(selectedItems.map((entry) => [entry.ata.id, entry.ata])).values()).map((ata) => ({
    ata,
    entries: selectedItems.filter((entry) => entry.ata.id === ata.id),
  })), [selectedItems]);
  const total = selectedItems.reduce((sum, { row, item }) => sum + row.quantidade * Number(item.valor_unitario || 0), 0);
  const invalidRows = selectedItems.filter(({ row, item }) => !Number.isFinite(row.quantidade) || row.quantidade <= 0 || row.quantidade > Number(item.saldo_quantidade || 0));
  const totalUnits = selectedItems.reduce((sum, { row }) => sum + (Number.isFinite(row.quantidade) ? row.quantidade : 0), 0);
  const unit = data.unidades.find((value) => value.id === unitId);

  const updateQuantity = (item: ItemAta, value: number) => setRows((current) => current.map((entry) => entry.itemId === item.id ? { ...entry, quantidade: Math.max(0, Math.min(Number(item.saldo_quantidade || 0), value)) } : entry));
  const add = () => {
    const item = itemSource.find((value) => value.id === Number(itemId));
    if (!item) return onFeedback("Selecione um item válido.", true);
    if (Number(item.saldo_quantidade || 0) <= 0) return onFeedback("Esse item não possui saldo disponível.", true);
    if (rows.some((row) => row.itemId === item.id)) return onFeedback("Esse item já está no carrinho.", true);
    setRows((current) => [...current, { itemId: item.id, quantidade: 1 }]);
    setItemId("");
  };
  const openReview = () => {
    if (!rows.length) return onFeedback("Adicione pelo menos um item ao carrinho.", true);
    if (!orgaoId || !unitId || !number.trim()) return onFeedback("Informe número, órgão e unidade antes de revisar.", true);
    if (invalidRows.length) return onFeedback("Corrija as quantidades destacadas antes de revisar.", true);
    setReviewOpen(true);
  };
  const finish = async () => {
    if (!rows.length || !orgaoId || !unitId || !number.trim()) return onFeedback("Informe número, órgão, unidade e pelo menos um item.", true);
    if (invalidRows.length) return onFeedback("Há quantidade maior que o saldo disponível ou inválida.", true);
    if (!grouped.length) return onFeedback("Nenhum item válido foi localizado.", true);
    try {
      const result = await finalizeCart(grouped.map((group, index) => ({
        numero: grouped.length > 1 ? `${number.trim()}-${index + 1}` : number.trim(),
        ata: group.ata,
        orgaoId: Number(orgaoId),
        unidadeId: unitId,
        unidadeLegado: unit?.legacy_unidade_id,
        localEntrega: local,
        dataPrevistaEntrega: dataPrevistaEntrega || null,
        itens: group.entries.map(({ row }) => ({ itemAtaId: row.itemId, quantidade: row.quantidade })),
      })));
      onFeedback(`${result.pedidos_criados} pedido(s) criado(s) em rascunho por uma única transação. Nenhuma reserva foi criada antes da aprovação.`);
      setRows([]); setReviewOpen(false); onRefresh();
    } catch (error) {
      onFeedback(error instanceof Error ? error.message : "A finalização foi recusada pelo Supabase. Nenhum pedido parcial deve ser considerado válido; atualize a tela para conferir o snapshot autorizado.", true);
      onRefresh();
    }
  };

  return <div className="proc-page">
    <div className="proc-page-heading"><div><span className="section-kicker">Solicitação de consumo</span><h1>Meu carrinho</h1><p>Monte uma ou mais solicitações, revise os saldos e finalize sem criar reserva antes da aprovação.</p></div><div className="proc-heading-stat"><ShoppingCart size={18}/><strong>{rows.length}</strong><span>itens selecionados</span></div></div>
    <div className="proc-cart-stepper" aria-label="Etapas do carrinho"><span className={!reviewOpen ? "is-active" : "is-done"}><b>1</b> Montar carrinho</span><i>→</i><span className={reviewOpen ? "is-active" : ""}><b>2</b> Revisar e finalizar</span></div>
    {!reviewOpen ? <>
      <div className="proc-form-grid"><label>Ata<select value={ataId} onChange={(event) => { setAtaId(event.target.value); setItemId(""); }}><option value="">Todas as atas</option>{data.atas.map((ata) => <option key={ata.id} value={ata.id}>{ata.numero_ata} · {ata.objeto || "sem objeto"}</option>)}</select></label><label>Buscar item<input value={itemSearch} onChange={(event) => setItemSearch(event.target.value)} placeholder="Número ou descrição" /></label><label>Item<select value={itemId} onChange={(event) => setItemId(event.target.value)}><option value="">{serverItemLoading ? "Consultando itens…" : "Selecione um item"}</option>{availableItems.map((item) => <option key={item.id} value={item.id}>{item.item_numero} · {item.descricao} · saldo {formatNumber(item.saldo_quantidade)}</option>)}</select><small>{serverItemTotal} item(ns) autorizados pelo servidor</small></label><label>Órgão solicitante<select value={orgaoId} onChange={(event) => setOrgaoId(event.target.value)}>{data.orgaos.map((orgao) => <option key={orgao.id} value={orgao.id}>{orgao.nome}</option>)}</select></label><label>Unidade organizacional<select value={unitId} onChange={(event) => setUnitId(event.target.value)}>{data.unidades.map((value) => <option key={value.id} value={value.id}>{value.nome}</option>)}</select></label><label>Número base do pedido<input value={number} onChange={(event) => setNumber(event.target.value)} /></label><label>Local de entrega<input value={local} onChange={(event) => setLocal(event.target.value)} placeholder="Almoxarifado, escola ou unidade" /></label><label>Data prevista de entrega<input type="date" value={dataPrevistaEntrega} onChange={(event) => setDataPrevistaEntrega(event.target.value)} /></label><button type="button" className="proc-button proc-button--add" onClick={add}><Plus size={15}/> Adicionar ao carrinho</button></div>
      <CartList selectedItems={selectedItems} invalidRows={invalidRows} updateQuantity={updateQuantity} remove={(id) => setRows((current) => current.filter((entry) => entry.itemId !== id))} />
      <div className="proc-cart-summary"><div><span>Total estimado · {formatNumber(totalUnits)} unidade(s)</span><strong>{formatMoney(total)}</strong><small>O valor definitivo e a disponibilidade serão revalidados pelo Supabase.</small></div><button type="button" className="proc-primary" onClick={openReview} disabled={busy || !rows.length}><ClipboardList size={16}/> Revisar solicitação</button></div>
    </> : <>
      <section className="proc-cart-review"><header><div><span className="section-kicker">Conferência antes da gravação</span><h2>Revise os pedidos que serão criados</h2><p>Itens de atas diferentes serão separados em pedidos independentes, mantendo o fornecedor e a ata de cada grupo.</p></div><ShieldCheck size={25}/></header><div className="proc-cart-review-grid"><div><span>Órgão solicitante</span><strong>{data.orgaos.find((value) => String(value.id) === orgaoId)?.nome || "Não informado"}</strong></div><div><span>Unidade</span><strong>{unit?.nome || "Não informado"}</strong></div><div><span>Entrega</span><strong>{local || "Local não informado"}</strong></div><div><span>Prazo</span><strong>{dataPrevistaEntrega || "Não informado"}</strong></div></div>{grouped.map((group, index) => <article key={group.ata.id}><div className="proc-cart-review-head"><div><span>Pedido {grouped.length > 1 ? `${index + 1} de ${grouped.length}` : "único"}</span><strong>{group.ata.numero_ata}</strong><small>{group.ata.objeto || "Objeto não informado"}</small></div><b>{formatMoney(group.entries.reduce((sum, entry) => sum + entry.row.quantidade * Number(entry.item.valor_unitario || 0), 0))}</b></div>{group.entries.map(({ row, item }) => <div className="proc-cart-review-item" key={item.id}><span>{item.item_numero} · {item.descricao}</span><b>{formatNumber(row.quantidade)} {item.unidade_medida} · {formatMoney(row.quantidade * Number(item.valor_unitario || 0))}</b></div>)}</article>)}<div className="proc-cart-review-total"><span>Total estimado</span><strong>{formatMoney(total)}</strong></div></section>
      <div className="proc-cart-confirmation"><CheckCircle2 size={17}/><span>Ao confirmar, o backend grava cada rascunho e seus itens em uma chamada transacional. A reserva só ocorre se o pedido for aprovado.</span></div>
      <div className="proc-cart-actions"><button type="button" className="proc-button" onClick={() => setReviewOpen(false)} disabled={busy}>Voltar e editar</button><button type="button" className="proc-primary" onClick={() => void finish()} disabled={busy}><ClipboardList size={16}/> Confirmar e criar rascunho{grouped.length > 1 ? "s" : ""}</button></div>
    </>}
  </div>;
}

function CartList({ selectedItems, invalidRows, updateQuantity, remove }: { selectedItems: ResolvedRow[]; invalidRows: ResolvedRow[]; updateQuantity: (item: ItemAta, value: number) => void; remove: (id: number) => void }) {
  return <div className="proc-cart-list">{selectedItems.map(({ row, item, ata }) => { const invalid = invalidRows.some((entry) => entry.item.id === item.id); return <article className={`proc-cart-row${invalid ? " is-invalid" : ""}`} key={row.itemId}><div><strong>{item.item_numero} · {item.descricao}</strong><span>{ata.numero_ata} · saldo disponível {formatNumber(item.saldo_quantidade)} · {formatMoney(item.valor_unitario)}</span>{invalid && <small className="proc-cart-error"><AlertTriangle size={12}/> Informe uma quantidade entre 1 e {formatNumber(item.saldo_quantidade)}.</small>}</div><div className="proc-quantity"><button type="button" aria-label="Diminuir quantidade" onClick={() => updateQuantity(item, row.quantidade - 1)}><Minus size={13}/></button><input aria-label={`Quantidade de ${item.descricao}`} type="number" min="1" max={item.saldo_quantidade} value={Number.isFinite(row.quantidade) ? row.quantidade : ""} onChange={(event) => updateQuantity(item, Number(event.target.value))}/><button type="button" aria-label="Aumentar quantidade" onClick={() => updateQuantity(item, row.quantidade + 1)}><Plus size={13}/></button></div><strong className="proc-cart-value">{formatMoney(row.quantidade * Number(item.valor_unitario || 0))}</strong><button type="button" className="proc-icon-button" aria-label={`Remover ${item.descricao}`} onClick={() => remove(row.itemId)}><Trash2 size={15}/></button></article>; })}{!selectedItems.length && <div className="proc-empty"><ShoppingCart size={22}/> Adicione itens de qualquer ata para revisar a solicitação.</div>}</div>;
}
