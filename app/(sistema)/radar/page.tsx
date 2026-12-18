import Link from "next/link";
import { Radar, ArrowRight } from "lucide-react";

export default function RadarPlaceholderPage() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 max-w-3xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <div className="h-11 w-11 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
          <Radar className="h-6 w-6" />
        </div>
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
            Módulo Planejado para a Fase 3 (Seção 2.5 — Parte Aberta)
          </span>
          <h1 className="text-xl font-bold text-slate-900">
            Radar de Saneamento, Régua Crítica de Cobrança & Performance Comercial
          </h1>
        </div>
      </div>

      <p className="text-sm text-slate-600 leading-relaxed">
        Na Fase 3, esta área consolidará a régua acionável sobre as entradas não pagas, chaves
        retidas nos projetos entregues, alertas de anomalias legadas (6 vendas duplas e 3 erros de
        escala 10x) e o ranking de qualidade comercial por corretor e empreendimento.
      </p>

      <div>
        <Link
          href="/operacoes"
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-4 py-2 text-xs transition-colors"
        >
          Ir para Central de Operações
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
