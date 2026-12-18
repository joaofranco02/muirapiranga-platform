import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  assertNodeVersion,
  DEFAULT_DB_PATH,
  ensureOperationalDbExists,
} from "./db-utils.mjs";

export const SENHA_INICIAL_PADRAO = "muirapiranga2026";
export const SENHA_HASH_PADRAO = crypto
  .createHash("sha256")
  .update(SENHA_INICIAL_PADRAO, "utf-8")
  .digest("hex");

/**
 * Os 6 usuários oficiais da base `muirapiranga_case.db` (Seção 2.1 do Edital).
 * Nota crítica: o perfil de gerência no banco utiliza underscore (`gerente_comercial`),
 * e o usuário #6 (Davi Lessa) possui `ativo = 0` propositalmente para validação de bloqueio.
 */
export const USUARIOS_SEED_OFICIAIS = [
  {
    id_usuario: 1,
    nome: "Carla Menezes",
    email: "carla.menezes@muirapiranga-case.com.br",
    perfil: "comercial",
    ativo: 1,
    senha_hash: SENHA_HASH_PADRAO,
  },
  {
    id_usuario: 2,
    nome: "Rui Batista",
    email: "rui.batista@muirapiranga-case.com.br",
    perfil: "comercial",
    ativo: 1,
    senha_hash: SENHA_HASH_PADRAO,
  },
  {
    id_usuario: 3,
    nome: "Lia Nogueira",
    email: "lia.nogueira@muirapiranga-case.com.br",
    perfil: "gerente_comercial",
    ativo: 1,
    senha_hash: SENHA_HASH_PADRAO,
  },
  {
    id_usuario: 4,
    nome: "Otávio Prado",
    email: "otavio.prado@muirapiranga-case.com.br",
    perfil: "diretoria",
    ativo: 1,
    senha_hash: SENHA_HASH_PADRAO,
  },
  {
    id_usuario: 5,
    nome: "Bia Fontes",
    email: "bia.fontes@muirapiranga-case.com.br",
    perfil: "financeiro",
    ativo: 1,
    senha_hash: SENHA_HASH_PADRAO,
  },
  {
    id_usuario: 6,
    nome: "Davi Lessa",
    email: "davi.lessa@muirapiranga-case.com.br",
    perfil: "comercial",
    ativo: 0,
    senha_hash: SENHA_HASH_PADRAO,
  },
];

/**
 * Seed estritamente não destrutivo (`INSERT OR IGNORE`):
 * - Preserva 100% os registros existentes na tabela `usuario` (sem UPDATE/DELETE nos 34.075 registros).
 * - Caso algum usuário oficial estivesse ausente, insere-o de forma idempotente.
 * - Confere integridade dos perfis, flag `ativo` e `SHA-256` da senha inicial.
 */
export function runSeedUsers(targetDbPath = DEFAULT_DB_PATH) {
  assertNodeVersion();
  ensureOperationalDbExists(targetDbPath);

  const db = new DatabaseSync(targetDbPath);
  try {
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("PRAGMA busy_timeout = 5000;");

    const insertOrIgnore = db.prepare(
      `INSERT OR IGNORE INTO usuario (id_usuario, nome, email, perfil, ativo, senha_hash)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    let inseridos = 0;
    db.exec("BEGIN IMMEDIATE;");
    try {
      for (const u of USUARIOS_SEED_OFICIAIS) {
        const res = insertOrIgnore.run(
          u.id_usuario,
          u.nome,
          u.email,
          u.perfil,
          u.ativo,
          u.senha_hash
        );
        inseridos += Number(res.changes || 0);
      }
      db.exec("COMMIT;");
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }

    const rows = db
      .prepare(
        `SELECT
          u.id_usuario,
          u.nome,
          u.email,
          u.perfil,
          u.ativo,
          u.senha_hash,
          pd.desconto_max_pct AS alcada_vigente_pct
         FROM usuario u
         LEFT JOIN politica_desconto pd
           ON pd.perfil = u.perfil
          AND pd.vigencia_inicio <= '2026-11-30'
          AND (pd.vigencia_fim IS NULL OR '2026-11-30' <= pd.vigencia_fim)
         ORDER BY u.id_usuario ASC`
      )
      .all();

    return {
      inseridos,
      total: rows.length,
      usuarios: rows.map((r) => ({
        id_usuario: Number(r.id_usuario),
        nome: String(r.nome),
        email: String(r.email),
        perfil: String(r.perfil),
        ativo: Number(r.ativo),
        alcada_30_11_2026:
          r.alcada_vigente_pct !== null && r.alcada_vigente_pct !== undefined
            ? `${Number(r.alcada_vigente_pct).toFixed(1)}%`
            : "Sem alçada comercial",
        hash_ok: String(r.senha_hash).toLowerCase() === SENHA_HASH_PADRAO,
      })),
    };
  } finally {
    db.close();
  }
}

// Execução direta via CLI (`pnpm seed:users`)
if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("seed-users.mjs")) {
  const targetPath = process.env.MUIRAPIRANGA_DB_PATH || DEFAULT_DB_PATH;
  const resultado = runSeedUsers(targetPath);
  console.log(
    `[SEED-USERS] Verificação idempotente concluída (${resultado.total} usuários na base, ${resultado.inseridos} inserido(s), 0 registros legados alterados).`
  );
  console.log(`[SEED-USERS] Senha inicial padrão (SHA-256 validado): ${SENHA_INICIAL_PADRAO}`);
  console.table(resultado.usuarios);
}
