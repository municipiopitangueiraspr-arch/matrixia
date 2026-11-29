import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FilePlus2,
  ListFilter,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { useMemo, useState } from "react";
import type {
  Ata,
  AtasWorkspaceData,
  ImportacaoAta,
  ItemAta,
} from "@/lib/atas";
import { formatDate, formatMoney, formatNumber } from "@/lib/atas";
import { callAtaRpc, createAtaWithItems } from "@/lib/atasOperations";
import { supabase } from "@/lib/supabase";

type ItemRow = {
  item_numero: string;
  descricao: string;
  unidade_medida: string;
  quantidade_contratada: number;
  valor_unitario: number;
  lote_numero: string;
  item_ata_id?: number;
};

type Props = {
  data: AtasWorkspaceData;
  busy: boolean;
  onRefresh: () => void;
  onFeedback: (message: string, error?: boolean) => void;
};

const emptyItem = (): ItemRow => ({
  item_numero: "",
  descricao: "",
  unidade_medida: "UN",
  quantidade_contratada: 1,
  valor_unitario: 0,
  lote_numero: "",
});

const itemSnapshot = (item: ItemAta) => ({
  item_ata_id: item.id,
  item_numero: item.item_numero,
  descricao: item.descricao,
  unidade_medida: item.unidade_medida,
  quantidade_contratada: item.quantidade_contratada,
  valor_unitario: item.valor_unitario,
  valor_total: item.valor_total,
});

const ataSnapshot = (ata: Ata) => ({
  numero_ata: ata.numero_ata,
  processo_administrativo: ata.processo_administrativo,
  numero_pregao: ata.numero_pregao,
  objeto: ata.objeto,
  data_assinatura: ata.data_assinatura,
  data_inicio_vigencia: ata.data_inicio_vigencia,
  data_fim_vigencia: ata.data_fim_vigencia,
  valor_global: ata.valor_global,
});

const toFormItem = (item: ItemRow) => ({
  item_ata_id: item.item_ata_id,
  item_numero: item.item_numero.trim(),
  descricao: item.descricao.trim(),
  unidade_medida: item.unidade_medida.trim(),
  quantidade_contratada: Number(item.quantidade_contratada),
  valor_unitario: Number(item.valor_unitario),
  valor_total: Number(item.quantidade_contratada) * Number(item.valor_unitario),
  lote_numero: item.lote_numero.trim() || null,
});

function draftItemToForm(item: Record<string, unknown>): ItemRow {
  return {
    item_ata_id: item.item_ata_id ? Number(item.item_ata_id) : undefined,
    item_numero: String(item.item_numero || ""),
    descricao: String(item.descricao || ""),
    unidade_medida: String(item.unidade_medida || "UN"),
    quantidade_contratada: Number(item.quantidade_contratada || 0),
    valor_unitario: Number(item.valor_unitario || 0),
    lote_numero: String(item.lote_numero || ""),
  };
}

export function ProcurementRegistrationPage({
  data,
  busy,
  onRefresh,
  onFeedback,
}: Props) {
  const [editing, setEditing] = useState<number | null>(null);
  const [number, setNumber] = useState("");
  const [process, setProcess] = useState("");
  const [pregao, setPregao] = useState("");
  const [object, setObject] = useState("");
  const [modalidade, setModalidade] = useState("PREGÃO ELETRÔNICO");
  const [supplier, setSupplier] = useState("");
  const [orgao, setOrgao] = useState("");
  const [signed, setSigned] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [situation, setSituation] = useState("ATIVA");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<ItemRow[]>([emptyItem()]);
  const [selectedImport, setSelectedImport] = useState<string | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("TODAS");

  const total = useMemo(
    () =>
      items.reduce(
        (sum, item) =>
          sum +
          Number(item.quantidade_contratada || 0) *
            Number(item.valor_unitario || 0),
        0
      ),
    [items]
  );

  const filteredAtas = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("pt-BR");
    return data.atas.filter(ata => {
      const supplierName =
        data.fornecedores.find(value => value.id === ata.fornecedor_id)
          ?.nome_fantasia || "";
      const matchesQuery =
        !normalized ||
        `${ata.numero_ata} ${ata.objeto || ""} ${supplierName}`
          .toLocaleLowerCase("pt-BR")
          .includes(normalized);
      const matchesStatus =
        statusFilter === "TODAS" || ata.situacao === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [data.atas, data.fornecedores, query, statusFilter]);

  const reset = () => {
    setEditing(null);
    setNumber("");
    setProcess("");
    setPregao("");
    setObject("");
    setModalidade("PREGÃO ELETRÔNICO");
    setSupplier("");
    setOrgao("");
    setSigned("");
    setStart("");
    setEnd("");
    setSituation("ATIVA");
    setNotes("");
    setItems([emptyItem()]);
    setSelectedImport(null);
  };

  const applyAta = (ata: Ata, draft?: ImportacaoAta) => {
    const values = (draft?.dados || {}) as Record<string, unknown>;
    setEditing(ata.id);
    setNumber(String(values.numero_ata ?? ata.numero_ata ?? ""));
    setProcess(
      String(
        values.processo_administrativo ?? ata.processo_administrativo ?? ""
      )
    );
    setPregao(String(values.numero_pregao ?? ata.numero_pregao ?? ""));
    setObject(String(values.objeto ?? ata.objeto ?? ""));
    setModalidade(
      String(values.modalidade ?? ata.modalidade ?? "PREGÃO ELETRÔNICO")
    );
    setSupplier(String(values.fornecedor_id ?? ata.fornecedor_id ?? ""));
    setOrgao(
      String(values.orgao_responsavel_id ?? ata.orgao_responsavel_id ?? "")
    );
    setSigned(String(values.data_assinatura ?? ata.data_assinatura ?? ""));
    setStart(
      String(values.data_inicio_vigencia ?? ata.data_inicio_vigencia ?? "")
    );
    setEnd(String(values.data_fim_vigencia ?? ata.data_fim_vigencia ?? ""));
    setSituation(String(values.situacao ?? ata.situacao ?? "ATIVA"));
    setNotes(String(values.observacoes ?? ata.observacoes ?? ""));
    const draftItems = draft?.itens?.map(draftItemToForm) || [];
    setItems(
      draftItems.length
        ? draftItems
        : data.itens
            .filter(item => item.ata_id === ata.id)
            .map(item => ({
              ...draftItemToForm(itemSnapshot(item)),
              lote_numero: "",
            }))
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const editAta = (id: number) => {
    const ata = data.atas.find(value => value.id === id);
    if (!ata) return;
    setSelectedImport(null);
    applyAta(ata);
  };

  const openReview = (row: ImportacaoAta) => {
    if (!row.ata_id)
      return onFeedback(
        "Esta revisão não está vinculada a uma ata oficial e precisa ser regularizada no backend antes da publicação.",
        true
      );
    const ata = data.atas.find(value => value.id === row.ata_id);
    if (!ata)
      return onFeedback(
        "A ata vinculada à revisão não está disponível no escopo municipal atual.",
        true
      );
    setSelectedImport(row.id);
    applyAta(ata, row);
    onFeedback(
      `Revisão ${row.id.slice(0, 8)} carregada. Salve as alterações para mantê-la em revisão.`
    );
  };

  const ataPayload = () => ({
    numero_ata: number.trim(),
    processo_administrativo: process.trim() || null,
    numero_pregao: pregao.trim() || null,
    objeto: object.trim(),
    data_assinatura: signed || null,
    data_inicio_vigencia: start,
    data_fim_vigencia: end,
    valor_global: total,
    fornecedor_id: Number(supplier),
    modalidade,
    situacao: situation,
    observacoes: notes.trim() || null,
    orgao_responsavel_id: Number(orgao),
  });

  const validateForm = () => {
    if (
      !number.trim() ||
      !object.trim() ||
      !supplier ||
      !orgao ||
      !start ||
      !end ||
      !items.length
    )
      return "Preencha número, objeto, fornecedor, órgão, vigência e pelo menos um item.";
    if (end < start)
      return "A data final não pode ser anterior ao início da vigência.";
    if (
      items.some(
        item =>
          !item.item_numero.trim() ||
          !item.descricao.trim() ||
          !item.unidade_medida.trim() ||
          !Number.isFinite(item.quantidade_contratada) ||
          item.quantidade_contratada <= 0 ||
          !Number.isFinite(item.valor_unitario) ||
          item.valor_unitario < 0
      )
    )
      return "Revise os itens: número, descrição, unidade, quantidade e valor são obrigatórios.";
    const numbers = items.map(item =>
      item.item_numero.trim().toLocaleLowerCase("pt-BR")
    );
    if (new Set(numbers).size !== numbers.length)
      return "Não repita o número de um item na mesma ata.";
    return null;
  };

  const saveReviewDraft = async () => {
    if (!selectedImport) return false;
    const row = data.importacoes.find(value => value.id === selectedImport);
    if (!row) throw new Error("Revisão de importação não encontrada.");
    const ata = editing ? data.atas.find(value => value.id === editing) : null;
    const base = row.dados._base_ata || (ata ? ataSnapshot(ata) : {});
    await callAtaRpc("compras_salvar_rascunho_ata_importacao", {
      p_importacao_id: row.id,
      p_dados: { ...ataPayload(), _base_ata: base },
      p_itens: items.map(item => ({
        ...toFormItem(item),
        _base: item.item_ata_id
          ? data.itens.find(value => value.id === item.item_ata_id)
            ? itemSnapshot(
                data.itens.find(
                  value => value.id === item.item_ata_id
                ) as ItemAta
              )
            : {}
          : {},
      })),
      p_pendencias: row.pendencias,
      p_status: "EM_REVISAO",
    });
    return true;
  };

  const save = async () => {
    const validation = validateForm();
    if (validation) return onFeedback(validation, true);
    try {
      if (selectedImport) {
        await saveReviewDraft();
        onFeedback(
          "Revisão salva. A ata oficial ainda não foi alterada; valide e publique quando estiver pronta."
        );
      } else if (editing) {
        const result = await callAtaRpc<{
          id: number;
          itens_criados: number;
          itens_atualizados: number;
        }>("compras_atualizar_ata_com_itens", {
          p_ata_id: editing,
          p_ata: ataPayload(),
          p_itens: items.map(toFormItem),
        });
        onFeedback(
          `Ata atualizada com segurança: ${result.itens_atualizados || 0} item(ns) revisado(s) e ${result.itens_criados || 0} novo(s).`
        );
      } else {
        const created = await createAtaWithItems(
          ataPayload(),
          items.map(toFormItem)
        );
        onFeedback(
          `Ata criada com sucesso (ID ${created.id}) e itens gravados em transação.`
        );
      }
      reset();
      onRefresh();
    } catch (error) {
      onFeedback(
        error instanceof Error
          ? error.message
          : "O cadastro foi recusado pelo Supabase.",
        true
      );
    }
  };

  const uploadOriginal = async (file: File | undefined) => {
    if (!file) return;
    if (!editing)
      return onFeedback(
        "Para iniciar uma importação assistida, selecione ou salve primeiro a ata que receberá o documento original.",
        true
      );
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
      return onFeedback("O arquivo deve ter entre 1 byte e 25 MB.", true);
    if (file.type && !allowed.includes(file.type))
      return onFeedback(
        "Formato não permitido. Use PDF, Word, Excel, PNG ou JPEG.",
        true
      );
    setReviewBusy(true);
    const ata = data.atas.find(value => value.id === editing);
    const path = `${ata?.municipio_id}/ATA/${editing}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
    try {
      const upload = await supabase.storage
        .from("compras-documentos")
        .upload(path, file, {
          upsert: false,
          contentType: file.type || "application/octet-stream",
        });
      if (upload.error) throw upload.error;
      try {
        const registered = await callAtaRpc<Record<string, unknown>>(
          "compras_registrar_documento",
          {
            p_entidade: "ATA",
            p_entidade_id: String(editing),
            p_nome_arquivo: file.name,
            p_storage_path: path,
            p_mime_type: file.type || "application/octet-stream",
            p_tamanho_bytes: file.size,
          }
        );
        const documentoId = String(registered?.id || "");
        if (!documentoId)
          throw new Error(
            "O Supabase não retornou o identificador do documento."
          );
        const baseAta = ata ? ataSnapshot(ata) : {};
        const draft = await callAtaRpc<string>(
          "compras_criar_rascunho_ata_importacao",
          {
            p_documento_id: documentoId,
            p_ata_id: editing,
            p_dados: { ...ataPayload(), _base_ata: baseAta },
            p_itens: items.map(item => ({
              ...toFormItem(item),
              _base: item.item_ata_id
                ? data.itens.find(value => value.id === item.item_ata_id) || {}
                : {},
            })),
            p_pendencias: [
              "Confirme os campos extraídos contra o arquivo original antes de validar.",
            ],
          }
        );
        setSelectedImport(String(draft));
        onFeedback(
          "Documento original preservado e revisão criada. Revise os campos, salve e valide antes de publicar."
        );
      } catch (reason) {
        await supabase.storage.from("compras-documentos").remove([path]);
        throw reason;
      }
      onRefresh();
    } catch (error) {
      onFeedback(
        error instanceof Error
          ? error.message
          : "O documento não foi registrado.",
        true
      );
    } finally {
      setReviewBusy(false);
    }
  };

  const validateReview = async (row: ImportacaoAta) => {
    if (row.pendencias.length)
      return onFeedback(
        "Resolva ou remova todas as pendências antes de validar a revisão.",
        true
      );
    if (!row.itens.length || !row.dados.numero_ata || !row.dados.objeto)
      return onFeedback(
        "A revisão precisa conter número, objeto e pelo menos um item antes da validação.",
        true
      );
    setReviewBusy(true);
    try {
      await callAtaRpc("compras_salvar_rascunho_ata_importacao", {
        p_importacao_id: row.id,
        p_dados: row.dados,
        p_itens: row.itens,
        p_pendencias: [],
        p_status: "VALIDADO",
      });
      onFeedback(
        "Revisão validada; a publicação continua bloqueada até a confirmação explícita."
      );
      onRefresh();
    } catch (error) {
      onFeedback(
        error instanceof Error
          ? error.message
          : "A revisão foi recusada pelo Supabase.",
        true
      );
    } finally {
      setReviewBusy(false);
    }
  };

  const analyzeAndPublish = async (row: ImportacaoAta) => {
    setReviewBusy(true);
    try {
      const result = await callAtaRpc<{
        ok: boolean;
        conflitos?: Array<Record<string, unknown>>;
      }>("compras_analisar_publicacao_ata_importacao", {
        p_importacao_id: row.id,
      });
      const conflicts = result.conflitos || [];
      const summary = conflicts.length
        ? `Foram detectados ${conflicts.length} conflito(s) desde a revisão. A publicação confirmará os valores revisados.\n\n${conflicts.map(item => `${String(item.campo)}: atual=${String(item.atual ?? "vazio")} → proposto=${String(item.proposto ?? "vazio")}`).join("\n")}`
        : "Publicar os dados revisados na ata e nos itens vinculados? Esta ação é transacional, auditada e não altera saldos consumidos ou reservados.";
      if (!window.confirm(summary)) return;
      await callAtaRpc("compras_publicar_ata_importacao", {
        p_importacao_id: row.id,
        p_confirmar: true,
        p_conflitos_confirmados: conflicts,
      });
      onFeedback(
        "Revisão publicada; ata, itens e histórico foram atualizados pelo Supabase."
      );
      onRefresh();
    } catch (error) {
      onFeedback(
        error instanceof Error
          ? error.message
          : "A publicação foi recusada; verifique conflitos e permissões.",
        true
      );
    } finally {
      setReviewBusy(false);
    }
  };

  const updateItem = (index: number, patch: Partial<ItemRow>) =>
    setItems(current =>
      current.map((row, itemIndex) =>
        itemIndex === index ? { ...row, ...patch } : row
      )
    );
  const supplierName = (id: number | null) =>
    data.fornecedores.find(value => value.id === id)?.nome_fantasia ||
    data.fornecedores.find(value => value.id === id)?.razao_social ||
    "Fornecedor não informado";
  const selectedReview = selectedImport
    ? data.importacoes.find(row => row.id === selectedImport)
    : null;

  return (
    <div className="proc-page">
      <div className="proc-page-heading">
        <div>
          <span className="section-kicker">
            Gestão cadastral · fluxo oficial
          </span>
          <h1>
            {editing
              ? selectedImport
                ? "Revisar importação"
                : "Editar ata"
              : "Cadastrar ata"}
          </h1>
          <p>
            {selectedImport
              ? "A prévia fica em staging até a validação e a publicação confirmada."
              : "Cadastre, edite e documente atas sem gravar estados oficiais diretamente pelo navegador."}
          </p>
        </div>
        <div className="proc-actions">
          <span className="proc-tag proc-tag--neutral">
            <ClipboardList size={13} /> {data.atas.length} atas
          </span>
          <label className="proc-button">
            <Upload size={15} /> Importar documento
            <input
              type="file"
              hidden
              accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
              onChange={event => {
                void uploadOriginal(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
        </div>
      </div>

      <section className="proc-form-section">
        <div className="proc-form-section-head">
          <div>
            <span>Catálogo de atas</span>
            <strong>Localize uma ata para editar ou iniciar uma revisão</strong>
          </div>
          <button type="button" className="proc-button" onClick={reset}>
            <Plus size={15} /> Novo cadastro
          </button>
        </div>
        <div className="proc-toolbar">
          <label className="proc-search">
            <Search size={16} />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Buscar por número, objeto ou fornecedor"
            />
          </label>
          <label>
            <ListFilter size={14} /> Situação
            <select
              value={statusFilter}
              onChange={event => setStatusFilter(event.target.value)}
            >
              <option>TODAS</option>
              <option>ATIVA</option>
              <option>PROXIMA</option>
              <option>SUSPENSA</option>
              <option>ENCERRADA</option>
            </select>
          </label>
          <span className="proc-count">{filteredAtas.length} resultado(s)</span>
        </div>
        <div className="proc-table-wrap">
          <table className="proc-table">
            <thead>
              <tr>
                <th>Ata</th>
                <th>Fornecedor</th>
                <th>Vigência</th>
                <th>Itens</th>
                <th>Valor calculado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filteredAtas.slice(0, 80).map(ata => {
                const ataItems = data.itens.filter(
                  item => item.ata_id === ata.id
                );
                return (
                  <tr key={ata.id}>
                    <td>
                      <strong>{ata.numero_ata}</strong>
                      <small>{ata.objeto || "Objeto não informado"}</small>
                      <span className="proc-tag proc-tag--neutral">
                        {ata.situacao || "SEM SITUAÇÃO"}
                      </span>
                    </td>
                    <td>{supplierName(ata.fornecedor_id)}</td>
                    <td>
                      {formatDate(ata.data_inicio_vigencia)} →{" "}
                      {formatDate(ata.data_fim_vigencia)}
                    </td>
                    <td>
                      {ataItems.length} ·{" "}
                      {formatNumber(
                        ataItems.reduce(
                          (sum, item) =>
                            sum + Number(item.quantidade_contratada || 0),
                          0
                        )
                      )}
                    </td>
                    <td>
                      {formatMoney(
                        ataItems.reduce(
                          (sum, item) => sum + Number(item.valor_total || 0),
                          0
                        )
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="proc-button proc-button--small"
                        onClick={() => editAta(ata.id)}
                      >
                        <Edit3 size={14} /> Editar
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!filteredAtas.length && (
            <div className="proc-empty">
              Nenhuma ata corresponde aos filtros autorizados pelo Supabase.
            </div>
          )}
        </div>
      </section>

      <section className="proc-form-section">
        <div className="proc-form-section-head">
          <div>
            <span>
              {selectedImport
                ? "Revisão em staging"
                : editing
                  ? "Edição transacional"
                  : "Novo registro"}
            </span>
            <strong>Dados principais, fornecedor e vigência</strong>
          </div>
          {editing && (
            <button type="button" className="proc-button" onClick={reset}>
              <RefreshCw size={14} /> Cancelar edição
            </button>
          )}
        </div>
        <div className="proc-form-grid">
          <label>
            Número da ata *
            <input
              value={number}
              onChange={event => setNumber(event.target.value)}
              placeholder="ARP 001/2026"
            />
          </label>
          <label>
            Processo administrativo
            <input
              value={process}
              onChange={event => setProcess(event.target.value)}
            />
          </label>
          <label>
            Número do pregão
            <input
              value={pregao}
              onChange={event => setPregao(event.target.value)}
            />
          </label>
          <label>
            Modalidade
            <select
              value={modalidade}
              onChange={event => setModalidade(event.target.value)}
            >
              <option>PREGÃO ELETRÔNICO</option>
              <option>PREGÃO PRESENCIAL</option>
              <option>CONCORRÊNCIA</option>
              <option>DISPENSA</option>
            </select>
          </label>
          <label>
            Fornecedor *
            <select
              value={supplier}
              onChange={event => setSupplier(event.target.value)}
            >
              <option value="">Selecione</option>
              {data.fornecedores.map(item => (
                <option key={item.id} value={item.id}>
                  {item.nome_fantasia || item.razao_social} · {item.cnpj}
                </option>
              ))}
            </select>
          </label>
          <label>
            Órgão responsável *
            <select
              value={orgao}
              onChange={event => setOrgao(event.target.value)}
            >
              <option value="">Selecione</option>
              {data.orgaos.map(item => (
                <option key={item.id} value={item.id}>
                  {item.nome}
                </option>
              ))}
            </select>
          </label>
          <label>
            Data de assinatura
            <input
              type="date"
              value={signed}
              onChange={event => setSigned(event.target.value)}
            />
          </label>
          <label>
            Início da vigência *
            <input
              type="date"
              value={start}
              onChange={event => setStart(event.target.value)}
            />
          </label>
          <label>
            Fim da vigência *
            <input
              type="date"
              value={end}
              onChange={event => setEnd(event.target.value)}
            />
          </label>
          <label>
            Situação
            <select
              value={situation}
              onChange={event => setSituation(event.target.value)}
            >
              <option>ATIVA</option>
              <option>PROXIMA</option>
              <option>SUSPENSA</option>
              <option>ENCERRADA</option>
            </select>
          </label>
          <label className="proc-field-wide">
            Objeto *
            <textarea
              rows={3}
              value={object}
              onChange={event => setObject(event.target.value)}
              placeholder="Descreva o objeto completo da ata"
            />
          </label>
          <label className="proc-field-wide">
            Observações
            <textarea
              rows={2}
              value={notes}
              onChange={event => setNotes(event.target.value)}
            />
          </label>
        </div>
      </section>

      <section className="proc-form-section">
        <div className="proc-form-section-head">
          <div>
            <span>Composição contratual</span>
            <strong>
              {items.length} item(ns) · total calculado {formatMoney(total)}
            </strong>
          </div>
          <button
            type="button"
            className="proc-button"
            onClick={() => setItems(current => [...current, emptyItem()])}
          >
            <Plus size={15} /> Adicionar item
          </button>
        </div>
        <div className="proc-items-editor">
          {items.map((item, index) => (
            <div
              className="proc-item-editor"
              key={`${item.item_ata_id || "novo"}-${index}`}
            >
              <span className="proc-item-index">{index + 1}</span>
              <label>
                Item *
                <input
                  value={item.item_numero}
                  onChange={event =>
                    updateItem(index, { item_numero: event.target.value })
                  }
                />
              </label>
              <label>
                Descrição *
                <input
                  value={item.descricao}
                  onChange={event =>
                    updateItem(index, { descricao: event.target.value })
                  }
                />
              </label>
              <label>
                Unidade *
                <input
                  value={item.unidade_medida}
                  onChange={event =>
                    updateItem(index, { unidade_medida: event.target.value })
                  }
                />
              </label>
              <label>
                Quantidade *
                <input
                  type="number"
                  min="0.0001"
                  step="any"
                  value={item.quantidade_contratada}
                  onChange={event =>
                    updateItem(index, {
                      quantidade_contratada: Number(event.target.value),
                    })
                  }
                />
              </label>
              <label>
                Valor unitário *
                <input
                  type="number"
                  min="0"
                  step="0.0001"
                  value={item.valor_unitario}
                  onChange={event =>
                    updateItem(index, {
                      valor_unitario: Number(event.target.value),
                    })
                  }
                />
              </label>
              <label>
                Lote
                <input
                  value={item.lote_numero}
                  onChange={event =>
                    updateItem(index, { lote_numero: event.target.value })
                  }
                />
              </label>
              <strong>
                {formatMoney(item.quantidade_contratada * item.valor_unitario)}
              </strong>
              <button
                type="button"
                className="proc-icon-button"
                onClick={() =>
                  setItems(current =>
                    current.length === 1
                      ? current
                      : current.filter((_, itemIndex) => itemIndex !== index)
                  )
                }
                aria-label="Remover item"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
        <div className="proc-sticky-actions">
          <button type="button" className="proc-button" onClick={reset}>
            Limpar
          </button>
          <button
            type="button"
            className="proc-primary"
            onClick={() => void save()}
            disabled={busy || reviewBusy}
          >
            <Save size={16} />{" "}
            {selectedImport
              ? "Salvar revisão"
              : editing
                ? "Salvar edição"
                : "Salvar ata e itens"}
          </button>
        </div>
      </section>

      <section className="proc-form-section">
        <div className="proc-form-section-head">
          <div>
            <span>Importações e revisões</span>
            <strong>
              Documento original, validação e publicação controlada
            </strong>
          </div>
          <span className="proc-count">
            {data.importacoes.length} registro(s)
          </span>
        </div>
        <div className="proc-review-list">
          {data.importacoes.slice(0, 20).map(row => (
            <article
              className={`proc-review-card${selectedImport === row.id ? " is-selected" : ""}`}
              key={row.id}
            >
              <div>
                <strong>
                  {data.atas.find(ata => ata.id === row.ata_id)?.numero_ata ||
                    `Revisão ${row.id.slice(0, 8)}`}
                </strong>
                <small>
                  {formatDate(row.updated_at)} · {row.status} ·{" "}
                  {row.itens.length} item(ns)
                </small>
                {row.pendencias.length > 0 && (
                  <span className="proc-tag proc-tag--warning">
                    <AlertTriangle size={13} /> {row.pendencias.length}{" "}
                    pendência(s)
                  </span>
                )}
              </div>
              <div className="proc-actions">
                <button
                  type="button"
                  className="proc-button proc-button--small"
                  onClick={() => openReview(row)}
                >
                  <FilePlus2 size={14} /> Revisar
                </button>
                {["RASCUNHO", "EM_REVISAO"].includes(row.status) && (
                  <button
                    type="button"
                    className="proc-button proc-button--small"
                    onClick={() => void validateReview(row)}
                    disabled={reviewBusy}
                  >
                    <CheckCircle2 size={14} /> Validar
                  </button>
                )}
                {row.status === "VALIDADO" && (
                  <>
                    <button
                      type="button"
                      className="proc-button proc-button--small"
                      onClick={() => void analyzeAndPublish(row)}
                      disabled={reviewBusy}
                    >
                      <ShieldCheck size={14} /> Analisar e publicar
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
          {!data.importacoes.length && (
            <div className="proc-empty">
              Nenhuma revisão de importação no município autorizado.
            </div>
          )}
        </div>
        {selectedReview && (
          <div className="minutes-operation-note">
            <ShieldCheck size={15} />
            <span>
              Revisão selecionada: {selectedReview.id.slice(0, 8)}. A ata
              oficial só muda após a RPC de publicação e a confirmação humana.
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
