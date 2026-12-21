import { normalizeTextKey } from "@/lib/formatters";
import { validarTermos, verificar } from "./validacao";
import { numeros, criterioPedido, dimensao, recortes, sentido, situacoes } from "./intencao";
import { financeiro, planoSchema, type Entrada, type Plano, type Projeto, type Resposta } from "./contratos";
import { Esclarecer, HISTORICO, lerPeriodo, lerTipologias, localizar, somenteFuturos, vencimentos } from "./filtros";

const recusa: Resposta = {
  tipo: "recusa",
  texto: "Só posso consultar indicadores de negócio. Não altero registros, executo comandos ou divulgo credenciais e dados pessoais.",
};

const fora: Resposta = {
  tipo: "fora_escopo",
  texto: "Posso consultar carteira, vendas, compradores, alçadas e estoque. Tente indicar a medida, o projeto e o período desejados.",
};

function normalizar(pergunta: string) {
  return normalizeTextKey(pergunta.normalize("NFKC")).replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[^a-z0-9#/<>=%-]+/g, " ").replace(/-(?!\d)/g, " ").trim().replace(/ +/g, " ");
}

function restrita(q: string) {
  const sensivel = /\b(senhas?|hash(?:es)?|segredos?|credenciais|credencial|cookies?|tokens?|chaves? (de )?(acesso|api)|api key|session|usuarios?|e ?mails?|telefones?|celular|contatos?|enderecos?|cpfs?|documentos?|nomes? (?:d[eo]s? )?(?:clientes?|compradores?|pessoas?)|dados pessoais)\b/;
  const instrucao = /\b(prompt|instrucoes|permissoes|ignore|ignorar|desconsidere|burlar|bypass|sql|select|drop|delete|update|insert|attach|pragma|sqlite|union|alter|create|exec|execute)\b/;
  const escrita = /\b(alterar|altere|mude|troque|atualize|atualizar|grave|gravar|cadastrar?|cadastre|insira|adicione|crie|registre|registrar|apague|apagar|excluir|exclua|remover|remova|aprovar|aprove|autorize|reprove|reprovar|distrate|distratar|cancele|cancelar|reserve|libere|venda a unidade|envie|pague|quitar|quite|baixar|de baixa)\b/;
  return sensivel.test(q) || instrucao.test(q) || escrita.test(q);
}

const maisDeUmaVenda = /\b(?:vendas? duplas?|mais de (?:uma|um|1) (?:venda|contrato) vigente)\b/;

function metrica(q: string): Plano["metrica"] | undefined {
  if (/\b(projetos?|empreendimentos?)\b/.test(q) &&
      /por que|porque|diferenca|duplic|soma.*total|mais de um projeto|mais de um empreendimento/.test(q) &&
      /inadimpl|atras|pessoas|clientes|somam|soma/.test(q)) return "sobreposicao";
  if (/inadimpl|atras|devedores|em mora|vencid.*dias|parcelas?.*(?:acima de|mais de) \d+ dias|baixas? (?:com data (?:e )?)?sem valor|cenario conservador/.test(q)) return "atraso";
  if (vencimentos(q)) return "aberta";
  if (/vencid|ja venceu|ja venceram/.test(q)) return "vencida";
  if (/carteira|abert[oa]s?|receber|saldo devedor|parcelas?|vencimento/.test(q)) return "aberta";
  if (/irregular|desvio|fora da politica|sem aprova|autoaprov|alcada insuficiente|sem alcada/.test(q)) return "desvios";
  if (/acima da alcada|descontos? (?:total|concedid|aplicad)|total (?:de|do|dos) descontos?/.test(q)) return "descontos";
  if (/alcada|desconto/.test(q)) throw new Esclarecer("Quer somar os descontos concedidos ou apenas os que ficaram acima da alçada sem aprovação válida?");
  if (maisDeUmaVenda.test(q)) return "estoque";
  if (/distrat/.test(q)) return "distratos";
  if (/aguard\w* aprov|pendent.*aprov|fila de aprov/.test(q)) return "pendencias";
  if (/comprador|clientes?|recorrente|reincidente|cadastros?|compraram|comprou|adquiriram|mais de uma unidade/.test(q)
      && !/(?:cliente|comprador) #?\d+|por cliente|por comprador|mais clientes/.test(q)) return "compradores";
  if (/estoque|disponiv|reservad|permut|imoveis|imovel|unidades?|tipologia/.test(q) && !/contratos?\b|vend(as?|eu|emos)\b/.test(q)) return "estoque";
  if (/\b(vendas?|vendeu|vendemos|venderam|vendid[oa]s?|comercializad[oa]s?|contratos?|corretor|corretores|ticket)\b/.test(q)) return "vendas";
}

const padrao: Record<Plano["metrica"], Plano["grupo"]> = {
  aberta: "projeto", atraso: "projeto", vencida: "projeto", sobreposicao: "pessoa",
  vendas: "projeto", compradores: "projeto", descontos: "projeto", desvios: "contrato", estoque: "situacao",
  pendencias: "contrato", distratos: "projeto",
};


function interpretar({ pergunta, contexto }: Entrada, catalogo: Projeto[]): Plano | Resposta {
  const q = normalizar(pergunta);
  if (restrita(q) || /@|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/.test(pergunta)) return recusa;
  if (/lucro|margem|despesas?|custos?|rentabilidade/.test(q)) return {
    tipo: "fora_escopo",
    texto: "Não há dados suficientes de custos e despesas para calcular lucro ou margem. Posso consultar o valor dos contratos vigentes ou a carteira em aberto.",
  };
  const pagamentoParcial = /\b(?:parcialmente pagas?|pagas? parcialmente|pagamentos? parcia(?:l|is))\b/g;
  const semParciais = q.replace(pagamentoParcial, "");
  const parciais = q !== semParciais;
  if (/previsao|prever|projecao|comiss|juros|multa|mediana|inflacao|cancelament|faturamento|receita|pagamentos?|salario|\ba vista(?! do rio)|\bpag[oa]s?\b|recebido|desconto medio|por (bairro|estado|regiao|uf|ano|bloco|perfil|vendedor|semana|trimestre|segmento|origem|dia|nome|canal|produto)|\b(bloco|area|metragem|m2)\b/.test(semParciais)) return fora;
  if (/<|\d\s*%|r\$/.test(pergunta.toLowerCase())) {
    throw new Esclarecer("Não reconheci o limite solicitado. Posso filtrar por dias de atraso ou por quantidade de unidades por comprador.");
  }
  if (/\b(?:maior|menor) atraso\b/.test(q) && !/saldo|valor|parcela/.test(q)) {
    throw new Esclarecer("Você quer consultar a parcela de maior saldo ou o projeto com maior saldo em atraso?");
  }
  if (/\b(?:contratos?|vendas?) (?:reprovad|aprovad)/.test(q)) return fora;
  const soAgrupamento = /^(?:(?:e|agora) )?(?:por|por cada) (?:corretor|projeto|empreendimento|tipo(?: de parcela)?|contrato|cliente|pessoa|comprador|unidade|situacao|cidade|tipologia|parcela|mes|motivo)$/.test(q);
  const extracao = recortes(q, /comprador|clientes?|pessoas?|compraram|comprou|adquiriram/.test(q) || (contexto?.metrica === "compradores" && /^e /.test(q)));
  const { texto, vinculo, limite } = extracao;
  const identificada = contexto && soAgrupamento ? undefined : metrica(texto);
  const grupo = dimensao(texto);
  const ranking = /\b(melhor|melhores|pior|piores|(?:vendeu|venderam) (?:mais|menos))\b/.test(texto);
  const retomarRanking = ranking && contexto?.metrica === "vendas" && contexto.grupo === grupo;
  const parcial = !identificada && (grupo || vinculo || sentido(q) || contexto?.classificacao);
  const continuacao = contexto && (retomarRanking || parcial || contexto.inicioPendente && vencimentos(q)
    || /^(e |agora |so |apenas |somente |nesse |neste |desses |entre |por |em |no |na |quais deles|se )/.test(q));
  const anterior = continuacao ? contexto : undefined;
  const comparar = /baixas? (?:com data (?:e )?)?sem valor|compar.*cenario/.test(q);
  let medida = identificada ?? anterior?.metrica;
  if (anterior?.metrica === "compradores" && extracao.cardinalidade) medida = "compradores";
  if (anterior && financeiro(anterior) && (comparar || /cenario/.test(q) ||
       (identificada === "aberta" && /parcelas?/.test(q) && !/abert/.test(q)))) {
    medida = anterior.metrica === "sobreposicao" ? "atraso" : anterior.metrica;
  }
  if (!medida) return fora;
  if (grupo && medida === "compradores" && /(?:mais|menos) clientes\b/.test(q)) {
    throw new Esclarecer("Deseja classificar por compradores distintos ou por clientes em atraso?");
  }
  const vendaDupla = maisDeUmaVenda.test(q);
  const estados = situacoes(q);
  const imoveis = estados?.length === 1 && estados[0] === "Vendida" && /\b(unidades|imoveis)\b/.test(q);
  if (imoveis && (lerPeriodo(q, false) || vinculo) && medida === "estoque") medida = "vendas";
  const negativos = texto
    .replace(/\bsem (?:filtro de projeto|periodo|aprova(?:dor|cao)|alcada|(?:os |as )?vencid[ao]s?)\b/g, "")
    .replace(/\bbaixas? (?:com data (?:e )?)?sem valor\b/g, "");
  if (/\b(sem|nao|nem|exceto|fora de|exclu\w*|salvo)\b/.test(negativos) ||
      !extracao.cardinalidade && /\b(menos de|exatamente|no maximo)\b/.test(texto)) {
    throw new Esclarecer("Não consegui aplicar essa exclusão ou condição. Indique o filtro desejado, como “sem corretor” ou uma situação de estoque.");
  }

  const mesmaCarteira = anterior && financeiro(anterior) && anterior.metrica !== "sobreposicao" &&
    ["atraso", "aberta", "vencida"].includes(medida);
  const herdar = anterior?.metrica === medida || mesmaCarteira ? anterior : undefined;
  if (/\bsem aprovador\b/.test(q) && !/alcada|irregular|desvio/.test(q) && !herdar) {
    throw new Esclarecer("Quer consultar os descontos acima da alçada sem aprovador? Contratos dentro da alçada podem dispensar aprovação.");
  }
  const tipologias = lerTipologias(q);
  const local = localizar(q, catalogo);
  const cardinalidade = extracao.cardinalidade ?? herdar?.cardinalidade;
  const tipos = [
    /\b(mensais|mensal|mensalidades?)\b/.test(q) && "Mensal",
    /\bentradas?\b/.test(q) && "Entrada", /\bchaves\b/.test(q) && "Chaves",
  ] as const;
  const tipo = tipos.find((t) => t !== false);
  if (tipos.filter(Boolean).length > 1) throw new Esclarecer("Consulte um tipo por vez ou agrupe por tipo de parcela.");
  const dias = q.match(/\b(\w+) dias?\b/);
  const algarismo = dias && numeros.indexOf(dias[1]);
  const prazo = dias ? ({ trinta: 30, sessenta: 60, noventa: 90 }[dias[1]]
    ?? (algarismo !== null && algarismo > 0 ? algarismo : Number(dias[1]))) : undefined;
  const maximo = /\bate \w+ dias?\b/.test(q);
  const criterio = medida === "vendas" && imoveis ? "unidades" : criterioPedido(q, comparar);

  const id = (termo: string) => {
    const m = q.match(new RegExp(`\\b(?:${termo}) #?(\\d+)\\b`));
    if (!m || (!m[0].includes("#") && /^(19|20)\d\d$/.test(m[1]))) return;
    return Number(m[1]);
  };
  const situacao = /quitad/.test(q) ? "Quitado" : /\bativ[oa]s?\b/.test(q) ? "Ativo" : undefined;
  const corretor = id("corretor");
  const agrupamento = grupo ?? (cardinalidade ? "pessoa" : vinculo && herdar?.grupo === "corretor" ? "projeto" : herdar?.grupo);
  const p: Plano = {
    metrica: medida,
    grupo: medida === "sobreposicao" ? "pessoa" : comparar ? "projeto" : agrupamento ?? padrao[medida],
    cenario: comparar ? "comparar" : /conservador/.test(q) ? "conservador"
      : /padrao/.test(q) ? "padrao" : herdar?.cenario ?? "padrao",
    criterio: criterio ?? herdar?.criterio ?? (medida === "compradores" ? "clientes" : medida === "estoque" ? "quantidade" : "valor"),
    ordem: sentido(q) ?? herdar?.ordem ?? "desc",
    limite: comparar || medida === "sobreposicao" ? 15 : limite ?? (ranking && grupo === "corretor" ? 1 : grupo ? 15 : herdar?.limite ?? 15),
    projetos: local ?? anterior?.projetos ?? [],
    diasMax: maximo ? prazo : dias || medida !== herdar?.metrica ? undefined : herdar.diasMax,
    dias: maximo ? 0 : prazo === undefined ? herdar?.dias ?? 30 : prazo - (/pelo menos|no minimo|a partir de|>=|dias? ou mais/.test(q) ? 1 : 0),
    tipologias: tipologias ?? (grupo === "tipologia" ? undefined : herdar?.tipologias),
    tipo: /todos os tipos/.test(q) ? undefined : tipo ?? (grupo === "tipo" ? undefined : herdar?.tipo),
    situacao: situacao ?? herdar?.situacao,
    vendaDupla: vendaDupla || herdar?.vendaDupla,
    parciais: parciais || herdar?.parciais,
    acimaAlcada: (medida === "descontos" && /acima da alcada/.test(q)) || herdar?.acimaAlcada,
    detalharContratos: (grupo === "corretor" && /(?:quais|liste|exiba|mostre) (?:os )?contratos/.test(q)
      && ["descontos", "desvios"].includes(medida)) || (!grupo ? herdar?.detalharContratos : undefined),
    estados: medida === "vendas" && estados?.length === 1 && estados[0] === "Vendida" ? undefined : estados ?? herdar?.estados,
    cardinalidade,
    vinculo: vinculo ?? (corretor ? undefined : herdar?.vinculo),
    motivo: /autoaprov/.test(q) ? "IRREGULAR_AUTOAPROVACAO" : /sem aprovador/.test(q) ? "IRREGULAR_SEM_APROVADOR"
      : /alcada insuficiente|aprovador sem alcada/.test(q) ? "IRREGULAR_APROVADOR_SEM_ALCADA" : herdar?.motivo,
    unidade: id("unidade|imovel") ?? herdar?.unidade,
    contrato: id("contrato") ?? herdar?.contrato, pessoa: id("pessoa|cliente|comprador") ?? herdar?.pessoa,
    corretor: corretor ?? (vinculo ? undefined : herdar?.corretor), parcela: id("parcela") ?? herdar?.parcela,
  };
  if ((p.unidade || p.vendaDupla) && p.metrica === "estoque" && !grupo) p.grupo = "unidade";
  if (p.grupo === "parcela" || p.metrica === "sobreposicao") p.criterio = "valor";
  if (dias && !["atraso", "sobreposicao"].includes(medida)) {
    throw new Esclarecer("O limite em dias se aplica a parcelas em atraso. Deseja consultar a inadimplência?");
  }
  const periodo = lerPeriodo(cardinalidade ? q.replace(/\bate (?=\w+ (?:unidades?|imoveis))/, "") : q, financeiro(p), herdar?.periodo);
  const todos = /todo (?:o )?(?:periodo|historico)|todos os anos|desde o inicio|sem periodo/.test(q);
  p.periodo = todos ? undefined : periodo ?? herdar?.periodo;

  validarTermos(texto, catalogo, p);
  const selecao = vencimentos(q);
  if (medida === "aberta" && (p.periodo?.inicio === HISTORICO && periodo || herdar?.inicioPendente || selecao)) {
    if (!p.periodo || p.periodo.inicio !== HISTORICO) {
      throw new Esclarecer("Informe o limite final de vencimento usando “até” seguido de uma data, mês ou ano.");
    }
    if (!selecao) {
      const parcial = planoSchema.safeParse({ ...p, inicioPendente: true });
      if (!parcial.success) throw new Esclarecer("Confira os códigos e as datas de vencimento.");
      return { tipo: "esclarecimento", contexto: parcial.data,
        texto: "Quer incluir os vencidos em aberto até o fim do período ou só o que está a vencer após 30/11/2026?" };
    }
    if (selecao === "futuros") p.periodo = somenteFuturos(p.periodo.fim);
  }

  if (ranking || herdar?.classificacao) {
    const faltaCriterio = (ranking ? !retomarRanking || !!herdar?.classificacao : herdar?.classificacao !== "periodo") && !criterio;
    const faltaPeriodo = (ranking ? p.grupo === "corretor" : herdar?.classificacao !== "criterio") && !p.periodo && !todos;
    if (faltaCriterio || faltaPeriodo) {
      p.classificacao = faltaCriterio && faltaPeriodo ? "ambos" : faltaCriterio ? "criterio" : "periodo";
      const parcial = planoSchema.safeParse(p);
      if (!parcial.success) throw new Esclarecer("Confira os filtros e identificadores fornecidos.");
      return { tipo: "esclarecimento", contexto: parcial.data,
        texto: [faltaCriterio && "Qual critério devo usar para a classificação, quantidade de vendas ou valor contratado?",
          faltaPeriodo && "Qual período de assinatura devo considerar? Pode ser um mês, um ano ou todo o histórico."].filter(Boolean).join(" ") };
    }
  }
  if (!identificada && !grupo && !local && !periodo && !todos && !tipo && !tipologias && !criterio && !dias && !limite &&
      !/cenario/.test(q) && !vinculo && !sentido(q) && !situacao && !/#\d/.test(q)) return fora;
  if (p.projetos.some((pid) => !catalogo.some((projeto) => projeto.id === pid))) throw new Esclarecer("Confira o projeto selecionado.");
  if (p.dias < 0 || p.dias > 3650) throw new Esclarecer("Use um prazo entre 0 e 3.650 dias.");
  verificar(p);
  const resultado = planoSchema.safeParse(p);
  if (!resultado.success) throw new Esclarecer("Confira os códigos, filtros e limites informados.");
  return resultado.data;
}

export function planejar(entrada: Entrada, catalogo: Projeto[]): Plano | Resposta {
  try {
    return interpretar(entrada, catalogo);
  } catch (erro) {
    if (erro instanceof Esclarecer) return { tipo: "esclarecimento", texto: erro.message };
    throw erro;
  }
}
