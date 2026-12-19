import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { assertOperationalTarget } from "./protect-seed.mjs";

export const SEED_DB_PATH = path.join(process.cwd(), "data", "seed", "muirapiranga_case.db");
export const DEFAULT_DB_PATH = path.join(process.cwd(), "data", "muirapiranga_case.db");
export const SQL_DDL_PATH = path.join(process.cwd(), "sql", "schema_aditivo_e_views.sql");

export function resolveOperationalDbPath(): string {
  return process.env.MUIRAPIRANGA_DB_PATH
    ? path.resolve(process.env.MUIRAPIRANGA_DB_PATH)
    : DEFAULT_DB_PATH;
}

export function ensureOperationalDbFile(targetPath = resolveOperationalDbPath()): void {
  assertOperationalTarget(SEED_DB_PATH, targetPath);
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(targetPath)) {
    fs.copyFileSync(SEED_DB_PATH, targetPath, fs.constants.COPYFILE_EXCL);
  }
}

function hasColumn(db: DatabaseSync, tableName: string, columnName: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return rows.some((row) => row.name === columnName);
}

/**
 * Executa migração estritamente aditiva e idempotente na instância SQLite:
 * - Jamais executa UPDATE/DELETE nos 34.075 registros históricos originais.
 * - Adiciona colunas opcionais de fluxo em `contrato` e `parcela` se ausentes.
 * - Cria `historico_auditoria` e as 5 Views SQL Canônicas.
 */
export function runAdditiveBootstrapOnConnection(db: DatabaseSync): void {
  if (!fs.existsSync(SQL_DDL_PATH)) {
    throw new Error(`DDL SQL canônico não encontrado em ${SQL_DDL_PATH}`);
  }

  db.exec("BEGIN IMMEDIATE;");
  try {
    if (!hasColumn(db, "contrato", "reprovado_por")) {
      db.exec("ALTER TABLE contrato ADD COLUMN reprovado_por INTEGER REFERENCES usuario(id_usuario);");
    }
    if (!hasColumn(db, "contrato", "dt_reprovacao")) {
      db.exec("ALTER TABLE contrato ADD COLUMN dt_reprovacao TEXT;");
    }
    if (!hasColumn(db, "contrato", "observacao_fluxo")) {
      db.exec("ALTER TABLE contrato ADD COLUMN observacao_fluxo TEXT;");
    }

    if (!hasColumn(db, "parcela", "cancelada_distrato")) {
      db.exec("ALTER TABLE parcela ADD COLUMN cancelada_distrato INTEGER NOT NULL DEFAULT 0;");
    }
    if (!hasColumn(db, "parcela", "dt_cancelamento")) {
      db.exec("ALTER TABLE parcela ADD COLUMN dt_cancelamento TEXT;");
    }

    const ddl = fs.readFileSync(SQL_DDL_PATH, "utf-8");
    db.exec(ddl);
    db.exec("COMMIT;");
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // ignora se já revertido pelo SQLite
    }
    throw err;
  }
}
