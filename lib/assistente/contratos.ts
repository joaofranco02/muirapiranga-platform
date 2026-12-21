import { z } from "zod";

const id = z.number().int().positive().safe();
const periodo = z.object({ inicio: z.string().date(), fim: z.string().date() })
  .strict().refine((p) => p.inicio <= p.fim);

export const grupos = {
  projeto: "Projeto", tipo: "Tipo de parcela", mes: "Mês", parcela: "Parcela",
  contrato: "Contrato", pessoa: "Pessoa", corretor: "Corretor", situacao: "Situação",
  tipologia: "Tipologia", motivo: "Motivo", unidade: "Unidade", cidade: "Cidade",
};

export const tipologias = ["2Q", "3Q", "3Q suíte", "Casa 2Q", "Casa 3Q", "Cobertura", "Loja", "Sala"] as const;
export const estados = ["Disponível", "Reservada", "Permuta", "Vendida"] as const;
export const comparacoes = { igual: "exatamente", minimo: "pelo menos", maximo: "no máximo" };
export const MAX_LINHAS = 50;
export const MAX_PERGUNTA = 500;

// O único contexto de continuidade é um conjunto fechado de escolhas.
// Não recebemos expressões, campos SQL, instruções de sistema ou históricos de chat.
export const planoSchema = z.object({
  metrica: z.enum(["atraso", "aberta", "vencida", "sobreposicao", "vendas", "compradores",
    "desvios", "descontos", "estoque", "distratos", "pendencias"]),
  grupo: z.enum(["projeto", "tipo", "mes", "parcela", "contrato", "pessoa", "corretor",
    "situacao", "tipologia", "motivo", "unidade", "cidade"]),
  cenario: z.enum(["padrao", "conservador", "comparar"]),
  criterio: z.enum(["valor", "quantidade", "clientes", "percentual", "ticket", "recorrentes", "unidades"]),
  ordem: z.enum(["asc", "desc"]),
  limite: z.number().int().min(1).max(MAX_LINHAS),
  projetos: z.array(id).max(100),
  periodo: periodo.optional(),
  inicioPendente: z.literal(true).optional(),
  acimaAlcada: z.literal(true).optional(),
  detalharContratos: z.literal(true).optional(),
  vendaDupla: z.literal(true).optional(),
  parciais: z.literal(true).optional(),
  diasMax: z.number().int().min(1).max(3650).optional(),
  dias: z.number().int().min(0).max(3650),
  tipo: z.enum(["Mensal", "Entrada", "Chaves"]).optional(),
  tipologias: z.array(z.enum(tipologias)).min(1).max(tipologias.length).optional(),
  situacao: z.enum(["Ativo", "Quitado"]).optional(),
  estados: z.array(z.enum(estados)).min(1).max(estados.length).optional(),
  vinculo: z.enum(["com", "sem"]).optional(),
  cardinalidade: z.object({
    comparacao: z.enum(["igual", "minimo", "maximo"]),
    unidades: z.number().int().positive().safe(),
  }).strict().optional(),
  motivo: z.enum(["IRREGULAR_SEM_APROVADOR", "IRREGULAR_AUTOAPROVACAO", "IRREGULAR_APROVADOR_SEM_ALCADA"]).optional(),
  unidade: id.optional(),
  contrato: id.optional(),
  pessoa: id.optional(),
  corretor: id.optional(),
  parcela: id.optional(),
  classificacao: z.enum(["criterio", "periodo", "ambos"]).optional(),
}).strict();

export const entradaSchema = z.object({
  pergunta: z.string().trim().min(2).max(MAX_PERGUNTA),
  contexto: planoSchema.optional(),
}).strict();

export type Plano = z.infer<typeof planoSchema>;
export type Entrada = z.infer<typeof entradaSchema>;
export type Projeto = { id: number; nome: string; cidade: string; uf: string };
export type Evidencia = {
  sql: string;
  parametros: (number | string)[];
  totalLinhas: number;
  truncada: boolean;
  colunas: string[];
  linhas: string[][];
};
export type Resposta = {
  tipo: "resposta" | "vazio" | "esclarecimento" | "fora_escopo" | "recusa" | "indisponivel";
  texto: string;
  contexto?: Plano;
  referencia?: string;
  filtros?: string[];
  premissas?: string[];
  destaques?: { titulo: string; valor: string }[];
  evidencia?: Evidencia;
};

export function financeiro(p: Plano) {
  return ["atraso", "aberta", "vencida", "sobreposicao"].includes(p.metrica);
}
