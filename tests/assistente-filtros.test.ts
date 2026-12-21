import assert from "node:assert/strict";
import { test } from "node:test";
import { consultarAssistente } from "@/lib/assistente/servico";
import type { Plano } from "@/lib/assistente/contratos";
import { getReadOnlyDb } from "@/lib/db/connection-readonly";
import { formatBRL, formatInt } from "@/lib/formatters";
import { ambiente } from "./ambiente";

function consultar(pergunta: string, contexto?: Plano) {
  const r = consultarAssistente({ pergunta, contexto });
  assert.equal(r.tipo, "resposta", `${pergunta} → ${r.texto}`);
  assert.ok(r.contexto && r.evidencia && r.destaques);
  const { sql, parametros, linhas, totalLinhas } = r.evidencia;
  const dados = getReadOnlyDb().prepare(sql).all(...parametros);
  assert.equal(dados[0].tamanho, totalLinhas);
  assert.deepEqual(dados.map((l) => l.rotulo), linhas.map(([rotulo]) => rotulo));
  return { plano: r.contexto, valores: r.destaques.map((d) => d.valor), texto: r.texto, linhas, dados };
}

test("vendas e distratos aplicam limites inclusivos no evento solicitado", (t) => {
  const { db } = ambiente(t);
  for (const [pergunta, inicio, fim] of [
    ["Quantas vendas a partir de maio de 2025?", "2025-05-01", "2026-11-30"],
    ["Quantas vendas desde 2024?", "2024-01-01", "2026-11-30"],
    ["Quantas vendas durante maio de 2025?", "2025-05-01", "2025-05-31"],
    ["Quantas vendas até 02/2024?", "0001-01-01", "2024-02-29"],
    ["Quantas vendas até 2024?", "0001-01-01", "2024-12-31"],
  ]) {
    const r = consultar(pergunta);
    assert.deepEqual(r.plano.periodo, { inicio, fim });
    const ref = db.prepare("SELECT COUNT(*) n FROM vw_contrato_canonico WHERE venda_vigente=1 AND dt_assinatura BETWEEN ? AND ?").get(inicio, fim);
    assert.equal(r.dados[0].total, ref?.n);
    assert.equal(r.valores[0], formatInt(Number(ref?.n)));
  }
  const d = consultar("Quantos distratos ocorreram desde julho de 2026?");
  const ref = db.prepare("SELECT COUNT(*) n FROM vw_contrato_canonico WHERE dt_distrato BETWEEN ? AND ?").get("2026-07-01", "2026-11-30");
  assert.equal(d.dados[0].total, ref?.n);
  assert.doesNotMatch(d.texto, /\b1 registros\b/);
});

test("a carteira distingue vencidos e futuros e mantém a data final na continuação", (t) => {
  const { db } = ambiente(t);
  const duvida = consultarAssistente({ pergunta: "Quanto há a receber até janeiro de 2027 em Manaus?" });
  assert.equal(duvida.tipo, "esclarecimento");
  assert.equal(duvida.evidencia, undefined);
  assert.ok(duvida.contexto?.inicioPendente);
  for (const [pergunta, inicio] of [["Inclua os vencidos", "0001-01-01"], ["Só a vencer", "2026-12-01"]]) {
    const r = consultar(pergunta, duvida.contexto);
    const ref = db.prepare(`SELECT SUM(ROUND(saldo_aberto*100)) valor FROM vw_parcela_canonica
      JOIN vw_projeto_canonico USING(id_projeto) WHERE saldo_aberto>0 AND cidade=?
      AND dt_vencimento BETWEEN ? AND ?`).get("Manaus", inicio, "2027-01-31");
    assert.equal(r.dados[0].valor_total, ref?.valor);
    assert.equal(r.valores[0], formatBRL(Number(ref?.valor) / 100));
    assert.equal(r.plano.inicioPendente, undefined);
  }
  const aberta = consultar("Carteira em aberto no Mirabel");
  const vencida = consultar("E quanto já venceu?", aberta.plano);
  assert.deepEqual(vencida.plano.projetos, aberta.plano.projetos);
  assert.equal(vencida.plano.metrica, "vencida");
});

test("datas inválidas, incompletas e períodos conflitantes exigem confirmação", (t) => {
  ambiente(t);
  for (const pergunta of ["Vendas desde", "Vendas até maio", "Distratos desde 2027", "Vendas em 31/04/2025",
    "Vendas de 2025 a 2026", "Vendas em 12/05", "Vendas em 2025-02", "Vendas antes de 2026"]) {
    const r = consultarAssistente({ pergunta });
    assert.equal(r.tipo, "esclarecimento", pergunta);
    assert.equal(r.evidencia, undefined);
  }
});
