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

test("vínculos de corretor particionam cada período em contagem e valor", (t) => {
  const { db } = ambiente(t);
  for (const ano of ["2024", "2025", "2026"]) {
    const todas = consultar(`Quantas vendas durante ${ano}?`);
    const a = consultarAssistente({ pergunta: "E sem corretor?", contexto: todas.plano });
    const b = consultar("E com corretor?", todas.plano);
    const ref = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(ROUND(valor_contrato*100)),0) valor
      FROM vw_contrato_canonico WHERE venda_vigente=1 AND id_corretor IS NULL
      AND substr(dt_assinatura,1,4)=?`).get(ano);
    assert.ok(a.evidencia);
    const sem = db.prepare(a.evidencia.sql).get(...a.evidencia.parametros);
    assert.equal(sem?.total, ref?.n);
    assert.equal(sem?.valor_total, ref?.valor);
    assert.equal(a.tipo, ref?.n ? "resposta" : "vazio");
    for (const campo of ["total", "valor_total"]) {
      assert.equal(Number(sem?.[campo]) + Number(b.dados[0][campo]), todas.dados[0][campo]);
    }
    assert.equal(consultar(`Vendas por corretor em ${ano}`).dados[0].total, b.dados[0].total);
  }
  const lista = consultar("Quais vendas não possuem corretor?");
  assert.equal(lista.plano.grupo, "contrato");
  for (const [rotulo] of lista.linhas) {
    const id = Number(rotulo.split(" ")[0].slice(1));
    assert.equal(db.prepare("SELECT id_corretor FROM contrato WHERE id_contrato=?").get(id)?.id_corretor, null);
  }
});

test("a ordenação e a medida sobrevivem ao esclarecimento e à mudança de cidade", (t) => {
  const { db } = ambiente(t);
  const inicial = consultarAssistente({ pergunta: "Quais empreendimentos venderam menos em 2025?" });
  assert.equal(inicial.tipo, "esclarecimento");
  assert.equal(inicial.evidencia, undefined);
  for (const medida of ["quantidade", "valor"]) {
    const r = consultar("Por " + medida, inicial.contexto);
    const esperados = db.prepare(`SELECT nome_projeto, COUNT(*) quantidade, SUM(ROUND(valor_contrato*100)) valor
      FROM vw_contrato_canonico WHERE venda_vigente=1 AND substr(dt_assinatura,1,4)=?
      GROUP BY nome_projeto ORDER BY ${medida === "valor" ? "valor" : "quantidade"} ASC, nome_projeto`).all("2025");
    assert.deepEqual(r.linhas.map(([nome]) => nome), esperados.map((p) => p.nome_projeto));
    const local = consultar("E em Belém?", r.plano);
    assert.equal(local.plano.ordem, "asc");
    assert.equal(local.plano.criterio, medida);
    assert.deepEqual(local.linhas.map(([nome]) => nome), esperados.filter((x) =>
      db.prepare("SELECT cidade FROM projeto WHERE nome=?").get(x.nome_projeto)?.cidade === "Belém").map((p) => p.nome_projeto));
  }
  const cidade = consultar("Qual município tem o maior número de clientes em atraso há mais de 45 dias?");
  const ref = db.prepare(`SELECT cidade, COUNT(DISTINCT id_pessoa_canonico) n FROM vw_parcela_canonica
    JOIN vw_projeto_canonico USING(id_projeto) WHERE dias_atraso_ref>45 AND saldo_aberto>0
    GROUP BY cidade ORDER BY n DESC, cidade LIMIT 1`).get();
  assert.equal(cidade.linhas[0][0], ref?.cidade);
  assert.equal(cidade.linhas[0][2], String(ref?.n));
});

test("compradores são filtrados por imóveis distintos antes do limite visual", (t) => {
  const { db } = ambiente(t);
  const porPessoa = db.prepare(`SELECT id_pessoa_canonico, COUNT(DISTINCT id_unidade) n
    FROM vw_contrato_canonico WHERE venda_vigente=1 GROUP BY id_pessoa_canonico`).all();
  for (const [termo, minimo, maximo] of [
    ["exatamente três", 3, 3], ["pelo menos 2", 2, Infinity], ["mais de uma", 2, Infinity],
    ["no máximo duas", 1, 2], ["duas", 2, 2],
  ] as const) {
    const r = consultar(`Quantos compradores adquiriram ${termo} unidades?`);
    const pessoas = porPessoa.filter(({ n }) => Number(n) >= minimo && Number(n) <= maximo);
    assert.equal(r.valores[0], formatInt(pessoas.length));
    assert.equal(r.plano.limite, 15);
    assert.ok(r.dados.every((l) => pessoas.some((p) => "#" + p.id_pessoa_canonico === l.rotulo && p.n === l.unidades)));
  }
});

test("estoque combina estados e mostra a situação reconciliada inclusive nos conflitos do legado", (t) => {
  const { db } = ambiente(t);
  const r = consultar("Quantas unidades reservadas ou em permuta há em Manaus?");
  const ref = db.prepare(`SELECT COUNT(*) n FROM vw_unidade_canonica JOIN vw_projeto_canonico USING(id_projeto)
    WHERE cidade=? AND situacao_efetiva IN (?,?)`).get("Manaus", "Reservada", "Permuta");
  assert.equal(r.dados[0].total, ref?.n);
  for (const id of [202, 330, 358]) {
    const u = consultar(`Como está a unidade #${id}?`);
    const estado = db.prepare("SELECT situacao_efetiva s FROM vw_unidade_canonica WHERE id_unidade=?").get(id)?.s;
    assert.equal(u.linhas[0][1], estado);
    assert.ok(u.texto.includes(String(estado)));
    assert.doesNotMatch(u.texto, /\b1 registros\b/);
  }
});

test("descontos acima da alçada incluem também as aprovações válidas e mostram os contratos", (t) => {
  const { db } = ambiente(t);
  const r = consultar("Liste os contratos acima da alçada por corretor em 2025");
  const escopo = db.prepare(`SELECT id_contrato, id_corretor, ROUND((preco_tabela-valor_contrato)*100) valor
    FROM vw_contrato_canonico WHERE dt_assinatura LIKE '2025-%' AND desconto_pct>alcada_registrador_pct
    AND situacao_efetiva IN ('Ativo','Quitado','Distratado')`).all();
  assert.equal(r.dados[0].total, escopo.length);
  assert.equal(r.dados[0].valor_total, escopo.reduce((s, l) => s + Number(l.valor), 0));
  for (const linha of r.linhas) {
    assert.ok(escopo.some((c) => linha[0] === "#" + c.id_corretor && linha[1] === "#" + c.id_contrato));
  }
  const descontos = consultar("Total de descontos concedidos em 2024");
  const ref = db.prepare(`SELECT SUM(ROUND((preco_tabela-valor_contrato)*100)) valor FROM vw_contrato_canonico
    WHERE dt_assinatura LIKE '2024-%' AND valor_contrato<preco_tabela`).get();
  assert.equal(descontos.dados[0].valor_total, ref?.valor);
});

test("a faixa positiva até o limite inclui a fronteira e pagamentos parciais usam o residual", (t) => {
  const { db } = ambiente(t);
  const r = consultar("Quantas parcelas estão com atraso de até 45 dias?");
  const ref = db.prepare(`SELECT COUNT(*) n FROM vw_parcela_canonica WHERE saldo_aberto>0
    AND dt_vencimento < '2026-11-30' AND dt_vencimento >= date('2026-11-30', '-45 days')`).get();
  assert.equal(r.dados[0].total, ref?.n);
  const parcial = consultar("Quanto está em atraso há mais de 45 dias com pagamentos parciais?");
  const saldos = db.prepare(`SELECT COUNT(*) n, SUM(ROUND((valor_parcela-valor_pago)*100)) saldo
    FROM vw_parcela_canonica WHERE venda_vigente=1 AND dias_atraso_ref>45
    AND valor_pago>0 AND valor_pago<valor_parcela`).get();
  assert.equal(parcial.dados[0].total, saldos?.n);
  assert.equal(parcial.dados[0].valor_total, saldos?.saldo);
});

test("conta imóveis distintos no período e localiza vendas duplas pelo estoque", (t) => {
  const { db } = ambiente(t);
  const r = consultar("Quantos imóveis foram comercializados em Belém em 2025?");
  const ref = db.prepare(`SELECT COUNT(DISTINCT id_unidade) n FROM vw_contrato_canonico JOIN projeto USING(id_projeto)
    WHERE cidade='Belém' AND venda_vigente=1 AND dt_assinatura LIKE '2025-%'`).get();
  assert.equal(r.valores[0], String(ref?.n));
  const duplas = consultar("Quais unidades têm vendas duplas?");
  const unidades = db.prepare(`SELECT id_unidade FROM vw_contrato_canonico WHERE venda_vigente=1
    GROUP BY id_unidade HAVING COUNT(*)>1`).all();
  assert.equal(duplas.dados[0].total, unidades.length);
  assert.ok(unidades.every((u) => duplas.linhas.some(([rotulo]) => rotulo.startsWith(`#${u.id_unidade} `))));
});

test("não executa totais quando algum filtro, negação, data ou agrupamento ficou sem interpretação", (t) => {
  ambiente(t);
  for (const pergunta of [
    "Vendas com e sem corretor", "Vendas sem corretor #4", "Vendas com corretor inativo", "Vendas com corretor ativo", "Vendas sem valor",
    "Liste vendas não aprovadas", "Vendas em Belém e Recife", "Vendas por cidade e projeto em 2025",
    "Quantas vendas com financiamento bancário?", "Quantas vendas por incorporadora?",
    "Quantas unidades disponíveis ou bloqueadas?", "Vendas com valor superior a 500 mil",
    "Quantos compradores têm duas ou três unidades?", "Qual o saldo em atraso entre 20 e 90 dias?",
    "Qual o valor em atraso de 10 a 20 dias?", "Quantos imóveis não estão disponíveis?",
    "Qual a situação das unidades #365 e #366?", "Quantas vendas sem desconto?",
    "Quantas vendas com o corretor João?", "Quantas unidades indisponíveis?",
  ]) {
    const r = consultarAssistente({ pergunta });
    assert.equal(r.tipo, "esclarecimento", pergunta);
    assert.equal(r.evidencia, undefined);
    assert.equal(r.destaques, undefined);
  }
});
