// Execute após o build. Cada execução usa outra porta e outro banco.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { criarAmbiente } from "./servidor.mjs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

async function iniciar(t) {
  const ambiente = await criarAmbiente();
  let db, browser;
  t.after(async () => {
    db?.close();
    await browser?.close();
    await ambiente.fechar();
  });
  const baseURL = await ambiente.iniciar();
  browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM || undefined });
  const page = await browser.newPage({ baseURL, locale: "pt-BR" });
  page.setDefaultTimeout(15000);
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Carla Menezes/ }).click();
  await page.getByRole("button", { name: /Entrar/ }).click();
  await page.waitForURL("**/operacoes");
  db = new DatabaseSync(ambiente.arquivo, { readOnly: true });
  return { page, db };
}

function estado(db) {
  return ["contrato", "unidade", "parcela", "historico_auditoria"].map((tabela) => {
    const hash = createHash("sha256");
    for (const row of db.prepare(`SELECT * FROM ${tabela} ORDER BY rowid`).iterate()) {
      hash.update(JSON.stringify(row));
    }
    return hash.digest("hex");
  });
}

test("da escolha do comprador até o contrato e a auditoria", { timeout: 120000 }, async (t) => {
  const { page, db } = await iniciar(t);
  const posts = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && new URL(req.url()).pathname === "/api/vendas") {
      posts.push(req.postDataJSON());
    }
  });
  const unidade = page.getByRole("combobox", { name: "Unidade", exact: true });
  const campo = page.getByLabel("Pesquisar comprador");
  const lista = page.getByLabel("Selecionar comprador");
  const confirmar = page.locator("form button[type=submit]").first();
  const resumo = page.getByRole("region", { name: "Resumo da venda" });
  const antes = estado(db);

  async function bloqueado() {
    assert.ok(await confirmar.isDisabled());
    await confirmar.evaluate((botao) => botao.click());
    await campo.press("Enter");
    await confirmar.evaluate((botao) => botao.form.requestSubmit());
    assert.equal(posts.length, 0);
  }

  async function gravar() {
    const resposta = page.waitForResponse((r) =>
      r.url().endsWith("/api/vendas") && r.request().method() === "POST");
    await confirmar.click();
    const res = await resposta;
    const dados = await res.json();
    assert.equal(res.status(), 201, dados.error);
    const { id_contrato, id_pessoa } = dados.resultado;
    const registro = db.prepare(`SELECT c.id_pessoa, c.id_corretor, c.id_unidade, c.valor_contrato,
        json_extract(h.estado_novo_json, '$.id_pessoa') AS auditado
      FROM contrato c JOIN historico_auditoria h USING (id_contrato)
      WHERE c.id_contrato = ? AND h.acao = 'VENDA_DIRETA'`).get(id_contrato);
    assert.equal(registro.id_pessoa, id_pessoa);
    assert.equal(registro.auditado, id_pessoa);
    return registro;
  }

  await unidade.click();
  await page.getByRole("option", { name: /^#22\b/ }).click();
  await bloqueado();
  await lista.selectOption({ index: 1 });
  assert.ok(await confirmar.isEnabled());
  await campo.fill("SemClienteNebulosaXYZ");
  await bloqueado();
  await page.getByText(/Nenhum cliente encontrado/).waitFor();
  await bloqueado();
  await page.route("**/api/pessoas?q=falha*", (route) => route.fulfill({ status: 503, json: {} }));
  await campo.fill("falha");
  await page.getByText(/Não foi possível buscar/).waitFor();
  await bloqueado();

  // Libera o JSON da primeira busca só depois que a segunda já foi selecionada.
  await page.evaluate(() => {
    const ler = Response.prototype.json;
    Response.prototype.json = async function () {
      const dados = await ler.call(this);
      if (new URL(this.url).searchParams.get("q") === "#507") {
        await new Promise((resolve) => { window.liberarBusca = resolve; });
      }
      return dados;
    };
  });
  await campo.fill("#507");
  await page.waitForFunction(() => !!window.liberarBusca);
  await bloqueado();
  await campo.fill("#187");
  await lista.locator('option[value="187"]').waitFor({ state: "attached" });
  assert.equal(await lista.locator("option").count(), 2);
  assert.equal(await lista.inputValue(), "");
  await bloqueado();
  await lista.selectOption("187");
  await page.evaluate(() => window.liberarBusca());
  await page.waitForLoadState("networkidle");
  assert.equal(await lista.inputValue(), "187");
  await page.getByRole("button", { name: "Novo Cliente" }).click();
  await page.getByRole("button", { name: "Cliente Existente" }).click();
  await bloqueado();
  assert.deepEqual(estado(db), antes);
  assert.equal(posts.length, 0);
  t.diagnostic("Busca pendente, vazia, com erro ou sem escolha. Zero POST e quatro tabelas idênticas.");

  await campo.fill("#187");
  await lista.selectOption("187");
  const texto = (await resumo.innerText()).replace(/\s+/g, " ");
  assert.match(texto, /#187\b/);
  const pessoa = db.prepare("SELECT nome_canonico FROM vw_pessoa_canonica WHERE id_pessoa = 187").get();
  assert.ok(texto.includes(pessoa.nome_canonico.replace(/\s+/g, " ").trim()));
  assert.match(texto, /#22\b/);
  assert.match(texto, /Sem corretor/);
  assert.match(texto, /686\.217,03/);
  const venda = await gravar();
  assert.equal(posts.length, 1);
  assert.equal(posts[0].id_pessoa, 187);
  assert.equal(venda.id_pessoa, 187);
  assert.equal(venda.id_unidade, 22);
  assert.equal(venda.valor_contrato, 686217.03);
  assert.equal(venda.id_corretor, null);
  await page.getByText(/Venda Direta Concluída/).first().waitFor();
  assert.equal(await lista.inputValue(), "");

  await unidade.click();
  await page.getByRole("option").first().click();
  await page.getByRole("button", { name: "Novo Cliente" }).click();
  await page.getByLabel(/Nome Completo/).fill("Cliente Teste Navegador");
  await page.getByLabel(/Telefone com DDD/).fill("91900007777");
  await page.getByLabel(/Corretor Responsável/).selectOption({ index: 1 });
  const nova = await gravar();
  assert.equal(posts.length, 2);
  assert.equal(posts[1].modo_cliente, "novo");
  assert.equal(posts[1].id_pessoa, null);
  assert.ok(nova.id_corretor && nova.id_corretor === posts[1].id_corretor);
  assert.equal(db.prepare("SELECT nome FROM pessoa WHERE id_pessoa = ?").get(nova.id_pessoa).nome,
    "Cliente Teste Navegador");
  t.diagnostic(`Resumo, POST, contrato e auditoria conferidos. Comprador #187 e novo cadastro #${nova.id_pessoa}.`);
});

test("simulador, teclado, data, aprovação e distrato no navegador", { timeout: 120000 }, async (t) => {
  const { page, db } = await iniciar(t);
  const projeto = page.getByRole("combobox", { name: /Empreendimento/ });
  const unidade = page.getByRole("combobox", { name: "Unidade", exact: true });
  const valor = page.getByLabel(/Valor Proposto/);
  const data = page.getByLabel(/Data de Assinatura/);
  const confirmar = page.locator("form button[type=submit]").first();
  await projeto.focus();
  await projeto.press("ArrowDown");
  await projeto.press("Escape");
  await projeto.press("Tab");
  await unidade.fill("#145");
  await unidade.press("Enter");
  await page.getByLabel("Pesquisar comprador").fill("#187");
  await page.getByLabel("Selecionar comprador").selectOption("187");
  for (const preco of ["600009.98", "600009.99", "600010.00"]) {
    await valor.fill(preco);
    assert.match(await confirmar.innerText(), preco === "600009.98" ? /Acima da Alçada/ : /venda direta/);
  }
  await page.getByRole("button", { name: /^Teto/ }).click();
  assert.equal(await valor.inputValue(), "600009.99");
  await data.fill("2026-12-01");
  assert.ok(await confirmar.isDisabled());
  assert.ok(await data.evaluate((campo) => campo.validity.rangeOverflow));
  await data.fill("2026-11-30");
  await projeto.fill("Jatoba");
  await projeto.press("Enter");
  await unidade.fill("#207");
  await unidade.press("Enter");
  for (const preco of ["559777.44", "559777.46", "559777.45"]) {
    await valor.fill(preco);
    const painel = await page.locator("aside").last().innerText();
    assert.match(painel, preco === "559777.44" ? /Diretoria/ : /Gerente Comercial/);
  }
  await data.fill("2026-11-01");
  const res = page.waitForResponse((r) => r.url().endsWith("/api/vendas") && r.request().method() === "POST");
  await confirmar.click();
  const venda = await (await res).json();
  assert.equal(venda.resultado.situacao_contrato, "Aguardando Aprovação");
  await page.getByText(/Venda Encaminhada para Aprovação/).first().waitFor();
  const login = await page.request.post("/api/auth/login", {
    data: { email: "lia.nogueira@muirapiranga-case.com.br", senha: "muirapiranga2026" },
  });
  assert.equal(login.status(), 200);
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Fila de Aprovações/ }).click();
  await page.getByRole("button", { name: "Aprovar Venda" }).click();
  await page.getByText(/Aprovado com Sucesso/).first().waitFor();
  const contrato = db.prepare("SELECT * FROM vw_contrato_canonico WHERE id_contrato = ?").get(venda.resultado.id_contrato);
  assert.equal(contrato.conformidade_alcada, "APROVACAO_VALIDA");
  assert.equal(contrato.dt_aprovacao, "2026-11-30");
  await page.getByRole("button", { name: /Contratos Ativos/ }).click();
  await page.getByPlaceholder(/Buscar por #contrato/).fill("#" + venda.resultado.id_contrato);
  await page.locator("tr").filter({ hasText: "#" + venda.resultado.id_contrato }).getByText("Distratar").click();
  const distrato = page.getByLabel(/Data efetiva do distrato/i);
  assert.equal(await distrato.getAttribute("min"), "2026-11-30");
  assert.equal(await distrato.getAttribute("max"), "2026-11-30");
  for (const invalida of ["2026-11-10", "2026-12-01"]) {
    await distrato.fill(invalida);
    assert.ok(await page.getByRole("button", { name: /Confirmar Distrato/ }).isDisabled());
  }
});
