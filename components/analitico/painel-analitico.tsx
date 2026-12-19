"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChartNoAxesCombined, RefreshCw, ShieldCheck, Users } from "lucide-react";
import type { DadosPainel } from "@/lib/domain/painel";
import { DATA_REFERENCIA_OFICIAL, formatDateBR } from "@/lib/formatters";
import { cn } from "@/components/ui/utils";
import { Alcadas } from "./alcadas";
import { Clientes } from "./clientes";
import { Inadimplencia } from "./inadimplencia";

const secoes = [
  { titulo: "Inadimplência", icone: ChartNoAxesCombined, conteudo: Inadimplencia },
  { titulo: "Clientes", icone: Users, conteudo: Clientes },
  { titulo: "Alçadas", icone: ShieldCheck, conteudo: Alcadas },
];

export function PainelAnalitico({ dados }: { dados: DadosPainel }) {
  const router = useRouter();
  const [atualizando, atualizar] = useTransition();
  const [aba, setAba] = useState(0);
  const Conteudo = secoes[aba].conteudo;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Painel analítico</h1>
        <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-2">
            <CalendarDays className="h-4 w-4" aria-hidden />
            Data-base {formatDateBR(DATA_REFERENCIA_OFICIAL)}
          </span>
          <button className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 hover:bg-slate-50 disabled:opacity-60"
            onClick={() => atualizar(() => router.refresh())} disabled={atualizando}>
            <RefreshCw aria-hidden className={cn("h-3.5 w-3.5", atualizando && "animate-spin")} />
            {atualizando ? "Atualizando" : "Atualizar"}
          </button>
        </div>
      </div>
      <div role="group" aria-label="Seção do painel" className="flex gap-2 border-b border-slate-200 sm:gap-5">
        {secoes.map(({ titulo, icone: Icone }, i) => (
          <button key={titulo} aria-pressed={aba === i} onClick={() => setAba(i)}
            className={cn("inline-flex items-center gap-2 border-b-2 px-1 py-3 text-sm font-semibold sm:px-3",
              aba === i ? "border-emerald-600 text-emerald-800" : "border-transparent text-slate-600 hover:text-slate-900")}>
            <Icone className="hidden h-4 w-4 sm:block" aria-hidden />{titulo}
          </button>
        ))}
      </div>
      <div className="space-y-4" aria-busy={atualizando}>
        <Conteudo {...dados} />
      </div>
    </div>
  );
}
