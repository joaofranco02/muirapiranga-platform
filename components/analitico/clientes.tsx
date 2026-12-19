import { useState } from "react";
import { ContactRound, Copy, HousePlus, Users } from "lucide-react";
import type { DadosPainel } from "@/lib/domain/painel";
import { percentual } from "@/lib/domain/indicadores";
import { formatInt, formatPct } from "@/lib/formatters";
import { cn } from "@/components/ui/utils";
import { caixa, campo, Composicao, Metricas, Regras, Tabela, Variacao } from "./elementos";

export function Clientes({ clientes: c }: Pick<DadosPainel, "clientes">) {
  const [filtro, setFiltro] = useState("recorrentes");
  const excedentes = c.cadastros - c.pessoas;
  const comparacoes = [
    { nome: "Pessoas na base", antes: c.cadastros, depois: c.pessoas },
    { nome: "Compradores distintos", antes: c.compradoresBrutos, depois: c.compradores },
    { nome: "Mais de uma unidade", antes: c.recorrentesBrutos, depois: c.recorrentes },
  ];
  const detalhes = c.detalhes.filter((p) => filtro === "recorrentes" ? p.unidades > 1 : p.cadastros > 1);
  return (
    <>
      <h2 className="text-lg font-bold">Perfil dos compradores</h2>
      <Metricas itens={[
        { titulo: "Compradores distintos", valor: formatInt(c.compradores), nota: "Com pelo menos uma venda vigente", icone: Users },
        { titulo: "Mais de uma unidade", valor: formatInt(c.recorrentes), nota: formatPct(percentual(c.recorrentes, c.compradores)) + " dos compradores", icone: HousePlus },
        { titulo: "Pessoas na base", valor: formatInt(c.pessoas), nota: formatInt(c.cadastros) + " cadastros originais", icone: ContactRound },
        { titulo: "Cadastros excedentes", valor: formatInt(excedentes), nota: (excedentes - c.pontes) + " por CPF e " + c.pontes + " por nome e telefone", icone: Copy },
      ]} />
      <Regras resumo="Compras vigentes são contadas por pessoa e unidade distinta. Nomes iguais, por si só, não unem cadastros.">
        <p>Agrupamos CPFs iguais após remover a pontuação. Quando falta o CPF, exigimos nome e telefone normalizados associados a um único CPF. Ignoramos variações de caixa, espaços e acentos.</p>
        <p>A comparação mantém os mesmos contratos ativos ou quitados sem data de distrato. Antes do tratamento, cada cadastro conta separadamente. Depois, cada pessoa conta uma vez.</p>
      </Regras>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.85fr)_minmax(21rem,1fr)]">
        <section className={cn(caixa, "p-5")}>
          <h2 className="font-bold">Efeito da deduplicação</h2>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-600">
            <span><span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm bg-slate-300" />Sem tratamento</span>
            <span><span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm bg-emerald-700" />Com tratamento</span>
          </div>
          <div className="mt-2 divide-y divide-slate-100">
            {comparacoes.map(({ nome, antes, depois }) => (
              <div key={nome} className="py-3.5">
                <h3 className="mb-1 flex items-center justify-between text-sm font-semibold">
                  {nome}<Variacao antes={antes} depois={depois} />
                </h3>
                {[antes, depois].map((valor, i) => (
                  <div key={i} className="flex items-center gap-3 text-right text-sm tabular-nums">
                    <span className="sr-only">{i ? "Com tratamento" : "Sem tratamento"}</span>
                    <div className="flex-1">
                      <div className={cn("h-2.5 rounded-r-sm", i ? "bg-emerald-700" : "bg-slate-300")}
                        style={{ width: percentual(valor, Math.max(antes, depois)) + "%" }} />
                    </div>
                    <strong className="w-14">{formatInt(valor)}</strong>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500">Cada par de barras usa a escala do próprio indicador.</p>
        </section>
        <Composicao titulo="Unidades por comprador" centro={formatInt(c.compradores)} legenda="compradores"
          itens={c.distribuicao.map((g) => ({
            nome: g.unidades + (g.unidades === 1 ? " unidade" : " unidades"), valor: g.quantidade,
          }))} formatar={formatInt} />
      </div>
      <Tabela key={filtro} titulo="Conferência de clientes" dados={detalhes}
        placeholder="Nome ou código de cadastro" textoBusca={(p) => p.nome + " " + p.registros}
        filtros={<select aria-label="Grupo de clientes" className={campo} value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="recorrentes">Mais de uma unidade</option>
          <option value="duplicatas">Cadastros agrupados</option>
        </select>}
        colunas={["Cliente", "Cadastros originais", "Critério de identificação", "Unidades vigentes"]}
        celulas={(p) => [p.nome, p.registros, p.pontes ? "Nome e telefone" : p.cadastros > 1 ? "CPF em comum" : "Cadastro único", p.unidades]} />
    </>
  );
}
