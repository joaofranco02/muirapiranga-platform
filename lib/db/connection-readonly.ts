import { DatabaseSync } from "node:sqlite";
import { resolveOperationalDbPath, SEED_DB_PATH } from "./bootstrap";
import { assertOperationalTarget } from "./protect-seed.mjs";

let activeReadOnlyDb: DatabaseSync | null = null;
let activeReadOnlyPath: string | null = null;

/**
 * Conexão física estritamente somente leitura (`{ readOnly: true }` + `PRAGMA query_only = ON`)
 * para consultas analíticas seguras e para o Assistente de IA.
 */
export function getReadOnlyDb(): DatabaseSync {
  const targetPath = resolveOperationalDbPath();

  if (activeReadOnlyDb && activeReadOnlyPath === targetPath) {
    return activeReadOnlyDb;
  }

  if (activeReadOnlyDb) {
    try {
      activeReadOnlyDb.close();
    } catch {
      // ignora
    }
    activeReadOnlyDb = null;
    activeReadOnlyPath = null;
  }

  // O início da aplicação prepara o banco. Uma consulta jamais cria ou migra arquivos.
  assertOperationalTarget(SEED_DB_PATH, targetPath);

  const roDb = new DatabaseSync(targetPath, { readOnly: true });
  roDb.exec("PRAGMA query_only = ON;");
  roDb.exec("PRAGMA busy_timeout = 5000;");

  activeReadOnlyDb = roDb;
  activeReadOnlyPath = targetPath;
  return roDb;
}

export function closeReadOnlyConnection(): void {
  if (activeReadOnlyDb) {
    try {
      activeReadOnlyDb.close();
    } catch {
      // ignora
    }
    activeReadOnlyDb = null;
    activeReadOnlyPath = null;
  }
}
