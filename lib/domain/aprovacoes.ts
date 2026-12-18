import { z } from "zod";
import { withImmediateTransaction } from "@/lib/db/connection";
import {
  DATA_REFERENCIA_OFICIAL,
  formatBRL,
  formatDateBR,
  formatPct,
} from "@/lib/formatters";
import { obterAlcadaNaData } from "./alcada";
import { gravarHistoricoAuditoria } from "./auditoria";
import type { UsuarioPublico } from "./auth";
import { AppError } from "./errors";
import { type FormaPagamento, gerarParcelasContrato } from "./parcelas";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const DecisaoAprovacaoSchema = z.object({
  decisao: z.enum(["aprovar", "reprovar"]),
  dt_decisao: z
    .string()
    .trim()
    .optional()
    .refine((d) => !d || (isoDateRegex.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`))), {
      message: "Data da decisão inválida (use AAAA-MM-DD).",
    }),
  observacao: z.string().trim().max(500, "Observação deve ter no máximo 500 caracteres.").optional(),
});

export type DecisaoAprovacaoInput = z.input<typeof DecisaoAprovacaoSchema>;

interface ContratoPendenteRow {
  id_contrato: number;
  id_unidade: number;
  nome_projeto: string;
  identificador_unidade: string;
  nome_cliente: string;
  registrado_por: number;
  nome_registrador: string;
  dt_assinatura: string;
  preco_tabela: number;
  valor_contrato: number;
  forma_pagamento: FormaPagamento;
  situacao_efetiva: string;
  dt_entrega_prevista: string;
  situacao_unidade_bruta: string;
}

export interface ResultadoAprovacao {
  id_contrato: number;
  id_unidade: number;
  decisao: "aprovar" | "reprovar";
  situacao_contrato: "Ativo" | "Reprovado";
  situacao_unidade: "Vendida" | "Disponível" | "Reservada";
  qtd_parcelas_geradas: number;
  id_historico: number;
}

/**
 * Processa aprovação ou reprovação de venda pendente com REGRA LITERAL DO EDITAL:
 * Tanto para aprovar quanto para reprovar, exige simultaneamente:
 * (a) `usuario.id_usuario !== contrato.registrado_por` (proíbe autoaprovação/autorreprovação -> 403)
 * (b) `alcada_usuario_na_dt_assinatura >= desconto_pct` (usuário sem alçada na data da venda -> 403)
 */
export function processarDecisaoAprovacao(
  idContrato: number,
  rawInput: DecisaoAprovacaoInput,
  usuario: UsuarioPublico
): ResultadoAprovacao {
  if (!["gerente_comercial", "diretoria"].includes(usuario.perfil)) {
    throw new AppError(
      403,
      "PERMISSAO_NEGADA",
      `O perfil '${usuario.perfil}' não possui permissão para aprovar ou reprovar vendas.`
    );
  }

  if (!Number.isInteger(idContrato) || idContrato <= 0) {
    throw new AppError(422, "ID_INVALIDO", "Identificador de contrato inválido.");
  }

  const parsed = DecisaoAprovacaoSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      422,
      "VALIDACAO_APROVACAO",
      parsed.error.issues[0]?.message || "Dados inválidos para decisão de aprovação.",
      parsed.error.flatten()
    );
  }

  const input = parsed.data;

  return withImmediateTransaction((db) => {
    const contrato = db
      .prepare(
        `SELECT
          c.id_contrato,
          c.id_unidade,
          c.nome_projeto,
          c.identificador_unidade,
          c.nome_cliente,
          c.registrado_por,
          c.nome_registrador,
          c.dt_assinatura,
          c.preco_tabela,
          c.valor_contrato,
          c.forma_pagamento,
          c.situacao_efetiva,
          pr.dt_entrega_prevista,
          u.situacao AS situacao_unidade_bruta
         FROM vw_contrato_canonico c
         JOIN unidade u ON u.id_unidade = c.id_unidade
         JOIN projeto pr ON pr.id_projeto = c.id_projeto
         WHERE c.id_contrato = ?`
      )
      .get(idContrato) as unknown as ContratoPendenteRow | undefined;

    if (!contrato) {
      throw new AppError(404, "CONTRATO_NAO_ENCONTRADO", `Contrato #${idContrato} não encontrado.`);
    }

    if (contrato.situacao_efetiva !== "Aguardando Aprovação") {
      throw new AppError(
        409,
        "CONTRATO_NAO_PENDENTE",
        `O contrato #${idContrato} não está aguardando aprovação (situação atual: '${contrato.situacao_efetiva}').`
      );
    }

    // Regra (a): Segregação estrita de funções (vale para aprovar E reprovar)
    if (Number(contrato.registrado_por) === Number(usuario.id_usuario)) {
      throw new AppError(
        403,
        "AUTOAPROVACAO_BLOQUEADA",
        `Segregação de funções: ${usuario.nome} registrou o contrato #${idContrato} e não pode aprová-lo nem reprová-lo.`
      );
    }

    // Regra (b): Alçada vigente na dt_assinatura suficiente para cobrir o desconto (vale para aprovar E reprovar)
    const descontoPctRaw =
      ((contrato.preco_tabela - contrato.valor_contrato) / contrato.preco_tabela) * 100.0;
    const descontoPct = Math.round((descontoPctRaw + Number.EPSILON) * 10000) / 10000;
    const politicaUsuario = obterAlcadaNaData(db, usuario.perfil, contrato.dt_assinatura);
    const alcadaUsuarioPct = politicaUsuario ? Number(politicaUsuario.desconto_max_pct) : 0;

    if (alcadaUsuarioPct + 1e-9 < descontoPctRaw) {
      throw new AppError(
        403,
        "ALCADA_INSUFICIENTE",
        `Alçada insuficiente para ${input.decisao} o contrato #${idContrato}: na data da venda (${formatDateBR(contrato.dt_assinatura)}), o teto do perfil '${usuario.perfil}' era ${formatPct(alcadaUsuarioPct)}, inferior ao desconto de ${formatPct(descontoPct)}.`
      );
    }

    const dtPadrao =
      contrato.dt_assinatura > DATA_REFERENCIA_OFICIAL
        ? contrato.dt_assinatura
        : DATA_REFERENCIA_OFICIAL;
    const dtDecisao = input.dt_decisao || dtPadrao;

    if (dtDecisao < contrato.dt_assinatura) {
      throw new AppError(
        422,
        "DATA_DECISAO_INVALIDA",
        `A data da decisão (${formatDateBR(dtDecisao)}) não pode ser anterior à data de assinatura (${formatDateBR(contrato.dt_assinatura)}).`
      );
    }

    const obs = input.observacao && input.observacao.length > 0 ? input.observacao : null;

    if (input.decisao === "aprovar") {
      // Verifica defensivamente se surgiu outro contrato vigente na unidade
      const conflito = db
        .prepare(
          `SELECT id_contrato FROM vw_contrato_canonico
           WHERE id_unidade = ? AND venda_vigente = 1 AND id_contrato != ?
           LIMIT 1`
        )
        .get(contrato.id_unidade, idContrato) as { id_contrato: number } | undefined;

      if (conflito) {
        throw new AppError(
          409,
          "UNIDADE_JA_VENDIDA",
          `Conflito de estoque: a unidade #${contrato.id_unidade} já possui o contrato vigente #${conflito.id_contrato}.`
        );
      }

      db.prepare(
        `UPDATE contrato
         SET situacao = 'Ativo',
             aprovado_por = ?,
             dt_aprovacao = ?,
             observacao_fluxo = ?
         WHERE id_contrato = ?`
      ).run(usuario.id_usuario, dtDecisao, obs, idContrato);

      db.prepare("UPDATE unidade SET situacao = 'Vendida' WHERE id_unidade = ?").run(
        contrato.id_unidade
      );

      const cronograma = gerarParcelasContrato(db, {
        id_contrato: idContrato,
        forma_pagamento: contrato.forma_pagamento,
        valor_contrato: contrato.valor_contrato,
        dt_assinatura: contrato.dt_assinatura,
        dt_entrega_prevista: contrato.dt_entrega_prevista,
      });

      const resumo = `Venda aprovada (Contrato #${idContrato}, cliente ${contrato.nome_cliente}) na unidade ${contrato.identificador_unidade} (${contrato.nome_projeto}). Desconto de ${formatPct(descontoPct)} aprovado por ${usuario.nome} (alçada ${formatPct(alcadaUsuarioPct)}). Contrato Ativo, unidade Vendida e ${cronograma.qtd_parcelas} parcela(s) gerada(s).`;

      const idHistorico = gravarHistoricoAuditoria(db, {
        acao: "APROVACAO",
        id_contrato: idContrato,
        id_unidade: contrato.id_unidade,
        id_usuario: usuario.id_usuario,
        perfil_usuario: usuario.perfil,
        estado_anterior: {
          situacao_contrato: "Aguardando Aprovação",
          situacao_unidade: contrato.situacao_unidade_bruta,
        },
        estado_novo: {
          situacao_contrato: "Ativo",
          situacao_unidade: "Vendida",
          aprovado_por: usuario.id_usuario,
          nome_aprovador: usuario.nome,
          dt_aprovacao: dtDecisao,
          desconto_pct: descontoPct,
          alcada_aprovador_pct: alcadaUsuarioPct,
          valor_contrato: contrato.valor_contrato,
          qtd_parcelas_geradas: cronograma.qtd_parcelas,
          observacao: obs,
        },
        resumo,
      });

      return {
        id_contrato: idContrato,
        id_unidade: contrato.id_unidade,
        decisao: "aprovar",
        situacao_contrato: "Ativo",
        situacao_unidade: "Vendida",
        qtd_parcelas_geradas: cronograma.qtd_parcelas,
        id_historico: idHistorico,
      };
    }

    // Reprovação
    db.prepare(
      `UPDATE contrato
       SET situacao = 'Reprovado',
           reprovado_por = ?,
           dt_reprovacao = ?,
           observacao_fluxo = ?
       WHERE id_contrato = ?`
    ).run(usuario.id_usuario, dtDecisao, obs, idContrato);

    // Só devolve para Disponível se não houver outro contrato vigente ou pendente na unidade
    const outroAtivoOuPendente = db
      .prepare(
        `SELECT id_contrato, situacao_efetiva
         FROM vw_contrato_canonico
         WHERE id_unidade = ?
           AND id_contrato != ?
           AND (venda_vigente = 1 OR situacao_efetiva = 'Aguardando Aprovação')
         LIMIT 1`
      )
      .get(contrato.id_unidade, idContrato) as
      | { id_contrato: number; situacao_efetiva: string }
      | undefined;

    const novaSituacaoUnidade: "Disponível" | "Reservada" = outroAtivoOuPendente
      ? "Reservada"
      : "Disponível";

    if (!outroAtivoOuPendente) {
      db.prepare("UPDATE unidade SET situacao = 'Disponível' WHERE id_unidade = ?").run(
        contrato.id_unidade
      );
    }

    const resumo = `Venda reprovada (Contrato #${idContrato}, cliente ${contrato.nome_cliente}, desconto ${formatPct(descontoPct)}, valor ${formatBRL(contrato.valor_contrato)}) por ${usuario.nome}${obs ? ` — Motivo: "${obs}"` : ""}. Unidade ${contrato.identificador_unidade} devolvida para '${novaSituacaoUnidade}'.`;

    const idHistorico = gravarHistoricoAuditoria(db, {
      acao: "REPROVACAO",
      id_contrato: idContrato,
      id_unidade: contrato.id_unidade,
      id_usuario: usuario.id_usuario,
      perfil_usuario: usuario.perfil,
      estado_anterior: {
        situacao_contrato: "Aguardando Aprovação",
        situacao_unidade: contrato.situacao_unidade_bruta,
      },
      estado_novo: {
        situacao_contrato: "Reprovado",
        situacao_unidade: novaSituacaoUnidade,
        reprovado_por: usuario.id_usuario,
        nome_reprovador: usuario.nome,
        dt_reprovacao: dtDecisao,
        desconto_pct: descontoPct,
        observacao: obs,
      },
      resumo,
    });

    return {
      id_contrato: idContrato,
      id_unidade: contrato.id_unidade,
      decisao: "reprovar",
      situacao_contrato: "Reprovado",
      situacao_unidade: novaSituacaoUnidade,
      qtd_parcelas_geradas: 0,
      id_historico: idHistorico,
    };
  });
}
