import { assertNodeVersion, applyAdditiveBootstrap, DEFAULT_DB_PATH } from "./db-utils.mjs";

assertNodeVersion();
const targetPath = process.env.MUIRAPIRANGA_DB_PATH || DEFAULT_DB_PATH;
const { totalRegistros } = applyAdditiveBootstrap(targetPath);
console.log(`[DB] Bootstrap aditivo aplicado com sucesso (${totalRegistros} registros nas 8 tabelas base).`);
