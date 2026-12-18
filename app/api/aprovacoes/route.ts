import { getDb } from "@/lib/db/connection";
import { requireAuth } from "@/lib/domain/auth";
import { toErrorResponse } from "@/lib/domain/errors";
import { listarFilaAprovacoes } from "@/lib/domain/operacoes-queries";

export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  try {
    const usuario = requireAuth(req);
    const fila = listarFilaAprovacoes(getDb(), usuario);
    return Response.json({ ok: true, fila });
  } catch (err) {
    return toErrorResponse(err);
  }
}
