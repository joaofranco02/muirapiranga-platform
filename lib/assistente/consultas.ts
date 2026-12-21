import { DATA_REFERENCIA_OFICIAL } from "@/lib/formatters";
import { financeiro, type Plano } from "./contratos";

type Parametro = number | string;
type Consulta = {
  base: string;
  resumo: string;
  grupos: string;
  ordem: string;
};

// Expressões escolhidas pelo servidor. Todo dado de filtro vai para os parâmetros.
function rotulo(p: Plano) {
  const campos = {
    projeto: "nome_projeto",
    cidade: "(SELECT cidade FROM vw_projeto_canonico WHERE id_projeto = b.id_projeto)",
    mes: "COALESCE(substr(data_base, 1, 7), 'Sem data')",
    corretor: "COALESCE('#' || id_corretor, 'Sem corretor')",
    pessoa: "'#' || id_pessoa_canonico",
    unidade: "identificador_completo || ' · ' || nome_projeto",
    contrato: "'#' || id_contrato || ' · ' || nome_projeto",
    parcela: "'#' || id_parcela || ' · Contrato #' || id_contrato || ' · ' || nome_projeto",
    situacao: "situacao_efetiva",
    tipologia: "tipologia",
    tipo: "tipo",
    motivo: "conformidade_alcada",
  };
  return campos[p.grupo];
}

function condicoes(p: Plano, data: string, parametros: Parametro[]) {
  const partes: string[] = [];
  function igual(coluna: string, valor?: Parametro) {
    if (valor !== undefined) {
      partes.push(`${coluna} = ?`);
      parametros.push(valor);
    }
  }
  if (p.projetos.length) {
    partes.push(`id_projeto IN (${p.projetos.map(() => "?").join(", ")})`);
    parametros.push(...p.projetos);
  }
  if (p.tipologias) {
    partes.push(`tipologia IN (${p.tipologias.map(() => "?").join(", ")})`);
    parametros.push(...p.tipologias);
  }
  if (p.periodo) {
    partes.push(`${data} BETWEEN ? AND ?`);
    parametros.push(p.periodo.inicio, p.periodo.fim);
  }
  if (p.estados) {
    partes.push(`situacao_efetiva IN (${p.estados.map(() => "?").join(", ")})`);
    parametros.push(...p.estados);
  }
  if (p.vinculo) partes.push(p.vinculo === "sem" ? "id_corretor IS NULL" : "id_corretor IS NOT NULL");
  if (p.vendaDupla) partes.push("flag_venda_dupla = 1");
  if (p.parciais) partes.push("flag_pagamento_parcial = 1");
  igual("tipo", p.tipo);
  igual("id_pessoa_canonico", p.pessoa);
  igual("id_corretor", p.corretor);
  igual("id_unidade", p.unidade);
  igual("id_contrato", p.contrato);
  igual("id_parcela", p.parcela);
  igual("situacao_efetiva", p.situacao);
  igual("conformidade_alcada", p.motivo);
  return partes.length ? " AND " + partes.join(" AND ") : "";
}

function carteira(p: Plano, parametros: Parametro[]): Consulta {
  const saldo = p.cenario === "padrao" ? "saldo_aberto" : "saldo_aberto_conservador";
  let condicao = "1";
  if (p.metrica === "vencida") {
    condicao = "dt_vencimento <= ?";
    parametros.push(DATA_REFERENCIA_OFICIAL);
  } else if (p.metrica !== "aberta") {
    condicao = "dias_atraso_ref > ?";
    parametros.push(p.dias);
    if (p.diasMax) {
      condicao += " AND dias_atraso_ref <= ?";
      parametros.push(p.diasMax);
    }
  }
  // Uma única fotografia, inclusive para os dois cenários de baixa.
  const base = `saldos AS MATERIALIZED (
    SELECT id_projeto, nome_projeto, id_parcela, id_contrato, id_pessoa_canonico,
           tipo, dt_vencimento AS data_base, ${condicao} AS elegivel,
           CAST(ROUND(saldo_aberto * 100) AS INTEGER) AS padrao,
           CAST(ROUND(${saldo} * 100) AS INTEGER) AS saldo
    FROM vw_parcela_canonica
    WHERE venda_vigente = 1 AND ${saldo} > 0${condicoes(p, "dt_vencimento", parametros)}
  ), base AS MATERIALIZED (
    SELECT id_projeto, nome_projeto, id_parcela, id_contrato, id_pessoa_canonico, tipo, data_base, padrao, saldo
    FROM saldos WHERE elegivel = 1
  )`;
  const resumo = `SELECT COUNT(*) AS total, COALESCE(SUM(saldo), 0) AS valor_total,
      COUNT(DISTINCT id_pessoa_canonico) AS pessoas,
      COALESCE(SUM(padrao), 0) AS valor_padrao,
      COUNT(DISTINCT id_pessoa_canonico) FILTER (WHERE padrao > 0) AS pessoas_padrao,
      COUNT(*) FILTER (WHERE padrao > 0) AS parcelas_padrao,
      (SELECT TOTAL(saldo) FROM saldos) AS aberta`;

  if (p.metrica === "sobreposicao") {
    return {
      base: base + `, repetidos AS (
        SELECT id_pessoa_canonico FROM base GROUP BY id_pessoa_canonico HAVING COUNT(DISTINCT id_projeto) > 1
      )`,
      resumo: resumo + `,
        (SELECT COUNT(*) FROM (SELECT DISTINCT id_projeto, id_pessoa_canonico FROM base)) AS soma_projetos,
        (SELECT COUNT(*) FROM repetidos) AS repetidos FROM base`,
      grupos: `SELECT '#' || id_pessoa_canonico AS rotulo, id_contrato AS contrato, nome_projeto AS projeto,
        SUM(saldo) AS valor, COUNT(*) AS quantidade FROM base
        WHERE id_pessoa_canonico IN (SELECT id_pessoa_canonico FROM repetidos)
        GROUP BY id_pessoa_canonico, id_contrato, nome_projeto`,
      ordem: "valor",
    };
  }
  const criterio = { quantidade: "quantidade", clientes: "clientes", percentual: "taxa" };
  const campo = rotulo(p);
  return {
    base,
    resumo: resumo + " FROM base",
    grupos: `SELECT ${campo} AS rotulo, SUM(saldo) FILTER (WHERE elegivel) AS valor,
      COUNT(*) FILTER (WHERE elegivel) AS quantidade,
      COUNT(DISTINCT id_pessoa_canonico) FILTER (WHERE elegivel) AS clientes,
      SUM(saldo) AS denominador,
      SUM(saldo) FILTER (WHERE elegivel) * 100.0 / SUM(saldo) AS taxa
      ${p.grupo === "parcela" ? ", MIN(data_base) AS vencimento, MIN(tipo) AS especie, MIN(id_parcela) AS id_desempate" : ""}
      FROM saldos b GROUP BY rotulo HAVING quantidade > 0`,
    ordem: p.criterio === "quantidade" || p.criterio === "clientes" || p.criterio === "percentual"
      ? criterio[p.criterio] : "valor",
  };
}

function compradores(base: string, p: Plano, parametros: Parametro[]): Consulta {
  if (p.cardinalidade) {
    const { comparacao, unidades } = p.cardinalidade;
    const operador = { igual: "=", minimo: ">=", maximo: "<=" }[comparacao];
    parametros.push(unidades);
    return {
      base: base + `, pessoas AS (
        SELECT id_pessoa_canonico, COUNT(DISTINCT id_unidade) AS unidades
        FROM base GROUP BY id_pessoa_canonico HAVING COUNT(DISTINCT id_unidade) ${operador} ?
      )`,
      resumo: "SELECT COUNT(*) AS total FROM pessoas",
      grupos: "SELECT '#' || id_pessoa_canonico AS rotulo, unidades FROM pessoas",
      ordem: "unidades",
    };
  }
  // Contagem por cadastro e por pessoa. Reagregar o consolidado evita somar clientes de projetos diferentes.
  return {
    base: base + `, pessoas AS (
      SELECT id_pessoa_canonico, COUNT(DISTINCT id_unidade) AS unidades FROM base GROUP BY id_pessoa_canonico
    ), cadastros AS (
      SELECT id_pessoa, COUNT(DISTINCT id_unidade) AS unidades FROM base GROUP BY id_pessoa
    ), locais AS (
      SELECT ${rotulo(p)} AS rotulo, id_pessoa_canonico, COUNT(DISTINCT id_unidade) AS unidades
      FROM base b GROUP BY rotulo, id_pessoa_canonico
    )`,
    resumo: `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE unidades > 1) AS recorrentes,
      (SELECT COUNT(*) FROM cadastros) AS brutos,
      (SELECT COUNT(*) FROM cadastros WHERE unidades > 1) AS recorrentes_brutos FROM pessoas`,
    grupos: `SELECT rotulo, COUNT(*) AS quantidade, COUNT(*) FILTER (WHERE unidades > 1) AS repetidos
      ${p.grupo === "pessoa" ? ", MAX(unidades) AS unidades" : ""}
      FROM locais GROUP BY rotulo
      ${p.grupo === "pessoa" && p.criterio === "recorrentes" ? "HAVING MAX(unidades) > 1" : ""}`,
    ordem: p.grupo === "pessoa" ? "unidades" : p.criterio === "recorrentes" ? "repetidos" : "quantidade",
  };
}

function contratos(p: Plano, parametros: Parametro[]): Consulta {
  const data = p.metrica === "distratos" ? "dt_distrato" : "dt_assinatura";
  let condicao = "venda_vigente = 1";
  if (p.metrica === "desvios") condicao = "eh_irregular_alcada = 1";
  if (p.metrica === "descontos") {
    condicao = "situacao_efetiva IN ('Ativo', 'Quitado', 'Distratado') AND desconto_rs > 0";
    if (p.acimaAlcada) condicao += " AND (eh_irregular_alcada = 1 OR conformidade_alcada = 'APROVACAO_VALIDA')";
  }
  if (p.metrica === "distratos") condicao = "situacao_efetiva = 'Distratado'";
  if (p.metrica === "pendencias") condicao = "situacao_efetiva = 'Aguardando Aprovação'";
  if (p.grupo === "corretor" && p.metrica === "vendas" && !p.vinculo) condicao += " AND id_corretor IS NOT NULL";

  const base = `base AS MATERIALIZED (
    SELECT id_contrato, id_projeto, nome_projeto, id_unidade, id_pessoa_canonico,
           id_corretor, tipologia, situacao_efetiva, ${data} AS data_base,
           ${p.metrica === "compradores" ? "id_pessoa," : ""}
           ${p.metrica === "desvios" ? `conformidade_alcada,
           desconto_excedente_registrador_rs AS excedente_reg,
           desconto_excedente_maior_alcada_valida_rs AS excedente_maior,` : ""}
           CAST(ROUND(${p.metrica === "desvios" || p.metrica === "descontos" ? "desconto_rs" : "valor_contrato"} * 100) AS INTEGER) AS centavos
    FROM vw_contrato_canonico WHERE ${condicao}${condicoes(p, data, parametros)}
  )`;
  if (p.metrica === "compradores") return compradores(base, p, parametros);
  return {
    base,
    resumo: `SELECT COUNT(*) AS total, COALESCE(SUM(centavos), 0) AS valor_total,
      COUNT(DISTINCT id_pessoa_canonico) AS pessoas, COUNT(DISTINCT id_unidade) AS unidades
      ${p.metrica === "desvios" ? `, ROUND(TOTAL(excedente_reg), 2) AS registrador,
        ROUND(TOTAL(excedente_maior), 2) AS maior, COUNT(DISTINCT id_projeto) AS projetos,
        COUNT(DISTINCT id_corretor) AS corretores` : ""} FROM base`,
    grupos: `SELECT ${rotulo(p)} AS rotulo, COUNT(*) AS quantidade, SUM(centavos) AS valor,
      AVG(centavos) AS media, COUNT(DISTINCT id_pessoa_canonico) AS clientes,
      COUNT(DISTINCT id_unidade) AS imoveis
      ${p.metrica === "desvios" ? ", ROUND(SUM(excedente_reg), 2) AS excesso" : ""}
      ${p.metrica === "desvios" && p.grupo === "contrato"
        ? ", MIN(conformidade_alcada) AS motivo, MIN(id_corretor) AS corretor" : ""}
      ${p.detalharContratos ? ", id_contrato AS contrato" : ""}
      FROM base b GROUP BY rotulo${p.detalharContratos ? ", id_contrato" : ""}`,
    ordem: p.criterio === "quantidade" ? "quantidade" : p.criterio === "clientes" ? "clientes"
      : p.criterio === "ticket" ? "media" : p.criterio === "unidades" ? "imoveis" : "valor",
  };
}

function estoque(p: Plano, parametros: Parametro[]): Consulta {
  return {
    base: `base AS MATERIALIZED (
      SELECT id_projeto, nome_projeto, identificador_completo, situacao_efetiva, tipologia, qtd_contratos_vigentes,
             CAST(ROUND(preco_tabela * 100) AS INTEGER) AS centavos
      FROM vw_unidade_canonica WHERE 1${condicoes(p, "", parametros)}
    )`,
    resumo: "SELECT COUNT(*) AS total, COALESCE(SUM(centavos), 0) AS valor_total FROM base",
    grupos: `SELECT ${rotulo(p)} AS rotulo, COUNT(*) AS quantidade, SUM(centavos) AS valor
             ${p.grupo === "unidade" ? ", MIN(situacao_efetiva) AS estado" : ""}
             ${p.vendaDupla && p.grupo === "unidade" ? ", MIN(qtd_contratos_vigentes) AS vigentes" : ""}
             FROM base b GROUP BY rotulo`,
    ordem: p.criterio === "valor" ? "valor" : "quantidade",
  };
}

export function montarConsulta(plano: Plano) {
  const parametros: Parametro[] = [];
  const consulta = financeiro(plano) ? carteira(plano, parametros)
    : plano.metrica === "estoque" ? estoque(plano, parametros) : contratos(plano, parametros);
  const { base, resumo, grupos, ordem } = consulta;
  const sql = `WITH ${base},
  resumo AS (${resumo}),
  grupos AS MATERIALIZED (${grupos})
SELECT resumo.*, (SELECT COUNT(*) FROM grupos) AS tamanho, grupos.*
FROM resumo LEFT JOIN grupos ON 1
ORDER BY ${plano.detalharContratos ? "rotulo ASC, " : ""}${ordem} ${plano.ordem === "asc" ? "ASC" : "DESC"}, ${plano.grupo === "parcela" ? "id_desempate" : plano.detalharContratos ? "contrato" : "rotulo"} ASC
LIMIT ?`;
  parametros.push(plano.limite);
  return { sql, parametros };
}
