import assert from "node:assert/strict";
import { it } from "node:test";
import type { DatabaseSync } from "node:sqlite";
import { processarDecisaoAprovacao } from "@/lib/domain/aprovacoes";
import { registrarDistrato } from "@/lib/domain/distratos";
import { consultarPainel } from "@/lib/domain/painel";
import { resumirCarteira } from "@/lib/domain/indicadores";
import { ambiente } from "./ambiente";

function carteira(db: DatabaseSync) {
  return Math.round(resumirCarteira(consultarPainel(db).carteira, false).aberta * 100);
}

const corte = "2026-11-30";
const depois = "2026-12-01";
const recusa = { statusCode: 422, message: /data de efeito.*30\/11\/2026/ };

it("recusa assinatura em dezembro e contabiliza venda em 30/11 com hora real de auditoria", (t) => {
  const { venda, db } = ambiente(t);
  const base = carteira(db);
  assert.throws(() => venda(358, 525911.77, depois), recusa);
  assert.equal(carteira(db), base);
  const inicio = Date.now();
  venda(358, 525911.77, corte);
  const data = db.prepare("SELECT dt_evento FROM historico_auditoria").get()?.dt_evento;
  const instante = Date.parse(String(data));
  assert.ok(instante >= inicio && instante <= Date.now());
  assert.equal(carteira(db), base + 52591177);
});

it("recusa distrato em dezembro e suspende só os quatro saldos do #68 em 30/11", (t) => {
  const { lia, db } = ambiente(t);
  const base = carteira(db);
  const pagas = () => db.prepare("SELECT * FROM parcela WHERE id_contrato=68 AND dt_pagamento IS NOT NULL").all();
  const originais = pagas();
  assert.throws(() => registrarDistrato(68, { dt_distrato: depois }, lia), recusa);
  assert.equal(carteira(db), base);
  const r = registrarDistrato(68, { dt_distrato: corte }, lia);
  assert.equal(r.qtd_parcelas_suspensas, 4);
  assert.equal(r.situacao_unidade, "Disponível");
  assert.equal(carteira(db), base - 34016476);
  assert.equal(originais.length, 34);
  assert.deepEqual(pagas(), originais);
});

it("decisões de dezembro não afetam novembro e aprovação em 30/11 incorpora a venda", (t) => {
  const { venda, lia, db } = ambiente(t);
  const base = carteira(db);
  const r = venda(365, 661666.43, corte);
  for (const decisao of ["aprovar", "reprovar"] as const) {
    assert.throws(() => processarDecisaoAprovacao(r.id_contrato, { decisao, dt_decisao: depois }, lia), recusa);
  }
  assert.equal(carteira(db), base);
  processarDecisaoAprovacao(r.id_contrato, { decisao: "aprovar", dt_decisao: corte }, lia);
  assert.equal(carteira(db), base + 66166643);
});

it("distrato deve respeitar a aprovação inclusive quando posterior à assinatura", (t) => {
  const { venda, lia } = ambiente(t);
  const { id_contrato } = venda(365, 661666.43, "2026-11-01");
  processarDecisaoAprovacao(id_contrato, { decisao: "aprovar", dt_decisao: "2026-11-20" }, lia);
  assert.throws(() => registrarDistrato(id_contrato, { dt_distrato: "2026-11-10" }, lia),
    { statusCode: 422, code: "DATA_DISTRATO_ANTERIOR_APROVACAO" });
  assert.equal(registrarDistrato(id_contrato, { dt_distrato: "2026-11-20" }, lia).situacao_contrato, "Distratado");
});
