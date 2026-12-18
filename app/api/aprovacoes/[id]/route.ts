import {
  type DecisaoAprovacaoInput,
  processarDecisaoAprovacao,
} from "@/lib/domain/aprovacoes";
import { requireAuth } from "@/lib/domain/auth";
import { AppError, toErrorResponse } from "@/lib/domain/errors";

export const runtime = "nodejs";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const usuario = requireAuth(req, ["gerente_comercial", "diretoria"]);
    const { id } = await context.params;
    const idContrato = Number(id);

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new AppError(400, "JSON_INVALIDO", "Corpo JSON inválido.");
    }

    const resultado = processarDecisaoAprovacao(
      idContrato,
      rawBody as DecisaoAprovacaoInput,
      usuario
    );
    return Response.json({ ok: true, resultado }, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
