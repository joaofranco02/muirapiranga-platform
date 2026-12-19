import fs from "node:fs";
import { assertOperationalTarget } from "../lib/db/protect-seed.mjs";
import {
  assertNodeVersion,
  applyAdditiveBootstrap,
  DEFAULT_DB_PATH,
  SEED_DB_PATH,
} from "./db-utils.mjs";

assertNodeVersion();

const targetPath = process.env.MUIRAPIRANGA_DB_PATH || DEFAULT_DB_PATH;
if (!fs.existsSync(SEED_DB_PATH)) {
  console.error(`[ERRO] Seed original não encontrado em: ${SEED_DB_PATH}`);
  process.exit(1);
}

assertOperationalTarget(SEED_DB_PATH, targetPath);
for (const suffix of ["", "-wal", "-shm"]) {
  const file = `${targetPath}${suffix}`;
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
  }
}

fs.copyFileSync(SEED_DB_PATH, targetPath, fs.constants.COPYFILE_EXCL);
const { totalRegistros } = applyAdditiveBootstrap(targetPath);
console.log(
  `[RESET-DB] Banco restaurado com sucesso a partir do seed original e bootstrap reaplicado (${totalRegistros} registros intactos).`
);
