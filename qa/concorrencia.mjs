import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { criarAmbiente } from "./servidor.mjs";

test("concorrência em duas instâncias independentes e validação HTTP de datas", { timeout: 120000 }, async (t) => {
  const ambiente = await criarAmbiente();
  let db;
  t.after(async () => {
    db?.close();
    await ambiente.fechar();
  });

  async function post(base, rota, dados, cookie = "") {
    const res = await fetch(base + "/api/" + rota, {
      method: "POST", headers:{"content-type": "application/json", cookie}, body: JSON.stringify(dados),
    });
    return { status: res.status, body: await res.json(), cookie: res.headers.get("set-cookie")?.split(";")[0] };
  }
  async function login(base, nome) {
    const r = await post(base, "auth/login", {email: nome+"@muirapiranga-case.com.br", senha: "muirapiranga2026"});
    assert.equal(r.status, 200);
    return r.cookie;
  }
  const a = await ambiente.iniciar();
  const carla = await login(a, "carla.menezes");
  const b = await ambiente.iniciar();
  const lia = await login(b, "lia.nogueira");
  db = new DatabaseSync(ambiente.arquivo, { readOnly: true });
  const venda = { id_unidade: 358, modo_cliente: "existente", id_pessoa: 187, forma_pagamento: "À vista",
    valor_contrato: 525911.77, dt_assinatura: "2026-11-30" };
  const futuro = "2026-12-01";
  function recusa(res) {
    assert.equal(res.status, 422);
    assert.match(res.body.error, /data de efeito.*30\/11\/2026/);
    t.diagnostic(res.status+" "+res.body.code+" "+res.body.error);
  }
  recusa(await post(a, "vendas", {...venda, dt_assinatura: futuro}, carla));
  recusa(await post(b, "distratos/68", {dt_distrato: futuro}, lia));
  const vendas = await Promise.all([a, b].map((url) => post(url, "vendas", venda, carla)));
  assert.deepEqual(vendas.map((v) => v.status).sort(), [201, 409]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM contrato WHERE id_unidade=358 AND dt_distrato IS NULL").get().n, 1);
  const reserva = await post(a, "vendas", {...venda, id_unidade: 365, valor_contrato: 661666.43}, carla);
  assert.equal(reserva.status, 201);
  const id = reserva.body.resultado.id_contrato;
  const rota = "aprovacoes/" + id;
  recusa(await post(b, rota, {decisao: "aprovar", dt_decisao: futuro}, lia));
  const decisoes = await Promise.all([post(a, rota, {decisao: "aprovar"}, lia), post(b, rota, {decisao: "reprovar"}, lia)]);
  assert.deepEqual(decisoes.map((v) => v.status).sort(), [200, 409]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM historico_auditoria WHERE id_contrato=? AND acao IN ('APROVACAO', 'REPROVACAO')").get(id).n, 1);
  const aprovou = decisoes[0].status === 200;
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM parcela WHERE id_contrato=?").get(id).n, aprovou ? 1 : 0);
  assert.equal(db.prepare("SELECT situacao FROM unidade WHERE id_unidade=365").get().situacao, aprovou ? "Vendida" : "Disponível");
  t.diagnostic("Vendas 201/409, decisões 200/409, estoque e parcelas conferidos.");
});
