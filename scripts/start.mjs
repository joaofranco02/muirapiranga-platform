import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import {
  assertNodeVersion,
  applyAdditiveBootstrap,
  DEFAULT_DB_PATH,
  ROOT_DIR,
} from "./db-utils.mjs";

function runNextCommand(args) {
  const nextBin = path.join(ROOT_DIR, "node_modules", "next", "dist", "bin", "next");
  if (!fs.existsSync(nextBin)) {
    console.error("[ERRO] Dependências não instaladas. Execute `pnpm install` (ou `npm install`) primeiro.");
    process.exit(1);
  }
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [nextBin, ...args], {
      cwd: ROOT_DIR,
      stdio: "inherit",
      env: process.env,
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Comando next ${args.join(" ")} encerrou com código ${code}`));
    });
  });
}

async function main() {
  assertNodeVersion();

  const dbPath = process.env.MUIRAPIRANGA_DB_PATH || DEFAULT_DB_PATH;
  const { totalRegistros } = applyAdditiveBootstrap(dbPath);
  console.log(`[Muirapiranga] Banco operacional pronto (${totalRegistros} registros base).`);

  const buildIdPath = path.join(ROOT_DIR, ".next", "BUILD_ID");
  if (!fs.existsSync(buildIdPath)) {
    console.log("[Muirapiranga] Build de produção ausente (.next/BUILD_ID). Executando `next build`...");
    await runNextCommand(["build"]);
  }

  const port = process.env.PORT || "3000";
  console.log(`[Muirapiranga] Iniciando servidor em http://localhost:${port} ...`);
  await runNextCommand(["start", "-p", String(port)]);
}

main().catch((err) => {
  console.error("[ERRO FATAL]", err);
  process.exit(1);
});
