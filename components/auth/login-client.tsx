"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
  UserX,
} from "lucide-react";
import type { UsuarioPublico } from "@/lib/domain/auth";
import { formatPct, formatPerfilLabel } from "@/lib/formatters";
import { cn } from "@/components/ui/utils";

const SENHA_PADRAO_DEMO = "muirapiranga2026";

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
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 flex items-center justify-center p-4 md:p-8">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200">
        {/* Coluna Institucional + Formulário */}
        <div className="lg:col-span-6 p-7 md:p-10 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="h-11 w-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center shadow-sm">
                <Building2 className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Muirapiranga Incorporações S.A.
                </p>
                <h1 className="text-lg font-bold text-slate-900">
                  Plataforma Operacional & Governança
                </h1>
              </div>
            </div>

            <div className="mb-6">
              <h2 className="text-2xl font-bold text-slate-900">Acesso ao Sistema</h2>
              <p className="text-sm text-slate-600 mt-1">
                Entre com suas credenciais corporativas para registrar vendas, aprovar alçadas e
                gerir contratos.
              </p>
            </div>

            {erro && (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 flex items-start gap-3 text-sm text-red-800"
              >
                <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Acesso bloqueado</p>
                  <p className="mt-0.5 text-red-700">{erro}</p>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-700 mb-1.5"
                >
                  E-mail Corporativo
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@muirapiranga-case.com.br"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="senha"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
                  >
                    Senha
                  </label>
                  <button
                    type="button"
                    onClick={() => setSenha(SENHA_PADRAO_DEMO)}
                    className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Preencher senha padrão
                  </button>
                </div>
                <input
                  id="senha"
                  type="password"
                  required
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm transition-colors shadow-sm flex items-center justify-center gap-2"
              >
                <Lock className="h-4 w-4" />
                {loading ? "Validando credenciais..." : "Entrar na Plataforma"}
              </button>
            </form>
          </div>

          <div className="mt-8 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              RBAC server-side + Sessão HMAC-SHA256
            </span>
            <span>Data-base: 30/11/2026</span>
          </div>
        </div>

        {/* Painel Discreto de Credenciais para o Avaliador */}
        <div className="lg:col-span-6 bg-slate-50 border-t lg:border-t-0 lg:border-l border-slate-200 p-7 md:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Ambiente de Avaliação · 6 Usuários da Base
              </span>
              <span className="text-xs font-mono bg-slate-200/80 text-slate-700 px-2 py-0.5 rounded">
                senha: {SENHA_PADRAO_DEMO}
              </span>
            </div>
            <p className="text-xs text-slate-600 mb-4">
              Clique em qualquer usuário abaixo para preencher rapidamente o formulário e testar as
              permissões de perfil, alçadas e bloqueio de conta inativa:
            </p>

            <div className="space-y-2">
              {usuariosDemo.map((u) => {
                const selecionado = email.toLowerCase() === u.email.toLowerCase();
                const inativo = u.ativo !== 1;
                return (
                  <button
                    key={u.id_usuario}
                    type="button"
                    onClick={() => selecionarUsuarioDemo(u)}
                    className={cn(
                      "w-full text-left rounded-xl border p-3 transition-all flex items-center justify-between gap-3",
                      selecionado
                        ? "border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600"
                        : "border-slate-200 bg-white hover:border-slate-300",
                      inativo && !selecionado && "bg-slate-100/80 opacity-85"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          #{u.id_usuario} · {u.nome}
                        </span>
                        <span
                          className={cn(
                            "text-[11px] font-semibold px-2 py-0.5 rounded-full",
                            u.perfil === "diretoria" && "bg-purple-100 text-purple-800",
                            u.perfil === "gerente_comercial" && "bg-blue-100 text-blue-800",
                            u.perfil === "comercial" && "bg-emerald-100 text-emerald-800",
                            u.perfil === "financeiro" && "bg-amber-100 text-amber-800"
                          )}
                        >
                          {formatPerfilLabel(u.perfil)}
                        </span>
                        {inativo ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                            <UserX className="h-3 w-3" />
                            INATIVO (bloqueado)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                            <UserCheck className="h-3 w-3 text-emerald-600" />
                            Ativo
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{u.email}</p>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="block text-[11px] text-slate-500">Alçada 30/11/26</span>
                      <span className="text-xs font-bold text-slate-800">
                        {u.alcada_atual_pct !== null ? `até ${formatPct(u.alcada_atual_pct)}` : "Sem alçada"}
                      </span>
                      {selecionado && (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 ml-auto mt-0.5" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="text-[11px] text-slate-500 mt-4 leading-relaxed">
            <strong>Nota de arquitetura:</strong> Autenticação validada contra{" "}
            <code className="bg-slate-200/70 px-1 rounded">usuario.senha_hash</code> (SHA-256) sem
            alterar registros originais. Todas as rotas <code className="bg-slate-200/70 px-1 rounded">/api/**</code>{" "}
            reconfirmam <code className="bg-slate-200/70 px-1 rounded">ativo = 1</code> e perfil no SQLite.
          </p>
        </div>
      </div>
    </div>
  );
}
