import type { DatabaseSync } from "node:sqlite";

export type FormaPagamento =
  | "À vista"
  | "Financiamento bancário"
  | "Direto com a incorporadora";

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function addMonthsISO(isoDate: string, monthsToAdd: number): string {
  const [yStr, mStr, dStr] = isoDate.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const day = Number(dStr);

  const totalMonths = year * 12 + monthIdx + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = totalMonths % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  const mm = String(targetMonth + 1).padStart(2, "0");
  const dd = String(clampedDay).padStart(2, "0");
  return `${targetYear}-${mm}-${dd}`;
}

function monthsBetweenISO(startIso: string, endIso: string | null | undefined): number {
  if (!endIso) return 18;
  const [sy, sm] = startIso.split("-").map(Number);
  const [ey, em] = endIso.split("-").map(Number);
  if (!sy || !sm || !ey || !em) return 18;
  return (ey - sy) * 12 + (em - sm);
}

export interface GerarParcelasParams {
  id_contrato: number;
  forma_pagamento: FormaPagamento;
  valor_contrato: number;
  dt_assinatura: string;
  dt_entrega_prevista?: string | null;
}

/**
 * Gera cronograma de parcelas em aberto (`dt_pagamento = NULL`, `valor_pago = NULL`)
 * somando 100% do `valor_contrato` ao centavo:
 * - `À vista`: 1 parcela `Entrada` em aberto na `dt_assinatura` (permite suspensão em eventual distrato).
 * - `Financiamento bancário`: 10% Entrada + 25% em mensais até a entrega (6..36m) + saldo (~65%) nas Chaves.
 * - `Direto com a incorporadora`: 15% Entrada + 60% em 24 mensais + saldo (~25%) nas Chaves.
 */
export function gerarParcelasContrato(
  db: DatabaseSync,
  params: GerarParcelasParams
): { qtd_parcelas: number; soma_parcelas: number } {
  const existentes = db
    .prepare("SELECT COUNT(*) AS c FROM parcela WHERE id_contrato = ?")
    .get(params.id_contrato) as { c: number };

  if (Number(existentes.c) > 0) {
    const somaRow = db
      .prepare("SELECT ROUND(COALESCE(SUM(valor_parcela), 0), 2) AS s FROM parcela WHERE id_contrato = ?")
      .get(params.id_contrato) as { s: number };
    return { qtd_parcelas: Number(existentes.c), soma_parcelas: Number(somaRow.s) };
  }

  const valorTotal = round2(params.valor_contrato);
  const rows: Array<{ tipo: "Entrada" | "Mensal" | "Chaves"; numero: number; dt_vencimento: string; valor_parcela: number }> = [];

  if (params.forma_pagamento === "À vista") {
    rows.push({
      tipo: "Entrada",
      numero: 1,
      dt_vencimento: params.dt_assinatura,
      valor_parcela: valorTotal,
    });
  } else if (params.forma_pagamento === "Financiamento bancário") {
    const qtdMensais = Math.min(
      36,
      Math.max(6, monthsBetweenISO(params.dt_assinatura, params.dt_entrega_prevista))
    );
    const entrada = round2(valorTotal * 0.1);
    const mensalUnit = round2((valorTotal * 0.25) / qtdMensais);
    const somaMensais = round2(mensalUnit * qtdMensais);
    const chaves = round2(valorTotal - entrada - somaMensais);

    rows.push({
      tipo: "Entrada",
      numero: 1,
      dt_vencimento: params.dt_assinatura,
      valor_parcela: entrada,
    });
    for (let i = 1; i <= qtdMensais; i++) {
      rows.push({
        tipo: "Mensal",
        numero: i,
        dt_vencimento: addMonthsISO(params.dt_assinatura, i),
        valor_parcela: mensalUnit,
      });
    }
    rows.push({
      tipo: "Chaves",
      numero: 1,
      dt_vencimento: addMonthsISO(params.dt_assinatura, qtdMensais + 1),
      valor_parcela: chaves,
    });
  } else {
    // Direto com a incorporadora
    const qtdMensais = 24;
    const entrada = round2(valorTotal * 0.15);
    const mensalUnit = round2((valorTotal * 0.6) / qtdMensais);
    const somaMensais = round2(mensalUnit * qtdMensais);
    const chaves = round2(valorTotal - entrada - somaMensais);

    rows.push({
      tipo: "Entrada",
      numero: 1,
      dt_vencimento: params.dt_assinatura,
      valor_parcela: entrada,
    });
    for (let i = 1; i <= qtdMensais; i++) {
      rows.push({
        tipo: "Mensal",
        numero: i,
        dt_vencimento: addMonthsISO(params.dt_assinatura, i),
        valor_parcela: mensalUnit,
      });
    }
    rows.push({
      tipo: "Chaves",
      numero: 1,
      dt_vencimento: addMonthsISO(params.dt_assinatura, qtdMensais + 1),
      valor_parcela: chaves,
    });
  }

  const stmt = db.prepare(
    `INSERT INTO parcela (
      id_contrato,
      tipo,
      numero,
      dt_vencimento,
      valor_parcela,
      dt_pagamento,
      valor_pago,
      cancelada_distrato,
      dt_cancelamento
    ) VALUES (?, ?, ?, ?, ?, NULL, NULL, 0, NULL)`
  );

  let soma = 0;
  for (const r of rows) {
    stmt.run(params.id_contrato, r.tipo, r.numero, r.dt_vencimento, r.valor_parcela);
    soma = round2(soma + r.valor_parcela);
  }

  return { qtd_parcelas: rows.length, soma_parcelas: soma };
}
