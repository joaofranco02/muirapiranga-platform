import type { DatabaseSync } from "node:sqlite";
import { centavos } from "./desconto";
import { AppError } from "./errors";

export type FormaPagamento =
  | "À vista"
  | "Financiamento bancário"
  | "Direto com a incorporadora";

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

export function calcularPlano(params: Omit<GerarParcelasParams, "id_contrato">) {
  const total = centavos(params.valor_contrato);
  if (!Number.isSafeInteger(total) || total < 1) {
    throw new AppError(422, "PLANO_INVIAVEL", "O valor do plano deve ser positivo em centavos.");
  }
  if (params.forma_pagamento === "À vista") {
    return { entrada: total, qtdMensais: 0, mensal: 0, chaves: 0 };
  }

  const financiamento = params.forma_pagamento === "Financiamento bancário";
  const qtdMensais = financiamento
    ? Math.min(36, Math.max(6, monthsBetweenISO(params.dt_assinatura, params.dt_entrega_prevista)))
    : 24;
  const entrada = Math.round(total * (financiamento ? 10 : 15) / 100);
  const mensal = Math.round(total * (financiamento ? 25 : 60) / (100 * qtdMensais));
  const chaves = total - entrada - mensal * qtdMensais;
  if (Math.min(entrada, mensal, chaves) < 1) {
    throw new AppError(422, "PLANO_INVIAVEL",
      "Valor insuficiente para gerar parcelas positivas. Altere o valor ou escolha o pagamento à vista.");
  }
  return { entrada, qtdMensais, mensal, chaves };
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

  const { entrada, qtdMensais, mensal, chaves } = calcularPlano(params);
  const rows = [{ tipo: "Entrada", numero: 1, vencimento: params.dt_assinatura, valor: entrada }];
  for (let i = 1; i <= qtdMensais; i++) {
    rows.push({ tipo: "Mensal", numero: i, vencimento: addMonthsISO(params.dt_assinatura, i), valor: mensal });
  }
  if (qtdMensais > 0) {
    rows.push({ tipo: "Chaves", numero: 1, vencimento: addMonthsISO(params.dt_assinatura, qtdMensais + 1), valor: chaves });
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
    stmt.run(params.id_contrato, r.tipo, r.numero, r.vencimento, r.valor / 100);
    soma += r.valor;
  }

  return { qtd_parcelas: rows.length, soma_parcelas: soma / 100 };
}
