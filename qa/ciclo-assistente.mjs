import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { criarAmbiente } from "./servidor.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const moeda = (centavos) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

test("unidade, carteira e vendas no navegador, na API e no SQLite", { timeout: 180000 }, async (t) => {
  const ambiente = await criarAmbiente();
  let browser, db;
  t.after(async () => {
    db?.close();
    await browser?.close();
    await ambiente.fechar();
  });
  const baseURL = await ambiente.iniciar();
  browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM || undefined });
  const erros = [];
  async function entrar(nome) {
    const page = await browser.newPage({ baseURL, locale: "pt-BR" });
    page.on("pageerror", (erro) => erros.push(erro.message));
    page.setDefaultTimeout(20000);
    await page.goto("/login", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: nome }).click();
    await page.getByRole("button", { name: /Entrar/ }).click();
    await page.waitForURL("**/operacoes");
    return page;
  }
  const carla = await entrar(/Carla Menezes/);
  db = new DatabaseSync(ambiente.arquivo, { readOnly: true });
  db.exec("PRAGMA query_only = ON");
  const saldo = () => db.prepare(`SELECT SUM(ROUND(saldo_aberto*100)) AS valor
    FROM vw_parcela_canonica WHERE venda_vigente=1 AND saldo_aberto>0`).get().valor;
  const vendas = () => db.prepare(`SELECT COUNT(*) n FROM vw_contrato_canonico
    WHERE venda_vigente=1 AND dt_assinatura BETWEEN '2026-01-01' AND '2026-11-30'`).get().n;
  const inicial = saldo(), contratos = vendas();
  const valor = 66166643;

  async function conferir(page, estado, ativa = false) {
    const u = db.prepare("SELECT situacao_efetiva s FROM vw_unidade_canonica WHERE id_unidade=?").get(365);
    assert.equal(u.s, estado);
    assert.equal(saldo(), inicial + (ativa ? valor : 0));
    assert.equal(vendas(), contratos + Number(ativa));
    const versao = () => db.prepare("PRAGMA data_version").get().data_version;
    const antes = versao();
    await page.goto("/assistente", { waitUntil: "networkidle" });
    async function perguntar(pergunta) {
      const campo = page.getByRole("textbox", { name: "Sua pergunta" });
      const requisicao = page.waitForResponse((r) => r.url().endsWith("/api/assistente") && r.request().method() === "POST");
      await campo.fill(pergunta);
      await campo.press("Enter");
      const resposta = await requisicao;
      assert.equal(resposta.status(), 200);
      const r = await resposta.json();
      assert.equal(r.tipo, "resposta", r.texto);
      await page.getByRole("article").last().getByText(r.texto, { exact: true }).waitFor();
      const e = r.evidencia;
      return { ...r, linha: db.prepare(e.sql).get(...e.parametros) };
    }
    const unidade = await perguntar("Qual a situação da unidade #365?");
    assert.ok(unidade.texto.includes(estado));
    assert.equal(unidade.linha.estado, estado);
    await page.getByText(/Ver evidências/).click();
    await page.getByRole("cell", { name: estado, exact: true }).waitFor();
    const aberta = await perguntar("Quanto temos em aberto?");
    assert.equal(aberta.linha.valor_total, saldo());
    assert.equal(aberta.destaques[0].valor, moeda(saldo()));
    const ano = await perguntar("Quantas vendas em 2026?");
    assert.equal(ano.linha.total, vendas());
    assert.equal(ano.destaques[0].valor, String(vendas()));
    await page.goto("/analitico", { waitUntil: "networkidle" });
    await page.getByText(moeda(saldo()), { exact: true }).first().waitFor();
    assert.equal(versao(), antes);
    t.diagnostic(`${estado} · ${moeda(saldo())} · ${vendas()} vendas em 2026`);
  }

  await conferir(carla, "Disponível");
  await carla.goto("/operacoes", { waitUntil: "networkidle" });
  const projeto = carla.getByRole("combobox", { name: /Empreendimento/ });
  await projeto.fill("Alameda Norte");
  await projeto.press("Enter");
  const unidade = carla.getByRole("combobox", { name: "Unidade", exact: true });
  await unidade.fill("#365");
  await unidade.press("Enter");
  await carla.getByLabel("Pesquisar comprador").fill("#187");
  await carla.getByLabel("Selecionar comprador").selectOption("187");
  await carla.getByLabel(/Data de Assinatura/).fill("2026-11-30");
  await carla.getByLabel(/Forma de Pagamento/).selectOption("À vista");
  await carla.getByLabel(/Valor Proposto/).fill((valor / 100).toFixed(2));
  const post = carla.waitForResponse((r) => r.url().endsWith("/api/vendas") && r.request().method() === "POST");
  await carla.locator("form button[type=submit]").first().click();
  const { resultado } = await (await post).json();
  assert.equal(resultado.situacao_contrato, "Aguardando Aprovação");
  const id = resultado.id_contrato;
  const dados = db.prepare("SELECT id_unidade, id_pessoa, forma_pagamento FROM contrato WHERE id_contrato=?").get(id);
  assert.deepEqual({ ...dados }, { id_unidade: 365, id_pessoa: 187, forma_pagamento: "À vista" });
  await conferir(carla, "Reservada");

  const lia = await entrar(/Lia Nogueira/);
  await lia.getByRole("button", { name: /Fila de Aprovações/ }).click();
  await lia.getByRole("button", { name: "Aprovar Venda" }).click();
  await lia.getByText(/Aprovado com Sucesso/).first().waitFor();
  await conferir(lia, "Vendida", true);

  const bia = await entrar(/Bia Fontes/);
  await bia.getByRole("button", { name: /Contratos Ativos/ }).click();
  await bia.getByPlaceholder(/Buscar por #contrato/).fill("#" + id);
  await bia.locator("tr").filter({ hasText: "#" + id }).getByText("Distratar").click();
  await bia.getByLabel(/Data efetiva do distrato/i).fill("2026-11-30");
  await bia.getByRole("button", { name: /Confirmar Distrato/ }).click();
  await bia.getByText(/Distrato Registrado/).first().waitFor();
  await conferir(bia, "Disponível");
  const trilha = db.prepare("SELECT acao FROM historico_auditoria WHERE id_contrato=? ORDER BY id_historico").all(id);
  assert.deepEqual(trilha.map((r) => r.acao), ["VENDA_AGUARDANDO_APROVACAO", "APROVACAO", "DISTRATO"]);
  assert.deepEqual(erros, []);
});
