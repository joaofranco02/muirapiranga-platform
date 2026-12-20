// Execute após o build. Cada execução usa outra porta e outro banco.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

async function iniciar(t) {
  const dir = await mkdtemp(path.join(tmpdir(), "muira-navegador-"));
  const arquivo = path.join(dir, "vendas.db");
  process.env.MUIRAPIRANGA_DB_PATH = arquivo;
  process.env.NEXT_TELEMETRY_DISABLED = "1";
  const app = require("next")({ dev: false, dir: process.cwd() });
  const server = createServer(app.getRequestHandler());
  let db, browser;
  t.after(async () => {
    db?.close();
    await browser?.close();
    server.close();
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  await app.prepare();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const baseURL = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM || undefined });
  const page = await browser.newPage({ baseURL, locale: "pt-BR" });
  page.setDefaultTimeout(15000);
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Carla Menezes/ }).click();
  await page.getByRole("button", { name: /Entrar/ }).click();
  await page.waitForURL("**/operacoes");
  db = new DatabaseSync(arquivo, { readOnly: true });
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
