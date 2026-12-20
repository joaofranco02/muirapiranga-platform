import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";
import { closeWriteConnection, getDb } from "@/lib/db/connection";
import { listarUsuariosDemo } from "@/lib/domain/auth";
import { closeReadOnlyConnection } from "@/lib/db/connection-readonly";
import { registrarVenda } from "@/lib/domain/vendas";

export function ambiente(t: TestContext) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "muira-operacao-"));
  const anterior = process.env.MUIRAPIRANGA_DB_PATH;
  process.env.MUIRAPIRANGA_DB_PATH = path.join(pasta, "isolado.db");
  t.after(() => {
    closeReadOnlyConnection();
    closeWriteConnection();
    if (anterior === undefined) delete process.env.MUIRAPIRANGA_DB_PATH;
    else process.env.MUIRAPIRANGA_DB_PATH = anterior;
    fs.rmSync(pasta, { recursive: true, force: true });
  });
  const db = getDb();
  const usuarios = listarUsuariosDemo();
  const carla = usuarios.find((u) => u.id_usuario === 1);
  const lia = usuarios.find((u) => u.id_usuario === 3);
  const diretoria = usuarios.find((u) => u.perfil === "diretoria");
  assert.ok(carla && lia && diretoria);

  const venda = (id_unidade: number, valor_contrato: number, dt_assinatura = "2026-11-30") =>
    registrarVenda({
      id_unidade, valor_contrato, dt_assinatura, forma_pagamento: "À vista",
      modo_cliente: "existente", id_pessoa: 56,
    }, carla);
  return { db, venda, carla, lia, diretoria };
}
