"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bot,
  Building2,
  ClipboardCheck,
  History,
  LogOut,
  Radar,
  Shield,
} from "lucide-react";
import type { UsuarioPublico } from "@/lib/domain/auth";
import { formatPct, formatPerfilLabel } from "@/lib/formatters";
import { cn } from "@/components/ui/utils";

const NAV_ITEMS = [
  {
    href: "/operacoes",
    label: "Operações & Escrita",
    icon: ClipboardCheck,
    badge: null,
  },
  {
    href: "/historico",
    label: "Histórico de Auditoria",
    icon: History,
    badge: null,
  },
  {
    href: "/analitico",
    label: "Painel Analítico",
    icon: BarChart3,
    badge: "Fase 3",
  },
  {
    href: "/assistente",
    label: "Assistente IA",
    icon: Bot,
    badge: "Fase 3",
  },
  {
    href: "/radar",
    label: "Radar & Cobrança",
    icon: Radar,
    badge: "Fase 3",
  },
];

export function AppShell({
  usuario,
  children,
}: {
  usuario: UsuarioPublico;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-lg bg-emerald-600 flex items-center justify-center shrink-0">
                <Building2 className="h-5 w-5 text-white" />
              </div>
              <div className="truncate">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm tracking-tight text-white">
                    Muirapiranga Incorporações S.A.
                  </span>
                  <span className="hidden sm:inline-block text-[11px] bg-slate-800 text-emerald-400 border border-slate-700 px-2 py-0.5 rounded-full font-medium">
                    Ref: 30/11/2026
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 hidden sm:block">
                  Sistema Operacional de Vendas, Alçadas, Distratos e Governança
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right hidden md:block">
                <div className="flex items-center justify-end gap-2">
                  <span className="text-sm font-semibold text-white">{usuario.nome}</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800">
                    {formatPerfilLabel(usuario.perfil)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 flex items-center justify-end gap-1 mt-0.5">
                  <Shield className="h-3 w-3 text-emerald-400" />
                  {usuario.alcada_atual_pct !== null
                    ? `Alçada vigente (30/11/26): até ${formatPct(usuario.alcada_atual_pct)}`
                    : "Perfil sem alçada comercial (atuação em Distratos/Leitura)"}
                </p>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                title="Encerrar sessão"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sair</span>
              </button>
            </div>
          </div>

          <nav className="flex items-center gap-1 overflow-x-auto pb-2 -mb-px">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors",
                    active
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-slate-300 hover:text-white hover:bg-slate-800"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span
                      className={cn(
                        "text-[10px] px-1.5 py-0.2 rounded font-medium",
                        active ? "bg-emerald-800 text-emerald-100" : "bg-slate-800 text-slate-400"
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {children}
      </main>
    </div>
  );
}
