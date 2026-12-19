import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { assertOperationalTarget } from "../lib/db/protect-seed.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, "..");
export const SEED_DB_PATH = path.join(ROOT_DIR, "data", "seed", "muirapiranga_case.db");
export const DEFAULT_DB_PATH = path.join(ROOT_DIR, "data", "muirapiranga_case.db");
export const SQL_DDL_PATH = path.join(ROOT_DIR, "sql", "schema_aditivo_e_views.sql");

export function assertNodeVersion() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 13)) {
    console.error(
      `[ERRO] Node.js >= 22.13.0 é obrigatório para suporte nativo a node:sqlite (versão atual: ${process.versions.node}).`
    );
    process.exit(1);
  }
}

export function ensureOperationalDbExists(targetDbPath = DEFAULT_DB_PATH) {
  if (!fs.existsSync(SEED_DB_PATH)) {
    throw new Error(`Banco seed original não encontrado em: ${SEED_DB_PATH}`);
  }
  assertOperationalTarget(SEED_DB_PATH, targetDbPath);
  const dir = path.dirname(targetDbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(targetDbPath)) {
    fs.copyFileSync(SEED_DB_PATH, targetDbPath, fs.constants.COPYFILE_EXCL);
    console.log(`[DB] Banco operacional inicializado a partir do seed em: ${targetDbPath}`);
  }
}

function hasColumn(db, tableName, columnName) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return cols.some((c) => c.name === columnName);
}

export function applyAdditiveBootstrap(targetDbPath = DEFAULT_DB_PATH) {
  ensureOperationalDbExists(targetDbPath);
  if (!fs.existsSync(SQL_DDL_PATH)) {
    throw new Error(`Arquivo DDL canônico não encontrado em: ${SQL_DDL_PATH}`);
  }

  const db = new DatabaseSync(targetDbPath);
  try {
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA busy_timeout = 5000;");

    db.exec("BEGIN IMMEDIATE;");
    try {
      // Colunas aditivas opcionais em contrato (sem tocar nos 1.528 registros legados)
      if (!hasColumn(db, "contrato", "reprovado_por")) {
        db.exec("ALTER TABLE contrato ADD COLUMN reprovado_por INTEGER REFERENCES usuario(id_usuario);");
      }
      if (!hasColumn(db, "contrato", "dt_reprovacao")) {
        db.exec("ALTER TABLE contrato ADD COLUMN dt_reprovacao TEXT;");
      }
      if (!hasColumn(db, "contrato", "observacao_fluxo")) {
        db.exec("ALTER TABLE contrato ADD COLUMN observacao_fluxo TEXT;");
      }

      // Colunas aditivas opcionais em parcela (sem tocar nos 28.711 registros legados)
      if (!hasColumn(db, "parcela", "cancelada_distrato")) {
        db.exec("ALTER TABLE parcela ADD COLUMN cancelada_distrato INTEGER NOT NULL DEFAULT 0;");
      }
      if (!hasColumn(db, "parcela", "dt_cancelamento")) {
        db.exec("ALTER TABLE parcela ADD COLUMN dt_cancelamento TEXT;");
      }

      // Executa DDL aditivo (historico_auditoria, índices e 5 Views SQL Canônicas)
      const ddlSql = fs.readFileSync(SQL_DDL_PATH, "utf-8");
      db.exec(ddlSql);

      // Seed idempotente não destrutivo dos 6 usuários oficiais (INSERT OR IGNORE — 0 mutação em existentes)
      const senhaHashPadrao = "485d62664b66b00e18ae0a792c8ddeaa36c9181cf266c8aa1c56b9938cad9ce6";
      const seedUsers = [
        [1, "Carla Menezes", "carla.menezes@muirapiranga-case.com.br", "comercial", 1, senhaHashPadrao],
        [2, "Rui Batista", "rui.batista@muirapiranga-case.com.br", "comercial", 1, senhaHashPadrao],
        [3, "Lia Nogueira", "lia.nogueira@muirapiranga-case.com.br", "gerente_comercial", 1, senhaHashPadrao],
        [4, "Otávio Prado", "otavio.prado@muirapiranga-case.com.br", "diretoria", 1, senhaHashPadrao],
        [5, "Bia Fontes", "bia.fontes@muirapiranga-case.com.br", "financeiro", 1, senhaHashPadrao],
        [6, "Davi Lessa", "davi.lessa@muirapiranga-case.com.br", "comercial", 0, senhaHashPadrao],
      ];
      const stmtSeedUser = db.prepare(
        `INSERT OR IGNORE INTO usuario (id_usuario, nome, email, perfil, ativo, senha_hash)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const u of seedUsers) {
        stmtSeedUser.run(...u);
      }

      db.exec("COMMIT;");
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }

    const totalRow = db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM projeto) +
          (SELECT COUNT(*) FROM unidade) +
          (SELECT COUNT(*) FROM pessoa) +
          (SELECT COUNT(*) FROM corretor) +
          (SELECT COUNT(*) FROM usuario) +
          (SELECT COUNT(*) FROM politica_desconto) +
          (SELECT COUNT(*) FROM contrato) +
          (SELECT COUNT(*) FROM parcela) AS total_registros`
      )
      .get();

    return { totalRegistros: Number(totalRow.total_registros) };
  } finally {
    db.close();
  }
}
