import type { PoliticaDescontoRow } from "./alcada";

export function centavos(valor: number) {
  return Math.round(valor * 100);
}

function pontosBase(pct: number) {
  return Math.round(pct * 100);
}

export function calcularDesconto(tabela: number, contrato: number) {
  const preco = centavos(tabela);
  const diferenca = preco - centavos(contrato);
  return {
    reais: Math.max(0, diferenca) / 100,
    cabeNoTeto(limitePct: number) {
      return BigInt(diferenca) * 10000n <= BigInt(preco) * BigInt(pontosBase(limitePct));
    },
    // Somente para exibição, resposta da API e histórico.
    percentual: Math.round(diferenca * 1_000_000 / preco) / 10000,
  };
}

export function valorNoTeto(tabela: number, pct: number) {
  const preco = centavos(tabela);
  const desconto = BigInt(preco) * BigInt(pontosBase(pct)) / 10000n;
  return (preco - Number(desconto)) / 100;
}

export function politicaNaData(
  politicas: PoliticaDescontoRow[],
  perfil: string,
  dtAssinatura: string
): PoliticaDescontoRow | null {
  const candidatas = politicas
    .filter(
      (p) =>
        p.perfil === perfil &&
        p.vigencia_inicio <= dtAssinatura &&
        (p.vigencia_fim === null || dtAssinatura <= p.vigencia_fim)
    )
    .sort((a, b) => b.vigencia_inicio.localeCompare(a.vigencia_inicio));
  return candidatas[0] ?? null;
}

export function perfilMinimoExigidoNaData(
  politicas: PoliticaDescontoRow[],
  desconto: ReturnType<typeof calcularDesconto>,
  dtAssinatura: string
): { perfil: string; teto: number } | null {
  const candidatas = politicas
    .filter(
      (p) =>
        p.vigencia_inicio <= dtAssinatura &&
        (p.vigencia_fim === null || dtAssinatura <= p.vigencia_fim) &&
        desconto.cabeNoTeto(p.desconto_max_pct)
    )
    .sort((a, b) => a.desconto_max_pct - b.desconto_max_pct);
  return candidatas[0]
    ? { perfil: candidatas[0].perfil, teto: candidatas[0].desconto_max_pct }
    : null;
}
