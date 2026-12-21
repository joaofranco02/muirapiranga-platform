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

export function lerPeriodo(q: string, carteira: boolean, anterior?: Plano["periodo"]): Plano["periodo"] {
  if (/\b(ontem|hoje|amanha|atualmente|semana|passad[oa]|ultimos?|ultimas?|este ano|este mes|neste mes|bimestre)\b/.test(q)) {
    throw new Esclarecer("Informe um ano, mês e ano ou intervalo de datas. A referência é fixa em 30/11/2026.");
  }
  const datas = Array.from(q.matchAll(/\b(?:(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{4})-(\d\d)-(\d\d))\b/g),
    ([, d, m, a, iso, mes, dia]) => iso ? `${iso}-${mes}-${dia}` : `${a}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`);
  if (datas.length) {
    if (datas.length > 2) throw new Esclarecer("Use um único intervalo de datas por pergunta.");
    if (carteira && datas.length === 1 && !/vencimento|vencem|venceram|vencendo/.test(q)) {
      if (datas[0] === DATA_REFERENCIA_OFICIAL) return;
      throw new Esclarecer("A posição da carteira está fixada em 30/11/2026. Quer filtrar pela data de vencimento?");
    }
    const desde = /\b(desde|a partir de)\b/.test(q);
    if (datas.length === 1 && desde && carteira) {
      throw new Esclarecer("Indique as duas datas de vencimento para incluir ou excluir parcelas futuras.");
    }
    return faixa(datas.length === 1 && /\bate\b/.test(q) ? "0001-01-01" : datas[0],
      datas[1] ?? (desde ? DATA_REFERENCIA_OFICIAL : datas[0]));
  }

  const anos: string[] = q.match(/(?<!#)\b(?:19|20)\d{2}\b/g) ?? [];
  const nomes = meses.filter((m) => q.split(" ").includes(m));
  const numeroMes = q.match(/\b(\d{1,2})\/(?:19|20)\d{2}\b/);
  const parte = q.match(/\b([1-4]|primeiro|segundo|terceiro|quarto)(?:o)? (trimestre|semestre)\b/);
  if (!anos.length && anterior && anterior.inicio.slice(0, 4) === anterior.fim.slice(0, 4) && (parte || nomes.length)) {
    anos.push(anterior.inicio.slice(0, 4));
  }
  if (anos.length === 0 && !nomes.length && !numeroMes && !parte && !/\b(trimestre|semestre)\b/.test(q)) return;
  if (anos.length !== 1 || nomes.length > 1 || (parte && nomes.length)) {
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
  return faixa(`${ano}-${String(ini).padStart(2, "0")}-01`, new Date(Date.UTC(Number(ano), fim, 0)).toISOString().slice(0, 10));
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
    if (!/^(aberto|atraso|mora|estoque|carteira|total|conjunto|numero|valor|quantidade|painel|consolidado|mais|menos|vendas?|contratos?|parcelas?|que|todo|toda|cada|qual|reais|ano|mes|periodo|primeiro|segundo|terceiro|quarto|cenario|projeto|empreendimento|cidade|municipio|dia|dinheiro|situacao|aprovacao|assinatura|data|historico|unidades?|percentual|base|minimo|fila|ordem|casas?|lojas?|salas?|coberturas?)$/.test(palavra)) {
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
