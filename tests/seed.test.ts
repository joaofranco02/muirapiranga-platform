import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { it } from "node:test";
import { ensureOperationalDbFile, SEED_DB_PATH } from "@/lib/db/bootstrap";
import { assertOperationalTarget } from "@/lib/db/protect-seed.mjs";

it("protege o seed em operações de restauração e inicialização", (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "muira-seed-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const copia = path.join(tmp, "data", "seed", "muirapiranga_case.db");
  fs.mkdirSync(path.dirname(copia), { recursive: true });
  fs.copyFileSync(SEED_DB_PATH, copia);
  const alias = path.join(tmp, "alias.db");
  fs.linkSync(copia, alias);
  assert.throws(() => assertOperationalTarget(copia, alias), /seed original/);
  assert.throws(() => ensureOperationalDbFile(SEED_DB_PATH), /seed original/);

  // Executa os comandos somente no projeto temporário, inclusive em caso de regressão.
  fs.mkdirSync(path.join(tmp, "scripts"));
  for (const nome of ["db-utils", "reset-db", "bootstrap-cli", "seed-users"]) {
    const arquivo = path.join("scripts", `${nome}.mjs`);
    fs.copyFileSync(arquivo, path.join(tmp, arquivo));
  }
  fs.mkdirSync(path.join(tmp, "lib", "db"), { recursive: true });
  fs.copyFileSync("lib/db/protect-seed.mjs", path.join(tmp, "lib", "db", "protect-seed.mjs"));
  for (const script of ["reset-db", "bootstrap-cli", "seed-users"]) {
    const res = spawnSync(process.execPath, [`scripts/${script}.mjs`], {
      cwd: tmp,
      env: { ...process.env, MUIRAPIRANGA_DB_PATH: copia },
      encoding: "utf8",
    });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /seed original/);
    assert.ok(fs.readFileSync(copia).equals(fs.readFileSync(SEED_DB_PATH)));
  }
});
