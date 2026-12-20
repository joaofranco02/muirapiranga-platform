import { z } from "zod";
import { getReadOnlyDb } from "@/lib/db/connection-readonly";
import { type Entrada, type Resposta } from "./contratos";
import { montarConsulta } from "./consultas";
import { planejar } from "./interpretar";
import { responder } from "./resposta";

const projetos = z.array(z.object({
  id: z.number().int().positive(), nome: z.string().max(120),
  cidade: z.string().max(80), uf: z.string().length(2),
})).max(100);

// A mesma fotografia sustenta a resolução do projeto, a consulta e as evidências.
// Uma única consulta analítica por pergunta, sobre views e agregações conhecidas.
export function consultarAssistente(entrada: Entrada): Resposta {
  const db = getReadOnlyDb();
  db.exec("SAVEPOINT assistente");
  try {
    const catalogo = projetos.parse(db.prepare(
      "SELECT id_projeto AS id, nome, cidade, uf FROM vw_projeto_canonico ORDER BY id_projeto LIMIT 101"
    ).all());
    const plano = planejar(entrada, catalogo);
    if ("texto" in plano) return plano;
    // Interromper antes de materializar as views de bases maiores que o orçamento da demonstração.
    const volume = db.prepare(`SELECT (SELECT COUNT(*) FROM parcela) + (SELECT COUNT(*) FROM contrato)
      + (SELECT COUNT(*) FROM pessoa) + (SELECT COUNT(*) FROM unidade) AS linhas`).get();
    if (Number(volume?.linhas) > 100_000) {
      return { tipo: "indisponivel", texto: "A base excede o limite de processamento local. Nenhum total parcial foi calculado." };
    }
    const consulta = montarConsulta(plano);
    const linhas = db.prepare(consulta.sql).all(...consulta.parametros);
    return responder(plano, catalogo, consulta, linhas);
  } finally {
    db.exec("RELEASE assistente");
  }
}
