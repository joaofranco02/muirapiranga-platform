import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, before, after, it } from "node:test";
import { SEED_DB_PATH, runAdditiveBootstrapOnConnection } from "@/lib/db/bootstrap";
import { consultarPainel, type DadosPainel } from "@/lib/domain/painel";
import { agruparAlcadas, motivos, resumirAlcadas, resumirCarteira } from "@/lib/domain/indicadores";
import { registrarVenda } from "@/lib/domain/vendas";
import { registrarDistrato } from "@/lib/domain/distratos";
import { closeWriteConnection, getDb } from "@/lib/db/connection";
import { listarUsuariosDemo } from "@/lib/domain/auth";

describe("Painel analítico", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "muira-painel-"));
  const alvo = path.join(tmp, "carteira.db");
  const anterior = process.env.MUIRAPIRANGA_DB_PATH;
  let dados: DadosPainel;

  before(() => {
    process.env.MUIRAPIRANGA_DB_PATH = alvo;
    fs.copyFileSync(SEED_DB_PATH, alvo);
    const db = new DatabaseSync(alvo);
    try {
      runAdditiveBootstrapOnConnection(db);
      db.exec("PRAGMA query_only = ON");
      dados = consultarPainel(db);
    } finally {
      db.close();
    }
  });
  after(() => {
    closeWriteConnection();
    if (anterior === undefined) delete process.env.MUIRAPIRANGA_DB_PATH;
    else process.env.MUIRAPIRANGA_DB_PATH = anterior;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("reconcilia os projetos sem duplicar clientes nem incluir o 30º dia", () => {
    const padrao = resumirCarteira(dados.carteira, false);
    assert.equal(padrao.projetos.length, 14);
    assert.equal(padrao.atraso, 12373031.36);
    // Reconcilia em centavos diretamente nas tabelas originais. No seed, todos os clones estão em aberto.
    const fonte = new DatabaseSync(alvo, { readOnly: true });
    try {
      const soma = fonte.prepare(`
        WITH unicas AS (
          SELECT MIN(id_parcela) AS id_parcela FROM parcela
          GROUP BY id_contrato, tipo, numero
        ), saldos AS (
          SELECT MAX(ROUND(p.valor_parcela * 100) - ROUND(COALESCE(p.valor_pago, 0) * 100), 0) AS saldo
          FROM unicas JOIN parcela p USING (id_parcela) JOIN contrato c USING (id_contrato)
          WHERE LOWER(TRIM(c.situacao)) IN ('ativo', 'quitado') AND c.dt_distrato IS NULL
            AND p.dt_vencimento <= '2026-11-30'
            AND NOT (p.dt_pagamento IS NOT NULL AND p.valor_pago IS NULL)
        )
        SELECT SUM(saldo) AS centavos, COUNT(*) AS quantidade FROM saldos WHERE saldo > 0
      `).get();
      assert.equal(soma?.quantidade, 565);
      const limite = fonte.prepare(`SELECT dias_atraso_ref AS dias, em_atraso_gt30 AS atraso
        FROM vw_parcela_canonica WHERE id_parcela = 28453`).get();
      assert.equal(limite?.dias, 30);
      assert.equal(limite?.atraso, 0);
      const clones = fonte.prepare(`SELECT id_parcela FROM parcela WHERE id_parcela NOT IN (
        SELECT MIN(id_parcela) FROM parcela GROUP BY id_contrato, tipo, numero
      )`).all();
      assert.equal(clones.length, 15);
      assert.ok(padrao.parcelas.every((p) => !clones.some((c) => c.id_parcela === p.id)));
      assert.equal(soma?.centavos, 1344721430);
      assert.equal(Math.round(padrao.vencida * 100), soma?.centavos);
      assert.equal((100 * padrao.atraso / padrao.vencida).toFixed(2), "92.01");
    } finally {
      fonte.close();
    }
    assert.equal(padrao.aberta, 399935644.20);
    assert.equal(padrao.clientes, 139);
    assert.equal(padrao.projetos.reduce((s, p) => s + p.clientes, 0), 140);
    assert.equal(padrao.parcelas.length, 431);
    assert.ok(padrao.parcelas.every((p) => p.dias > 30 && p.id !== 28453));
    assert.equal(padrao.projetos[0].nome, "Residencial Mirabel");
    assert.equal(padrao.projetos[0].atraso, 2597716.87);
    assert.deepEqual(padrao.tipos[0], { nome: "Entrada", valor: 7827553.74 });
    const conservador = resumirCarteira(dados.carteira, true);
    assert.equal(conservador.atraso, 12474809.84);
    assert.equal(conservador.baixas, 20);
    assert.equal(conservador.parcelas.length, 450);
    assert.equal(conservador.clientes, 153);
  });

  it("compara compradores por cadastro e por pessoa reconciliada", () => {
    const c = dados.clientes;
    assert.deepEqual([c.cadastros, c.pessoas, c.pontes], [1587, 1522, 25]);
    assert.deepEqual([c.compradoresBrutos, c.compradores], [1362, 1314]);
    assert.deepEqual([c.recorrentesBrutos, c.recorrentes], [41, 79]);
    assert.deepEqual(c.distribuicao.map((g) => g.quantidade), [1235, 67, 12]);
    assert.doesNotMatch(JSON.stringify(dados), /senha_hash|cpf_cliente|telefone/i);
  });

  it("separa o total dos descontos dos dois excedentes e dos erros de escala", () => {
    const { irregulares, errosEscala } = dados.alcadas;
    assert.deepEqual(resumirAlcadas(irregulares), {
      total: 31, desconto: 1094007.90, excedente: 306718.48, registrador: 533626.58, distratados: 0,
    });
    assert.equal(agruparAlcadas(irregulares, "projeto").length, 11);
    assert.equal(agruparAlcadas(irregulares, "corretor").length, 17);
    assert.deepEqual(Object.keys(motivos).map((m) => irregulares.filter((c) => c.motivo === m).length), [18, 4, 9]);
    assert.deepEqual(errosEscala.map((c) => c.id), [181, 307, 744]);
  });

  it("reflete uma venda e o distrato seguinte sem apagar desvios históricos", () => {
    const db = getDb();
    const diretoria = listarUsuariosDemo().find((u) => u.perfil === "diretoria");
    assert.ok(diretoria);
    const venda = registrarVenda({
      id_unidade: 22, modo_cliente: "existente", id_pessoa: 1,
      dt_assinatura: "2026-10-30", valor_contrato: 686217.03, forma_pagamento: "À vista",
    }, diretoria);
    const aposVenda = resumirCarteira(consultarPainel(db).carteira, false);
    assert.equal(aposVenda.atraso, 13059248.39);
    registrarDistrato(venda.id_contrato, { dt_distrato: "2026-11-30" }, diretoria);
    const desvio = dados.alcadas.irregulares.find((c) => c.situacao === "Ativo");
    assert.ok(desvio);
    registrarDistrato(desvio.id, { dt_distrato: desvio.data }, diretoria);
    const depois = consultarPainel(db);
    assert.ok(!resumirCarteira(depois.carteira, false).parcelas.some((p) => p.contrato === venda.id_contrato));
    assert.equal(depois.alcadas.irregulares.length, 31);
    assert.equal(resumirAlcadas(depois.alcadas.irregulares).distratados, 1);
  });
});
