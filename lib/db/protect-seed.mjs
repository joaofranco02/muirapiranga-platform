import fs from "node:fs";

/** Compara os arquivos físicos, inclusive quando o destino é um link para o seed. */
export function assertOperationalTarget(seedPath, targetPath) {
  const seed = fs.statSync(seedPath, { bigint: true });
  const target = fs.statSync(targetPath, { bigint: true, throwIfNoEntry: false });
  if (target && seed.dev === target.dev && seed.ino === target.ino) {
    throw new Error("O banco operacional não pode ser o seed original. Confira MUIRAPIRANGA_DB_PATH.");
  }
}
