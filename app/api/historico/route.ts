import { getDb } from "@/lib/db/connection";
import { consultarHistoricoAuditoria } from "@/lib/domain/auditoria";
import { listarUsuariosDemo, requireAuth } from "@/lib/domain/auth";
import { toErrorResponse } from "@/lib/domain/errors";

export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  try {
    requireAuth(req);
    const url = new URL(req.url);
    const acao = url.searchParams.get("acao") || undefined;
    const idUsuarioParam = url.searchParams.get("id_usuario");
    const idContratoParam = url.searchParams.get("id_contrato");
    const idUnidadeParam = url.searchParams.get("id_unidade");
    const busca = url.searchParams.get("busca") || undefined;
    const limiteParam = url.searchParams.get("limite");

    const itens = consultarHistoricoAuditoria(getDb(), {
      acao,
      id_usuario: idUsuarioParam ? Number(idUsuarioParam) : undefined,
      id_contrato: idContratoParam ? Number(idContratoParam) : undefined,
      id_unidade: idUnidadeParam ? Number(idUnidadeParam) : undefined,
      busca,
      limite: limiteParam ? Number(limiteParam) : 200,
    });

    const usuarios = listarUsuariosDemo();

    return Response.json({ ok: true, itens, usuarios });
  } catch (err) {
    return toErrorResponse(err);
  }
}
