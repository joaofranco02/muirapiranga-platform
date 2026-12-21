import { HISTORICO } from "./filtros";
import type { SQLOutputValue } from "node:sqlite";
import { z } from "zod";
import { DATA_REFERENCIA_OFICIAL, formatBRL, formatDateBR, formatInt, formatPct } from "@/lib/formatters";
import { motivos, percentual } from "@/lib/domain/indicadores";
import { comparacoes, financeiro, grupos, type Evidencia, type Plano, type Projeto, type Resposta } from "./contratos";

type Linha = Record<string, SQLOutputValue>;
const n = (r: Linha, campo: string) => z.number().finite().parse(r[campo]);
const dinheiro = (centavos: number) => formatBRL(centavos / 100);
const moeda = (r: Linha) => dinheiro(n(r, "valor"));
const numero = (r: Linha) => formatInt(n(r, "quantidade"));
const destaque = (titulo: string, valor: string) => ({ titulo, valor });

function motivo(valor: SQLOutputValue) {
  const chave = z.enum(["IRREGULAR_SEM_APROVADOR", "IRREGULAR_AUTOAPROVACAO", "IRREGULAR_APROVADOR_SEM_ALCADA"]).parse(valor);
  return motivos[chave];
}

function quantidadePorPessoa(c: NonNullable<Plano["cardinalidade"]>) {
  return `${comparacoes[c.comparacao]} ${formatInt(c.unidades)} ${c.unidades === 1 ? "unidade distinta" : "unidades distintas"}`;
}

function filtros(p: Plano, catalogo: Projeto[]) {
  const data = financeiro(p) ? "Vencimento" : p.metrica === "distratos" ? "Distrato" : "Assinatura";
  const lista = p.projetos.length ? catalogo.filter((c) => p.projetos.includes(c.id)).map((c) => c.nome) : ["Todos os projetos"];
  if (p.periodo?.inicio === HISTORICO) lista.push(`${data} até ${formatDateBR(p.periodo.fim)}`);
  else if (p.periodo) lista.push(`${data} de ${formatDateBR(p.periodo.inicio)} a ${formatDateBR(p.periodo.fim)}`);
  if (p.tipo) lista.push(p.tipo);
  if (p.tipologias) lista.push(p.tipologias.join(" ou "));
  if (p.situacao) lista.push(p.situacao);
  if (p.vendaDupla) lista.push("Mais de uma venda vigente");
  if (p.parciais) lista.push("Pagamento parcial");
  if (p.acimaAlcada) lista.push("Acima da alçada do registrador");
  if (p.estados) lista.push(p.estados.join(" ou "));
  if (p.vinculo) lista.push(p.vinculo === "com" ? "Com corretor" : "Sem corretor");
  if (p.cardinalidade) lista.push("Por pessoa, " + quantidadePorPessoa(p.cardinalidade));
  if (p.motivo) lista.push(motivos[p.motivo]);
  if (p.pessoa) lista.push(`Pessoa #${p.pessoa}`);
  if (p.unidade) lista.push(`Unidade #${p.unidade}`);
  if (p.contrato) lista.push(`Contrato #${p.contrato}`);
  if (p.parcela) lista.push(`Parcela #${p.parcela}`);
  if (p.corretor) lista.push(`Corretor #${p.corretor}`);
  if (financeiro(p)) {
    lista.push(({ padrao: "Cenário padrão", conservador: "Cenário conservador", comparar: "Comparação de cenários" })[p.cenario]);
    if (["atraso", "sobreposicao"].includes(p.metrica)) lista.push(p.diasMax ? `De ${p.dias + 1} a ${p.diasMax} dias` : `Mais de ${p.dias} dias`);
  }
  return lista;
}

function premissas(p: Plano) {
  const vigencia = "Vendas vigentes incluem contratos ativos ou quitados sem distrato.";
  const identidade = "Uma pessoa por identidade reconciliada. O vínculo de cadastros sem documento exige nome e telefone associados a um único documento.";
  if (financeiro(p)) return [
    vigencia,
    "Uma parcela por contrato, tipo e número. Pagamentos parciais reduzem o saldo. A carteira aberta inclui vencimentos futuros.",
    "O cenário padrão quita baixas com data sem valor. O conservador mantém o saldo até a conciliação.",
    identidade,
  ];
  if (p.metrica === "estoque") return ["A situação efetiva prioriza reservas por aprovação pendente e vendas vigentes. O valor é o preço de tabela."];
  if (p.metrica === "descontos") return [
    "Descontos positivos em contratos fechados, inclusive os posteriormente distratados. Ágios e erros de escala não reduzem o total.",
    "Acima da alçada do registrador inclui aprovações válidas e irregularidades. A política é a vigente na assinatura.",
  ];
  if (p.metrica === "desvios") return [
    "A política vale na assinatura. O teto é inclusivo e a aprovação exige outra pessoa com alçada suficiente. Distratos posteriores preservam o desvio.",
    "Os dois excedentes são recortes do mesmo desconto. O arredondamento ocorre após somar as frações de centavo.",
  ];
  if (p.metrica === "compradores") return [vigencia, identidade, "Recorrência exige mais de uma unidade distinta no recorte. A contagem bruta usa cadastros separados."];
  if (p.metrica === "distratos") return ["Contratos efetivamente distratados. Com período, contam apenas distratos com data conhecida. O valor é o contratado originalmente."];
  if (p.metrica === "pendencias") return ["Somente contratos aguardando aprovação. Os valores ainda não compõem a carteira."];
  return [vigencia, "O valor contratado inclui os preços registrados, inclusive possíveis erros de escala do legado.",
    ...(p.grupo === "corretor" ? ["O ranking exclui vendas sem corretor vinculado."] : [])];
}

type Resultado = {
  texto: string;
  destaques: NonNullable<Resposta["destaques"]>;
  colunas: string[];
  linhas: string[][];
};

function detalhar(p: Plano, resumo: Linha, linhas: Linha[]): Resultado {
  const total = formatInt(n(resumo, "total"));
  const grupo = grupos[p.grupo];
  const rotulo = (r: Linha) => p.grupo === "motivo" ? motivo(r.rotulo) : String(r.rotulo);
  if (p.metrica === "compradores") {
    if (p.cardinalidade) return {
      texto: `Há ${total} ${total === "1" ? "comprador" : "compradores"} com ${quantidadePorPessoa(p.cardinalidade)} no recorte.`,
      destaques: [destaque("Compradores", total)],
      colunas: ["Pessoa", "Unidades distintas"],
      linhas: linhas.map((r) => [rotulo(r), formatInt(n(r, "unidades"))]),
    };
    const pessoa = p.grupo === "pessoa";
    const recorrentes = formatInt(n(resumo, "recorrentes"));
    const brutos = formatInt(n(resumo, "brutos"));
    return {
      texto: `Há ${total} compradores distintos e ${recorrentes} compraram mais de uma unidade. Por cadastro bruto, seriam ${brutos} compradores e ${formatInt(n(resumo, "recorrentes_brutos"))} recorrentes.`,
      destaques: [destaque("Compradores", total), destaque("Recorrentes", recorrentes), destaque("Sem conciliação", brutos)],
      colunas: pessoa ? [grupo, "Unidades"] : [grupo, "Compradores", "Recorrentes"],
      linhas: linhas.map((r) => pessoa ? [rotulo(r), formatInt(n(r, "unidades"))]
        : [rotulo(r), numero(r), formatInt(n(r, "repetidos"))]),
    };
  }

  const valor = n(resumo, "valor_total");
  const soma = dinheiro(valor);
  const primeiro = linhas[0];
  if (p.metrica === "sobreposicao") {
    const pessoas = formatInt(n(resumo, "pessoas"));
    const somaProjetos = formatInt(n(resumo, "soma_projetos"));
    const repeticao = linhas.filter((l) => l.rotulo === primeiro.rotulo);
    const exemplo = repeticao.map((l) => `${l.projeto} (contrato #${l.contrato})`).join(" e ");
    return {
      texto: `A soma por projeto dá ${somaProjetos} e o consolidado conta ${pessoas} pessoas distintas. ` +
        (n(resumo, "repetidos") && new Set(repeticao.map((l) => l.projeto)).size < 2
          ? "Há clientes em vários projetos. A lista parcial mostra apenas os contratos de maior saldo."
          : primeiro ? `A pessoa ${primeiro.rotulo} aparece em ${exemplo}. Conta uma vez em cada projeto e apenas uma vez no consolidado.`
          : "Não há pessoas com atraso em mais de um projeto neste recorte."),
      destaques: [destaque("Soma por projeto", somaProjetos), destaque("Pessoas distintas", pessoas),
        destaque("Em vários projetos", formatInt(n(resumo, "repetidos")))],
      colunas: ["Pessoa", "Projeto", "Contrato", "Parcelas", "Saldo em atraso"],
      linhas: linhas.map((r) => [rotulo(r), String(r.projeto), `#${r.contrato}`, numero(r), moeda(r)]),
    };
  }
  if (financeiro(p)) {
    const pessoas = formatInt(n(resumo, "pessoas"));
    const medida = p.metrica === "aberta" ? "em aberto" : p.metrica === "vencida" ? "vencido até a referência" : p.diasMax ? `com atraso de ${p.dias + 1} a ${p.diasMax} dias` : `com mais de ${p.dias} dias de atraso`;
    const carteira = n(resumo, "aberta");
    const taxa = formatPct(percentual(valor, carteira));
    const parcela = p.grupo === "parcela";
    let texto = `O saldo ${medida} é de ${soma} em ${total} ${total === "1" ? "parcela" : "parcelas"} de ${pessoas} ${pessoas === "1" ? "pessoa" : "pessoas"}.`;
    let destaques = [destaque("Saldo no recorte", soma), destaque("Parcelas", total), destaque("Pessoas", pessoas)];
    if (p.cenario === "comparar") {
      const aumento = dinheiro(valor - n(resumo, "valor_padrao"));
      const antes = dinheiro(n(resumo, "valor_padrao"));
      texto = `Considerando todo o conjunto filtrado, sem limitar às maiores parcelas, o saldo ${medida} passa de ${antes} para ${soma}, um acréscimo de ${aumento}. ` +
        `O total de pessoas passa de ${formatInt(n(resumo, "pessoas_padrao"))} para ${pessoas} e o de parcelas de ${formatInt(n(resumo, "parcelas_padrao"))} para ${total}.`;
      destaques = [destaque("Padrão", antes), destaque("Conservador", soma), destaque("Diferença", aumento)];
    } else if (parcela) {
      const parcial = linhas.reduce((s, r) => s + n(r, "valor"), 0);
      const parte = formatPct(percentual(parcial, valor));
      const grau = p.ordem === "desc" ? "maior" : "menor";
      const lista = linhas.length === 1 ? `A parcela de ${grau} saldo soma` : `As ${linhas.length} parcelas de ${grau} saldo somam`;
      texto = `${lista} ${dinheiro(parcial)}, ou ${parte} dos ${soma} do saldo ${medida}.`;
      if (total !== "1") texto += ` O denominador inclui as ${total} parcelas elegíveis.`;
      destaques = [destaque("Soma da lista", dinheiro(parcial)), destaque("Total elegível", soma), destaque("Participação", parte)];
    } else {
      if (p.metrica !== "aberta") texto += ` Isso representa ${taxa} dos ${dinheiro(carteira)} em aberto.`;
      if (n(resumo, "tamanho") > 1) {
        const indicador = p.criterio === "percentual" ? formatPct(n(primeiro, "taxa"))
          : p.criterio === "quantidade" ? numero(primeiro)
          : p.criterio === "clientes" ? formatInt(n(primeiro, "clientes")) : moeda(primeiro);
        texto += ` O primeiro resultado por ${criterios[p.criterio]} é ${rotulo(primeiro)} (${indicador}).`;
      }
    }
    return {
      texto: p.grupo === "tipo" && !p.tipo ? "O agrupamento inclui todos os tipos de parcela. " + texto : texto, destaques,
      colunas: parcela ? ["Parcela e contrato", "Tipo", "Vencimento", "Saldo"] : [grupo, "Parcelas", "Pessoas", "Saldo", "Em aberto", "% em aberto"],
      linhas: linhas.map((r) => parcela ? [rotulo(r), String(r.especie), formatDateBR(String(r.vencimento)), moeda(r)]
        : [rotulo(r), numero(r), formatInt(n(r, "clientes")), moeda(r), dinheiro(n(r, "denominador")), formatPct(n(r, "taxa"))]),
    };
  }
  if (p.metrica === "descontos") {
    const escopo = p.acimaAlcada ? " acima da alçada do registrador, incluindo aprovações válidas" : "";
    return {
      texto: `Os descontos${escopo} somam ${soma} em ${total} ${total === "1" ? "contrato" : "contratos"}.`,
      destaques: [destaque("Contratos", total), destaque("Desconto concedido", soma)],
      colunas: [grupo, p.detalharContratos ? "Contrato" : "Contratos", "Desconto"],
      linhas: linhas.map((r) => [rotulo(r), p.detalharContratos ? `#${r.contrato}` : numero(r), moeda(r)]),
    };
  }
  if (p.metrica === "desvios") {
    const registrador = formatBRL(n(resumo, "registrador"));
    const maior = formatBRL(n(resumo, "maior"));
    const detalhe = p.grupo === "contrato";
    return {
      texto: `São ${total} contratos irregulares em ${resumo.projetos} projetos, com ${resumo.corretores} corretores distintos. O desconto integral soma ${soma}. O excedente é de ${registrador} sobre o teto do registrador e ${maior} sobre o maior teto dos participantes distintos.`,
      destaques: [destaque("Contratos", total), destaque("Desconto integral", soma), destaque("Excesso do registrador", registrador)],
      colunas: [grupo, ...(detalhe ? ["Corretor", "Motivo"] : [p.detalharContratos ? "Contrato" : "Contratos"]), "Desconto", "Excesso do registrador"],
      linhas: linhas.map((r) => [rotulo(r), ...(detalhe ? [r.corretor ? `#${r.corretor}` : "Sem corretor", motivo(r.motivo)] : [p.detalharContratos ? `#${r.contrato}` : numero(r)]),
        moeda(r), formatBRL(n(r, "excesso"))]),
    };
  }
  const estoque = p.metrica === "estoque";
  if (estoque && p.grupo === "unidade") {
    const situacao = total === "1"
      ? `A situação efetiva da unidade ${rotulo(primeiro)} é ${primeiro.estado}.`
      : `Há ${total} unidades no recorte. A tabela mostra a situação efetiva de cada unidade exibida.`;
    return {
      texto: `${situacao} O preço de tabela ${total === "1" ? "é" : "total é"} ${soma}.`,
      destaques: [destaque("Unidades", total), destaque("Preço de tabela", soma)],
      colunas: ["Unidade", "Situação efetiva", "Preço de tabela", ...(p.vendaDupla ? ["Contratos vigentes"] : [])],
      linhas: linhas.map((r) => [rotulo(r), String(r.estado), moeda(r), ...(p.vendaDupla ? [formatInt(n(r, "vigentes"))] : [])]),
    };
  }
  const titulo = (estoque ? ["unidade", "unidades"] : p.metrica === "distratos" ? ["distrato", "distratos"] :
    p.metrica === "pendencias" ? ["contrato aguardando aprovação", "contratos aguardando aprovação"]
      : ["contrato vigente", "contratos vigentes"])[total === "1" ? 0 : 1];
  const valorLabel = estoque ? "Preço de tabela" : "Valor contratado";
  const ticket = dinheiro(valor / n(resumo, "total"));
  let texto = `O recorte inclui ${total} ${titulo} e soma ${soma} em ${valorLabel.toLowerCase()}.`;
  if (!estoque && total !== "1") texto += ` São ${formatInt(n(resumo, "unidades"))} unidades distintas, com ticket médio de ${ticket} por contrato.`;
  const porImovel = p.criterio === "unidades";
  const unidades = estoque ? total : formatInt(n(resumo, "unidades"));
  if (porImovel) texto = `${unidades === "1" ? "Foi vendida 1 unidade distinta" : `Foram vendidas ${unidades} unidades distintas`} em ${total} ${titulo}, somando ${soma}.`;
  if (n(resumo, "tamanho") > 1 || p.grupo === "corretor") {
    const primeiroValor = p.criterio === "ticket" ? dinheiro(n(primeiro, "media")) : moeda(primeiro);
    const quantidade = porImovel ? n(primeiro, "imoveis") : p.criterio === "clientes" ? n(primeiro, "clientes") : n(primeiro, "quantidade");
    const item = porImovel ? "unidade" : p.criterio === "clientes" ? "pessoa" : "registro";
    texto += ` O primeiro resultado por ${criterios[p.criterio]} é ${grupo.toLowerCase()} ${rotulo(primeiro)} (${formatInt(quantidade)} ${item}${quantidade === 1 ? "" : "s"}, ${primeiroValor}).`;
  }
  return {
    texto,
    destaques: porImovel ? [destaque("Unidades distintas", unidades), destaque("Contratos", total), destaque(valorLabel, soma)]
      : [destaque(estoque ? "Unidades" : "Contratos", total), destaque(valorLabel, soma), destaque(estoque ? "Preço médio" : "Ticket médio", ticket)],
    colunas: [grupo, "Quantidade", valorLabel, ...(!estoque ? ["Ticket médio", "Pessoas", "Unidades distintas"] : [])],
    linhas: linhas.map((r) => [rotulo(r), numero(r), moeda(r), ...(!estoque ? [dinheiro(n(r, "media")), formatInt(n(r, "clientes")), formatInt(n(r, "imoveis"))] : [])]),
  };
}

const criterios = { unidades: "unidades distintas", valor: "valor", quantidade: "quantidade", clientes: "pessoas", percentual: "percentual", ticket: "ticket médio", recorrentes: "recorrência" };

export function responder(p: Plano, catalogo: Projeto[], consulta: Pick<Evidencia, "sql" | "parametros">, rows: Linha[]): Resposta {
  const resumo = rows[0];
  const totalLinhas = n(resumo, "tamanho");
  const criterio = p.metrica === "compradores" && p.grupo === "pessoa" ? "unidades" : criterios[p.criterio];
  const vazio = n(resumo, "total") === 0;
  const resultado = vazio ? {
    texto: "Não encontrei registros elegíveis para esses filtros. Tente outro período ou projeto.",
    destaques: [], colunas: [], linhas: [],
  } : detalhar(p, resumo, totalLinhas ? rows : []);
  return {
    tipo: vazio ? "vazio" : "resposta", texto: resultado.texto, destaques: resultado.destaques,
    referencia: DATA_REFERENCIA_OFICIAL, contexto: p, filtros: filtros(p, catalogo),
    premissas: [...premissas(p), ...(p.detalharContratos ? ["Contratos agrupados por corretor. A ordenação vale dentro de cada grupo."] : []), `Ordenação por ${criterio} ${p.ordem === "asc" ? "crescente" : "decrescente"}. O limite de exibição não reduz os totais.`],
    evidencia: { ...consulta, totalLinhas, truncada: totalLinhas > resultado.linhas.length,
      colunas: resultado.colunas, linhas: resultado.linhas },
  };
}
