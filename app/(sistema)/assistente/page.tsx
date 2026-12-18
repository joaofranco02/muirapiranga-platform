import Link from "next/link";
import { Bot, ShieldCheck, ArrowRight } from "lucide-react";

export default function AssistentePlaceholderPage() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 max-w-3xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <div className="h-11 w-11 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
          <Bot className="h-6 w-6" />
        </div>
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
            Módulo Planejado para a Fase 3 (Seção 2.4 do Edital)
          </span>
          <h1 className="text-xl font-bold text-slate-900">
            Assistente em Linguagem Natural (Text-to-SQL Rastreável)
          </h1>
        </div>
      </div>

      <p className="text-sm text-slate-600 leading-relaxed">
        A conexão física estritamente somente leitura (
        <code>lib/db/connection-readonly.ts</code> com <code>{`{ readOnly: true }`}</code> e{" "}
        <code>PRAGMA query_only = ON</code>) e as 5 Views SQL Canônicas já estão implantadas e
        validadas nesta Fase 2, prontas para sustentar a interface conversacional da Fase 3.
      </p>

      <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700 flex items-start gap-2.5">
        <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
        <span>
          Defesa em profundidade garantida: o motor nativo C do SQLite rejeita fisicamente qualquer
          instrução de escrita na conexão do assistente.
        </span>
      </div>

      <div>
        <Link
          href="/operacoes"
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-4 py-2 text-xs transition-colors"
        >
          Voltar para Central de Operações
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
