import Link from "next/link";
import { BarChart3, CheckCircle2, ArrowRight } from "lucide-react";

export default function AnaliticoPlaceholderPage() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 max-w-3xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <div className="h-11 w-11 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
          <BarChart3 className="h-6 w-6" />
        </div>
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Módulo Planejado para a Fase 3 (Seção 2.3 do Edital)
          </span>
          <h1 className="text-xl font-bold text-slate-900">
            Painel Analítico das 3 Perguntas de Negócio
          </h1>
        </div>
      </div>

      <p className="text-sm text-slate-600 leading-relaxed">
        A fundação de dados deste módulo já está 100% operacional através das{" "}
        <strong>5 Views SQL Canônicas</strong> (<code>vw_projeto_canonico</code>,{" "}
        <code>vw_pessoa_canonica</code>, <code>vw_contrato_canonico</code>,{" "}
        <code>vw_unidade_canonica</code> e <code>vw_parcela_canonica</code>), reconciliando
        inadimplência &gt; 30 dias em 30/11/2026, deduplicação de clientes com ponte de CPF nulo e
        auditoria histórica de alçadas.
      </p>

      <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs text-slate-700">
        <p className="font-bold flex items-center gap-1.5 text-emerald-800">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          Pronto na Fase 2:
        </p>
        <p>
          Toda nova venda, aprovação, reprovação ou distrato executada na Central de Operações já
          reflete em tempo real nas views canônicas que alimentarão os gráficos na Fase 3.
        </p>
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
