"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, LockKeyhole, Mail } from "lucide-react";
import type { UsuarioPublico } from "@/lib/domain/auth";
import { formatPct, formatPerfilLabel } from "@/lib/formatters";
import { cn } from "@/components/ui/utils";

const SENHA_PADRAO_DEMO = "muirapiranga2026";
const estiloCampo = cn(
  "h-12 w-full rounded-xl border border-slate-300 px-2.5 text-slate-900 transition-shadow",
  "text-base tracking-tight max-[359px]:text-sm max-[359px]:focus:text-base sm:text-sm sm:tracking-normal",
  "min-[420px]:pl-12 min-[420px]:pr-3 focus:border-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-700/10"
);
const estiloIcone =
  "pointer-events-none absolute left-4 top-1/2 hidden h-5 w-5 -translate-y-1/2 text-slate-400 min-[420px]:block";

export function LoginClient({ usuariosDemo }: { usuariosDemo: UsuarioPublico[] }) {
  const router = useRouter();
  const [email, setEmail] = useState(usuariosDemo[0]?.email || "");
  const [senha, setSenha] = useState(SENHA_PADRAO_DEMO);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, senha }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErro(data.error || "Falha ao autenticar usuário.");
        setLoading(false);
        return;
      }
      router.push("/operacoes");
      router.refresh();
    } catch {
      setErro("Erro de conexão ao comunicar com o servidor.");
      setLoading(false);
    }
  }

  function selecionarUsuarioDemo(u: UsuarioPublico) {
    setEmail(u.email);
    setSenha(SENHA_PADRAO_DEMO);
    setErro(null);
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-emerald-950 bg-[url('/fachadas.svg')] bg-cover bg-center px-3 py-4">
      <div className="w-full max-w-md rounded-3xl bg-white px-4 py-7 shadow-2xl max-[359px]:px-3 sm:p-10">
        <header className="mb-6 text-center sm:mb-8">
          <svg
            aria-hidden="true"
            viewBox="0 0 64 52"
            className="mx-auto mb-3 h-12 text-emerald-700"
            fill="currentColor"
          >
            <path d="M3 49V15L24 3v46h-7V14l-7 4v31z" />
            <path d="M28 49V19l13-8v38h-6V23l-7 4z" className="text-emerald-500" />
            <path d="M45 49V8l16 9v32h-7V21l-3-2v30z" />
          </svg>
          <h1 className="font-serif text-4xl font-semibold tracking-tight text-emerald-950 max-[359px]:text-3xl">
            Muirapiranga
            <span className="mt-1.5 block font-sans text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700">
              Incorporações S.A.
            </span>
          </h1>
        </header>

        {erro && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            <AlertCircle aria-hidden="true" className="h-5 w-5 shrink-0" />
            <p className="min-w-0 break-words">{erro}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="email" className="mb-2 block text-sm font-medium text-slate-800">
              E-mail corporativo
            </label>
            <div className="relative">
              <Mail aria-hidden="true" className={estiloIcone} />
              <input
                id="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@muirapiranga-case.com.br"
                className={estiloCampo}
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label htmlFor="senha" className="text-sm font-medium text-slate-800">
                Senha
              </label>
              <button
                type="button"
                onClick={() => setSenha(SENHA_PADRAO_DEMO)}
                className="-my-3.5 rounded py-3.5 text-xs font-medium text-emerald-700 hover:underline focus-visible:outline-emerald-700"
              >
                Preencher senha padrão
              </button>
            </div>
            <div className="relative">
              <LockKeyhole aria-hidden="true" className={estiloIcone} />
              <input
                id="senha"
                type="password"
                autoComplete="current-password"
                required
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className={estiloCampo}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 focus-visible:outline-emerald-700 focus-visible:outline-offset-4 disabled:cursor-wait disabled:opacity-60"
          >
            {loading ? "Validando credenciais..." : "Entrar na plataforma"}
            {!loading && <ArrowRight aria-hidden="true" className="h-4 w-4" />}
          </button>
        </form>

        <section aria-labelledby="contas-demo" className="mt-7">
          <h2
            id="contas-demo"
            className="mb-4 flex items-center gap-3 text-xs font-medium text-slate-500 before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200"
          >
            Contas de demonstração
          </h2>
          <div className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-3">
            {usuariosDemo.map((u) => {
              const selecionado = email.toLowerCase() === u.email.toLowerCase();
              const inativo = u.ativo !== 1;
              const alcada = u.alcada_atual_pct === null
                ? "Sem alçada"
                : `Alçada de ${formatPct(u.alcada_atual_pct)}`;
              return (
                <button
                  key={u.id_usuario}
                  type="button"
                  aria-pressed={selecionado}
                  title={`${u.email} · ${alcada}`}
                  onClick={() => selecionarUsuarioDemo(u)}
                  className={cn(
                    "rounded-xl border px-1 py-2 text-center transition-colors focus-visible:outline-emerald-700 focus-visible:outline-offset-2",
                    selecionado
                      ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                      : "border-slate-200 text-slate-800 hover:border-emerald-400 hover:bg-slate-50"
                  )}
                >
                  <span className="block text-[13px] font-semibold">{u.nome}</span>
                  <span
                    className={cn(
                      "block text-xs",
                      selecionado ? "text-emerald-700" : "text-slate-500",
                      inativo && "text-red-700"
                    )}
                  >
                    {inativo ? "Inativo" : formatPerfilLabel(u.perfil)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
