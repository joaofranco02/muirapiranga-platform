"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight, ArrowUp, Building2, CalendarDays, ChartColumn, Database,
  FileSearch, LoaderCircle, MessagesSquare, Plus, ShieldCheck, Users, Wallet,
} from "lucide-react";
import { MAX_PERGUNTA, type Evidencia, type Plano, type Resposta } from "@/lib/assistente/contratos";
import { DATA_REFERENCIA_OFICIAL, formatDateBR } from "@/lib/formatters";

const exemplos = [
  { tema: "Carteira", icone: Wallet, cor: "bg-amber-50 text-amber-800",
    pergunta: "Qual a participação das dez maiores parcelas com mais de 30 dias de atraso?" },
  { tema: "Vendas", icone: ChartColumn, cor: "bg-emerald-50 text-emerald-800",
    pergunta: "Quais os cinco meses com mais vendas em 2025?" },
  { tema: "Compradores", icone: Users, cor: "bg-blue-50 text-blue-800",
    pergunta: "Quantos compradores distintos compraram mais de uma unidade?" },
  { tema: "Estoque", icone: Building2, cor: "bg-violet-50 text-violet-800",
    pergunta: "Quantas unidades disponíveis há em Manaus por tipologia?" },
];

const titulos = {
  resposta: "Resultado", vazio: "Sem registros", esclarecimento: "Preciso de mais detalhes",
  fora_escopo: "Fora do escopo", recusa: "Solicitação recusada", indisponivel: "Consulta indisponível",
};
type Turno = { id: number; pergunta?: string; resposta: Resposta };

function Evidencias({ dados }: { dados: Evidencia }) {
  return (
    <details className="border-t border-slate-200 pt-3 text-sm">
      <summary className="cursor-pointer font-semibold text-emerald-800">
        Ver evidências <span className="ml-1 font-normal text-slate-600">
          {dados.linhas.length} de {dados.totalLinhas} linhas{dados.truncada && " · Lista truncada"}
        </span>
      </summary>
      {dados.linhas.length > 0 && (
        <div className="mt-3 max-h-96 overflow-auto rounded-lg border border-slate-200" tabIndex={0} role="region" aria-label="Dados da consulta">
          <table className="w-full whitespace-nowrap text-right text-xs tabular-nums">
            <caption className="sr-only">Detalhamento do resultado</caption>
            <thead className="sticky top-0 bg-slate-100 text-slate-700">
              <tr>{dados.colunas.map((c) => <th key={c} scope="col" className="p-3 first:text-left">{c}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dados.linhas.map((linha, i) => (
                <tr key={i} className="even:bg-slate-50">
                  {linha.map((v, j) => <td key={j} className="p-3 first:text-left first:font-medium">{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer text-slate-700">SQL e parâmetros</summary>
        <p className="my-2 text-xs text-slate-600">Parâmetros em ordem de uso</p>
        <code className="break-all text-xs">{JSON.stringify(dados.parametros)}</code>
        <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900 p-4 text-xs leading-relaxed text-slate-100" tabIndex={0}>{dados.sql}</pre>
      </details>
    </details>
  );
}

function Resultado({ resposta: r }: { resposta: Resposta }) {
  return (
    <article className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <h2 className="flex items-center gap-2 font-semibold text-emerald-800">
          <FileSearch aria-hidden className="h-4 w-4" />{titulos[r.tipo]}
        </h2>
        {r.referencia && <span className="text-xs text-slate-600">Referência em {formatDateBR(r.referencia)}</span>}
      </div>
      <p className="leading-7 text-slate-800">{r.texto}</p>
      {!!r.destaques?.length && (
        <dl className="grid gap-2 sm:grid-cols-3">
          {r.destaques.map((d) => (
            <div key={d.titulo} className="rounded-xl bg-slate-50 px-4 py-3 first:bg-emerald-50 first:text-emerald-900">
              <dt className="text-xs font-medium text-slate-600">{d.titulo}</dt>
              <dd className="mt-1 font-semibold tabular-nums lg:text-lg">{d.valor}</dd>
            </div>
          ))}
        </dl>
      )}
      {r.filtros && (
        <ul className="flex flex-wrap gap-2" aria-label="Filtros aplicados">
          {r.filtros.map((f) => <li key={f} className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700">{f}</li>)}
        </ul>
      )}
      {r.premissas && (
        <details className="text-sm text-slate-600">
          <summary className="cursor-pointer font-medium">Premissas do cálculo</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {r.premissas.map((p) => <li key={p}>{p}</li>)}
          </ul>
        </details>
      )}
      {r.evidencia && <Evidencias dados={r.evidencia} />}
    </article>
  );
}

export function AssistenteClient() {
  const [pergunta, setPergunta] = useState("");
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [contexto, setContexto] = useState<Plano>();
  const [enviando, setEnviando] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const sequencia = useRef(0);
  const ultimo = useRef<HTMLDivElement>(null);
  const inicio = turnos.length === 0;
  const valido = !enviando && pergunta.trim().length >= 2;
  const atual = turnos.at(-1);
  useEffect(() => {
    if (atual) ultimo.current?.scrollIntoView({ block: "start" });
  }, [atual]);

  function reiniciar() {
    setTurnos([]);
    setContexto(undefined);
    setPergunta("");
    campo.current?.focus();
  }

  async function consultar(texto: string) {
    const envio = texto.trim();
    if (enviando || envio.length < 2) return;
    setEnviando(true);
    setPergunta("");
    let resposta: Resposta;
    try {
      const req = await fetch("/api/assistente", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pergunta: envio, contexto }),
        signal: AbortSignal.timeout(20000),
      });
      resposta = await req.json();
      if (!resposta?.texto || !Object.hasOwn(titulos, resposta.tipo)) throw new Error();
    } catch {
      resposta = { tipo: "indisponivel", texto: "Não foi possível concluir a consulta. Tente novamente em instantes." };
    }
    const exibir = resposta.tipo === "resposta" || resposta.tipo === "vazio" || resposta.tipo === "esclarecimento";
    const turno = { id: ++sequencia.current, pergunta: exibir ? envio : undefined, resposta };
    setTurnos((lista) => [...lista.slice(-7), turno]);
    if (resposta.tipo === "indisponivel") setPergunta(envio);
    else if (resposta.contexto || resposta.tipo !== "esclarecimento") setContexto(resposta.contexto);
    setEnviando(false);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-8 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-emerald-100 p-2.5 text-emerald-800"><MessagesSquare aria-hidden className="h-6 w-6" /></span>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Assistente de consultas</h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" aria-hidden />{formatDateBR(DATA_REFERENCIA_OFICIAL)}</span>
              <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5" aria-hidden />Somente leitura</span>
            </p>
          </div>
        </div>
        {!inicio && (
          <button type="button" onClick={reiniciar} disabled={enviando}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-100 disabled:opacity-50">
            <Plus className="h-4 w-4" aria-hidden /> Nova conversa
          </button>
        )}
      </header>

      {inicio && (
        <div className="space-y-2 pt-2 sm:pt-8">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">O que você quer consultar?</h2>
          <p className="text-sm leading-relaxed text-slate-600 sm:text-base">Pergunte sobre carteira, vendas, alçadas, compradores ou estoque. Você pode conferir a origem de cada resultado.</p>
        </div>
      )}

      <div role="log" aria-label="Conversa" className="space-y-6 empty:hidden">
        {turnos.map((turno) => (
          <div key={turno.id} ref={atual === turno ? ultimo : null} className="scroll-mt-36 space-y-3">
            {turno.pergunta && <p className="ml-auto w-fit max-w-[90%] break-words rounded-2xl rounded-br-sm bg-slate-800 px-4 py-3 text-sm leading-relaxed text-white">{turno.pergunta}</p>}
            <Resultado resposta={turno.resposta} />
          </div>
        ))}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); void consultar(pergunta); }}
        className="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-sm focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-100">
        <label htmlFor="pergunta" className="sr-only">Sua pergunta</label>
        <textarea id="pergunta" ref={campo} rows={3} value={pergunta} maxLength={MAX_PERGUNTA} readOnly={enviando}
          onChange={(e) => setPergunta(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (valido) void consultar(pergunta);
            }
          }}
          className="block min-h-24 w-full resize-y p-4 text-base text-slate-900 outline-none placeholder:text-slate-500 sm:p-5"
          placeholder={contexto ? "Continue a consulta ou faça outra pergunta…" : "Ex. Qual o saldo em atraso por projeto em Belém?"} />
        <div className="flex items-center justify-between gap-2 px-4 pb-4">
          <span className="flex items-center gap-1.5 text-xs text-slate-500">
            <Database aria-hidden className="h-3.5 w-3.5" /><span className="hidden sm:inline">SQLite local · </span>{pergunta.length}/{MAX_PERGUNTA}
          </span>
          <span className="sr-only" role="status">{enviando ? "Consultando o banco de dados" : ""}</span>
          <button type="submit" disabled={!valido}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-500">
            {enviando ? "Consultando…" : "Consultar"}
            {enviando ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <ArrowUp className="h-4 w-4" aria-hidden />}
          </button>
        </div>
      </form>

      {inicio && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-700">Sugestões de perguntas</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {exemplos.map(({ tema, icone: Icone, cor, pergunta: exemplo }) => (
              <button key={tema} type="button" disabled={enviando} onClick={() => void consultar(exemplo)}
                className="group flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left text-sm shadow-sm transition-colors hover:border-emerald-600 disabled:opacity-60">
                <span className={`shrink-0 rounded-lg p-2 ${cor}`}><Icone className="h-5 w-5" aria-hidden /></span>
                <span className="flex-1 leading-relaxed"><strong className="mb-1 block text-xs font-semibold text-slate-600">{tema}</strong>{exemplo}</span>
                <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-emerald-700" aria-hidden />
              </button>
            ))}
          </div>
        </section>
      )}
      <p className="text-center text-xs leading-relaxed text-slate-500">
        Consulta local com regras de linguagem. Evite dados pessoais. A conversa mantém as últimas oito respostas apenas nesta página.
      </p>
    </div>
  );
}
