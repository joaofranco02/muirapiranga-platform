import { z } from "zod";
import { withImmediateTransaction } from "@/lib/db/connection";
import { formatBRL, formatDateBR } from "@/lib/formatters";
import { dataEfeito } from "./data-efeito";
import { gravarHistoricoAuditoria } from "./auditoria";
import type { UsuarioPublico } from "./auth";
import { AppError } from "./errors";

export const RegistrarDistratoSchema = z.object({
  dt_distrato: dataEfeito,
  motivo: z.string().trim().max(500, "O motivo deve ter no máximo 500 caracteres.").optional(),
});

export type RegistrarDistratoInput = z.input<typeof RegistrarDistratoSchema>;

interface ContratoAtivoRow {
  id_contrato: number;
  id_unidade: number;
  nome_projeto: string;
  identificador_unidade: string;
  nome_cliente: string;
  dt_assinatura: string;
  dt_aprovacao: string | null;
  valor_contrato: number;
  situacao_bruta: string;
  situacao_efetiva: string;
  dt_distrato: string | null;
  situacao_unidade_bruta: string;
}

export interface ResultadoDistrato {
  id_contrato: number;
  id_unidade: number;
  dt_distrato: string;
  situacao_contrato: "Distratado";
  situacao_unidade: "Disponível" | "Vendida";
  unidade_devolvida_estoque: boolean;
  outros_contratos_vigentes_unidade: number[];
  qtd_parcelas_suspensas: number;
  valor_parcelas_suspensas_rs: number;
  id_historico: number;
}

/**
 * Registra o distrato atômico (`BEGIN IMMEDIATE`) de um contrato efetivamente `Ativo`:
 * - Valida a assinatura e, quando houver, a aprovação como início de vigência.
 * - Atualiza `contrato.situacao = 'Distratado'` e `dt_distrato`.
 * - Suspende parcelas em aberto com `cancelada_distrato = 1` e `dt_cancelamento = dt_distrato` (sem DELETE).
 * - Só devolve `unidade.situacao = 'Disponível'` se não existir outro contrato vigente na mesma unidade
 *   (proteção explícita para as 6 unidades com venda dupla legada).
 */
export function registrarDistrato(
  idContrato: number,
  rawInput: RegistrarDistratoInput,
  usuario: UsuarioPublico
): ResultadoDistrato {
  if (!["gerente_comercial", "diretoria", "financeiro"].includes(usuario.perfil)) {
    throw new AppError(
      403,
      "PERMISSAO_NEGADA",
      `O perfil '${usuario.perfil}' não possui permissão para registrar distratos.`
    );
  }

  if (!Number.isInteger(idContrato) || idContrato <= 0) {
    throw new AppError(422, "ID_INVALIDO", "Identificador de contrato inválido.");
  }

  const parsed = RegistrarDistratoSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      422,
      "VALIDACAO_DISTRATO",
      parsed.error.issues[0]?.message || "Dados inválidos para registro de distrato.",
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
          c.dt_assinatura,
          c.dt_aprovacao,
          c.valor_contrato,
          c.situacao_bruta,
          c.situacao_efetiva,
          c.dt_distrato,
          u.situacao AS situacao_unidade_bruta
         FROM vw_contrato_canonico c
         JOIN unidade u ON u.id_unidade = c.id_unidade
         WHERE c.id_contrato = ?`
      )
      .get(idContrato) as unknown as ContratoAtivoRow | undefined;

    if (!contrato) {
      throw new AppError(404, "CONTRATO_NAO_ENCONTRADO", `Contrato #${idContrato} não encontrado.`);
    }

    if (contrato.situacao_efetiva !== "Ativo" || contrato.dt_distrato !== null) {
      throw new AppError(
        409,
        "CONTRATO_NAO_ELEGIVEL_DISTRATO",
        `Apenas contratos em situação 'Ativo' sem distrato prévio podem ser distratados (situação atual do contrato #${idContrato}: '${contrato.situacao_efetiva}').`
      );
    }
    if (contrato.dt_aprovacao && input.dt_distrato < contrato.dt_aprovacao) {
      throw new AppError(
        422,
        "DATA_DISTRATO_ANTERIOR_APROVACAO",
        `O distrato não pode anteceder a aprovação de ${formatDateBR(contrato.dt_aprovacao)}.`
      );
    }

    if (input.dt_distrato < contrato.dt_assinatura) {
      throw new AppError(
        422,
        "DATA_DISTRATO_ANTERIOR_ASSINATURA",
        `A data do distrato (${formatDateBR(input.dt_distrato)}) não pode ser anterior à data de assinatura do contrato (${formatDateBR(contrato.dt_assinatura)}).`
      );
    }

    // Mede na view canônica quantas parcelas deduplicadas e quantos R$ deixarão de ser cobrados
    const impactoFinanceiro = db
      .prepare(
        `SELECT
          COUNT(*) AS qtd_abertas,
          ROUND(COALESCE(SUM(saldo_aberto), 0.0), 2) AS saldo_suspenso
         FROM vw_parcela_canonica
         WHERE id_contrato = ? AND saldo_aberto > 0`
      )
      .get(idContrato) as { qtd_abertas: number; saldo_suspenso: number };

    const qtdParcelasSuspensas = Number(impactoFinanceiro.qtd_abertas);
    const valorSuspensoRs = Number(impactoFinanceiro.saldo_suspenso);

    const motivoLimpo = input.motivo && input.motivo.length > 0 ? input.motivo : null;

    // 1. Marca contrato como Distratado
    db.prepare(
      `UPDATE contrato
       SET situacao = 'Distratado',
           dt_distrato = ?,
           observacao_fluxo = COALESCE(?, observacao_fluxo)
       WHERE id_contrato = ?`
    ).run(input.dt_distrato, motivoLimpo, idContrato);

    // 2. Suspende fisicamente todas as parcelas em aberto do contrato (sem apagar registros)
    db.prepare(
      `UPDATE parcela
       SET cancelada_distrato = 1,
           dt_cancelamento = ?
       WHERE id_contrato = ?
         AND cancelada_distrato = 0
         AND COALESCE(valor_pago, 0.0) < valor_parcela
         AND NOT (dt_pagamento IS NOT NULL AND valor_pago IS NULL)`
    ).run(input.dt_distrato, idContrato);

    // 3. Verifica se existe outro contrato vigente na mesma unidade (proteção p/ as 6 vendas duplas legadas)
    const outrosVigentesRows = db
      .prepare(
        `SELECT id_contrato
         FROM vw_contrato_canonico
         WHERE id_unidade = ?
           AND id_contrato != ?
           AND venda_vigente = 1
         ORDER BY id_contrato ASC`
      )
      .all(contrato.id_unidade, idContrato) as Array<{ id_contrato: number }>;

    const outrosIds = outrosVigentesRows.map((r) => Number(r.id_contrato));
    let novaSituacaoUnidade: "Disponível" | "Vendida";
    let unidadeDevolvida: boolean;

    if (outrosIds.length === 0) {
      db.prepare("UPDATE unidade SET situacao = 'Disponível' WHERE id_unidade = ?").run(
        contrato.id_unidade
      );
      novaSituacaoUnidade = "Disponível";
      unidadeDevolvida = true;
    } else {
      db.prepare("UPDATE unidade SET situacao = 'Vendida' WHERE id_unidade = ?").run(
        contrato.id_unidade
      );
      novaSituacaoUnidade = "Vendida";
      unidadeDevolvida = false;
    }

    const notaEstoque = unidadeDevolvida
      ? `Unidade devolvida para 'Disponível'.`
      : `PROTEÇÃO DE VENDA DUPLA LEGADA: Unidade mantida como 'Vendida' pois permanece vinculada ao(s) contrato(s) vigente(s) #${outrosIds.join(", #")}.`;

    const resumo = `Distrato registrado no Contrato #${idContrato} (cliente ${contrato.nome_cliente}, unidade ${contrato.identificador_unidade} — ${contrato.nome_projeto}) em ${formatDateBR(input.dt_distrato)}. ${qtdParcelasSuspensas} parcela(s) suspensa(s) somando ${formatBRL(valorSuspensoRs)} que deixam de ser cobrados. ${notaEstoque}${motivoLimpo ? ` Motivo: "${motivoLimpo}".` : ""}`;

    const idHistorico = gravarHistoricoAuditoria(db, {
      acao: "DISTRATO",
      id_contrato: idContrato,
      id_unidade: contrato.id_unidade,
      id_usuario: usuario.id_usuario,
      perfil_usuario: usuario.perfil,
      estado_anterior: {
        situacao_contrato_bruta: contrato.situacao_bruta,
        situacao_contrato_efetiva: contrato.situacao_efetiva,
        dt_distrato: contrato.dt_distrato,
        situacao_unidade_bruta: contrato.situacao_unidade_bruta,
      },
      estado_novo: {
        situacao_contrato: "Distratado",
        dt_distrato: input.dt_distrato,
        situacao_unidade: novaSituacaoUnidade,
        unidade_devolvida_estoque: unidadeDevolvida,
        outros_contratos_vigentes_unidade: outrosIds,
        qtd_parcelas_suspensas: qtdParcelasSuspensas,
        valor_parcelas_suspensas_rs: valorSuspensoRs,
        motivo: motivoLimpo,
      },
      resumo,
    });

    return {
      id_contrato: idContrato,
      id_unidade: contrato.id_unidade,
      dt_distrato: input.dt_distrato,
      situacao_contrato: "Distratado",
      situacao_unidade: novaSituacaoUnidade,
      unidade_devolvida_estoque: unidadeDevolvida,
      outros_contratos_vigentes_unidade: outrosIds,
      qtd_parcelas_suspensas: qtdParcelasSuspensas,
      valor_parcelas_suspensas_rs: valorSuspensoRs,
      id_historico: idHistorico,
    };
  });
}
