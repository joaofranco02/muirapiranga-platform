import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { it } from "node:test";
import { runAdditiveBootstrapOnConnection, SEED_DB_PATH } from "@/lib/db/bootstrap";
import { buscarPessoasCanonicas } from "@/lib/domain/operacoes-queries";
import { RegistrarVendaSchema } from "@/lib/domain/vendas";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

it("reserva #ID para igualdade e mantém pesquisas textuais e numéricas", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "muira-busca-"));
  const arquivo = path.join(dir, "clientes.db");
  fs.copyFileSync(SEED_DB_PATH, arquivo);
  const db = new DatabaseSync(arquivo);
  t.after(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  runAdditiveBootstrapOnConnection(db);
  const pessoas = buscarPessoasCanonicas(db, " #187 ");
  assert.deepEqual(pessoas.map((p) => p.id_pessoa), [187]);
  assert.deepEqual(buscarPessoasCanonicas(db, "SemClienteNebulosaXYZ"), []);
  const { nome, cpf, telefone } = pessoas[0];
  assert.ok(cpf && telefone);
  for (const termo of [nome, cpf, telefone, "187"]) {
    assert.ok(buscarPessoasCanonicas(db, termo, 100).some((p) => p.id_pessoa === 187));
  }
});

it("exige ID explícito e válido para cliente existente", () => {
  const venda = { id_unidade: 22, modo_cliente: "existente", forma_pagamento: "À vista", valor_contrato: 686217.03 };
  for (const id_pessoa of [undefined, null, "", true, [187], 0, 1.1]) {
    assert.ok(!RegistrarVendaSchema.safeParse({ ...venda, id_pessoa }).success);
  }
  assert.ok(RegistrarVendaSchema.safeParse({ ...venda, id_pessoa: 187 }).success);
});
