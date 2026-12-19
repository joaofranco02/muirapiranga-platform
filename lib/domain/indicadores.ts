import type { ContratoAuditado, DadosPainel } from "./painel";

export function percentual(valor: number, total: number) {
  return total ? (100 * valor) / total : 0;
}

function reais(valor: number) {
  return Math.round(valor * 100) / 100;
}

export function resumirCarteira(carteira: DadosPainel["carteira"], conservador: boolean) {
  const projetos = carteira.map((p) => {
    const parcelas = conservador
      ? p.parcelas
      : p.parcelas.filter((item) => item.saldoPadrao > 0)
          .map((item) => ({ ...item, saldo: item.saldoPadrao }));
    const aberta = conservador ? p.abertaConservadora : p.aberta;
    const vencida = conservador ? p.vencidaConservadora : p.vencida;
    const atraso = reais(parcelas.reduce((total, item) => total + item.saldo, 0));
    return {
      id: p.id, nome: p.nome, aberta, vencida, atraso, parcelas,
      clientes: new Set(parcelas.map((item) => item.pessoa)).size,
      participacao: percentual(atraso, aberta),
    };
  }).sort((a, b) => b.atraso - a.atraso);

  const parcelas = projetos.flatMap((p) =>
    p.parcelas.map((item) => ({ ...item, projeto: p.nome, projetoId: p.id }))
  ).sort((a, b) => b.saldo - a.saldo || a.id - b.id);
  const tipos = new Map<string, number>();
  for (const item of parcelas) tipos.set(item.tipo, (tipos.get(item.tipo) ?? 0) + item.saldo);

  return {
    projetos, parcelas,
    tipos: Array.from(tipos, ([nome, valor]) => ({ nome, valor: reais(valor) }))
      .sort((a, b) => b.valor - a.valor),
    aberta: reais(projetos.reduce((s, p) => s + p.aberta, 0)),
    vencida: reais(projetos.reduce((s, p) => s + p.vencida, 0)),
    atraso: reais(projetos.reduce((s, p) => s + p.atraso, 0)),
    baixas: carteira.reduce((s, p) => s + p.baixas, 0),
    // Uma pessoa pode ter parcelas em atraso em mais de um empreendimento.
    clientes: new Set(parcelas.map((p) => p.pessoa)).size,
  };
}

export const motivos = {
  IRREGULAR_SEM_APROVADOR: "Sem aprovador",
  IRREGULAR_AUTOAPROVACAO: "Autoaprovação",
  IRREGULAR_APROVADOR_SEM_ALCADA: "Alçada insuficiente",
};

export function resumirAlcadas(contratos: ContratoAuditado[]) {
  // O teto da política pode gerar frações de centavo. Arredondar só após somar.
  return {
    total: contratos.length,
    desconto: reais(contratos.reduce((s, c) => s + c.desconto, 0)),
    excedente: reais(contratos.reduce((s, c) => s + c.excedente, 0)),
    registrador: reais(contratos.reduce((s, c) => s + c.excedenteRegistrador, 0)),
    distratados: contratos.filter((c) => c.situacao === "Distratado").length,
  };
}

export function agruparAlcadas(contratos: ContratoAuditado[], por: "projeto" | "corretor") {
  const grupos = new Map<number | null, ContratoAuditado[]>();
  for (const c of contratos) {
    const id = por === "projeto" ? c.projetoId : c.corretorId;
    const itens = grupos.get(id) ?? [];
    itens.push(c);
    grupos.set(id, itens);
  }
  return Array.from(grupos, ([id, itens]) => ({
    id, nome: itens[0][por], ...resumirAlcadas(itens),
  })).sort((a, b) => b.desconto - a.desconto);
}
