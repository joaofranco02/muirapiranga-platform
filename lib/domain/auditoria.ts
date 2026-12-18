import type { DatabaseSync } from "node:sqlite";
import { plainRows } from "@/lib/db/connection";

export type AcaoAuditoria =
  | "VENDA_DIRETA"
  | "VENDA_AGUARDANDO_APROVACAO"
  | "APROVACAO"
  | "REPROVACAO"
  | "DISTRATO";

export interface RegistroAuditoriaInput {
  acao: AcaoAuditoria;
  id_contrato: number | null;
  id_unidade: number | null;
  id_usuario: number;
  perfil_usuario: string;
  dt_evento?: string;
  estado_anterior: Record<string, unknown> | null;
  estado_novo: Record<string, unknown> | null;
  resumo: string;
}

export interface HistoricoAuditoriaItem {
  id_historico: number;
  acao: AcaoAuditoria;
  id_contrato: number | null;
  id_unidade: number | null;
  id_usuario: number;
  nome_usuario: string;
  perfil_usuario: string;
  dt_evento: string;
  identificador_unidade: string | null;
  nome_projeto: string | null;
  estado_anterior_json: string | null;
  estado_novo_json: string | null;
  resumo: string;
}

export function gravarHistoricoAuditoria(
  db: DatabaseSync,
  input: RegistroAuditoriaInput
): number {
  const dtEvento = input.dt_evento || new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO historico_auditoria (
        acao,
        id_contrato,
        id_unidade,
        id_usuario,
        perfil_usuario,
        dt_evento,
        estado_anterior_json,
        estado_novo_json,
        resumo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.acao,
      input.id_contrato,
      input.id_unidade,
      input.id_usuario,
      input.perfil_usuario,
      dtEvento,
      input.estado_anterior ? JSON.stringify(input.estado_anterior) : null,
      input.estado_novo ? JSON.stringify(input.estado_novo) : null,
      input.resumo
    );

  return Number(res.lastInsertRowid);
}

export interface FiltroHistorico {
  acao?: string;
  id_usuario?: number;
  id_contrato?: number;
  id_unidade?: number;
  busca?: string;
  limite?: number;
}

export function consultarHistoricoAuditoria(
  db: DatabaseSync,
  filtro: FiltroHistorico = {}
): HistoricoAuditoriaItem[] {
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (filtro.acao && filtro.acao !== "TODAS") {
    conditions.push("h.acao = ?");
    params.push(filtro.acao);
  }
  if (filtro.id_usuario) {
    conditions.push("h.id_usuario = ?");
    params.push(filtro.id_usuario);
  }
  if (filtro.id_contrato) {
    conditions.push("h.id_contrato = ?");
    params.push(filtro.id_contrato);
  }
  if (filtro.id_unidade) {
    conditions.push("h.id_unidade = ?");
    params.push(filtro.id_unidade);
  }
  if (filtro.busca && filtro.busca.trim() !== "") {
    const term = `%${filtro.busca.trim().toLowerCase()}%`;
    conditions.push(
      `(LOWER(h.resumo) LIKE ?
        OR LOWER(u_usr.nome) LIKE ?
        OR LOWER(COALESCE(pr.nome, '')) LIKE ?
        OR CAST(COALESCE(h.id_contrato, '') AS TEXT) LIKE ?
        OR CAST(COALESCE(h.id_unidade, '') AS TEXT) LIKE ?)`
    );
    params.push(term, term, term, term, term);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const limite = Math.min(Math.max(filtro.limite ?? 200, 1), 500);

  const rows = db
    .prepare(
      `SELECT
        h.id_historico,
        h.acao,
        h.id_contrato,
        h.id_unidade,
        h.id_usuario,
        u_usr.nome AS nome_usuario,
        h.perfil_usuario,
        h.dt_evento,
        CASE
          WHEN un.id_unidade IS NOT NULL
          THEN '#' || un.id_unidade || ' — Bloco ' || un.bloco || ' · ' || un.numero || ' (' || un.tipologia || ' · ' || REPLACE(PRINTF('%.1f', un.area_m2), '.', ',') || ' m²)'
          ELSE NULL
        END AS identificador_unidade,
        pr.nome AS nome_projeto,
        h.estado_anterior_json,
        h.estado_novo_json,
        h.resumo
       FROM historico_auditoria h
       JOIN usuario u_usr ON u_usr.id_usuario = h.id_usuario
       LEFT JOIN unidade un ON un.id_unidade = h.id_unidade
       LEFT JOIN projeto pr ON pr.id_projeto = un.id_projeto
       ${whereSql}
       ORDER BY h.id_historico DESC
       LIMIT ?`
    )
    .all(...params, limite);

  return plainRows<HistoricoAuditoriaItem>(rows);
}
