import assert from "node:assert/strict";
import { it } from "node:test";
import { DecisaoAprovacaoSchema } from "@/lib/domain/aprovacoes";
import { RegistrarDistratoSchema } from "@/lib/domain/distratos";
import { RegistrarVendaSchema } from "@/lib/domain/vendas";

const venda = {
  id_unidade: 22,
  valor_contrato: 500000,
  forma_pagamento: "À vista",
  modo_cliente: "existente",
  id_pessoa: 1,
};

it("aceita ano bissexto e rejeita datas inexistentes em todas as operações", () => {
  for (const data of ["2024-02-29", "2026-02-29", "2026-02-30", "2026-11-31"]) {
    const valida = data === "2024-02-29";
    assert.equal(RegistrarVendaSchema.safeParse({ ...venda, dt_assinatura: data }).success, valida);
    const decisao = DecisaoAprovacaoSchema.safeParse({ decisao: "aprovar", dt_decisao: data });
    assert.equal(decisao.success, valida);
    assert.equal(RegistrarDistratoSchema.safeParse({ dt_distrato: data }).success, valida);
  }
});

it("rejeita valores de venda que seriam gravados como zero", () => {
  assert.ok(RegistrarVendaSchema.safeParse(venda).success);
  assert.ok(!RegistrarVendaSchema.safeParse({ ...venda, valor_contrato: 0.001 }).success);
});
