export type JsonObject = Record<string, unknown>;

export type AtaImportItem = {
  item_numero: string;
  descricao: string;
  unidade_medida: string;
  quantidade_contratada: number;
  valor_unitario: number;
  valor_total: number;
  lote_numero: string | null;
  saldo_abertura_quantidade: number | null;
  quantidade_executada_legada: number | null;
  data_saldo_abertura: string | null;
  metadata_origem: JsonObject;
};

export type AtaImportCandidate = {
  versao: "1.0";
  arquivo_origem: string | null;
  dados: JsonObject;
  itens: AtaImportItem[];
  fornecedor: { razao_social: string; cnpj: string };
  orgao_origem: string;
  sourceJson: JsonObject;
};

function asObject(value: unknown, label: string): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} precisa ser um objeto JSON.`);
  }
  return value as JsonObject;
}

function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";
}

function number(value: unknown, label: string): number {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  if (!Number.isFinite(parsed)) throw new Error(`${label} precisa ser numérico.`);
  return parsed;
}

function dateOnly(value: unknown): string | null {
  const candidate = text(value);
  if (!candidate) return null;
  const date = candidate.split("T", 1)[0];
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

export function parseAtaImportJson(input: unknown): AtaImportCandidate {
  const root = asObject(input, "O arquivo");
  if (root.$schema_version !== "1.0") {
    throw new Error("Versão JSON não suportada. Use o formato 1.0.");
  }
  const metadata = asObject(root.metadata, "metadata");
  const header = asObject(root.cabecalho, "cabecalho");
  const supplier = asObject(root.fornecedor, "fornecedor");
  if (!Array.isArray(root.itens) || root.itens.length === 0) {
    throw new Error("O JSON precisa conter ao menos um item.");
  }

  const extractionDate = dateOnly(metadata.data_extracao);
  if (metadata.data_extracao && !extractionDate) {
    throw new Error("metadata.data_extracao precisa ser uma data ISO válida.");
  }

  const items = root.itens.map((value, index): AtaImportItem => {
    const raw = asObject(value, `itens[${index}]`);
    const quantity = number(raw.quantidade_contratada, `itens[${index}].quantidade_contratada`);
    const unitPrice = number(raw.valor_unitario, `itens[${index}].valor_unitario`);
    const opening = raw.quantidade_saldo === null || raw.quantidade_saldo === undefined
      ? null
      : number(raw.quantidade_saldo, `itens[${index}].quantidade_saldo`);
    const executed = raw.quantidade_executada === null || raw.quantidade_executada === undefined
      ? null
      : number(raw.quantidade_executada, `itens[${index}].quantidade_executada`);

    return {
      item_numero: text(raw.numero),
      descricao: text(raw.descricao),
      unidade_medida: text(raw.unidade_medida),
      quantidade_contratada: quantity,
      valor_unitario: unitPrice,
      valor_total: raw.valor_total === null || raw.valor_total === undefined
        ? quantity * unitPrice
        : number(raw.valor_total, `itens[${index}].valor_total`),
      lote_numero: text(raw.lote_numero) || null,
      saldo_abertura_quantidade: opening,
      quantidade_executada_legada: executed,
      data_saldo_abertura: extractionDate,
      metadata_origem: { ...raw },
    };
  });

  const sourceJson = JSON.parse(JSON.stringify(root)) as JsonObject;
  const contractNumber = text(header.numero_contratacao);
  const processNumber = text(header.numero_processo) || text(metadata.processo_origem);
  const obj = text(header.objeto);
  const contractValue = items.reduce((sum, item) => sum + item.valor_total, 0);

  return {
    versao: "1.0",
    arquivo_origem: text(metadata.arquivo_origem) || null,
    sourceJson,
    fornecedor: {
      razao_social: text(supplier.razao_social),
      cnpj: text(supplier.cnpj),
    },
    orgao_origem: text(header.orgao),
    dados: {
      numero_ata: text(header.numero_ata),
      numero_contratacao: contractNumber || null,
      processo_administrativo: processNumber || null,
      numero_pregao: text(header.numero_pregao) || null,
      objeto: obj,
      modalidade: text(header.modalidade) || null,
      forma_julgamento: text(header.forma_julgamento) || null,
      data_homologacao: dateOnly(header.data_homologacao),
      data_assinatura: dateOnly(header.data_assinatura),
      data_inicio_vigencia: dateOnly(header.vigencia_inicio),
      data_fim_vigencia: dateOnly(header.vigencia_fim),
      data_saldo_abertura: extractionDate,
      valor_global: contractValue,
      fornecedor_id: null,
      fornecedor_razao_social_origem: text(supplier.razao_social),
      fornecedor_cnpj_origem: text(supplier.cnpj),
      orgao_responsavel_id: null,
      orgao_origem: text(header.orgao),
      situacao: "ATIVA",
      observacoes: text(root.observacoes) || null,
      metadata_importacao: { ...metadata },
    },
    itens: items,
  };
}

export function validateAtaImportCandidate(
  dados: JsonObject,
  itens: AtaImportItem[],
  tolerance = 0.0001
): string[] {
  const issues: string[] = [];
  if (!text(dados.numero_ata)) issues.push("Informe o número da Ata.");
  if (!text(dados.objeto)) issues.push("Informe o objeto da Ata.");
  if (!Number.isInteger(Number(dados.fornecedor_id)) || Number(dados.fornecedor_id) <= 0) {
    issues.push("Resolva explicitamente o fornecedor antes de validar.");
  }
  if (!Number.isInteger(Number(dados.orgao_responsavel_id)) || Number(dados.orgao_responsavel_id) <= 0) {
    issues.push("Resolva explicitamente o órgão responsável antes de validar.");
  }
  if (!text(dados.data_inicio_vigencia) || !text(dados.data_fim_vigencia)) {
    issues.push("Informe o início e o fim da vigência.");
  } else if (String(dados.data_fim_vigencia) < String(dados.data_inicio_vigencia)) {
    issues.push("A data final não pode ser anterior ao início da vigência.");
  }
  if (!itens.length) issues.push("A Ata precisa conter ao menos um item.");

  const itemNumbers = new Set<string>();
  itens.forEach((item, index) => {
    const label = `Item ${index + 1}`;
    if (!item.item_numero.trim() || !item.descricao.trim() || !item.unidade_medida.trim()) {
      issues.push(`${label}: número, descrição e unidade são obrigatórios.`);
    }
    const normalizedItemNumber = item.item_numero.trim().toLocaleLowerCase("pt-BR");
    if (normalizedItemNumber && itemNumbers.has(normalizedItemNumber)) {
      issues.push(`${label}: o número do item está repetido na mesma Ata.`);
    }
    itemNumbers.add(normalizedItemNumber);

    if (!Number.isFinite(item.quantidade_contratada) || item.quantidade_contratada <= 0) {
      issues.push(`${label}: a quantidade contratada precisa ser maior que zero.`);
    }
    if (!Number.isFinite(item.valor_unitario) || item.valor_unitario < 0) {
      issues.push(`${label}: o valor unitário precisa ser zero ou maior.`);
    }
    if (item.saldo_abertura_quantidade === null || !Number.isFinite(item.saldo_abertura_quantidade)) {
      issues.push(`${label}: informe o saldo de abertura na data de extração.`);
    } else if (item.saldo_abertura_quantidade < 0 || item.saldo_abertura_quantidade > item.quantidade_contratada + tolerance) {
      issues.push(`${label}: o saldo de abertura deve ficar entre zero e a quantidade contratada.`);
    }
    if (item.quantidade_executada_legada === null || !Number.isFinite(item.quantidade_executada_legada)) {
      issues.push(`${label}: informe a execução legada agregada (use zero quando não houver).`);
    } else if (item.quantidade_executada_legada < 0) {
      issues.push(`${label}: a execução legada não pode ser negativa.`);
    }
    if (item.saldo_abertura_quantidade !== null && item.quantidade_executada_legada !== null) {
      const difference = Math.abs(
        item.quantidade_contratada - item.quantidade_executada_legada - item.saldo_abertura_quantidade
      );
      const allowed = Math.max(tolerance, Math.abs(item.quantidade_contratada) * 0.000001);
      if (difference > allowed) {
        issues.push(`${label}: contratada deve corresponder à execução legada mais o saldo de abertura (tolerância ${allowed}).`);
      }
    }
    if (!item.data_saldo_abertura) {
      issues.push(`${label}: informe a data do saldo de abertura.`);
    }
  });

  return issues;
}
