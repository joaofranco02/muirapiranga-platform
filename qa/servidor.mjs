import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

// Encerrar o processo libera também as conexões SQLite mantidas pelo Next no Windows.
if (process.send && process.argv[2] === "servidor") {
  process.on("disconnect", () => process.exit(0));
  const next = createRequire(import.meta.url)("next");
  const app = next({ dev: false, dir: process.cwd() });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  server.listen(0, "127.0.0.1", () => process.send(server.address().port));
}

export async function criarAmbiente() {
  const dir = await mkdtemp(path.join(tmpdir(), "muira-http-"));
  const arquivo = path.join(dir, "vendas.db");
  const processos = [];
  return {
    arquivo,
    async iniciar() {
      const proc = fork(new URL(import.meta.url), ["servidor"], {
        env: { ...process.env, MUIRAPIRANGA_DB_PATH: arquivo, NEXT_TELEMETRY_DISABLED: "1" },
      });
      processos.push(proc);
      const porta = await new Promise((resolve, reject) => {
        proc.once("message", resolve);
        proc.once("error", reject);
        proc.once("exit", () => reject(new Error("Servidor encerrado. Verifique o build.")));
      });
      return "http://127.0.0.1:" + porta;
    },
    async fechar() {
      for (const proc of processos) {
        if (proc.exitCode === null && proc.connected) {
          const fim = once(proc, "exit");
          proc.disconnect();
          await fim;
        }
      }
      await rm(dir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
