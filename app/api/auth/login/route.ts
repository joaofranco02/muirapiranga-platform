import { z } from "zod";
import {
  autenticarUsuario,
  buildSessionCookieHeader,
} from "@/lib/domain/auth";
import { AppError, toErrorResponse } from "@/lib/domain/errors";

export const runtime = "nodejs";

const LoginSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido."),
  senha: z.string().min(1, "Informe a senha."),
});

export async function POST(req: Request): Promise<Response> {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new AppError(400, "JSON_INVALIDO", "Corpo da requisição inválido.");
    }

    const parsed = LoginSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AppError(
        422,
        "VALIDACAO_LOGIN",
        parsed.error.issues[0]?.message || "Dados de login inválidos."
      );
    }

    const { usuario, token } = autenticarUsuario(parsed.data.email, parsed.data.senha);

    return Response.json(
      { ok: true, usuario },
      {
        status: 200,
        headers: {
          "Set-Cookie": buildSessionCookieHeader(token),
        },
      }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
