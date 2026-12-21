import assert from "node:assert/strict";
import { it } from "node:test";
import { processarDecisaoAprovacao } from "@/lib/domain/aprovacoes";
import { valorNoTeto } from "@/lib/domain/desconto";
import { listarFilaAprovacoes } from "@/lib/domain/operacoes-queries";
import { consultarPainel } from "@/lib/domain/painel";
import { ambiente } from "./ambiente";

for (const delta of [-1, 0, 1]) {
  it(`#145 com 3% e ajuste de ${delta} centavo no valor do contrato`, (t) => {
    const { db, venda, lia } = ambiente(t);
    assert.equal(valorNoTeto(618567, 3), 600009.99);
    const r = venda(145, (60000999 + delta) / 100);
    assert.equal(r.situacao_contrato, delta < 0 ? "Aguardando Aprovação" : "Ativo");
    const fila = listarFilaAprovacoes(db, lia);
    assert.equal(fila.length, delta < 0 ? 1 : 0);
    if (delta < 0) assert.equal(fila[0].perfil_exigido, "gerente_comercial");
    const linha = db.prepare("SELECT conformidade_alcada FROM vw_contrato_canonico WHERE id_contrato=?")
      .get(r.id_contrato);
    assert.equal(linha?.conformidade_alcada, delta < 0 ? "AGUARDANDO_APROVACAO" : "DENTRO_ALCADA_REGISTRADOR");
    const desvios = consultarPainel(db).alcadas.irregulares;
    assert.equal(desvios.length, 31);
    assert.ok(!desvios.some((c) => c.id === r.id_contrato));
  });

  it(`#207 com 8% e ajuste de ${delta} centavo no valor do contrato`, (t) => {
    const { db, venda, lia, diretoria } = ambiente(t);
    assert.equal(valorNoTeto(608453.75, 8), 559777.45);
    const r = venda(207, (55977745 + delta) / 100);
    assert.equal(r.situacao_contrato, "Aguardando Aprovação");
    const [item] = listarFilaAprovacoes(db, lia);
    assert.equal(item.pode_decidir, delta >= 0);
    assert.equal(item.perfil_exigido, delta < 0 ? "diretoria" : "gerente_comercial");
    const aprovar = (usuario: typeof lia) =>
      processarDecisaoAprovacao(r.id_contrato, { decisao: "aprovar" }, usuario);
    if (delta < 0) {
      assert.throws(() => aprovar(lia), { statusCode: 403, code: "ALCADA_INSUFICIENTE" });
    }
    assert.equal(aprovar(delta < 0 ? diretoria : lia).situacao_contrato, "Ativo");
    assert.equal(db.prepare("SELECT conformidade_alcada FROM vw_contrato_canonico WHERE id_contrato=?")
      .get(r.id_contrato)?.conformidade_alcada, "APROVACAO_VALIDA");
    const desvios = consultarPainel(db).alcadas.irregulares;
    assert.equal(desvios.length, 31);
    assert.ok(!desvios.some((c) => c.id === r.id_contrato));
  });
}

it("aplica a política da assinatura mesmo se a decisão ocorrer após a mudança de vigência", (t) => {
  const { venda, db, lia } = ambiente(t);
  const r = venda(207, 553692.91, "2025-06-30");
  assert.equal(listarFilaAprovacoes(db, lia)[0].alcada_usuario_na_assinatura_pct, 10);
  const aprovado = processarDecisaoAprovacao(r.id_contrato, {
    decisao: "aprovar", dt_decisao: "2025-07-01",
  }, lia);
  assert.equal(aprovado.situacao_contrato, "Ativo");
  assert.equal(consultarPainel(db).alcadas.irregulares.length, 31);
});
