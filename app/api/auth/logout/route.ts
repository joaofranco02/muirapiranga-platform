import { buildClearSessionCookieHeader } from "@/lib/domain/auth";

export const runtime = "nodejs";

export async function POST(): Promise<Response> {
  return Response.json(
    { ok: true },
    {
      status: 200,
      headers: {
        "Set-Cookie": buildClearSessionCookieHeader(),
      },
    }
  );
}
