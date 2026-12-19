import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { DATA_REFERENCIA_OFICIAL } from "@/lib/formatters";

const parcela = z.object({
  id: z.number(),
  contrato: z.number(),
  pessoa: z.number(),
  cliente: z.string(),
  tipo: z.string(),
  numero: z.number(),
  vencimento: z.string(),
  dias: z.number(),
  saldo: z.number(),
  saldoPadrao: z.number(),
  parcial: z.number(),
  semValor: z.number(),
});

const projeto = z.object({
  id: z.number(),
  nome: z.string(),
  aberta: z.number(),
  vencida: z.number(),
  abertaConservadora: z.number(),
  vencidaConservadora: z.number(),
  baixas: z.number(),
  parcelas: z.string().transform((json) => parcela.array().parse(JSON.parse(json))),
});

function consultarCarteira(db: DatabaseSync) {
  // Uma leitura da view para os dois cenários. O cliente recebe apenas as parcelas
  // necessárias para detalhar o atraso, sem CPF ou telefone.
  const rows = db.prepare(`
    WITH carteira AS MATERIALIZED (
      SELECT id_projeto, id_parcela, id_contrato, id_pessoa_canonico, nome_cliente,
             tipo, numero, dt_vencimento, dias_atraso_ref, saldo_aberto,
             saldo_aberto_conservador, flag_baixa_sem_valor, flag_pagamento_parcial,
             em_atraso_gt30, em_atraso_gt30_conservador
      FROM vw_parcela_canonica
      WHERE venda_vigente = 1 AND saldo_aberto_conservador > 0
    )
    SELECT p.id_projeto AS id, p.nome,
           ROUND(TOTAL(c.saldo_aberto), 2) AS aberta,
           ROUND(TOTAL(c.saldo_aberto) FILTER (WHERE c.dt_vencimento <= ?), 2) AS vencida,
           ROUND(TOTAL(c.saldo_aberto_conservador), 2) AS abertaConservadora,
           ROUND(TOTAL(c.saldo_aberto_conservador) FILTER (WHERE c.dt_vencimento <= ?), 2) AS vencidaConservadora,
           COUNT(*) FILTER (WHERE c.flag_baixa_sem_valor = 1) AS baixas,
           json_group_array(json_object(
             'id', c.id_parcela, 'contrato', c.id_contrato, 'pessoa', c.id_pessoa_canonico,
             'cliente', c.nome_cliente, 'tipo', c.tipo, 'numero', c.numero,
             'vencimento', c.dt_vencimento, 'dias', c.dias_atraso_ref,
             'saldo', c.saldo_aberto_conservador,
             'saldoPadrao', CASE WHEN c.em_atraso_gt30 = 1 THEN c.saldo_aberto ELSE 0 END,
             'parcial', c.flag_pagamento_parcial,
             'semValor', c.flag_baixa_sem_valor
           )) FILTER (WHERE c.em_atraso_gt30_conservador = 1) AS parcelas
    FROM vw_projeto_canonico p
    LEFT JOIN carteira c ON c.id_projeto = p.id_projeto
    GROUP BY p.id_projeto, p.nome
    ORDER BY p.nome
  `).all(DATA_REFERENCIA_OFICIAL, DATA_REFERENCIA_OFICIAL);
  return projeto.array().parse(rows);
}

const cliente = z.object({
  id: z.number(), nome: z.string(), cadastros: z.number(),
  registros: z.string(), pontes: z.number(), unidades: z.number(),
  compradoresBrutos: z.number(), recorrentesBrutos: z.number(),
});

function consultarClientes(db: DatabaseSync) {
  // A primeira agregação mantém a comparação por cadastro bruto. A segunda
  // conta unidades distintas novamente após a reconciliação de pessoas.
  const rows = db.prepare(`
    WITH compras AS MATERIALIZED (
      SELECT id_pessoa, id_pessoa_canonico, id_unidade
      FROM vw_contrato_canonico WHERE venda_vigente = 1
    ), bruto AS (
      SELECT id_pessoa, COUNT(DISTINCT id_unidade) AS quantidade
      FROM compras GROUP BY id_pessoa
    ), tratado AS (
      SELECT id_pessoa_canonico, COUNT(DISTINCT id_unidade) AS unidades
      FROM compras GROUP BY id_pessoa_canonico
    )
    SELECT p.id_pessoa_canonico AS id, MAX(p.nome_canonico) AS nome,
           COUNT(*) AS cadastros, GROUP_CONCAT('#' || p.id_pessoa, ', ' ORDER BY p.id_pessoa) AS registros,
           SUM(p.teve_ponte_cpf_nulo) AS pontes, COALESCE(t.unidades, 0) AS unidades,
           COUNT(b.id_pessoa) AS compradoresBrutos,
           COUNT(*) FILTER (WHERE b.quantidade > 1) AS recorrentesBrutos
    FROM vw_pessoa_canonica p
    LEFT JOIN bruto b ON b.id_pessoa = p.id_pessoa
    LEFT JOIN tratado t ON t.id_pessoa_canonico = p.id_pessoa_canonico
    GROUP BY p.id_pessoa_canonico
    ORDER BY unidades DESC, nome, id
  `).all();
  const pessoas = cliente.array().parse(rows);
  const compradores = pessoas.filter((p) => p.unidades > 0);
  const recorrentes = compradores.filter((p) => p.unidades > 1);
  const distribuicao = new Map<number, number>();
  for (const p of compradores) {
    distribuicao.set(p.unidades, (distribuicao.get(p.unidades) ?? 0) + 1);
  }
  return {
    cadastros: pessoas.reduce((s, p) => s + p.cadastros, 0),
    pessoas: pessoas.length,
    pontes: pessoas.reduce((s, p) => s + p.pontes, 0),
    compradoresBrutos: pessoas.reduce((s, p) => s + p.compradoresBrutos, 0),
    recorrentesBrutos: pessoas.reduce((s, p) => s + p.recorrentesBrutos, 0),
    compradores: compradores.length,
    recorrentes: recorrentes.length,
    distribuicao: Array.from(distribuicao, ([unidades, quantidade]) => ({ unidades, quantidade })).reverse(),
    detalhes: pessoas.filter((p) => p.unidades > 1 || p.cadastros > 1),
  };
}

const contrato = z.object({
  id: z.number(), projetoId: z.number(), projeto: z.string(),
  corretorId: z.number().nullable(), corretor: z.string(),
  data: z.string(), situacao: z.string(), motivo: z.string(),
  registrador: z.string(), aprovador: z.string().nullable(),
  alcada: z.number(), alcadaAprovador: z.number().nullable(), percentual: z.number(),
  desconto: z.number(), excedente: z.number(), excedenteRegistrador: z.number(),
  escala: z.number(), tabela: z.number(), valor: z.number(),
});

function consultarAlcadas(db: DatabaseSync) {
  const rows = db.prepare(`
    SELECT id_contrato AS id, id_projeto AS projetoId, nome_projeto AS projeto,
           id_corretor AS corretorId, COALESCE(nome_corretor, 'Sem corretor') AS corretor,
           dt_assinatura AS data, situacao_efetiva AS situacao, conformidade_alcada AS motivo,
           nome_registrador AS registrador, nome_aprovador AS aprovador,
           alcada_registrador_pct AS alcada, alcada_aprovador_pct AS alcadaAprovador,
           desconto_pct AS percentual, desconto_rs AS desconto,
           desconto_excedente_maior_alcada_valida_rs AS excedente,
           desconto_excedente_registrador_rs AS excedenteRegistrador,
           flag_erro_escala_10x AS escala, preco_tabela AS tabela, valor_contrato AS valor
    FROM vw_contrato_canonico
    WHERE eh_irregular_alcada = 1 OR flag_erro_escala_10x = 1
    ORDER BY desconto_rs DESC, id_contrato
  `).all();
  const contratos = contrato.array().parse(rows);
  return {
    irregulares: contratos.filter((c) => !c.escala),
    errosEscala: contratos.filter((c) => c.escala),
  };
}

export function consultarPainel(db: DatabaseSync) {
  // As três leituras precisam refletir a mesma versão da carteira.
  db.exec("SAVEPOINT painel");
  try {
    return {
      carteira: consultarCarteira(db),
      clientes: consultarClientes(db),
      alcadas: consultarAlcadas(db),
    };
  } finally {
    db.exec("RELEASE painel");
  }
}

export type DadosPainel = ReturnType<typeof consultarPainel>;
export type ContratoAuditado = z.infer<typeof contrato>;
