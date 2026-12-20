import assert from "node:assert/strict";
import { it } from "node:test";
import { registrarVenda } from "@/lib/domain/vendas";
import { consultarPainel } from "@/lib/domain/painel";
import { resumirCarteira } from "@/lib/domain/indicadores";
import { ambiente } from "./ambiente";

it("impede parcelas negativas ou zeradas antes de vender ou reservar", (t) => {
  const { db, diretoria, carla } = ambiente(t);
  const antes = db.prepare("SELECT total_changes() AS alteracoes").get();
  for (const usuario of [diretoria, carla]) {
    for (const [forma_pagamento, valor_contrato] of [
      ["Direto com a incorporadora", 0.20],
      ["Financiamento bancário", 0.01],
    ] as const) {
      assert.throws(() => registrarVenda({
        id_unidade: 358, valor_contrato, modo_cliente: "existente", id_pessoa: 56, forma_pagamento,
      }, usuario), { statusCode: 422, code: "PLANO_INVIAVEL" });
    }
  }
  assert.deepEqual(db.prepare("SELECT total_changes() AS alteracoes").get(), antes);
});

it("aceita R$ 0,20 quando o financiamento gera apenas parcelas positivas", (t) => {
  const { db, diretoria } = ambiente(t);
  const r = registrarVenda({
    id_unidade: 358, valor_contrato: 0.20, modo_cliente: "existente", id_pessoa: 56,
    forma_pagamento: "Financiamento bancário",
  }, diretoria);
  const plano = db.prepare(`SELECT MIN(valor_parcela) AS menor, SUM(ROUND(valor_parcela*100)) AS soma
    FROM parcela WHERE id_contrato = ?`).get(r.id_contrato);
  assert.ok(Number(plano?.menor) > 0);
  assert.equal(plano?.soma, 20);
});

it("mantém parcelas futuras em carteira, positivas e com soma igual ao contrato", (t) => {
  const { db, carla } = ambiente(t);
  const carteira = () => Math.round(resumirCarteira(consultarPainel(db).carteira, false).aberta * 100);
  const base = carteira();
  for (const [id_unidade, forma_pagamento, valor_contrato] of [
    [358, "Direto com a incorporadora", 525911.77],
    [22, "Financiamento bancário", 686217.03],
  ] as const) {
    const r = registrarVenda({
      id_unidade, valor_contrato, modo_cliente: "existente", id_pessoa: 56, forma_pagamento,
    }, carla);
    const plano = db.prepare(`SELECT SUM(ROUND(valor_parcela * 100)) AS centavos,
      MIN(valor_parcela) AS menor, SUM(dt_vencimento > '2026-11-30') AS futuras
      FROM parcela WHERE id_contrato = ?`).get(r.id_contrato);
    assert.equal(plano?.centavos, Math.round(valor_contrato * 100));
    assert.ok(Number(plano?.menor) > 0);
    assert.equal(plano?.futuras, id_unidade === 358 ? 25 : 7);
  }
  assert.equal(carteira(), base + 52591177 + 68621703);
});

it("uma falha na auditoria desfaz venda, parcelas e situação da unidade", (t) => {
  const { db, venda } = ambiente(t);
  const estado = () => db.prepare(`SELECT (SELECT COUNT(*) FROM contrato) contratos,
    (SELECT COUNT(*) FROM parcela) parcelas, situacao FROM unidade WHERE id_unidade=358`).get();
  const antes = estado();
  db.exec(`CREATE TEMP TRIGGER falha BEFORE INSERT ON historico_auditoria
    BEGIN SELECT RAISE(ABORT, 'auditoria indisponível'); END`);
  assert.throws(() => venda(358, 525911.77), /auditoria indisponível/);
  assert.deepEqual(estado(), antes);
});
