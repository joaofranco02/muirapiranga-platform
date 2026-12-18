import { getDb } from "@/lib/db/connection";
import { requireAuth } from "@/lib/domain/auth";
import { toErrorResponse } from "@/lib/domain/errors";
import { buscarPessoasCanonicas } from "@/lib/domain/operacoes-queries";
import { buscarPossiveisDuplicatasCliente } from "@/lib/domain/vendas";

export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  try {
    requireAuth(req);
    const url = new URL(req.url);
    const modo = url.searchParams.get("modo");

    if (modo === "duplicidade") {
      const cpf = url.searchParams.get("cpf");
      const nome = url.searchParams.get("nome");
      const telefone = url.searchParams.get("telefone");
      const duplicatas = buscarPossiveisDuplicatasCliente(getDb(), {
        cpf,
        nome,
        telefone,
      });
      return Response.json({ ok: true, duplicatas });
    }

    const q = url.searchParams.get("q") || "";
    const limite = Number(url.searchParams.get("limite") || "40");
    const pessoas = buscarPessoasCanonicas(getDb(), q, limite);
    return Response.json({ ok: true, pessoas });
  } catch (err) {
    return toErrorResponse(err);
  }
}
