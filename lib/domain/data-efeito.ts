import { z } from "zod";
import { DATA_REFERENCIA_OFICIAL, formatDateBR } from "@/lib/formatters";

// A simulação tem uma data de encerramento. Vencimentos e relógio da auditoria são independentes.
export const dataEfeito = z.string().trim()
  .date("Data inválida (use AAAA-MM-DD).")
  .refine((data) => data <= DATA_REFERENCIA_OFICIAL,
    `A data de efeito não pode ultrapassar ${formatDateBR(DATA_REFERENCIA_OFICIAL)}, fim da simulação.`)
  .default(DATA_REFERENCIA_OFICIAL);
