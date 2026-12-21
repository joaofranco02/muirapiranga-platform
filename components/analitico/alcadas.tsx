import { useState } from "react";
import { BadgePercent, CircleDollarSign, FileWarning, ShieldAlert } from "lucide-react";
import { agruparAlcadas, motivos, resumirAlcadas } from "@/lib/domain/indicadores";
import type { DadosPainel } from "@/lib/domain/painel";
import { formatBRL, formatDateBR, formatInt, formatPct } from "@/lib/formatters";
import { campo, Composicao, Metricas, Opcoes, Regras, Tabela } from "./elementos";
import { Ranking } from "./ranking";

export function Alcadas({ alcadas }: Pick<DadosPainel, "alcadas">) {
  const [por, setPor] = useState<"projeto" | "corretor">("projeto");
  const [grupo, setGrupo] = useState("");
  const [motivo, setMotivo] = useState("");
  const { irregulares, errosEscala } = alcadas;
  const resumo = resumirAlcadas(irregulares);
  const grupos = agruparAlcadas(irregulares, por);
  const causas = Object.entries(motivos).map(([id, nome]) => ({
    id, nome, valor: irregulares.filter((c) => c.motivo === id).length,
  }));
  const filtrados = irregulares.filter((c) =>
    (!grupo || String(por === "projeto" ? c.projetoId : c.corretorId) === grupo) &&
    (!motivo || c.motivo === motivo)
  );
  const projetos = por === "projeto";

  return (
    <>
      <h2 className="text-lg font-bold">Descontos sem aprovação válida</h2>
      <Metricas itens={[
        { titulo: "Contratos irregulares", valor: formatInt(resumo.total), nota: (resumo.total - resumo.distratados) + " vigentes e " + resumo.distratados + " distratados", icone: FileWarning },
        { titulo: "Desconto concedido", valor: formatBRL(resumo.desconto), nota: "Total nos contratos irregulares", icone: BadgePercent },
        { titulo: "Excedente da política", valor: formatBRL(resumo.excedente), nota: "Acima do maior teto dos envolvidos", icone: ShieldAlert },
        { titulo: "Excedente do registrador", valor: formatBRL(resumo.registrador), nota: "Acima do limite de quem vendeu", icone: CircleDollarSign },
      ]} />
      <Regras resumo="A auditoria usa a política vigente na assinatura e preserva desvios de contratos distratados.">
        <p>O desconto é a diferença entre o preço de tabela e o valor contratado. Acima da alçada do registrador, o contrato precisa de aprovação de outra pessoa com limite suficiente naquela data.</p>
        <p>Comparamos o teto de quem registrou com o maior teto entre os participantes distintos. Um aprovador pode ter o maior teto e ainda assim ficar abaixo do desconto. Os excedentes não se somam. Arredondamos cada total depois de somar os valores sem arredondamento por contrato.</p>
        <p>Vendas pendentes e reprovadas ficam fora da contagem. Valores acima da tabela não reduzem o total de descontos.</p>
      </Regras>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.85fr)_minmax(21rem,1fr)]">
        <Ranking key={por} titulo="Descontos concedidos"
          acao={<Opcoes nome="Agrupar descontos por" valor={por}
            itens={[{ id: "projeto", nome: "Projeto" }, { id: "corretor", nome: "Corretor" }]}
            aoMudar={(id) => { setPor(id); setGrupo(""); setMotivo(""); }} />}
          linhas={grupos.map((g) => ({
            id: String(g.id), nome: g.nome, quantidade: g.total, comparacao: formatBRL(g.excedente), valor: g.desconto,
          }))}
          colunas={[projetos ? "Projeto" : "Corretor", "Contratos", "Excedente"]}
          selecionar={(id) => { setGrupo(id); setMotivo(""); }} />
        <Composicao titulo="Motivos de irregularidade" centro={formatInt(resumo.total)} legenda="contratos" itens={causas} formatar={formatInt} />
      </div>
      <Tabela key={por + grupo + motivo} titulo="Contratos irregulares" dados={filtrados}
        placeholder="Contrato, projeto ou corretor"
        textoBusca={(c) => "#" + c.id + " " + c.projeto + " " + c.corretor}
        filtros={<>
          <select aria-label="Filtrar agrupamento" className={campo} value={grupo} onChange={(e) => setGrupo(e.target.value)}>
            <option value="">{projetos ? "Todos os projetos" : "Todos os corretores"}</option>
            {grupos.map((g) => <option key={String(g.id)} value={String(g.id)}>{g.nome}</option>)}
          </select>
          <select aria-label="Motivo da irregularidade" className={campo} value={motivo} onChange={(e) => setMotivo(e.target.value)}>
            <option value="">Todos os motivos</option>
            {causas.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
        </>}
        colunas={["Contrato", "Projeto e corretor", "Registro e alçada", "Aprovação", "Desconto", "Excedente da política"]}
        celulas={(c) => [
          <span key="id">#{c.id} · {c.situacao}<small className="block text-slate-500">{formatDateBR(c.data)}</small></span>,
          <span key="projeto">{c.projeto}<small className="block text-slate-500">{c.corretor}</small></span>,
          <span key="registro">{c.registrador}<small className="block text-slate-500">{formatPct(c.alcada)}</small></span>,
          <span key="motivo" className="text-amber-800">{causas.find((m) => m.id === c.motivo)?.nome}
            {c.aprovador && <small className="block text-slate-500">{c.aprovador} · {formatPct(c.alcadaAprovador ?? 0)}</small>}
          </span>,
          <span key="desconto">{formatBRL(c.desconto)}<small className="block text-slate-500">{formatPct(c.percentual)}</small></span>,
          formatBRL(c.excedente),
        ]} />
      {!!errosEscala.length && (
        <details className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <summary className="cursor-pointer font-semibold">{errosEscala.length} contratos com possível erro de escala ficaram fora dos descontos</summary>
          <p className="my-2">Valores superiores ao dobro da tabela foram separados para conferência.</p>
          {errosEscala.map((c) => (
            <p key={c.id}>#{c.id} · {c.projeto} · Contrato de {formatBRL(c.valor)} para tabela de {formatBRL(c.tabela)}</p>
          ))}
        </details>
      )}
    </>
  );
}
