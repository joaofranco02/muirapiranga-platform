import { DatabaseSync } from "node:sqlite";
import {
  ensureOperationalDbFile,
  resolveOperationalDbPath,
  runAdditiveBootstrapOnConnection,
} from "./bootstrap";

let activeDb: DatabaseSync | null = null;
let activeDbPath: string | null = null;
let inImmediateTx = false;

export function getDb(): DatabaseSync {
  const targetPath = resolveOperationalDbPath();

  if (activeDb && activeDbPath === targetPath) {
    return activeDb;
  }

  if (activeDb) {
    try {
      activeDb.close();
    } catch {
      // ignora fechamento anterior
    }
    activeDb = null;
    activeDbPath = null;
  }

  ensureOperationalDbFile(targetPath);
  const db = new DatabaseSync(targetPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA busy_timeout = 5000;");

  runAdditiveBootstrapOnConnection(db);

  activeDb = db;
  activeDbPath = targetPath;
  return db;
}

/**
 * Executa função de negócio dentro de transação atômica `BEGIN IMMEDIATE`,
 * garantindo lock imediato de escrita no SQLite contra corridas e vendas duplas.
 */
export function withImmediateTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  if (inImmediateTx) {
    return fn(db);
  }

  db.exec("BEGIN IMMEDIATE;");
  inImmediateTx = true;
  try {
    const result = fn(db);
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // ignora erro de rollback se já abortado pelo motor
    }
    throw err;
  } finally {
    inImmediateTx = false;
  }
}

export function plainRow<T>(row: T | undefined): T | undefined {
  if (!row || typeof row !== "object") return row;
  return { ...(row as Record<string, unknown>) } as T;
}

export function plainRows<T>(rows: unknown[]): T[] {
  return rows.map((r) =>
    r && typeof r === "object" ? ({ ...(r as Record<string, unknown>) } as T) : (r as T)
  );
}

export function closeWriteConnection(): void {
  if (activeDb) {
    try {
      activeDb.close();
    } catch {
      // ignora
    }
    activeDb = null;
    activeDbPath = null;
    inImmediateTx = false;
  }
}
