import { estados, MAX_LINHAS, type Plano } from "./contratos";
import { Esclarecer } from "./filtros";

export const numeros = ["zero", "um", "dois", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez",
  "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove", "vinte"];

// Consumir os qualificadores antes de identificar uma dimensão ou um limite de linhas.
export function recortes(q: string, compradores: boolean) {
  let vinculo: Plano["vinculo"];
  if (/\bcorretor(?:es)? (?:ativ[oa]s?|inativ[oa]s?)\b/.test(q)) {
    throw new Esclarecer("O status cadastral do corretor não é um filtro disponível. Escolha pelo código do corretor ou pelo vínculo da venda.");
  }
  if (/\b(?:com (?:e|ou) sem|sem (?:e|ou) com) corretor/.test(q)) {
    throw new Esclarecer("Quer a lista completa ou apenas as vendas com ou sem corretor? Consulte cada vínculo separadamente.");
  }
  const vinculos = /\b(sem|com|nao (?:tem|possuem?|possui|tiveram|ha)|nao (?:estao )?(?:ligad[ao]s|vinculad[ao]s) a) (?:um |nenhum |vinculo (?:de |com )?|intermediacao de )?corretor(?:es)?\b(?! #?\d)/g;
  const texto = q.replace(vinculos, (_, termo: string) => {
    if (vinculo) throw new Esclarecer("Deseja consultar vendas com corretor, sem corretor ou todas as vendas?");
    vinculo = termo === "com" ? "com" : "sem";
    return " ";
  }).replace(/ +/g, " ").trim();

  const quantidade = texto.split(" ").map((w) => {
    if (w === "duas") return "2";
    if (w === "uma") return "1";
    const i = numeros.indexOf(w);
    return i < 0 ? w : String(i);
  }).join(" ");
  if (compradores && /\b\d+ (?:ou|e|a) \d+ (?:unidades|imoveis)/.test(quantidade)) {
    throw new Esclarecer("Qual a quantidade por comprador? Informe uma quantidade exata ou um único limite.");
  }
  let cardinalidade: Plano["cardinalidade"];
  const unidades = /\b(?:(mais de|menos de|no minimo|no maximo|pelo menos|exatamente|ate|apenas) )?(\d+) (?:unidades?|imoveis|imovel)(?: (ou mais|ou menos))?\b/g;
  const ranking = compradores ? quantidade.replace(/\b(\d+) (ou mais|ou menos) (unidades|imoveis)\b/g, "$1 $3 $2").replace(unidades, (_, antes, numero, depois) => {
    // Consulta conjunta de compradores e recorrentes usa o consolidado das duas populações.
    if (antes === "mais de" && numero === "1" && /e quantos (?:deles )?compraram/.test(texto)) return "";
    if (cardinalidade || (antes && depois)) throw new Esclarecer("Informe um único critério de unidades por comprador.");
    const operador = antes ?? depois;
    const comparacao = ["mais de", "no minimo", "pelo menos", "ou mais"].includes(operador) ? "minimo"
      : ["menos de", "no maximo", "ate", "ou menos"].includes(operador) ? "maximo" : "igual";
    cardinalidade = { comparacao, unidades: Number(numero) + (antes === "mais de" ? 1 : antes === "menos de" ? -1 : 0) };
    return "";
  }) : quantidade;
  return { texto, vinculo, cardinalidade, limite: limitePedido(ranking) };
}

function limitePedido(q: string) {
  const n = q.match(/\b(?:top|limite (?:de )?|primeiros? |primeiras? |maiores |menores |melhores |piores ) *(\d+)\b/)?.[1]
    ?? q.match(/\b(\d+) (?:maiores|menores|melhores|piores|primeir[oa]s|projetos|empreendimentos|parcelas|corretores|clientes|meses|cidades|contratos|unidades|vendas)\b/)?.[1];
  if (n && (+n < 1 || +n > MAX_LINHAS)) throw new Esclarecer(`Escolha um limite de 1 a ${MAX_LINHAS} linhas.`);
  if (n) return Number(n);
  if (/(?:maior|menor) (?:para|ate) [oa] (?:maior|menor)/.test(q)) return;
  if (/\b(o|a|qual|quem) (melhor|pior|maior|menor)\b|\b(?:que|qual) (?:o |a )?(projeto|corretor|empreendimento|cidade|municipio) .*(mais|menos|maior|menor)\b/.test(q)) return 1;
}

export function situacoes(q: string) {
  const termos = [/\bdisponive(?:l|is)\b/, /\breservad[ao]s?\b/, /\bpermutas?\b/, /\b(?:vendid|comercializad)[ao]s?\b/];
  const lista = estados.filter((_, i) => termos[i].test(q));
  return lista.length ? lista : undefined;
}

export function dimensao(q: string): Plano["grupo"] | undefined {
  const dimensoes: [Plano["grupo"], RegExp][] = [
    ["tipologia", /\bpor (?:tipologia|tipo de (?:unidade|imovel))\b/],
    ["tipo", /\bpor (?:tipo|categoria)\b/],
    ["mes", /\b(por mes|mes a mes|mensalmente|por competencia|meses com|quais meses)\b/],
    ["situacao", /\bpor (?:status|situacao)\b/],
    ["cidade", /\b(?:por|cada|qual|qual a|quais|quais as|que) (?:cidades?|municipios?)\b|\bcidades com\b/],
    ["motivo", /\bpor (?:motivo|causa)\b/],
    ["pessoa", /\bpor (?:cliente|pessoa|comprador)\b/],
    ["contrato", /\bpor contrato\b/],
    ["parcela", /\bpor parcela\b/],
    ["unidade", /\bpor unidade\b/],
    ["projeto", /\b(por|cada|em quais|quais|entre|ranking de) (projetos?|empreendimentos?)\b/],
    ["corretor", /\b(corretores|corretor|quem vendeu)\b(?! #?\d)/],
  ];
  const grupo = dimensoes.find(([, termo]) => termo.test(q))?.[0];
  if (grupo) return grupo;
  if (/\b(?:maiores|menores) (?:atrasos|parcelas)|\btop \d+ atrasos\b/.test(q)) return "parcela";
  if (/\bprojetos\b|\bempreendimentos\b|\bqual (?:o )?(?:projeto|empreendimento)\b/.test(q) && /maior|menor|mais|menos|ranking|top|lider|melhor|pior/.test(q)) return "projeto";
  if (/\b(parcelas?|mensalidades?)\b/.test(q) && /maior|menor|top|liste|quais|mostre/.test(q)) return "parcela";
  if (/\b(clientes|pessoas|compradores|devedores|inadimplentes)\b/.test(q) && /maior|menor|top|liste|quais|mostre/.test(q)) return "pessoa";
  if (/\b(?:liste|listar|quais|mostre|exiba)\b/.test(q)) {
    const entidade = q.match(/\b(contratos|vendas|unidades|imoveis)\b/)?.[1];
    if (entidade) return entidade === "unidades" || entidade === "imoveis" ? "unidade" : "contrato";
  }
}

export function criterioPedido(q: string, comparar: boolean): Plano["criterio"] | undefined {
  if (/ticket|valor medio/.test(q)) return "ticket";
  if (/\b(taxa|percentual|proporcao)\b/.test(q)) return "percentual";
  if (/\b(?:mais|menos|numero de|quantidade de|quantos) (?:clientes|pessoas|inadimplentes)\b/.test(q)) return "clientes";
  if (/recorrentes?|reincidentes?|mais de uma unidade/.test(q)) return "recorrentes";
  if (/\b(valor|volume financeiro|montante|em reais|saldo|preco)\b/.test(q) && !comparar) return "valor";
  if (/\b(quantidade|numero de|qtd|contagem|(?:mais|menos|quant[oa]s) (?:vendas|contratos|parcelas|distratos|unidades))\b/.test(q)) return "quantidade";
}

export function sentido(q: string): Plano["ordem"] | undefined {
  if (/\b(maior (para|ate)|decrescente)\b/.test(q)) return "desc";
  if (/\b(menor(?:es)?|piores|pior|crescente|menos (?:vendas|clientes|parcelas|contratos)|(?:vendeu|venderam) menos)\b/.test(q)) return "asc";
  if (/\b(maior(?:es)?|melhores|melhor|mais (?:vendas|clientes|parcelas|contratos)|(?:vendeu|venderam) mais)\b/.test(q)) return "desc";
}
