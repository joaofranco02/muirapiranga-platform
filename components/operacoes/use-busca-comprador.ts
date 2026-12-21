import { useEffect, useState } from "react";
import type { PessoaBusca } from "@/lib/domain/operacoes-queries";

type Resultado = {
  estado: "buscando" | "erro" | "pronto";
  pessoas: PessoaBusca[];
};

export function useBuscaComprador(iniciais: PessoaBusca[], ativo: boolean) {
  const [termo, setTermo] = useState("");
  const [resultado, setResultado] = useState<Resultado>({ estado: "pronto", pessoas: iniciais });
  const [id, selecionar] = useState<number | null>(null);

  function pesquisar(texto: string) {
    selecionar(null);
    setTermo(texto);
    setResultado({ estado: "buscando", pessoas: [] });
  }

  useEffect(() => {
    if (!ativo || resultado.estado !== "buscando") return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const params = new URLSearchParams({ q: termo, limite: "50" });
      try {
        const res = await fetch(`/api/pessoas?${params}`, { signal: controller.signal });
        const dados = await res.json();
        if (!res.ok || !dados.ok || !Array.isArray(dados.pessoas)) throw new Error();
        // A identidade da consulta protege inclusive a sequência A → B → A.
        setResultado((atual) => atual === resultado
          ? { estado: "pronto", pessoas: dados.pessoas }
          : atual);
      } catch {
        if (!controller.signal.aborted) {
          setResultado((atual) => atual === resultado ? { estado: "erro", pessoas: [] } : atual);
        }
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [termo, ativo, resultado]);

  const comprador = ativo && resultado.estado === "pronto"
    ? resultado.pessoas.find((p) => p.id_pessoa === id)
    : undefined;
  return { termo, pesquisar, selecionar, comprador, ...resultado };
}
