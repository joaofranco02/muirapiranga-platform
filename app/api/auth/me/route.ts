import { requireAuth } from "@/lib/domain/auth";
import { toErrorResponse } from "@/lib/domain/errors";

export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  try {
    const usuario = requireAuth(req);
    return Response.json({ ok: true, usuario });
  } catch (err) {
    return toErrorResponse(err);
  }
}
