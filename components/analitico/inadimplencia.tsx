import { useState } from "react";
import { CalendarClock, CircleDollarSign, Users, Wallet } from "lucide-react";
import { formatBRL, formatDateBR, formatInt, formatPct } from "@/lib/formatters";
import type { DadosPainel } from "@/lib/domain/painel";
import { percentual, resumirCarteira } from "@/lib/domain/indicadores";
import { campo, Composicao, Metricas, Opcoes, Regras, Tabela } from "./elementos";
import { Ranking } from "./ranking";

export function Inadimplencia({ carteira }: Pick<DadosPainel, "carteira">) {
  const [cenario, setCenario] = useState<"padrao" | "conservador">("padrao");
  const [projeto, setProjeto] = useState("");
  const conservador = cenario === "conservador";
  const resumo = resumirCarteira(carteira, conservador);
  const { aberta, vencida, atraso, parcelas, clientes, projetos } = resumo;
  const filtradas = parcelas.filter((p) => !projeto || String(p.projetoId) === projeto);
  const selecionado = projetos.find((p) => String(p.id) === projeto);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Atraso superior a 30 dias</h2>
        <Opcoes nome="Tratamento das baixas sem valor" valor={cenario} aoMudar={setCenario}
          itens={[{ id: "padrao", nome: "Padrão" }, { id: "conservador", nome: "Conservador" }]} />
      </div>
      <Metricas itens={[
        { titulo: "Saldo em atraso", valor: formatBRL(atraso), nota: formatPct(percentual(atraso, aberta)) + " da carteira em aberto", icone: CircleDollarSign },
        { titulo: "Clientes em atraso", valor: formatInt(clientes), nota: formatInt(parcelas.length) + " parcelas há mais de 30 dias", icone: Users },
        { titulo: "Carteira em aberto", valor: formatBRL(aberta), nota: "Saldos vencidos e a vencer", icone: Wallet },
        { titulo: "Carteira vencida", valor: formatBRL(vencida), nota: formatPct(percentual(atraso, vencida)) + " com mais de 30 dias", icone: CalendarClock },
      ]} />
      <Regras resumo={<>{resumo.baixas} baixas sem valor {conservador ? "entram como saldo em aberto" : "são consideradas quitadas"}. Pagamentos parciais reduzem o saldo.</>}>
        <p>Entram contratos ativos e quitados sem data de distrato. A data de distrato prevalece sobre o texto da situação. Desconsideramos parcelas suspensas e cópias da mesma parcela.</p>
        <p>Em 30/11/2026, só vencimentos anteriores a 31/10/2026 ultrapassam 30 dias. Uma baixa integral sem data reduz o saldo a zero. No cenário conservador, baixas sem valor voltam à carteira até a conciliação.</p>
        <p>O percentual de cada projeto usa a própria carteira em aberto. Uma pessoa com débitos em dois projetos conta uma vez no consolidado.</p>
      </Regras>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.85fr)_minmax(21rem,1fr)]">
        <Ranking titulo="Atraso por empreendimento" colunas={["Projeto", "Clientes", "Em atraso"]}
          linhas={projetos.map((p) => ({
            id: String(p.id), nome: p.nome, quantidade: p.clientes,
            comparacao: formatPct(p.participacao), valor: p.atraso,
          }))}
          selecionar={setProjeto} />
        <Composicao titulo="Saldo por tipo de parcela" centro={formatInt(parcelas.length)} legenda="parcelas"
          itens={resumo.tipos} formatar={formatBRL} />
      </div>
      <Tabela key={cenario + projeto} titulo="Parcelas em atraso" dados={filtradas}
        placeholder="Cliente, contrato ou parcela"
        textoBusca={(p) => p.cliente + " #" + p.contrato + " #" + p.id + " " + p.tipo}
        filtros={<select aria-label="Filtrar parcelas por projeto" className={campo} value={projeto} onChange={(e) => setProjeto(e.target.value)}>
          <option value="">Todos os projetos</option>
          {carteira.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>}
        colunas={["Parcela", "Cliente", "Projeto", "Vencimento", "Atraso", "Saldo"]}
        celulas={(p) => [
          <span key="parcela">#{p.id} · {p.tipo} {p.numero}<small className="block text-slate-500">Contrato #{p.contrato}</small></span>,
          p.cliente, p.projeto, formatDateBR(p.vencimento), p.dias + " dias",
          <span key="saldo">{formatBRL(p.saldo)}
            {!!(p.semValor || p.parcial) && <small className="block text-amber-800">{p.semValor ? "Baixa sem valor" : "Pagamento parcial"}</small>}
          </span>,
        ]} />
      {selecionado && <p className="text-sm text-slate-600">{selecionado.nome} tem {formatBRL(selecionado.aberta)} em aberto. Desse saldo, {formatBRL(selecionado.atraso)} estão em atraso há mais de 30 dias.</p>}
    </>
  );
}
