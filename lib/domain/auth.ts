import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db/connection";
import { DATA_REFERENCIA_OFICIAL } from "@/lib/formatters";
import { obterAlcadaNaData } from "./alcada";
import { AppError } from "./errors";

export const PERFIS_VALIDOS = [
  "comercial",
  "gerente_comercial",
  "diretoria",
  "financeiro",
] as const;

export type PerfilUsuario = (typeof PERFIS_VALIDOS)[number];

export interface UsuarioPublico {
  id_usuario: number;
  nome: string;
  email: string;
  perfil: PerfilUsuario;
  ativo: number;
  alcada_atual_pct: number | null;
}

interface UsuarioDbRow {
  id_usuario: number;
  nome: string;
  email: string;
  perfil: PerfilUsuario;
  ativo: number;
  senha_hash: string;
}

interface SessionPayload {
  uid: number;
  iat: number;
  exp: number;
}

export const SESSION_COOKIE_NAME = "muirapiranga_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 dias

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || "muirapiranga-ops-local-hmac-secret-2026";
}

export function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input, "utf-8").digest("hex");
}

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signSessionToken(userId: number, nowMs = Date.now()): string {
  const iat = Math.floor(nowMs / 1000);
  const payload: SessionPayload = {
    uid: userId,
    iat,
    exp: iat + SESSION_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encodedPayload, "utf-8")
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encodedPayload, "utf-8")
    .digest("base64url");

  if (!safeCompareStrings(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf-8")
    ) as SessionPayload;
    if (
      typeof parsed.uid !== "number" ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildSessionCookieHeader(token: string): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (process.env.COOKIE_SECURE === "true") {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildClearSessionCookieHeader(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function parseCookieHeader(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function toUsuarioPublico(row: Omit<UsuarioDbRow, "senha_hash">, db: ReturnType<typeof getDb>): UsuarioPublico {
  const politica = obterAlcadaNaData(db, row.perfil, DATA_REFERENCIA_OFICIAL);
  return {
    id_usuario: Number(row.id_usuario),
    nome: row.nome,
    email: row.email,
    perfil: row.perfil,
    ativo: Number(row.ativo),
    alcada_atual_pct: politica ? Number(politica.desconto_max_pct) : null,
  };
}

export function listarUsuariosDemo(): UsuarioPublico[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id_usuario, nome, email, perfil, ativo
       FROM usuario
       ORDER BY id_usuario ASC`
    )
    .all() as unknown as Array<Omit<UsuarioDbRow, "senha_hash">>;

  return rows.map((row) => toUsuarioPublico(row, db));
}

/**
 * Valida credenciais contra `usuario.senha_hash` (SHA-256 + timingSafeEqual)
 * sem modificar a tabela `usuario`, bloqueando usuários com `ativo = 0`.
 */
export function autenticarUsuario(email: string, senhaPlana: string): {
  usuario: UsuarioPublico;
  token: string;
} {
  const db = getDb();
  const emailNorm = email.trim().toLowerCase();

  const row = db
    .prepare(
      `SELECT id_usuario, nome, email, perfil, ativo, senha_hash
       FROM usuario
       WHERE LOWER(TRIM(email)) = ?
       LIMIT 1`
    )
    .get(emailNorm) as unknown as UsuarioDbRow | undefined;

  const hashCalculado = sha256Hex(senhaPlana);

  if (!row || !safeCompareStrings(hashCalculado, row.senha_hash.toLowerCase())) {
    throw new AppError(401, "CREDENCIAIS_INVALIDAS", "E-mail ou senha inválidos.");
  }

  if (Number(row.ativo) !== 1) {
    throw new AppError(
      403,
      "USUARIO_INATIVO",
      `O usuário ${row.nome} (${row.email}) está inativo no sistema e não pode iniciar sessão.`
    );
  }

  const usuario = toUsuarioPublico(row, db);
  const token = signSessionToken(usuario.id_usuario);
  return { usuario, token };
}

function carregarUsuarioAtivoPorToken(
  token: string | undefined | null,
  conectar = getDb
): UsuarioPublico {
  const payload = verifySessionToken(token);
  if (!payload) {
    throw new AppError(
      401,
      "NAO_AUTENTICADO",
      "Sessão ausente, inválida ou expirada. Faça login para continuar."
    );
  }

  const db = conectar();
  const row = db
    .prepare(
      `SELECT id_usuario, nome, email, perfil, ativo
       FROM usuario
       WHERE id_usuario = ?
       LIMIT 1`
    )
    .get(payload.uid) as unknown as Omit<UsuarioDbRow, "senha_hash"> | undefined;

  if (!row) {
    throw new AppError(401, "USUARIO_NAO_ENCONTRADO", "Usuário da sessão não encontrado.");
  }

  if (Number(row.ativo) !== 1) {
    throw new AppError(
      403,
      "USUARIO_INATIVO",
      `A conta de ${row.nome} encontra-se inativa. Acesso bloqueado.`
    );
  }

  return toUsuarioPublico(row, db);
}

/**
 * Guard RBAC obrigatório para TODAS as rotas `/api/**`.
 * Valida assinatura HMAC-SHA256 do cookie E reconfirma `ativo = 1` e `perfil` no banco SQLite.
 */
export function requireAuth(
  req: Request,
  allowedProfiles?: readonly PerfilUsuario[],
  conectar = getDb
): UsuarioPublico {
  const cookiesMap = parseCookieHeader(req.headers.get("cookie"));
  const token = cookiesMap[SESSION_COOKIE_NAME];
  const usuario = carregarUsuarioAtivoPorToken(token, conectar);

  if (allowedProfiles && allowedProfiles.length > 0 && !allowedProfiles.includes(usuario.perfil)) {
    throw new AppError(
      403,
      "PERMISSAO_NEGADA",
      `Seu perfil (${usuario.perfil}) não possui permissão para executar esta ação. Perfis autorizados: ${allowedProfiles.join(", ")}.`
    );
  }

  return usuario;
}

/**
 * Lê o usuário autenticado em Server Components (retorna `null` se não logado ou inativo).
 */
export async function getServerSessionUser(): Promise<UsuarioPublico | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    return carregarUsuarioAtivoPorToken(token);
  } catch {
    return null;
  }
}
