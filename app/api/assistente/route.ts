import { getReadOnlyDb } from "@/lib/db/connection-readonly";
import { PERFIS_VALIDOS, requireAuth } from "@/lib/domain/auth";
import { AppError } from "@/lib/domain/errors";
import { entradaSchema, type Resposta } from "@/lib/assistente/contratos";
import { consultarAssistente } from "@/lib/assistente/servico";

export const runtime = "nodejs";

function json(resposta: Resposta, status = 200) {
  return Response.json(resposta, { status, headers: { "Cache-Control": "private, no-store" } });
}

// Limitar também o corpo recebido em partes, antes de interpretar o JSON.
async function lerCorpo(req: Request): Promise<unknown> {
  const leitor = req.body?.getReader();
  if (!leitor) return null;
  const decoder = new TextDecoder();
  let texto = "";
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await leitor.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 8192) {
        await leitor.cancel();
        return null;
      }
      texto += decoder.decode(value, { stream: true });
    }
    return JSON.parse(texto + decoder.decode());
  } catch {
    return null;
  } finally {
    leitor.releaseLock();
  }
}

export async function POST(req: Request): Promise<Response> {
  try {
    const entrada = entradaSchema.safeParse(await lerCorpo(req));
    requireAuth(req, PERFIS_VALIDOS, getReadOnlyDb);
    if (!entrada.success) {
      return json({ tipo: "esclarecimento", texto: "Confira o formato da pergunta e inicie outra consulta." }, 422);
    }
    return json(consultarAssistente(entrada.data));
  } catch (err) {
    // Não registrar a pergunta, parâmetros de sessão, SQL de erro ou conteúdo de exceções.
    if (err instanceof AppError && [401, 403].includes(err.statusCode)) {
      return json({ tipo: "recusa", texto: "Acesso indisponível. Verifique seu perfil e entre novamente." }, err.statusCode);
    }
    return json({ tipo: "indisponivel", texto: "O serviço de consultas está indisponível. Tente novamente em instantes." }, 503);
  }
}
