import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/components/ui/utils";
import { formatBRL, formatInt } from "@/lib/formatters";
import { percentual } from "@/lib/domain/indicadores";
import { caixa } from "./elementos";

type Linha = {
  id: string; nome: string; valor: number; quantidade: number; comparacao: string;
};

export function Ranking({ titulo, acao, linhas, colunas, selecionar }: {
  titulo: string; acao?: ReactNode; linhas: Linha[]; colunas: [string, string, string];
  selecionar: (id: string) => void;
}) {
  const [expandido, setExpandido] = useState(false);
  const maior = Math.max(0, ...linhas.map((l) => l.valor));
  return (
    <section className={cn(caixa, "flex flex-col")}>
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-2 px-5 py-3">
        <h2 className="font-bold">{titulo}</h2>
        {acao}
      </div>
      <div aria-hidden className="hidden grid-cols-[minmax(0,1fr)_5rem_6.5rem_8.5rem_1rem] gap-2 bg-slate-50 px-5 py-2.5 text-right text-xs font-medium text-slate-600 sm:grid">
        <span className="text-left">{colunas[0]}</span><span>{colunas[1]}</span>
        <span>{colunas[2]}</span><span>Valor total</span>
      </div>
      <ul className="flex-1 divide-y divide-slate-100">
        {(expandido ? linhas : linhas.slice(0, 5)).map((l) => (
          <li key={l.id}>
            <button type="button" onClick={() => {
              selecionar(l.id);
              requestAnimationFrame(() => {
                const detalhes = document.getElementById("detalhes");
                detalhes?.focus({ preventScroll: true });
                detalhes?.scrollIntoView({ block: "start" });
              });
            }} className="grid w-full grid-cols-[1fr_auto] items-center gap-2 px-5 py-3 text-right text-sm tabular-nums hover:bg-emerald-50 focus-visible:bg-emerald-50 sm:grid-cols-[minmax(0,1fr)_5rem_6.5rem_8.5rem_1rem]">
              <span className="col-span-2 min-w-0 text-left font-medium sm:col-span-1">
                {l.nome}
                <span className="mt-1.5 block h-1 rounded-full bg-slate-100">
                  <span className="block h-full rounded-full bg-emerald-600" style={{ width: percentual(l.valor, maior) + "%" }} />
                </span>
              </span>
              <span className="text-left text-xs text-slate-600 sm:text-right sm:text-sm">
                {formatInt(l.quantidade)} <span className="sm:sr-only">{colunas[1].toLowerCase()}</span>
              </span>
              <span className="text-xs text-slate-600 sm:text-sm">
                <span className="sm:sr-only">{colunas[2]} </span>{l.comparacao}
              </span>
              <span className="text-left font-semibold sm:text-right">{formatBRL(l.valor)}</span>
              <ChevronRight aria-hidden className="ml-auto h-4 w-4 text-slate-400" />
            </button>
          </li>
        ))}
      </ul>
      {!linhas.length && <p className="px-5 py-6 text-sm text-slate-600">Sem registros nesta seleção.</p>}
      {linhas.length > 5 && (
        <button type="button" onClick={() => setExpandido(!expandido)} aria-expanded={expandido}
          className="flex w-full items-center justify-center gap-2 border-t border-slate-100 p-3 text-sm font-semibold text-emerald-800 hover:text-emerald-950">
          {expandido ? "Mostrar os 5 primeiros" : "Ver todos (" + linhas.length + ")"}
          <ChevronDown className={cn("h-4 w-4", expandido && "rotate-180")} aria-hidden />
        </button>
      )}
    </section>
  );
}
