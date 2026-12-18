import { getDb } from "@/lib/db/connection";
import { requireAuth } from "@/lib/domain/auth";
import { AppError, toErrorResponse } from "@/lib/domain/errors";
import { obterCatalogoOperacional } from "@/lib/domain/operacoes-queries";
import { type RegistrarVendaInput, registrarVenda } from "@/lib/domain/vendas";

export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  try {
    const usuario = requireAuth(req);
    const catalogo = obterCatalogoOperacional(getDb());
    return Response.json({ ok: true, usuario, ...catalogo });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: Request): Promise<Response> {
  try {
    const usuario = requireAuth(req, ["comercial", "gerente_comercial", "diretoria"]);

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new AppError(400, "JSON_INVALIDO", "Corpo JSON inválido.");
    }

    const resultado = registrarVenda(rawBody as RegistrarVendaInput, usuario);
    return Response.json({ ok: true, resultado }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
