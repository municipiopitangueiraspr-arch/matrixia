import { ClipboardList, Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import type { AtasWorkspaceData } from "@/lib/atas";
import { formatMoney, formatNumber } from "@/lib/atas";
import { createPedidoDraft } from "@/lib/atasOperations";

type CartRow = { itemId: number; quantidade: number; local: string };
type Props = { data: AtasWorkspaceData; busy: boolean; onRefresh: () => void; onFeedback: (message: string, error?: boolean) => void };

export function ProcurementCartPage({ data, busy, onRefresh, onFeedback }: Props) {
  const [rows, setRows] = useState<CartRow[]>([]);
  const [ataId, setAtaId] = useState("");
  const [itemId, setItemId] = useState("");
  const [orgaoId, setOrgaoId] = useState(String(data.orgaos[0]?.id || ""));
  const [unitId, setUnitId] = useState(data.unidades[0]?.id || "");
  const [number, setNumber] = useState(`PED-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}`);
  const [local, setLocal] = useState("");
  const [dataPrevistaEntrega, setDataPrevistaEntrega] = useState("");
  const availableItems = data.itens.filter((item) => !ataId || String(item.ata_id) === ataId);
  const selectedItems = rows.map((row) => ({ row, item: data.itens.find((item) => item.id === row.itemId), ata: data.atas.find((ata) => ata.id === data.itens.find((item) => item.id === row.itemId)?.ata_id) })).filter((value) => value.item);
  const total = selectedItems.reduce((sum, { row, item }) => sum + row.quantidade * Number(item?.valor_unitario || 0), 0);
  const add = () => { const item = data.itens.find((value) => value.id === Number(itemId)); if (!item) return onFeedback("Selecione um item válido.", true); if (rows.some((row) => row.itemId === item.id)) return onFeedback("Esse item já está no carrinho.", true); setRows((current) => [...current, { itemId: item.id, quantidade: 1, local }]); setItemId(""); };
  const finish = async () => {
    if (!rows.length || !orgaoId || !unitId || !number.trim()) return onFeedback("Informe número, órgão, unidade e pelo menos um item.", true);
    const firstAta = data.atas.find((ata) => ata.id === data.itens.find((item) => item.id === rows[0].itemId)?.ata_id);
    if (!firstAta || rows.some((row) => data.itens.find((item) => item.id === row.itemId)?.ata_id !== firstAta.id)) return onFeedback("A RPC de pedido aceita uma ata por pedido; finalize cada ata separadamente.", true);
    if (rows.some((row) => row.quantidade <= 0 || row.quantidade > Number(data.itens.find((item) => item.id === row.itemId)?.saldo_quantidade || 0))) return onFeedback("Há quantidade maior que o saldo disponível.", true);
    try {
      const unit = data.unidades.find((value) => value.id === unitId);
      await createPedidoDraft({ numero: number.trim(), ata: firstAta, orgaoId: Number(orgaoId), unidadeId: unitId, unidadeLegado: unit?.legacy_unidade_id, localEntrega: local, dataPrevistaEntrega: dataPrevistaEntrega || null, itens: rows.map((row) => ({ itemAtaId: row.itemId, quantidade: row.quantidade, lote: row.local || local })) });
      onFeedback("Pedido criado em rascunho com reserva inicial."); setRows([]); onRefresh();
    } catch (error) { onFeedback(error instanceof Error ? error.message : "O pedido foi recusado pelo Supabase.", true); }
  };
  return <div className="proc-page"><div className="proc-page-heading"><div><span className="section-kicker">Solicitação de consumo</span><h1>Meu carrinho</h1><p>Monte uma solicitação por ata, revise saldo e finalize em pedido rascunho.</p></div><div className="proc-heading-stat"><ShoppingCart size={18}/><strong>{rows.length}</strong><span>itens selecionados</span></div></div><div className="proc-form-grid"><label>Ata<select value={ataId} onChange={(e) => { setAtaId(e.target.value); setItemId(""); }}><option value="">Selecione uma ata</option>{data.atas.map((ata) => <option key={ata.id} value={ata.id}>{ata.numero_ata} · {ata.objeto || "sem objeto"}</option>)}</select></label><label>Item<select value={itemId} onChange={(e) => setItemId(e.target.value)}><option value="">Selecione um item</option>{availableItems.map((item) => <option key={item.id} value={item.id}>{item.item_numero} · {item.descricao} · saldo {formatNumber(item.saldo_quantidade)}</option>)}</select></label><label>Órgão solicitante<select value={orgaoId} onChange={(e) => setOrgaoId(e.target.value)}>{data.orgaos.map((orgao) => <option key={orgao.id} value={orgao.id}>{orgao.nome}</option>)}</select></label><label>Unidade organizacional<select value={unitId} onChange={(e) => setUnitId(e.target.value)}>{data.unidades.map((unit) => <option key={unit.id} value={unit.id}>{unit.nome}</option>)}</select></label><label>Número do pedido<input value={number} onChange={(e) => setNumber(e.target.value)} /></label><label>Local de entrega<input value={local} onChange={(e) => setLocal(e.target.value)} placeholder="Almoxarifado, escola ou unidade" /></label><label>Data prevista de entrega<input type="date" value={dataPrevistaEntrega} onChange={(e) => setDataPrevistaEntrega(e.target.value)} /></label><button className="proc-button proc-button--add" onClick={add}><Plus size={15}/> Adicionar ao carrinho</button></div><div className="proc-cart-list">{selectedItems.map(({ row, item, ata }) => <article className="proc-cart-row" key={row.itemId}><div><strong>{item?.item_numero} · {item?.descricao}</strong><span>{ata?.numero_ata} · saldo disponível {formatNumber(item?.saldo_quantidade)} · {formatMoney(item?.valor_unitario)}</span></div><div className="proc-quantity"><button onClick={() => setRows((current) => current.map((entry) => entry.itemId === row.itemId ? { ...entry, quantidade: Math.max(1, entry.quantidade - 1) } : entry))}><Minus size={13}/></button><input type="number" min="1" max={item?.saldo_quantidade} value={row.quantidade} onChange={(e) => setRows((current) => current.map((entry) => entry.itemId === row.itemId ? { ...entry, quantidade: Number(e.target.value) } : entry))}/><button onClick={() => setRows((current) => current.map((entry) => entry.itemId === row.itemId ? { ...entry, quantidade: Math.min(Number(item?.saldo_quantidade || 0), entry.quantidade + 1) } : entry))}><Plus size={13}/></button></div><strong className="proc-cart-value">{formatMoney(row.quantidade * Number(item?.valor_unitario || 0))}</strong><button className="proc-icon-button" onClick={() => setRows((current) => current.filter((entry) => entry.itemId !== row.itemId))}><Trash2 size={15}/></button></article>)}{!rows.length && <div className="proc-empty"><ShoppingCart size={22}/> Adicione itens de uma ata para revisar a solicitação.</div>}</div><div className="proc-cart-summary"><div><span>Total estimado</span><strong>{formatMoney(total)}</strong><small>O valor definitivo será calculado pelo Supabase.</small></div><button className="proc-primary" onClick={finish} disabled={busy || !rows.length}><ClipboardList size={16}/> Finalizar em pedido rascunho</button></div></div>;
}
