import { getDb } from "@/lib/db/connection";
import { requireAuth } from "@/lib/domain/auth";
import { toErrorResponse } from "@/lib/domain/errors";
import { listarContratosAtivosParaDistrato } from "@/lib/domain/operacoes-queries";

export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  try {
    requireAuth(req);
    const url = new URL(req.url);
    const idProjetoParam = url.searchParams.get("id_projeto");
    const busca = url.searchParams.get("busca") || "";
    const limiteParam = url.searchParams.get("limite");

    const dados = listarContratosAtivosParaDistrato(getDb(), {
      id_projeto: idProjetoParam ? Number(idProjetoParam) : undefined,
      busca,
      limite: limiteParam ? Number(limiteParam) : 80,
    });

    return Response.json({ ok: true, ...dados });
  } catch (err) {
    return toErrorResponse(err);
  }
}
