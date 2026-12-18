"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { normalizeTextKey } from "@/lib/formatters";
import { cn } from "./utils";

interface Opcao {
  id: number;
  texto: string;
  detalhe: string;
}

interface ComboboxPesquisaProps {
  rotulo: string;
  placeholder: string;
  opcoes: Opcao[];
  valor: number | null;
  aoSelecionar: (id: number) => void;
  desabilitado?: boolean;
}

function normalizarBusca(texto: string) {
  return normalizeTextKey(texto.replace(/[()·—/]/g, " ").replaceAll(".", ","));
}

export function ComboboxPesquisa({
  rotulo,
  placeholder,
  opcoes,
  valor,
  aoSelecionar,
  desabilitado,
}: ComboboxPesquisaProps) {
  const id = useId();
  const listaId = `${id}-lista`;
  const campo = useRef<HTMLInputElement>(null);
  const opcaoAtiva = useRef<HTMLLIElement>(null);
  // A pesquisa é temporária. Só um clique ou Enter confirma a escolha.
  const [busca, setBusca] = useState<string | null>(null);
  const [indice, setIndice] = useState(0);
  const aberto = busca !== null && !desabilitado;
  const selecionada = opcoes.find((opcao) => opcao.id === valor);
  const textoCampo = busca ?? selecionada?.texto ?? "";
  const termo = normalizarBusca(busca ?? "");
  const resultados = termo
    ? opcoes.filter((opcao) => normalizarBusca(opcao.texto).includes(termo))
    : opcoes;
  const ativa = resultados[indice];

  useEffect(() => {
    if (aberto) opcaoAtiva.current?.scrollIntoView({ block: "nearest" });
  }, [aberto, ativa?.id]);

  function abrir() {
    if (aberto) return;
    setBusca("");
    setIndice(Math.max(0, opcoes.findIndex((opcao) => opcao.id === valor)));
  }

  function escolher(opcao: Opcao) {
    if (opcao.id !== valor) aoSelecionar(opcao.id);
    setBusca(null);
  }

  function navegar(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        if (!aberto) abrir();
        else if (resultados.length) {
          const passo = event.key === "ArrowDown" ? 1 : -1;
          setIndice((indice + passo + resultados.length) % resultados.length);
        }
        break;
      case "Enter":
        event.preventDefault();
        if (!aberto) abrir();
        else if (ativa) escolher(ativa);
        break;
      case "Escape":
        if (aberto) {
          event.preventDefault();
          setBusca(null);
        }
        break;
      default:
        // Ao digitar após Enter ou Escape, substitui o texto da escolha anterior.
        if (!aberto && !event.ctrlKey && !event.metaKey &&
            (event.key.length === 1 || event.key === "Backspace" || event.key === "Delete")) {
          event.currentTarget.select();
        }
    }
  }

  return (
    <div>
      <label
        id={`${id}-rotulo`}
        htmlFor={id}
        className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1"
      >
        {rotulo}
      </label>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
        <input
          ref={campo}
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={aberto}
          aria-controls={aberto ? listaId : undefined}
          aria-activedescendant={aberto && ativa ? `${id}-opcao-${ativa.id}` : undefined}
          disabled={desabilitado}
          placeholder={placeholder}
          value={textoCampo}
          onFocus={abrir}
          onClick={abrir}
          onBlur={() => setBusca(null)}
          onChange={(event) => {
            setBusca(event.target.value);
            setIndice(0);
          }}
          onKeyDown={navegar}
          className="w-full rounded-lg border border-slate-300 bg-white px-9 py-2.5 text-sm placeholder:text-transparent sm:placeholder:text-slate-500 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-50 disabled:text-slate-500"
        />
        {/* O placeholder nativo não quebra linha em telas estreitas. */}
        {!textoCampo && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-9 top-1/2 -translate-y-1/2 text-balance text-xs text-slate-500 sm:hidden"
          >
            {placeholder}
          </span>
        )}
        <button
          type="button"
          tabIndex={-1}
          disabled={desabilitado}
          aria-label={`${aberto ? "Fechar" : "Abrir"} lista de ${rotulo}`}
          aria-expanded={aberto}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (aberto) campo.current?.blur();
            else {
              campo.current?.focus();
              abrir();
            }
          }}
          className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-slate-500"
        >
          <ChevronDown aria-hidden="true" className={cn("h-4 w-4", aberto && "rotate-180")} />
        </button>
        {aberto && (
          <div
            className="absolute z-20 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-lg"
            onMouseDown={(event) => event.preventDefault()}
          >
            <ul
              id={listaId}
              role="listbox"
              aria-labelledby={`${id}-rotulo`}
              className="max-h-60 overflow-y-auto overscroll-contain rounded-lg"
            >
              {resultados.map((opcao) => (
                <li
                  key={opcao.id}
                  id={`${id}-opcao-${opcao.id}`}
                  ref={opcao === ativa ? opcaoAtiva : null}
                  role="option"
                  aria-selected={opcao.id === valor}
                  onClick={() => escolher(opcao)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm hover:bg-emerald-50",
                    opcao === ativa && "bg-emerald-50 text-emerald-900"
                  )}
                >
                  <span className="flex flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                    <span>{opcao.texto}</span>
                    <span className="text-xs text-slate-500">{opcao.detalhe}</span>
                  </span>
                  {opcao.id === valor && <Check aria-hidden="true" className="h-4 w-4 text-emerald-700" />}
                </li>
              ))}
            </ul>
            {!resultados.length && (
              <p role="status" className="px-3 py-3 text-sm text-slate-500">
                Nenhum resultado encontrado.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
