import { normalizeTextKey } from "@/lib/formatters";
import { financeiro, type Plano, type Projeto } from "./contratos";
import { Esclarecer, meses } from "./filtros";
import { numeros } from "./intencao";

// Vocabulário fechado. Uma palavra de filtro desconhecida não pode desaparecer
// ao aproveitar só a métrica reconhecida. Os locais vêm do catálogo da consulta.
const vocabulario = new Set(`
  a as o os um uma uns umas ao aos na nas no nos em de da do dos das e ou por sobre pelo pelos pela pelas
  ha ja que se quando como porque para com sem so apenas somente cada nesse neste nessa nesta entre
  agora desses deles delas todos todas todo toda quais qual quem quanto quanta quantas quantos
  e sao tenho temos tem houve tive teve tiveram foi foram esta estao ser da fica ficam
  devo nossa nosso nossos nossas quero queria saber liste listar lista mostre mostrar exiba informe
  me diga traga ver favor detalhe detalhar indique existe existem ocorreu ocorreram afinal lidera possui possuem
  muirapiranga recorte filtro filtros painel geral conjunto consolidado historico inicio situacao status
  soma somam somando total totais diferenca comparacao comparar comparando quantidade contagem qtd numero
  top limite primeiros primeiras ultimo maior maiores menor menores melhor melhores pior piores ranking
  ordem crescente decrescente ordenar ordene ordenado ordenados classifique classificacao mais menos
  acima minimo maximo exatamente dentre desde durante ate partir dia dias mes meses ano anos
  trimestre semestre primeiro segundo terceiro quarto competencia mensalmente
  projeto projetos empreendimento empreendimentos cidade cidades municipio municipios
  saldo saldos carteira aberto aberta abertos abertas receber vencimento vencimentos vencer vence vencem
  venceram venceu vencido vencidos vencida vencidas futuro futuros futuras incluindo inclua incluir inclusive
  considere pendentes continuarem cenario cenarios conservador padrao baixa baixas data referencia
  inadimplencia inadimplente inadimplentes devedores devedor mora atraso atrasos atrasado atrasada atrasadas
  parcela parcelas entrada entradas chaves mensal mensais mensalidade mensalidades tipo tipos categoria
  parcialmente parcial parciais pagamento pagamentos paga pagas
  desconto descontos concedido concedidos aplicado aplicados alcada politica fora aprovador aprovacao
  valida autoaprovado autoaprovados autoaprovacao irregular irregulares irregularidade irregularidades
  insuficiente desvio desvios motivo causa fechados fechado aguardam aguardando fila pendente
  venda vendas contrato contratos venderam vendeu vendemos vendido vendida vendidas vendidos comercializados
  comercializadas comercializado comercializada assinados assinadas assinatura feitas feitos realizados realizadas
  firmados firmadas registrado registrados registradas registrou registraram vinculado vinculada vinculados vinculadas
  corretor corretores ativo ativos ativa ativas quitado quitados quitada quitadas vigentes vigente distrato distratos
  cliente clientes comprador compradores pessoa pessoas cadastro cadastros recorrente recorrentes reincidentes
  distintos distintas unicos unicas adquiriram adquiridos comprou compraram
  estoque unidade unidades imovel imoveis tipologia quartos dormitorios dormitorio suite casa casas sala salas loja
  lojas cobertura coberturas disponivel disponiveis reservada reservadas permuta permutas dupla duplas
  valor valores contratado contratados montante volume financeiro reais preco tabela ticket medio percentual
  participacao proporcao taxa taxas dinheiro
`.trim().split(/\s+/).concat(meses, numeros, ["duas", "trinta", "sessenta", "noventa"]));

export function validarTermos(q: string, catalogo: Projeto[], p: Plano) {
  const locais = new Set(catalogo.filter((c) => p.projetos.includes(c.id))
    .flatMap((c) => normalizeTextKey([c.nome, c.cidade, c.uf].join(" ")).split(" ")));
  const desconhecido = q.split(" ").find((termo) => !vocabulario.has(termo) && !locais.has(termo)
    && !/^(?:#?\d+|p\d{1,3}|\d+q|\d[oº]|\d{1,2}\/(?:\d{1,2}\/)?\d{4}|\d{4}-\d\d-\d\d|>=?)$/.test(termo));
  if (desconhecido) {
    // Não ecoar texto livre, nomes ou outros dados pessoais.
    if (/\bcorretor(?:es)?\b/.test(q)) throw new Esclarecer("Não reconheci todos os filtros. Para identificar um corretor use o código, como corretor #3.");
    if (/\b(?:em|na|no|cidade|projeto|empreendimento)\b/.test(q)) {
      throw new Esclarecer("Não identifiquei todos os locais ou filtros. Confirme a cidade, o nome do empreendimento ou seu código e o período.");
    }
    throw new Esclarecer("Há termos que não consegui interpretar. Informe a medida e um filtro por vez, como projeto, período ou situação.");
  }
  if (/\b(?:situacao|status) d[oa] contrato\b/.test(q)) {
    throw new Esclarecer("Consulte a situação efetiva pelo código da unidade. Para contratos posso listar vendas vigentes, pendências ou distratos.");
  }
  if (/\b(?:entre|acima de|abaixo de|mais de|menos de|ate|pelo menos) \d+\b(?! (?:dias?|unidades?|imoveis)\b|[/-])/.test(q)
      && !p.periodo && !p.cardinalidade && !p.vendaDupla) {
    throw new Esclarecer("Informe o tipo de limite. Use dias para atraso, unidades por comprador ou uma data completa.");
  }
  if (/\b(vendas?|contratos?)\b/.test(q) && /\b(?:desconto|aprovacao|alcada)\b/.test(q)
      && ["vendas", "compradores"].includes(p.metrica)) {
    throw new Esclarecer("Deseja consultar descontos concedidos, desvios de alçada ou pendências de aprovação?");
  }
  const codigos = q.match(/#\d+/g) ?? [];
  if (/\b(?:unidade|contrato|pessoa|parcela|corretor) (?:19|20)\d\d\b/.test(q)) {
    throw new Esclarecer("Use # antes do código ou indique o ano com “em” para distinguir identificador de período.");
  }
  const ids = [p.unidade, p.contrato, p.parcela, p.pessoa, p.corretor, ...p.projetos];
  if (codigos.some((c) => !ids.includes(Number(c.slice(1)))) || /\b(?:unidade|contrato|pessoa|corretor|parcela) #?\d+ (?:e|ou) #?\d+/.test(q)) {
    throw new Esclarecer("Informe um código por entidade, como unidade #42 ou contrato #120.");
  }
  if (/\bpor (?:cidade|municipio|corretor|projeto|mes|tipologia|situacao) (?:e|ou) (?:por )?(?:cidade|municipio|corretor|projeto|mes|tipologia|situacao)\b/.test(q)) {
    throw new Esclarecer("Qual agrupamento deve ser usado? Escolha uma dimensão de cada vez.");
  }
  if (/\bativ[ao]s?\b/.test(q) && /\bquitad[ao]s?\b/.test(q)) {
    throw new Esclarecer("Para incluir ativos e quitados sem distrato, peça as vendas vigentes.");
  }
  if (/\b(?:do|pelo|da) corretor\b/.test(q) && !p.corretor) {
    throw new Esclarecer("Informe o código do corretor ou peça o agrupamento por corretor.");
  }
  if (/\b(?:entre )?\d+ (?:a|e|ate|ou) \d+ dias?\b/.test(q) || (q.match(/\bdias\b/g)?.length ?? 0) > 1) {
    throw new Esclarecer("Use um único limite de atraso por consulta, por exemplo, mais de 30 dias ou até 30 dias.");
  }
}

export function verificar(p: Plano) {
  if ((p.vendaDupla && p.metrica !== "estoque") || (p.parciais && !financeiro(p))
      || (p.diasMax && (!["atraso", "sobreposicao"].includes(p.metrica) || p.dias >= p.diasMax))
      || (p.acimaAlcada && p.metrica !== "descontos")
      || (p.detalharContratos && (!["descontos", "desvios"].includes(p.metrica) || p.grupo !== "corretor"))) {
    throw new Esclarecer("Verifique o recorte. Pagamentos parciais e dias de atraso se aplicam à carteira e vendas duplas ao estoque atual.");
  }
  if (p.vinculo && (financeiro(p) || p.metrica === "estoque" || (p.vinculo === "sem" && (p.corretor || p.grupo === "corretor")))) {
    throw new Esclarecer("Filtre contratos com ou sem corretor. Para vendas sem corretor, agrupe por projeto, cidade ou período.");
  }
  if (p.metrica === "estoque" && p.periodo) {
    throw new Esclarecer("O estoque só tem posição atual. Para consultar um período, pergunte pelas unidades vendidas pela data de assinatura.");
  }
  if (p.cardinalidade && (p.metrica !== "compradores" || p.grupo !== "pessoa")) {
    throw new Esclarecer("A quantidade de imóveis por pessoa é calculada no conjunto filtrado. Informe uma cidade ou projeto por vez.");
  }
  const grupos = financeiro(p) ? ["projeto", "cidade", "mes", "tipo", "parcela", "contrato", "pessoa"]
    : p.metrica === "estoque" ? ["projeto", "cidade", "situacao", "tipologia", "unidade"]
    : ["projeto", "cidade", "mes", "corretor", "contrato", "situacao", "pessoa", "tipologia",
      ...(p.metrica === "desvios" ? ["motivo"] : [])];
  if (!grupos.includes(p.grupo) || (p.metrica === "sobreposicao" && p.grupo !== "pessoa")
      || (p.metrica === "estoque" && (p.periodo || p.contrato || p.corretor || p.pessoa))
      || (!financeiro(p) && (p.tipo || p.parcela || p.cenario !== "padrao"))
      || (financeiro(p) && p.corretor) || (p.motivo && p.metrica !== "desvios")
      || (p.situacao && p.metrica !== "vendas") || (p.estados && p.metrica !== "estoque")
      || (p.criterio === "unidades" && p.metrica !== "vendas")
      || (financeiro(p) && p.tipologias)
      || (p.metrica === "compradores" && !["clientes", "quantidade", "recorrentes"].includes(p.criterio))
      || (p.metrica === "estoque" && !["valor", "quantidade"].includes(p.criterio))
      || (p.criterio === "percentual" && !financeiro(p))
      || (p.criterio === "ticket" && p.metrica !== "vendas")
      || (p.criterio === "recorrentes" && p.metrica !== "compradores")) {
    throw new Esclarecer("Não consigo combinar esses filtros nessa métrica. Tente outra dimensão ou remova o período e consulte por projeto.");
  }
}
