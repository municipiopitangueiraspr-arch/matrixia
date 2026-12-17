export type CompositionInput = {
  quantidadeFisica: number;
  unidadesEsperadas: number;
  medidaEsperada: number;
  unidadesRecebidas: number;
  medidaRecebida: number;
  saldoPendente?: number;
};

export type CompositionResult = {
  conteudoEsperado: number;
  conteudoRecebido: number;
  fatorEquivalencia: number;
  quantidadeEquivalente: number;
  saldoEquivalente: number | null;
  tipoDivergencia: "EXATA" | "ABAIXO" | "ACIMA";
  diferencaEquivalencia: number;
  percentualVariacao: number;
};

const ROUND_SCALE = 1_000_000;

function round(value: number) {
  return Math.round(value * ROUND_SCALE) / ROUND_SCALE;
}

export function calculateCompositionEquivalence(input: CompositionInput): CompositionResult {
  const values = [
    input.quantidadeFisica,
    input.unidadesEsperadas,
    input.medidaEsperada,
    input.unidadesRecebidas,
    input.medidaRecebida,
  ];
  if (values.some(value => !Number.isFinite(value) || value <= 0)) {
    throw new Error("Informe valores de composição maiores que zero.");
  }
  if (input.saldoPendente !== undefined && (!Number.isFinite(input.saldoPendente) || input.saldoPendente < 0)) {
    throw new Error("O saldo pendente não pode ser negativo.");
  }
  const conteudoEsperado = input.unidadesEsperadas * input.medidaEsperada;
  const conteudoRecebido = input.unidadesRecebidas * input.medidaRecebida;
  const fatorEquivalencia = conteudoRecebido / conteudoEsperado;
  const quantidadeEquivalente = input.quantidadeFisica * fatorEquivalencia;
  if (input.saldoPendente !== undefined && quantidadeEquivalente > input.saldoPendente + 1e-9) {
    throw new Error("A quantidade equivalente não pode ultrapassar o saldo pendente.");
  }
  return {
    conteudoEsperado: round(conteudoEsperado),
    conteudoRecebido: round(conteudoRecebido),
    fatorEquivalencia: round(fatorEquivalencia),
    quantidadeEquivalente: round(quantidadeEquivalente),
    saldoEquivalente: input.saldoPendente === undefined
      ? null
      : round(Math.max(0, input.saldoPendente - quantidadeEquivalente)),
    tipoDivergencia: fatorEquivalencia > 1 + 1e-9
      ? "ACIMA"
      : fatorEquivalencia < 1 - 1e-9
        ? "ABAIXO"
        : "EXATA",
    diferencaEquivalencia: round(quantidadeEquivalente - input.quantidadeFisica),
    percentualVariacao: round((fatorEquivalencia - 1) * 100),
  };
}
