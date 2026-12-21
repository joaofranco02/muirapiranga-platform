import { z } from "zod";
import { DATA_REFERENCIA_OFICIAL, normalizeTextKey } from "@/lib/formatters";
import { tipologias, type Plano, type Projeto } from "./contratos";

const meses = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho",
  "agosto", "setembro", "outubro", "novembro", "dezembro"];

export class Esclarecer extends Error {}

function faixa(inicio: string, fim: string) {
  if (![inicio, fim].every((d) => z.string().date().safeParse(d).success) || inicio > fim) {
    throw new Esclarecer("Confira as datas e a ordem do período. Use dia/mês/ano.");
  }
  return { inicio, fim };
}

export function lerTipologias(q: string): Plano["tipologias"] {
  if (/\b(?:apartamentos?|aptos?)\b/.test(q)) {
    throw new Esclarecer("Informe a tipologia cadastrada, por exemplo 2Q, 3Q suíte, casa ou cobertura.");
  }
  const termos = [...q.matchAll(/\b(\d+|dois|tres) ?(q|quartos?|dormitorios?)\b/g)];
  if (termos.length > 1) throw new Esclarecer("Informe uma quantidade de quartos por consulta.");
  const termo = termos[0];
  const quartos = termo && (termo[1] === "dois" ? "2" : termo[1] === "tres" ? "3" : termo[1]);
  const tipos = ["casa", "sala", "loja", "cobertura"].filter((t) => new RegExp(`\\b${t}s?\\b`).test(q));
  const suite = /\bsuites?\b/.test(q);
  if (!tipos.length && !quartos && !suite) return;
  const resultado = tipologias.filter((t) => {
    const nome = normalizeTextKey(t);
    if (tipos.length && !tipos.some((tipo) => nome.startsWith(tipo))) return false;
    if (suite && !nome.includes("suite")) return false;
    if (!quartos) return true;
    // "2Q" é o rótulo exato. "2 quartos" abrange também Casa 2Q.
    if (termo[2] === "q" && !tipos.length && !suite) return nome === quartos + "q";
    return nome.includes(quartos + "q");
  });
  if (!resultado.length) throw new Esclarecer("Não reconheci essa tipologia no catálogo. Confira o tipo de unidade.");
  return resultado;
}

export const HISTORICO = "0001-01-01";

export function vencimentos(q: string) {
  const futuros = /\b(?:a vencer|futur[ao]s?|sem (?:os |as )?vencid[ao]s?|exclu(?:indo|a) (?:os |as )?vencid[oa]s?)\b/.test(q);
  const incluir = /\b(?:inclu(?:a|indo|sive|ir)|com|considere) (?:os |as )?(?:saldos? |parcelas? )?vencid[oa]s?\b/.test(q);
  if (futuros && incluir) throw new Esclarecer("Escolha incluir os vencidos ou somente os vencimentos futuros.");
  if (futuros) return "futuros";
  if (incluir) return "incluir";
}

export function somenteFuturos(fim: string) {
  const dia = new Date(DATA_REFERENCIA_OFICIAL);
  dia.setUTCDate(dia.getUTCDate() + 1);
  return faixa(dia.toISOString().slice(0, 10), fim);
}

function intervalo(inicio: string, fim: string, q: string, carteira: boolean) {
  const desde = /\b(desde|a partir de)\b/.test(q);
  const ate = /\bate\b/.test(q);
  if (desde && ate) throw new Esclarecer("Informe as duas datas do intervalo, com dia, mês e ano.");
  if (carteira && desde) throw new Esclarecer("Até qual data de vencimento? Informe as duas datas para delimitar as parcelas futuras.");
  if (desde) return faixa(inicio, DATA_REFERENCIA_OFICIAL);
  if (ate) return faixa(HISTORICO, fim);
  return faixa(inicio, fim);
}

export function lerPeriodo(q: string, carteira: boolean, anterior?: Plano["periodo"]): Plano["periodo"] {
  q = q.replace(/\b(?:ate|desde|a partir de) \d+ dias?\b|desde o inicio|(?:menor|maior) ate [oa] (?:menor|maior)/g, "");
  if (/\b(?:antes de|depois de|apos|anterior a|posterior a)\b|\d+\/\d{1,2}(?![\d/])|\b\d{4}-\d{1,2}(?![\d-])/.test(q)) {
    throw new Esclarecer("Confirme as datas inclusivas de início e fim com dia, mês e ano.");
  }
  if (/\b(ontem|hoje|amanha|atualmente|semana|passad[oa]|ultimos?|ultimas?|este ano|este mes|neste mes|bimestre)\b/.test(q)) {
    throw new Esclarecer("Informe um ano, mês e ano ou intervalo de datas. A referência é fixa em 30/11/2026.");
  }
  const data = /\b(?:(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{4})-(\d\d)-(\d\d))\b/g;
  const datas = Array.from(q.matchAll(data),
    ([, d, m, a, iso, mes, dia]) => iso ? `${iso}-${mes}-${dia}` : `${a}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`);
  if (datas.length) {
    const resto = q.replace(data, "data");
    if (datas.length > 2 || /(?<!#)\b\d{4}\b/.test(resto) || meses.some((m) => resto.split(" ").includes(m))) {
      throw new Esclarecer("Use um único intervalo de datas por pergunta.");
    }
    if (datas.length === 2) {
      if (!/\bdata (?:a|ate|e) data\b/.test(resto) || /\bdata e data\b/.test(resto) && !/\bentre data\b/.test(resto)) {
        throw new Esclarecer("Use de dia/mês/ano a dia/mês/ano para confirmar o intervalo.");
      }
      return faixa(datas[0], datas[1]);
    }
    if (carteira && !/vencimento|vencem|venceram|vencendo|receber ate|a vencer/.test(q)) {
      if (datas[0] === DATA_REFERENCIA_OFICIAL) return;
      throw new Esclarecer("A posição da carteira está fixada em 30/11/2026. Quer filtrar pela data de vencimento?");
    }
    return intervalo(datas[0], datas[0], q, carteira);
  }

  const anos: string[] = q.match(/(?<!#)\b(?:19|20)\d{2}\b/g) ?? [];
  const nomes = meses.filter((m) => q.split(" ").includes(m));
  const numeroMes = q.match(/\b(\d{1,2})\/(?:19|20)\d{2}\b/);
  const parte = q.match(/\b([1-4]|primeiro|segundo|terceiro|quarto)(?:o)? (trimestre|semestre)\b/);
  if (!anos.length && anterior && anterior.inicio.slice(0, 4) === anterior.fim.slice(0, 4) && (parte || nomes.length)) {
    anos.push(anterior.inicio.slice(0, 4));
  }
  if (!anos.length && !nomes.length && !parte && !/\b(trimestre|semestre|desde|ate|durante|a partir de)\b/.test(q)) return;
  if (anos.length !== 1 || nomes.length > 1 || (parte && nomes.length) || (q.match(/\b(?:semestre|trimestre)\b/g)?.length ?? 0) > 1 || (numeroMes && nomes.length)) {
    throw new Esclarecer("Qual é o período? Informe um único ano, mês com ano ou duas datas completas.");
  }
  if (carteira && /\b(posicao|data base|saldo em \d{4}|carteira (?:em aberto )?em \d{4})\b/.test(q) && !/venciment/.test(q)) {
    throw new Esclarecer("Só há posição em 30/11/2026. Você quer filtrar os vencimentos do período?");
  }
  const ano = anos[0];
  let ini = 1, fim = 12;
  if (parte) {
    const indice = Number(parte[1]) || ["", "primeiro", "segundo", "terceiro", "quarto"].indexOf(parte[1]);
    const duracao = parte[2] === "trimestre" ? 3 : 6;
    ini = (indice - 1) * duracao + 1;
    fim = indice * duracao;
  } else if (numeroMes || nomes.length) {
    ini = fim = numeroMes ? Number(numeroMes[1]) : meses.indexOf(nomes[0]) + 1;
  } else if (/\b(trimestre|semestre)\b/.test(q)) {
    throw new Esclarecer("Qual trimestre ou semestre do ano?");
  }
  if (ini < 1 || fim > 12) throw new Esclarecer("O período indicado é inválido.");
  return intervalo(`${ano}-${String(ini).padStart(2, "0")}-01`, new Date(Date.UTC(Number(ano), fim, 0)).toISOString().slice(0, 10), q, carteira);
}

export function localizar(q: string, catalogo: Projeto[]): number[] | undefined {
  const texto = " " + q + " ";
  const contem = (nome: string) => texto.includes(" " + normalizeTextKey(nome) + " ");
  const identificadores = Array.from(q.matchAll(/\b(?:(?:projeto|empreendimento) #?(\d+)|p(\d{1,3}))\b/g),
    (m) => Number(m[1] || m[2]));
  const nomes = catalogo.filter((p) => {
    const palavras = normalizeTextKey(p.nome).split(" ");
    return contem(p.nome) || palavras.some((w) => w.length >= 4 &&
      !["residencial", "torre", "edificio", "parque", "jardim", "vila", "vista", "offices", "business", "residence"].includes(w) && contem(w));
  });
  const cidades = catalogo.filter((p) => contem(p.cidade) || contem(p.uf));
  let ids = [...new Set([...identificadores, ...nomes.map((p) => p.id)])];
  if (ids.some((id) => !catalogo.some((p) => p.id === id))) {
    throw new Esclarecer("Não localizei o código do empreendimento. Confira o nome ou o número do projeto.");
  }
  if (cidades.length) {
    const locais = cidades.map((p) => p.id);
    ids = ids.length ? ids.filter((id) => locais.includes(id)) : locais;
    if (!ids.length) throw new Esclarecer("O projeto e a localização informados não coincidem. Qual filtro devo usar?");
  }
  const locais = [...nomes.map((p) => p.nome), ...cidades.flatMap((p) => [p.cidade, p.uf]).filter(contem)]
    .map(normalizeTextKey);
  for (const m of q.matchAll(/\b(?:no|na|em) ([a-z]+)\b/g)) {
    const palavra = m[1];
    if (meses.includes(palavra) || locais.some((local) => local.split(" ").includes(palavra))) continue;
    if (!/^(aberto|permuta|comparacao|maximo|atraso|mora|estoque|carteira|total|conjunto|numero|valor|quantidade|painel|consolidado|mais|menos|vendas?|contratos?|parcelas?|que|todo|toda|cada|qual|reais|ano|mes|periodo|primeiro|segundo|terceiro|quarto|cenario|projeto|empreendimento|cidade|municipio|dia|dinheiro|situacao|aprovacao|assinatura|data|historico|unidades?|percentual|base|minimo|fila|ordem|casas?|lojas?|salas?|coberturas?)$/.test(palavra)) {
      throw new Esclarecer("Confira o local ou o filtro. Informe um projeto ou uma cidade do catálogo.");
    }
  }
  if (!ids.length && /\b(?:projeto|empreendimento) (?!com\b|e\b|tem\b|teve\b|mais\b|menos\b|que\b|por\b|da\b|soma\b|em\b|no\b|na\b|de\b|das\b|do\b|faz\b|possui\b|lidera\b|registrou\b|vendeu\b)[a-z]/.test(q)) {
    throw new Esclarecer("Não reconheci o empreendimento. Informe o nome completo ou o código do projeto.");
  }
  if (ids.length) return ids;
  if (/\b(todos os projetos|todos os empreendimentos|geral|sem filtro de projeto|toda a carteira)\b/.test(q)) return [];
  if (/\b(?:no|do|para o|da|na|em) (?:projeto|empreendimento|cidade|municipio|residencial|torre|edificio) \w/.test(q)) {
    throw new Esclarecer("Não identifiquei o local ou filtro. Informe o nome do empreendimento, a cidade ou o código do projeto.");
  }
}
