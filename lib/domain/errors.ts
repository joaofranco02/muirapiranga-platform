export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function toErrorResponse(err: unknown): Response {
  if (err instanceof AppError) {
    return Response.json(
      {
        ok: false,
        code: err.code,
        error: err.message,
        details: err.details ?? null,
      },
      { status: err.statusCode }
    );
  }

  console.error("[API Unhandled Error]", err);
  const message = err instanceof Error ? err.message : "Erro interno inesperado no servidor.";
  return Response.json(
    {
      ok: false,
      code: "ERRO_INTERNO",
      error: message,
    },
    { status: 500 }
  );
}
