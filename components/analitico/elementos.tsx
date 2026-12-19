import { useState, type ReactNode } from "react";
import { Cell, Pie, PieChart } from "recharts";
import { ArrowDownRight, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Search, type LucideIcon } from "lucide-react";
import { formatInt, formatPct, normalizeTextKey } from "@/lib/formatters";
import { percentual } from "@/lib/domain/indicadores";
import { cn } from "@/components/ui/utils";

export const caixa = "min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm";
export const campo = "min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600";

export function Metricas({ itens }: {
  itens: { titulo: string; valor: string; nota: string; icone: LucideIcon }[];
}) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {itens.map(({ titulo, valor, nota, icone: Icone }, i) => (
        <div key={titulo} className={cn(caixa, "p-5", !i && "border-emerald-900 bg-emerald-900 text-white")}>
          <dt className={cn("flex items-center justify-between gap-2 text-sm font-medium", i ? "text-slate-600" : "text-emerald-50")}>
            {titulo}
            <Icone className={cn("h-4 w-4 shrink-0", i ? "text-emerald-700" : "text-emerald-200")} aria-hidden />
          </dt>
          <dd className="mt-2 text-2xl font-bold tabular-nums tracking-tight">{valor}</dd>
          <dd className={cn("mt-1 text-xs leading-5", i ? "text-slate-600" : "text-emerald-100")}>{nota}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Opcoes<T extends string>({ nome, itens, valor, aoMudar }: {
  nome: string; itens: { id: T; nome: string }[]; valor: T; aoMudar: (id: T) => void;
}) {
  return (
    <div role="group" aria-label={nome} className="inline-flex gap-1 rounded-lg bg-slate-100 p-1">
      {itens.map((item) => (
        <button key={item.id} type="button" aria-pressed={item.id === valor}
          onClick={() => aoMudar(item.id)}
          className={cn("rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
            item.id === valor ? "bg-white text-emerald-800 shadow-sm" : "text-slate-600 hover:text-slate-900")}>
          {item.nome}
        </button>
      ))}
    </div>
  );
}

export function Regras({ resumo, children }: { resumo: ReactNode; children: ReactNode }) {
  return (
    <details className="group rounded-xl border border-slate-200 bg-white text-sm text-slate-600">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3">
        <span>{resumo}</span>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">
          Regras de cálculo <ChevronDown aria-hidden className="h-4 w-4 group-open:rotate-180" />
        </span>
      </summary>
      <div className="space-y-1 border-t border-slate-100 px-4 py-3 leading-relaxed">{children}</div>
    </details>
  );
}

const cores = ["#047857", "#0e7490", "#e9aa42", "#475569", "#7c3aed"];

export function Composicao({ titulo, centro, legenda, itens, formatar }: {
  titulo: string; centro: string; legenda: string;
  itens: { nome: string; valor: number }[]; formatar: (n: number) => string;
}) {
  const total = itens.reduce((s, i) => s + i.valor, 0);
  return (
    <section className={cn(caixa, "p-5")}>
      <h2 className="text-base font-bold">{titulo}</h2>
      <div aria-hidden className="relative mx-auto my-3 h-44 w-44">
        <PieChart width={176} height={176}>
          <Pie data={itens} dataKey="valor" nameKey="nome" innerRadius={62} outerRadius={85}
            startAngle={90} endAngle={-270} paddingAngle={itens.length > 1 ? 2 : 0}
            stroke="none" isAnimationActive={false}>
            {itens.map((i, index) => <Cell key={i.nome} fill={cores[index % cores.length]} />)}
          </Pie>
        </PieChart>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <strong className="text-2xl tracking-tight">{centro}</strong>
          <span className="text-xs text-slate-500">{legenda}</span>
        </div>
      </div>
      <ul className="divide-y divide-slate-100">
        {itens.map((i, index) => (
          <li key={i.nome} className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: cores[index % cores.length] }} />
            <span className="mr-auto text-slate-700">{i.nome}</span>
            <strong className="tabular-nums">{formatar(i.valor)}</strong>
            <span className="min-w-14 text-right text-xs tabular-nums text-slate-600">{formatPct(percentual(i.valor, total))}</span>
          </li>
        ))}
      </ul>
      {!total && <p className="text-sm text-slate-500">Nenhum registro nesta seleção.</p>}
    </section>
  );
}

export function Variacao({ antes, depois }: { antes: number; depois: number }) {
  const delta = depois - antes;
  const Icone = delta > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
      {delta !== 0 && <Icone className="h-3 w-3" aria-hidden />}
      {delta > 0 ? "+" : ""}{formatInt(delta)}
    </span>
  );
}

export function Tabela<T extends { id: number }>({
  titulo, colunas, dados, placeholder, textoBusca, celulas, filtros,
}: {
  titulo: string; colunas: string[]; dados: T[]; placeholder: string;
  textoBusca: (item: T) => string; celulas: (item: T) => ReactNode[]; filtros?: ReactNode;
}) {
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(0);
  const termo = normalizeTextKey(busca);
  const lista = termo ? dados.filter((d) => normalizeTextKey(textoBusca(d)).includes(termo)) : dados;
  const totalPaginas = Math.ceil(lista.length / 10);
  const atual = Math.max(0, Math.min(pagina, totalPaginas - 1));
  const inicio = atual * 10;
  const exibidos = lista.slice(inicio, inicio + 10);
  return (
    <section id="detalhes" tabIndex={-1} className={cn(caixa, "scroll-mt-32 focus:outline-none")}>
      <div className="flex flex-col flex-wrap justify-between gap-3 p-5 lg:flex-row lg:items-center">
        <h2 className="font-bold">{titulo} <span aria-live="polite" className="ml-1 text-sm font-medium text-slate-500">({formatInt(lista.length)})</span></h2>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {filtros}
          <label className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden />
            <input type="search" className={cn(campo, "w-full pl-9 sm:w-64")} placeholder={placeholder}
              aria-label={placeholder} value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(0); }} />
          </label>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table aria-label={titulo} className="block w-full text-left text-sm sm:table">
          <thead className="sr-only bg-slate-50 text-xs text-slate-600 sm:not-sr-only">
            <tr>{colunas.map((nome) => <th key={nome} scope="col" className="whitespace-nowrap px-5 py-3 font-semibold last:text-right">{nome}</th>)}</tr>
          </thead>
          <tbody className="block divide-y divide-slate-100 sm:table-row-group">
            {exibidos.map((d) => (
              <tr key={d.id} className="block px-4 py-3 hover:bg-slate-50 sm:table-row">
                {celulas(d).map((celula, i) => (
                  <td key={colunas[i]} className="flex justify-between gap-2 py-1 text-right text-slate-700 last:text-right last:font-semibold sm:table-cell sm:whitespace-nowrap sm:px-5 sm:py-3 sm:text-left">
                    <span aria-hidden className="shrink-0 text-xs font-medium leading-5 text-slate-500 sm:hidden">{colunas[i]}</span>
                    <span className="min-w-0 break-words">{celula}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!lista.length && <p className="px-5 py-8 text-center text-sm text-slate-500">Nenhum registro encontrado para esses filtros.</p>}
      {totalPaginas > 1 && (
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
          <span aria-live="polite">{inicio + 1}–{inicio + exibidos.length} de {formatInt(lista.length)}</span>
          <div className="flex items-center gap-3">
            <button aria-label="Página anterior" className="rounded-lg border p-2 disabled:opacity-30" disabled={!atual} onClick={() => setPagina(atual - 1)}><ChevronLeft className="h-4 w-4" /></button>
            {atual + 1} / {totalPaginas}
            <button aria-label="Próxima página" className="rounded-lg border p-2 disabled:opacity-30" disabled={atual + 1 >= totalPaginas} onClick={() => setPagina(atual + 1)}><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      )}
    </section>
  );
}
