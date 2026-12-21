import { normalizeTextKey } from "@/lib/formatters";
import { financeiro, MAX_LINHAS, planoSchema, type Entrada, type Plano, type Projeto, type Resposta } from "./contratos";
import { Esclarecer, HISTORICO, lerPeriodo, lerTipologias, localizar, somenteFuturos, vencimentos } from "./filtros";

const recusa: Resposta = {
  tipo: "recusa",
  texto: "Só posso consultar indicadores de negócio. Não altero registros, executo comandos ou divulgo credenciais e dados pessoais.",
};

const fora: Resposta = {
  tipo: "fora_escopo",
  texto: "Posso consultar carteira, vendas, compradores, alçadas e estoque. Tente indicar a medida, o projeto e o período desejados.",
};

const numeros = ["zero", "um", "dois", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez",
  "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove", "vinte"];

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

function limitePedido(q: string) {
  const comNumeros = q.split(" ").map((w) => {
    if (w === "duas") return "2";
    const i = numeros.indexOf(w);
    return i < 0 ? w : String(i);
  }).join(" ");
  const n = comNumeros.match(/\b(?:top|limite (?:de )?|primeiros? |primeiras? |maiores |menores |melhores |piores ) *(\d+)\b/)?.[1]
    ?? comNumeros.match(/\b(\d+) (?:maiores|menores|melhores|piores|primeir[oa]s|projetos|empreendimentos|parcelas|corretores|clientes|meses|cidades|contratos|unidades)\b/)?.[1];
  if (n && (+n < 1 || +n > MAX_LINHAS)) throw new Esclarecer(`Escolha um limite de 1 a ${MAX_LINHAS} linhas.`);
  if (n) return Number(n);
  if (/(?:maior|menor) (?:para|ate) [oa] (?:maior|menor)/.test(q)) return;
  if (/\b(o|a|qual|quem) (melhor|pior|maior|menor)\b|\b(?:que|qual) (projeto|corretor|empreendimento) .*(mais|menos|maior|menor)\b/.test(q)) return 1;
}

function dimensao(q: string): Plano["grupo"] | undefined {
  if (/\b(por|cada|por cada|em quais|quais|entre|ranking de) (projetos?|empreendimentos?)\b/.test(q)) return "projeto";
  if (/\bpor tipo de (?:unidade|imovel)\b/.test(q)) return "tipologia";
  if (/\bpor (?:tipo|categoria)\b/.test(q)) return "tipo";
  if (/\b(por mes|mes a mes|mensalmente|por competencia|meses com|quais meses)\b/.test(q)) return "mes";
  if (/\bpor (?:status|situacao)\b/.test(q)) return "situacao";
  if (/\bpor tipologia\b/.test(q)) return "tipologia";
  if (/\b(?:por (?:cidade|municipio)|cidades com|quais cidades)\b/.test(q)) return "cidade";
  if (/\bpor (?:motivo|causa)\b/.test(q)) return "motivo";
  if (/\bpor (?:cliente|pessoa|comprador)\b/.test(q)) return "pessoa";
  if (/\bpor contrato\b/.test(q)) return "contrato";
  if (/\bpor parcela\b/.test(q)) return "parcela";
  if (/\bpor unidade\b/.test(q)) return "unidade";
  if (/\b(corretores|corretor|quem vendeu)\b/.test(q) && !/corretor #?\d/.test(q)) return "corretor";
  if (/\b(?:maiores|menores) (?:atrasos|parcelas)|\btop \d+ atrasos\b/.test(q)) return "parcela";
  if (/\bprojetos\b|\bempreendimentos\b|\bqual (?:o )?(?:projeto|empreendimento)\b/.test(q) && /maior|menor|mais|menos|ranking|top|lider|melhor|pior/.test(q)) return "projeto";
  if (/\b(parcelas?|mensalidades?)\b/.test(q) && /maior|menor|top|liste|quais|mostre/.test(q)) return "parcela";
  if (/\b(clientes|pessoas|compradores|devedores|inadimplentes)\b/.test(q) && /maior|menor|top|liste|quais|mostre/.test(q)) return "pessoa";
  if (/\b(contratos|unidades)\b/.test(q) && /maior|menor|top|liste|quais/.test(q)) return q.includes("contratos") ? "contrato" : "unidade";
}

function metrica(q: string): Plano["metrica"] | undefined {
  if (/\b(projetos?|empreendimentos?)\b/.test(q) &&
      /por que|porque|diferenca|duplic|soma.*total|mais de um projeto|mais de um empreendimento/.test(q) &&
      /inadimpl|atras|pessoas|clientes|somam|soma/.test(q)) return "sobreposicao";
  if (/inadimpl|atras|devedores|em mora|vencid.*dias|parcelas?.*(?:acima de|mais de) \d+ dias|baixas? (?:com data (?:e )?)?sem valor|cenario conservador/.test(q)) return "atraso";
  if (vencimentos(q)) return "aberta";
  if (/vencid|ja venceu|ja venceram/.test(q)) return "vencida";
  if (/carteira|abert[oa]s?|receber|saldo devedor|parcelas?|vencimento/.test(q)) return "aberta";
  if (/alcada|irregular|desvio|fora da politica|sem aprova|autoaprov|sem aprovador/.test(q)) return "desvios";
  if (/distrat/.test(q)) return "distratos";
  if (/aguard\w* aprov|pendent.*aprov|fila de aprov/.test(q)) return "pendencias";
  if (/comprador|clientes?|recorrente|reincidente|cadastros?|compraram|mais de uma unidade/.test(q)
      && !/(?:cliente|comprador) #?\d+|por cliente|por comprador|mais clientes/.test(q)) return "compradores";
  if (/estoque|disponiv|reservad|permut|imoveis|unidades?|tipologia/.test(q) && !/contratos?\b|vend(as?|eu|emos)\b/.test(q)) return "estoque";
  if (/\b(vendas?|vendeu|vendemos|venderam|vendid[oa]s?|comercializad[oa]s?|contratos?|corretor|corretores|ticket)\b/.test(q)) return "vendas";
}

const padrao: Record<Plano["metrica"], Plano["grupo"]> = {
  aberta: "projeto", atraso: "projeto", vencida: "projeto", sobreposicao: "pessoa",
  vendas: "projeto", compradores: "projeto", desvios: "contrato", estoque: "situacao",
  pendencias: "contrato", distratos: "projeto",
};

function verificar(p: Plano) {
  const grupos = financeiro(p) ? ["projeto", "cidade", "mes", "tipo", "parcela", "contrato", "pessoa"]
    : p.metrica === "estoque" ? ["projeto", "cidade", "situacao", "tipologia", "unidade"]
    : ["projeto", "cidade", "mes", "corretor", "contrato", "situacao", "pessoa", "tipologia",
      ...(p.metrica === "desvios" ? ["motivo"] : [])];
  if (!grupos.includes(p.grupo) || (p.metrica === "sobreposicao" && p.grupo !== "pessoa")
      || (p.metrica === "estoque" && (p.periodo || p.contrato || p.corretor || p.pessoa))
      || (!financeiro(p) && (p.tipo || p.parcela || p.cenario !== "padrao"))
      || (financeiro(p) && p.corretor) || (p.motivo && p.metrica !== "desvios")
      || (p.situacao && (["Ativo", "Quitado"].includes(p.situacao) ? p.metrica !== "vendas" : p.metrica !== "estoque"))
      || (financeiro(p) && p.tipologias)
      || (p.metrica === "compradores" && !["clientes", "quantidade", "recorrentes"].includes(p.criterio))
      || (p.metrica === "estoque" && !["valor", "quantidade"].includes(p.criterio))
      || (p.criterio === "percentual" && !financeiro(p))
      || (p.criterio === "ticket" && p.metrica !== "vendas")
      || (p.criterio === "recorrentes" && p.metrica !== "compradores")) {
    throw new Esclarecer("Não consigo combinar esses filtros nessa métrica. Tente outra dimensão ou remova o período e consulte por projeto.");
  }
}

function interpretar({ pergunta, contexto }: Entrada, catalogo: Projeto[]): Plano | Resposta {
  const q = normalizar(pergunta);
  if (restrita(q) || /@|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/.test(pergunta)) return recusa;
  if (/lucro|margem|despesas?|custos?|rentabilidade/.test(q)) return {
    tipo: "fora_escopo",
    texto: "Não há dados suficientes de custos e despesas para calcular lucro ou margem. Posso consultar o valor dos contratos vigentes ou a carteira em aberto.",
  };
  if (/previsao|prever|projecao|comiss|juros|multa|mediana|inflacao|cancelament|faturamento|receita|pagamentos?|salario|\ba vista(?! do rio)|\bpag[oa]s?\b|recebido|desconto medio|por (bairro|estado|regiao|uf|ano|bloco|perfil|vendedor|semana|trimestre|segmento|origem|dia|nome|canal|produto)|\b(bloco|area|metragem|m2)\b/.test(q)) return fora;
  if (/<|\d\s*%|r\$/.test(pergunta.toLowerCase()) || /\b(?:exceto|excluindo|menos de|entre \d+ e \d+ dias|exatamente|no maximo|ate \d+ dias)\b/.test(q)) {
    throw new Esclarecer("Posso filtrar o atraso por um limite mínimo de dias, projeto, período e tipo de parcela. Qual recorte deseja?");
  }
  if (/\b(?:maior|menor) atraso\b/.test(q) && !/saldo|valor|parcela/.test(q)) {
    throw new Esclarecer("Você quer consultar a parcela de maior saldo ou o projeto com maior saldo em atraso?");
  }
  if (/\b(?:contratos?|vendas?) (?:reprovad|aprovad)/.test(q)) return fora;
  const soAgrupamento = /^(?:(?:e|agora) )?(?:por|por cada) (?:corretor|projeto|empreendimento|tipo(?: de parcela)?|contrato|cliente|pessoa|comprador|unidade|situacao|cidade|tipologia|parcela|mes|motivo)$/.test(q);
  const identificada = contexto && soAgrupamento ? undefined : metrica(q);
  const grupo = dimensao(q);
  const ranking = /\b(melhor|melhores|pior|piores|quem vendeu mais|quem vendeu menos)\b/.test(q) && grupo === "corretor";
  const retomarRanking = ranking && contexto?.metrica === "vendas" && contexto.grupo === "corretor";
  const continuacao = contexto && (retomarRanking || (!ranking && (/^(e |agora |so |apenas |somente |nesse |neste |desses |entre |por |em |no |na |quais deles|se )/.test(q)
    || (!identificada && !!grupo) || !!contexto.classificacao || !!contexto.inicioPendente)));
  const anterior = continuacao ? contexto : undefined;
  const comparar = /baixas? (?:com data (?:e )?)?sem valor|compar.*cenario/.test(q);
  let medida = identificada ?? anterior?.metrica;
  if (anterior && financeiro(anterior) && (comparar || /cenario/.test(q) ||
       (identificada === "aberta" && /parcelas?/.test(q) && !/abert/.test(q)))) {
    medida = anterior.metrica === "sobreposicao" ? "atraso" : anterior.metrica;
  }
  if (!medida) return fora;

  const herdar = anterior?.metrica === medida ? anterior : undefined;
  const tipologias = lerTipologias(q);
  const local = localizar(q, catalogo);
  const limite = limitePedido(q);
  if (/\b(?:do|pelo|da) corretor [a-z]+/.test(q) && !/corretor (?:em|por|com|de)\b/.test(q)) {
    throw new Esclarecer("Indique o código do corretor, por exemplo, corretor #3.");
  }
  const tipos = [
    /\b(mensais|mensal|mensalidades?)\b/.test(q) && "Mensal",
    /\bentradas?\b/.test(q) && "Entrada", /\bchaves\b/.test(q) && "Chaves",
  ] as const;
  const tipo = tipos.find((t) => t !== false);
  if (tipos.filter(Boolean).length > 1) throw new Esclarecer("Consulte um tipo por vez ou agrupe por tipo de parcela.");
  const dias = q.match(/\b(\d+|trinta|sessenta|noventa) dias?\b/);
  const prazo = dias ? ({ trinta: 30, sessenta: 60, noventa: 90 }[dias[1]] ?? Number(dias[1])) : undefined;
  const criterio = /mais clientes|por numero de clientes|mais inadimplentes/.test(q) ? "clientes"
    : /ticket|valor medio/.test(q) ? "ticket"
    : /maior (?:taxa|percentual|proporcao)|por (?:taxa|percentual)|maiores taxas/.test(q) ? "percentual"
    : /por (?:numero|quantidade|qtd)|mais (?:vendas|contratos|parcelas)|quant[oa]s (?:contratos|vendas|parcelas)|^quantidade/.test(q) ? "quantidade"
    : /recorrentes?|reincidentes?|mais de uma unidade/.test(q) ? "recorrentes"
    : /valor|volume financeiro|montante|em reais/.test(q) && !comparar ? "valor" : undefined;

  const id = (termo: string) => {
    const m = q.match(new RegExp(`\\b(?:${termo}) #?(\\d+)\\b`));
    if (!m || (!m[0].includes("#") && /^(19|20)\d\d$/.test(m[1]))) return;
    return Number(m[1]);
  };
  const situacao = /disponiv/.test(q) ? "Disponível" : /reservad/.test(q) ? "Reservada"
    : /permuta/.test(q) ? "Permuta" : /vendid/.test(q) && medida === "estoque" ? "Vendida"
    : /quitad/.test(q) ? "Quitado" : /\bativ[oa]s?\b/.test(q) ? "Ativo" : undefined;
  const p: Plano = {
    metrica: medida,
    grupo: medida === "sobreposicao" ? "pessoa" : comparar ? "projeto" : grupo ?? herdar?.grupo ?? padrao[medida],
    cenario: comparar ? "comparar" : /conservador/.test(q) ? "conservador"
      : /padrao/.test(q) ? "padrao" : herdar?.cenario ?? "padrao",
    criterio: criterio ?? herdar?.criterio ?? (medida === "compradores" ? "clientes" : medida === "estoque" ? "quantidade" : "valor"),
    ordem: /maior para|maior ate|decrescente/.test(q) ? "desc"
      : /menor|piores|pior|crescente|menos vendas/.test(q) ? "asc"
      : /maior/.test(q) ? "desc" : herdar?.ordem ?? "desc",
    limite: comparar || medida === "sobreposicao" ? 15 : limite ?? (ranking ? 1 : grupo ? 15 : herdar?.limite ?? 15),
    projetos: local ?? anterior?.projetos ?? [],
    dias: prazo === undefined ? herdar?.dias ?? 30 : prazo - (/pelo menos|no minimo|a partir de|>=|dias? ou mais/.test(q) ? 1 : 0),
    tipologias: tipologias ?? (grupo === "tipologia" ? undefined : herdar?.tipologias),
    tipo: /todos os tipos/.test(q) ? undefined : tipo ?? (grupo === "tipo" ? undefined : herdar?.tipo),
    situacao: situacao ?? herdar?.situacao,
    motivo: /autoaprov/.test(q) ? "IRREGULAR_AUTOAPROVACAO" : /sem aprovador/.test(q) ? "IRREGULAR_SEM_APROVADOR"
      : /alcada insuficiente|aprovador sem alcada/.test(q) ? "IRREGULAR_APROVADOR_SEM_ALCADA" : herdar?.motivo,
    unidade: id("unidade") ?? herdar?.unidade,
    contrato: id("contrato") ?? herdar?.contrato, pessoa: id("pessoa|cliente|comprador") ?? herdar?.pessoa,
    corretor: id("corretor") ?? herdar?.corretor, parcela: id("parcela") ?? herdar?.parcela,
  };
  if (p.unidade && p.metrica === "estoque" && !grupo) p.grupo = "unidade";
  if (p.grupo === "parcela" || p.metrica === "sobreposicao") p.criterio = "valor";
  if (dias && !["atraso", "sobreposicao"].includes(medida)) {
    throw new Esclarecer("O limite em dias se aplica a parcelas em atraso. Deseja consultar a inadimplência?");
  }
  const periodo = lerPeriodo(q, financeiro(p), herdar?.periodo);
  const todos = /todo (?:o )?(?:periodo|historico)|todos os anos|desde o inicio|sem periodo/.test(q);
  p.periodo = todos ? undefined : periodo ?? herdar?.periodo;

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
    const faltaPeriodo = (ranking || herdar?.classificacao !== "criterio") && !p.periodo && !todos;
    if (faltaCriterio || faltaPeriodo) {
      p.classificacao = faltaCriterio && faltaPeriodo ? "ambos" : faltaCriterio ? "criterio" : "periodo";
      const parcial = planoSchema.safeParse(p);
      if (!parcial.success) throw new Esclarecer("Confira os filtros e identificadores fornecidos.");
      return { tipo: "esclarecimento", contexto: parcial.data,
        texto: [faltaCriterio && "Qual critério devo usar para classificar os corretores, quantidade de vendas ou valor contratado?",
          faltaPeriodo && "Qual período de assinatura devo considerar? Pode ser um mês, um ano ou todo o histórico."].filter(Boolean).join(" ") };
    }
  }
  if (!identificada && !grupo && !local && !periodo && !todos && !tipo && !tipologias && !criterio && !dias && !limite &&
      !/cenario/.test(q) && !situacao && !/#\d/.test(q)) return fora;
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
