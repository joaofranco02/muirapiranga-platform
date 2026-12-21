import type { DatabaseSync } from "node:sqlite";
import { plainRow, plainRows } from "@/lib/db/connection";

export interface PoliticaDescontoRow {
  id_politica: number;
  perfil: string;
  desconto_max_pct: number;
  vigencia_inicio: string;
  vigencia_fim: string | null;
}

export function listarPoliticasDesconto(db: DatabaseSync): PoliticaDescontoRow[] {
  return plainRows<PoliticaDescontoRow>(
    db
      .prepare(
        `SELECT id_politica, perfil, desconto_max_pct, vigencia_inicio, vigencia_fim
         FROM politica_desconto
         ORDER BY id_politica ASC`
      )
      .all()
  );
}

/**
 * Consulta a alçada máxima de desconto vigente na `dtAssinatura` para o `perfil`.
 * Retorna `null` caso o perfil não possua alçada comercial na política (ex.: `financeiro`).
 */
export function obterAlcadaNaData(
  db: DatabaseSync,
  perfil: string,
  dtAssinatura: string
): PoliticaDescontoRow | null {
  const row = plainRow<PoliticaDescontoRow>(
    db
      .prepare(
        `SELECT id_politica, perfil, desconto_max_pct, vigencia_inicio, vigencia_fim
         FROM politica_desconto
         WHERE perfil = ?
           AND vigencia_inicio <= ?
           AND (vigencia_fim IS NULL OR ? <= vigencia_fim)
         ORDER BY vigencia_inicio DESC
         LIMIT 1`
      )
      .get(perfil, dtAssinatura, dtAssinatura) as unknown as PoliticaDescontoRow | undefined
  );

  return row ?? null;
}
