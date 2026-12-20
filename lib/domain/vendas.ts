import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { withImmediateTransaction } from "@/lib/db/connection";
import { dataEfeito } from "./data-efeito";
import {
  cleanDigits,
  formatBRL,
  formatCPF,
  formatDateBR,
  formatPct,
  formatPhone,
  normalizeTextKey,
} from "@/lib/formatters";
import { obterAlcadaNaData } from "./alcada";
import { calcularDesconto, centavos } from "./desconto";
import { gravarHistoricoAuditoria } from "./auditoria";
import type { UsuarioPublico } from "./auth";
import { AppError } from "./errors";
import { calcularPlano, gerarParcelasContrato } from "./parcelas";

export const NovoClienteSchema = z.object({
  nome: z
    .string()
    .trim()
    .min(3, "Informe o nome completo do cliente (mínimo 3 caracteres).")
    .max(140),
  cpf: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v ? cleanDigits(v) : null))
    .refine((v) => v === null || v === "" || /^\d{11}$/.test(v), {
      message: "O CPF deve conter exatamente 11 dígitos numéricos (sem validação módulo 11).",
    })
    .transform((v) => (v && v.length === 11 ? v : null)),
  telefone: z
    .string()
    .trim()
    .min(8, "Informe um telefone válido com DDD.")
    .refine((v) => {
      const d = cleanDigits(v);
      return d.length >= 10 && d.length <= 11;
    }, "O telefone deve conter 10 ou 11 dígitos numéricos (com DDD)."),
  cidade: z.string().trim().min(2, "Informe a cidade do cliente.").max(80),
  uf: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Informe a UF com 2 letras (ex.: PA)."),
  origem: z.string().trim().min(2, "Informe a origem do atendimento.").max(60),
  confirmar_duplicidade_cliente: z.boolean().optional().default(false),
});

export const RegistrarVendaSchema = z
  .object({
    id_unidade: z.coerce.number().int().positive("Selecione uma unidade válida."),
    dt_assinatura: dataEfeito,
    valor_contrato: z.coerce
      .number()
      .finite()
      .min(0.01, "O valor do contrato deve ser de pelo menos um centavo.")
      .refine((valor) => Number.isSafeInteger(centavos(valor)), "Valor fora da faixa permitida."),
    forma_pagamento: z.enum([
      "À vista",
      "Financiamento bancário",
      "Direto com a incorporadora",
    ]),
    id_corretor: z
      .union([z.coerce.number().int().positive(), z.literal(null), z.literal("")])
      .optional()
      .transform((v) => (typeof v === "number" ? v : null)),
    modo_cliente: z.enum(["existente", "novo"]),
    id_pessoa: z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
      .pipe(z.number().int().positive().safe()).optional().nullable(),
    novo_cliente: NovoClienteSchema.optional().nullable(),
    confirmar_acima_tabela: z.boolean().optional().default(false),
  })
  .superRefine((val, ctx) => {
    if (val.modo_cliente === "existente" && !val.id_pessoa) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["id_pessoa"],
        message: "Selecione o cliente existente.",
      });
    }
    if (val.modo_cliente === "novo" && !val.novo_cliente) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["novo_cliente"],
        message: "Preencha os dados cadastrais do novo cliente.",
      });
    }
  });

export type RegistrarVendaInput = z.input<typeof RegistrarVendaSchema>;

export interface DuplicidadeClienteMatch {
  id_pessoa: number;
  id_pessoa_canonico: number;
  nome_canonico: string;
  cpf_canonico: string | null;
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  motivo_match: "CPF" | "NOME_E_TELEFONE";
}

export function buscarPossiveisDuplicatasCliente(
  db: DatabaseSync,
  params: { cpf?: string | null; nome?: string | null; telefone?: string | null }
): DuplicidadeClienteMatch[] {
  const cpfDigits = cleanDigits(params.cpf);
  const nomeLimpo = normalizeTextKey(params.nome);
  const telDigits = cleanDigits(params.telefone);

  const matches: DuplicidadeClienteMatch[] = [];
  const seenCanonicos = new Set<number>();

  if (cpfDigits.length === 11) {
    const rows = db
      .prepare(
        `SELECT id_pessoa, id_pessoa_canonico, nome_canonico, cpf_canonico, telefone, cidade, uf
         FROM vw_pessoa_canonica
         WHERE cpf_canonico = ? AND eh_representante_canonico = 1
         LIMIT 5`
      )
      .all(cpfDigits) as unknown as Array<Omit<DuplicidadeClienteMatch, "motivo_match">>;
    for (const r of rows) {
      if (!seenCanonicos.has(r.id_pessoa_canonico)) {
        seenCanonicos.add(r.id_pessoa_canonico);
        matches.push({ ...r, motivo_match: "CPF" });
      }
    }
  }

  if (nomeLimpo.length >= 3 && telDigits.length >= 10) {
    const rows = db
      .prepare(
        `SELECT id_pessoa, id_pessoa_canonico, nome_canonico, cpf_canonico, telefone, cidade, uf
         FROM vw_pessoa_canonica
         WHERE nome_limpo = ? AND tel_limpo = ?
         ORDER BY eh_representante_canonico DESC, id_pessoa ASC
         LIMIT 5`
      )
      .all(nomeLimpo, telDigits) as unknown as Array<Omit<DuplicidadeClienteMatch, "motivo_match">>;
    for (const r of rows) {
      if (!seenCanonicos.has(r.id_pessoa_canonico)) {
        seenCanonicos.add(r.id_pessoa_canonico);
        matches.push({ ...r, motivo_match: "NOME_E_TELEFONE" });
      }
    }
  }

  return matches;
}

interface UnidadeCanonicaRow {
  id_unidade: number;
  id_projeto: number;
  nome_projeto: string;
  dt_entrega_prevista: string;
  bloco: string;
  numero: string;
  tipologia: string;
  area_m2: number;
  preco_tabela: number;
  identificador_completo: string;
  situacao_bruta: string;
  situacao_efetiva: string;
  subtipo_reserva: string | null;
}

export interface ResultadoVenda {
  id_contrato: number;
  id_unidade: number;
  id_pessoa: number;
  situacao_contrato: "Ativo" | "Aguardando Aprovação";
  situacao_unidade: "Vendida" | "Reservada";
  preco_tabela: number;
  valor_contrato: number;
  desconto_rs: number;
  desconto_pct: number;
  alcada_aplicada_pct: number;
  qtd_parcelas_geradas: number;
  id_historico: number;
}

export function registrarVenda(
  rawInput: RegistrarVendaInput,
  usuario: UsuarioPublico
): ResultadoVenda {
  if (!["comercial", "gerente_comercial", "diretoria"].includes(usuario.perfil)) {
    throw new AppError(
      403,
      "PERMISSAO_NEGADA",
      `O perfil '${usuario.perfil}' não está autorizado a registrar vendas.`
    );
  }

  const parsed = RegistrarVendaSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || "Dados inválidos para registro de venda.";
    throw new AppError(422, "VALIDACAO_VENDA", firstIssue, parsed.error.flatten());
  }

  const input = parsed.data;
  const valorContrato = centavos(input.valor_contrato) / 100;

  return withImmediateTransaction((db) => {
    // 1. Verifica disponibilidade estrita via vw_unidade_canonica dentro de BEGIN IMMEDIATE
    const unidade = db
      .prepare(
        `SELECT
          id_unidade, id_projeto, nome_projeto, dt_entrega_prevista,
          bloco, numero, tipologia, area_m2, preco_tabela,
          identificador_completo, situacao_bruta, situacao_efetiva, subtipo_reserva
         FROM vw_unidade_canonica
         WHERE id_unidade = ?`
      )
      .get(input.id_unidade) as unknown as UnidadeCanonicaRow | undefined;

    if (!unidade) {
      throw new AppError(404, "UNIDADE_NAO_ENCONTRADA", `Unidade #${input.id_unidade} não encontrada.`);
    }

    if (unidade.situacao_efetiva !== "Disponível") {
      const complemento = unidade.subtipo_reserva ? ` (${unidade.subtipo_reserva})` : "";
      throw new AppError(
        409,
        "UNIDADE_INDISPONIVEL",
        `Não é possível vender a unidade ${unidade.identificador_completo}: situação efetiva atual é '${unidade.situacao_efetiva}'${complemento}.`
      );
    }

    // 2. Proteção contra erro de escala 10x e ágio não confirmado
    if (valorContrato > unidade.preco_tabela * 2) {
      throw new AppError(
        422,
        "VALOR_ABSURDO_10X",
        `Bloqueio preventivo contra erro de digitação (escala 10x): o valor informado (${formatBRL(valorContrato)}) ultrapassa 2x o preço de tabela da unidade (${formatBRL(unidade.preco_tabela)}).`
      );
    }

    if (valorContrato !== input.valor_contrato) {
      throw new AppError(422, "CENTAVOS_INVALIDOS", "Informe o valor com até duas casas decimais.");
    }

    if (valorContrato > unidade.preco_tabela && !input.confirmar_acima_tabela) {
      throw new AppError(
        422,
        "CONFIRMACAO_ACIMA_TABELA_OBRIGATORIA",
        `O valor do contrato (${formatBRL(valorContrato)}) é superior ao preço de tabela (${formatBRL(unidade.preco_tabela)}). Marque a confirmação explícita de venda acima da tabela para continuar.`
      );
    }

    // Uma reserva também precisa ser aprovável sem criar parcelas inválidas.
    const plano = {
      forma_pagamento: input.forma_pagamento,
      valor_contrato: valorContrato,
      dt_assinatura: input.dt_assinatura,
      dt_entrega_prevista: unidade.dt_entrega_prevista,
    };
    calcularPlano(plano);

    // 3. Valida corretor (apenas ativo = 1 ou venda direta NULL)
    let nomeCorretor: string | null = null;
    if (input.id_corretor !== null) {
      const corretor = db
        .prepare("SELECT id_corretor, nome, ativo FROM corretor WHERE id_corretor = ?")
        .get(input.id_corretor) as { id_corretor: number; nome: string; ativo: number } | undefined;

      if (!corretor) {
        throw new AppError(404, "CORRETOR_NAO_ENCONTRADO", "Corretor selecionado não existe.");
      }
      if (Number(corretor.ativo) !== 1) {
        throw new AppError(
          422,
          "CORRETOR_INATIVO",
          `O corretor ${corretor.nome} está inativo e não pode ser vinculado a novas vendas.`
        );
      }
      nomeCorretor = corretor.nome;
    }

    // 4. Resolve cliente existente ou cadastra novo (com alerta preventivo de duplicidade)
    let idPessoaFinal: number;
    let nomeClienteFinal: string;

    if (input.modo_cliente === "existente") {
      const pessoa = db
        .prepare("SELECT id_pessoa, nome FROM pessoa WHERE id_pessoa = ?")
        .get(input.id_pessoa!) as { id_pessoa: number; nome: string } | undefined;
      if (!pessoa) {
        throw new AppError(404, "CLIENTE_NAO_ENCONTRADO", "Cliente selecionado não encontrado.");
      }
      idPessoaFinal = Number(pessoa.id_pessoa);
      nomeClienteFinal = pessoa.nome.trim().replace(/\s+/g, " ");
    } else {
      const nc = input.novo_cliente!;
      const duplicatas = buscarPossiveisDuplicatasCliente(db, {
        cpf: nc.cpf,
        nome: nc.nome,
        telefone: nc.telefone,
      });

      if (duplicatas.length > 0 && !nc.confirmar_duplicidade_cliente) {
        const principal = duplicatas[0];
        throw new AppError(
          409,
          "CLIENTE_POSSIVEL_DUPLICADO",
          `Possível cadastro duplicado detectado (${principal.motivo_match === "CPF" ? "mesmo CPF" : "mesmo nome e telefone"}): cliente existente #${principal.id_pessoa_canonico} — ${principal.nome_canonico}. Selecione o cadastro existente ou confirme explicitamente o novo cadastro.`,
          { duplicatas }
        );
      }

      const nomeLimpoExibicao = nc.nome.trim().replace(/\s+/g, " ");
      const cpfFormatado = nc.cpf ? formatCPF(nc.cpf) : null;
      const telFormatado = formatPhone(nc.telefone);

      const insertPessoa = db
        .prepare(
          `INSERT INTO pessoa (nome, cpf, telefone, cidade, uf, origem, dt_cadastro)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          nomeLimpoExibicao,
          cpfFormatado,
          telFormatado,
          nc.cidade.trim(),
          nc.uf,
          nc.origem.trim(),
          input.dt_assinatura
        );

      idPessoaFinal = Number(insertPessoa.lastInsertRowid);
      nomeClienteFinal = nomeLimpoExibicao;
    }

    // 5. Calcula desconto e alçada vigente na dt_assinatura
    const politica = obterAlcadaNaData(db, usuario.perfil, input.dt_assinatura);
    if (!politica) {
      throw new AppError(
        403,
        "SEM_POLITICA_VIGENTE",
        `Não há política de alçada comercial vigente para o perfil '${usuario.perfil}' na data ${formatDateBR(input.dt_assinatura)}.`
      );
    }

    const alcadaMaxPct = Number(politica.desconto_max_pct);
    const desconto = calcularDesconto(unidade.preco_tabela, valorContrato);
    const cabeNaAlcada = desconto.cabeNoTeto(alcadaMaxPct);
    const { reais: descontoRs, percentual: descontoPct } = desconto;
    const situacaoContrato: "Ativo" | "Aguardando Aprovação" = cabeNaAlcada
      ? "Ativo"
      : "Aguardando Aprovação";
    const situacaoUnidade: "Vendida" | "Reservada" = cabeNaAlcada ? "Vendida" : "Reservada";

    // 6. Insere contrato e atualiza unidade
    const insertContrato = db
      .prepare(
        `INSERT INTO contrato (
          id_unidade,
          id_pessoa,
          id_corretor,
          registrado_por,
          dt_assinatura,
          valor_contrato,
          forma_pagamento,
          aprovado_por,
          dt_aprovacao,
          situacao,
          dt_distrato
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, NULL)`
      )
      .run(
        unidade.id_unidade,
        idPessoaFinal,
        input.id_corretor,
        usuario.id_usuario,
        input.dt_assinatura,
        valorContrato,
        input.forma_pagamento,
        situacaoContrato
      );

    const idContrato = Number(insertContrato.lastInsertRowid);

    db.prepare("UPDATE unidade SET situacao = ? WHERE id_unidade = ?").run(
      situacaoUnidade,
      unidade.id_unidade
    );

    let qtdParcelas = 0;
    if (cabeNaAlcada) {
      const cronograma = gerarParcelasContrato(db, { id_contrato: idContrato, ...plano });
      qtdParcelas = cronograma.qtd_parcelas;
    }

    const acao = cabeNaAlcada ? "VENDA_DIRETA" : "VENDA_AGUARDANDO_APROVACAO";
    const resumo = cabeNaAlcada
      ? `Venda direta registrada (Contrato #${idContrato}) para ${nomeClienteFinal} na unidade ${unidade.identificador_completo} (${unidade.nome_projeto}) por ${formatBRL(valorContrato)} (desconto ${formatPct(Math.max(0, descontoPct))} <= alçada ${formatPct(alcadaMaxPct)} em ${formatDateBR(input.dt_assinatura)}). Unidade marcada como Vendida com ${qtdParcelas} parcela(s) gerada(s).`
      : `Venda acima da alçada registrada (Contrato #${idContrato}) para ${nomeClienteFinal} na unidade ${unidade.identificador_completo} (${unidade.nome_projeto}) por ${formatBRL(valorContrato)} (desconto ${formatPct(descontoPct)} > alçada ${formatPct(alcadaMaxPct)} em ${formatDateBR(input.dt_assinatura)}). Contrato Aguardando Aprovação e unidade Reservada.`;

    const idHistorico = gravarHistoricoAuditoria(db, {
      acao,
      id_contrato: idContrato,
      id_unidade: unidade.id_unidade,
      id_usuario: usuario.id_usuario,
      perfil_usuario: usuario.perfil,
      estado_anterior: {
        unidade_situacao_bruta: unidade.situacao_bruta,
        unidade_situacao_efetiva: unidade.situacao_efetiva,
      },
      estado_novo: {
        id_contrato: idContrato,
        situacao_contrato: situacaoContrato,
        situacao_unidade: situacaoUnidade,
        id_pessoa: idPessoaFinal,
        cliente: nomeClienteFinal,
        corretor: nomeCorretor ?? "Venda direta / sem corretor",
        dt_assinatura: input.dt_assinatura,
        preco_tabela: unidade.preco_tabela,
        valor_contrato: valorContrato,
        desconto_rs: descontoRs,
        desconto_pct: descontoPct,
        alcada_registrador_pct: alcadaMaxPct,
        forma_pagamento: input.forma_pagamento,
        qtd_parcelas_geradas: qtdParcelas,
      },
      resumo,
    });

    return {
      id_contrato: idContrato,
      id_unidade: unidade.id_unidade,
      id_pessoa: idPessoaFinal,
      situacao_contrato: situacaoContrato,
      situacao_unidade: situacaoUnidade,
      preco_tabela: unidade.preco_tabela,
      valor_contrato: valorContrato,
      desconto_rs: descontoRs,
      desconto_pct: descontoPct,
      alcada_aplicada_pct: alcadaMaxPct,
      qtd_parcelas_geradas: qtdParcelas,
      id_historico: idHistorico,
    };
  });
}
