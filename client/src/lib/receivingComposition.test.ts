import { describe, expect, it } from "vitest";
import { calculateCompositionEquivalence } from "./receivingComposition";

describe("equivalência de composição física", () => {
  it("calcula 1 pacote de 8 rolos de 30m como 0,6 pacote de 50m", () => {
    expect(calculateCompositionEquivalence({
      quantidadeFisica: 1,
      unidadesEsperadas: 8,
      medidaEsperada: 50,
      unidadesRecebidas: 8,
      medidaRecebida: 30,
      saldoPendente: 1,
    })).toEqual({
      conteudoEsperado: 400,
      conteudoRecebido: 240,
      fatorEquivalencia: 0.6,
      quantidadeEquivalente: 0.6,
      saldoEquivalente: 0.4,
      tipoDivergencia: "ABAIXO",
      diferencaEquivalencia: -0.4,
      percentualVariacao: -40,
    });
  });

  it("arredonda resultados sem perder o saldo equivalente", () => {
    const result = calculateCompositionEquivalence({
      quantidadeFisica: 3,
      unidadesEsperadas: 7,
      medidaEsperada: 3,
      unidadesRecebidas: 2,
      medidaRecebida: 1,
      saldoPendente: 10,
    });
    expect(result.fatorEquivalencia).toBe(0.095238);
    expect(result.quantidadeEquivalente).toBe(0.285714);
    expect(result.saldoEquivalente).toBe(9.714286);
    expect(result.tipoDivergencia).toBe("ABAIXO");
    expect(result.percentualVariacao).toBe(-90.47619);
  });

  it("classifica uma composição acima do esperado sem bloquear o cálculo", () => {
    expect(calculateCompositionEquivalence({
      quantidadeFisica: 1,
      unidadesEsperadas: 4,
      medidaEsperada: 10,
      unidadesRecebidas: 5,
      medidaRecebida: 10,
      saldoPendente: 2,
    })).toMatchObject({
      fatorEquivalencia: 1.25,
      quantidadeEquivalente: 1.25,
      tipoDivergencia: "ACIMA",
      diferencaEquivalencia: 0.25,
      percentualVariacao: 25,
    });
  });

  it("classifica composição exata", () => {
    expect(calculateCompositionEquivalence({
      quantidadeFisica: 2,
      unidadesEsperadas: 4,
      medidaEsperada: 10,
      unidadesRecebidas: 4,
      medidaRecebida: 10,
    }).tipoDivergencia).toBe("EXATA");
  });

  it.each([
    { quantidadeFisica: 0, unidadesEsperadas: 1, medidaEsperada: 1, unidadesRecebidas: 1, medidaRecebida: 1 },
    { quantidadeFisica: 1, unidadesEsperadas: -1, medidaEsperada: 1, unidadesRecebidas: 1, medidaRecebida: 1 },
    { quantidadeFisica: 1, unidadesEsperadas: 1, medidaEsperada: 0, unidadesRecebidas: 1, medidaRecebida: 1 },
  ])("recusa valores não positivos", input => {
    expect(() => calculateCompositionEquivalence(input)).toThrow("maiores que zero");
  });

  it("recusa equivalência acima do saldo pendente", () => {
    expect(() => calculateCompositionEquivalence({
      quantidadeFisica: 2,
      unidadesEsperadas: 1,
      medidaEsperada: 1,
      unidadesRecebidas: 2,
      medidaRecebida: 1,
      saldoPendente: 1,
    })).toThrow("ultrapassar o saldo pendente");
  });
});
