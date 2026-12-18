import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import { POST as loginHandler } from "@/app/api/auth/login/route";
import { GET as meHandler } from "@/app/api/auth/me/route";
import { GET as vendasGetHandler, POST as vendasPostHandler } from "@/app/api/vendas/route";
import { POST as aprovacaoPostHandler } from "@/app/api/aprovacoes/[id]/route";
import { POST as distratoPostHandler } from "@/app/api/distratos/[id]/route";
import { GET as historicoGetHandler } from "@/app/api/historico/route";
import { DEFAULT_DB_PATH, SEED_DB_PATH } from "@/lib/db/bootstrap";
import { closeWriteConnection, getDb } from "@/lib/db/connection";
import { closeReadOnlyConnection, getReadOnlyDb } from "@/lib/db/connection-readonly";

function fileSha256(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie");
  assert.ok(setCookie, "Cabeçalho Set-Cookie ausente na resposta de login");
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  return setCookie.split(";")[0];
}

async function loginAs(email: string, senha = "muirapiranga2026") {
  const req = new Request("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, senha }),
  });
  const res = await loginHandler(req);
  const body = await res.json();
  return { res, body, cookie: res.ok ? extractSessionCookie(res) : "" };
}

function jsonRequest(url: string, method: string, cookie?: string, payload?: unknown): Request {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  if (payload !== undefined) headers["content-type"] = "application/json";
  return new Request(url, {
    method,
    headers,
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });
}

describe("Fase 2 — Núcleo Operacional, Views Canônicas, RBAC e Integridade (Muirapiranga)", () => {
  let tmpDir = "";
  let tmpDbPath = "";
  let seedHashBefore: string | null = null;
  let mainDbHashBefore: string | null = null;

  before(() => {
    seedHashBefore = fileSha256(SEED_DB_PATH);
    mainDbHashBefore = fileSha256(DEFAULT_DB_PATH);

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "muirapiranga-test-"));
    tmpDbPath = path.join(tmpDir, "muirapiranga_test.db");
    fs.copyFileSync(SEED_DB_PATH, tmpDbPath);
    process.env.MUIRAPIRANGA_DB_PATH = tmpDbPath;
  });

  after(() => {
    closeReadOnlyConnection();
    closeWriteConnection();
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    // Garante que nem o seed nem o banco principal foram tocados pelos testes
    assert.equal(fileSha256(SEED_DB_PATH), seedHashBefore, "O arquivo seed original foi alterado!");
    assert.equal(
      fileSha256(DEFAULT_DB_PATH),
      mainDbHashBefore,
      "O banco operacional principal foi alterado durante os testes!"
    );
  });

  it("1. Integridade dos 34.075 registros históricos preservados após bootstrap + conexão ReadOnly", () => {
    const db = getDb();
    const ro = getReadOnlyDb();

    const contagens = ro
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM projeto) AS projeto,
          (SELECT COUNT(*) FROM unidade) AS unidade,
          (SELECT COUNT(*) FROM pessoa) AS pessoa,
          (SELECT COUNT(*) FROM corretor) AS corretor,
          (SELECT COUNT(*) FROM usuario) AS usuario,
          (SELECT COUNT(*) FROM politica_desconto) AS politica_desconto,
          (SELECT COUNT(*) FROM contrato) AS contrato,
          (SELECT COUNT(*) FROM parcela) AS parcela`
      )
      .get() as Record<string, number>;

    assert.equal(Number(contagens.projeto), 14);
    assert.equal(Number(contagens.unidade), 2200);
    assert.equal(Number(contagens.pessoa), 1587);
    assert.equal(Number(contagens.corretor), 24);
    assert.equal(Number(contagens.usuario), 6);
    assert.equal(Number(contagens.politica_desconto), 5);
    assert.equal(Number(contagens.contrato), 1528);
    assert.equal(Number(contagens.parcela), 28711);

    const somaTotal = Object.values(contagens).reduce((acc, v) => acc + Number(v), 0);
    assert.equal(somaTotal, 34075);

    // Conexão física readOnly deve rejeitar qualquer escrita no motor SQLite
    assert.throws(() => {
      ro.exec("DELETE FROM historico_auditoria;");
    }, /readonly|read-only|attempt to write/i);

    assert.ok(db);
  });

  it("2. Paridade exata das 5 Views SQL Canônicas com todos os números do gabarito oficial", () => {
    const ro = getReadOnlyDb();

    // View 1: vw_projeto_canonico
    const regimes = ro
      .prepare(
        "SELECT regime_canonico, COUNT(*) AS qtd FROM vw_projeto_canonico GROUP BY regime_canonico ORDER BY qtd DESC"
      )
      .all() as Array<{ regime_canonico: string; qtd: number }>;
    assert.deepEqual(
      regimes.map((r) => ({ regime_canonico: r.regime_canonico, qtd: Number(r.qtd) })),
      [
        { regime_canonico: "SPE", qtd: 7 },
        { regime_canonico: "Associação", qtd: 5 },
        { regime_canonico: "Consórcio", qtd: 2 },
      ]
    );

    // View 2: vw_pessoa_canonica (ponte CPF nulo + preservação de homônimos + Pergunta 2)
    const resumoPessoas = ro
      .prepare(
        `SELECT
          COUNT(*) AS total_bruto,
          COUNT(DISTINCT id_pessoa_canonico) AS pessoas_distintas,
          SUM(teve_ponte_cpf_nulo) AS pontes_cpf_nulo
         FROM vw_pessoa_canonica`
      )
      .get() as Record<string, number>;
    assert.equal(Number(resumoPessoas.total_bruto), 1587);
    assert.equal(Number(resumoPessoas.pessoas_distintas), 1522);
    assert.equal(Number(resumoPessoas.pontes_cpf_nulo), 25);

    // Confirma que os 22 pares de homônimos reais permanecem separados (44 pessoas distintas)
    const homonimosPreservados = ro
      .prepare(
        `SELECT COUNT(*) AS pares_homonimos FROM (
          SELECT nome_limpo
          FROM vw_pessoa_canonica
          WHERE eh_representante_canonico = 1
          GROUP BY nome_limpo
          HAVING COUNT(*) = 2
        )`
      )
      .get() as { pares_homonimos: number };
    assert.equal(Number(homonimosPreservados.pares_homonimos), 22);

    const pergunta2 = ro
      .prepare(
        `WITH compras AS (
          SELECT id_pessoa_canonico, COUNT(DISTINCT id_unidade) AS qtd_unid
          FROM vw_contrato_canonico
          WHERE venda_vigente = 1
          GROUP BY id_pessoa_canonico
        )
        SELECT
          COUNT(*) AS compradores_distintos,
          SUM(CASE WHEN qtd_unid > 1 THEN 1 ELSE 0 END) AS multi_compradores
        FROM compras`
      )
      .get() as Record<string, number>;
    assert.equal(Number(pergunta2.compradores_distintos), 1314);
    assert.equal(Number(pergunta2.multi_compradores), 79);

    // View 3: vw_contrato_canonico (Vigência + Pergunta 3 — Auditoria de Alçada)
    const resumoContratos = ro
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(venda_vigente) AS vigentes_limpos,
          SUM(elegivel_distrato) AS ativos_elegiveis_distrato,
          SUM(CASE WHEN situacao_efetiva = 'Distratado' THEN 1 ELSE 0 END) AS distratados,
          SUM(eh_irregular_alcada) AS irregulares,
          ROUND(SUM(CASE WHEN eh_irregular_alcada = 1 THEN desconto_rs ELSE 0 END), 2) AS desconto_total_irregulares,
          ROUND(SUM(desconto_excedente_registrador_rs), 2) AS excedente_registrador,
          ROUND(SUM(desconto_excedente_maior_alcada_valida_rs), 2) AS excedente_maior_alcada_valida,
          SUM(flag_erro_escala_10x) AS erros_10x
         FROM vw_contrato_canonico`
      )
      .get() as Record<string, number>;

    assert.equal(Number(resumoContratos.total), 1528);
    assert.equal(Number(resumoContratos.vigentes_limpos), 1405);
    assert.equal(Number(resumoContratos.ativos_elegiveis_distrato), 1260);
    assert.equal(Number(resumoContratos.distratados), 123);
    assert.equal(Number(resumoContratos.irregulares), 31);
    assert.equal(Number(resumoContratos.desconto_total_irregulares), 1094007.9);
    assert.equal(Number(resumoContratos.excedente_registrador), 533626.58);
    assert.equal(Number(resumoContratos.excedente_maior_alcada_valida), 306718.48);
    assert.equal(Number(resumoContratos.erros_10x), 3);

    // View 4: vw_unidade_canonica
    const unidadesMap = Object.fromEntries(
      (
        ro
          .prepare(
            "SELECT situacao_efetiva, COUNT(*) AS qtd FROM vw_unidade_canonica GROUP BY situacao_efetiva"
          )
          .all() as Array<{ situacao_efetiva: string; qtd: number }>
      ).map((r) => [r.situacao_efetiva, Number(r.qtd)])
    );
    assert.deepEqual(unidadesMap, {
      Vendida: 1399,
      Disponível: 674,
      Permuta: 72,
      Reservada: 55,
    });

    // View 5: vw_parcela_canonica (Deduplicação dos 15 clones + Pergunta 1 — Inadimplência > 30d)
    const pergunta1 = ro
      .prepare(
        `SELECT
          COUNT(*) AS total_dedup,
          SUM(CASE WHEN venda_vigente = 1 THEN 1 ELSE 0 END) AS vigentes_dedup,
          SUM(teve_clone_deduplicado) AS clones_eliminados,
          ROUND(SUM(CASE WHEN em_atraso_gt30 = 1 THEN saldo_aberto ELSE 0 END), 2) AS atraso_gt30_rs,
          SUM(em_atraso_gt30) AS qtd_parcelas_gt30,
          COUNT(DISTINCT CASE WHEN em_atraso_gt30 = 1 THEN id_pessoa_canonico END) AS clientes_gt30,
          ROUND(SUM(saldo_aberto), 2) AS carteira_aberta_total_rs,
          ROUND((SUM(CASE WHEN em_atraso_gt30 = 1 THEN saldo_aberto ELSE 0 END) / SUM(saldo_aberto)) * 100.0, 2) AS pct_carteira_aberta,
          ROUND((SUM(CASE WHEN em_atraso_gt30 = 1 THEN saldo_aberto ELSE 0 END) / SUM(CASE WHEN vencida_ate_ref = 1 THEN saldo_aberto ELSE 0 END)) * 100.0, 2) AS pct_carteira_vencida
         FROM vw_parcela_canonica`
      )
      .get() as Record<string, number>;

    assert.equal(Number(pergunta1.total_dedup), 28696);
    assert.equal(Number(pergunta1.vigentes_dedup), 25906);
    assert.equal(Number(pergunta1.clones_eliminados), 15);
    assert.equal(Number(pergunta1.atraso_gt30_rs), 12373031.36);
    assert.equal(Number(pergunta1.qtd_parcelas_gt30), 431);
    assert.equal(Number(pergunta1.clientes_gt30), 139);
    assert.equal(Number(pergunta1.carteira_aberta_total_rs), 399935644.2);
    assert.equal(Number(pergunta1.pct_carteira_aberta), 3.09);
    assert.equal(Number(pergunta1.pct_carteira_vencida), 92.01);
  });

  it("3. Login bloqueia usuário inativo (Davi Lessa), rotas sem cookie retornam 401 e RBAC retorna 403", async () => {
    // Usuário inativo Davi Lessa (id_usuario = 6, ativo = 0)
    const davi = await loginAs("davi.lessa@muirapiranga-case.com.br");
    assert.equal(davi.res.status, 403);
    assert.equal(davi.body.code, "USUARIO_INATIVO");

    // Senha errada -> 401
    const senhaErrada = await loginAs("carla.menezes@muirapiranga-case.com.br", "senha_errada");
    assert.equal(senhaErrada.res.status, 401);

    // Rotas sem cookie -> 401
    const resMeSemCookie = await meHandler(jsonRequest("http://localhost:3000/api/auth/me", "GET"));
    assert.equal(resMeSemCookie.status, 401);

    const resVendasSemCookie = await vendasPostHandler(
      jsonRequest("http://localhost:3000/api/vendas", "POST", undefined, {})
    );
    assert.equal(resVendasSemCookie.status, 401);

    const resHistSemCookie = await historicoGetHandler(
      jsonRequest("http://localhost:3000/api/historico", "GET")
    );
    assert.equal(resHistSemCookie.status, 401);

    // Perfil financeiro (Bia Fontes) autentica normalmente, mas recebe 403 ao tentar vender ou aprovar
    const bia = await loginAs("bia.fontes@muirapiranga-case.com.br");
    assert.equal(bia.res.status, 200);

    const resFinVenda = await vendasPostHandler(
      jsonRequest("http://localhost:3000/api/vendas", "POST", bia.cookie, {
        id_unidade: 1,
        valor_contrato: 400000,
        forma_pagamento: "À vista",
        modo_cliente: "existente",
        id_pessoa: 1,
      })
    );
    assert.equal(resFinVenda.status, 403);

    const resFinAprov = await aprovacaoPostHandler(
      jsonRequest("http://localhost:3000/api/aprovacoes/1", "POST", bia.cookie, {
        decisao: "aprovar",
      }),
      { params: Promise.resolve({ id: "1" }) }
    );
    assert.equal(resFinAprov.status, 403);

    // Perfil comercial (Carla) recebe 403 ao tentar distratar
    const carla = await loginAs("carla.menezes@muirapiranga-case.com.br");
    assert.equal(carla.res.status, 200);
    const resComDistrato = await distratoPostHandler(
      jsonRequest("http://localhost:3000/api/distratos/1", "POST", carla.cookie, {
        dt_distrato: "2026-11-30",
      }),
      { params: Promise.resolve({ id: "1" }) }
    );
    assert.equal(resComDistrato.status, 403);
  });

  it("4. Alçada temporal: venda de 4% por comercial nasce Ativo em 2025-06-15 (teto 5%) e Aguardando Aprovação em 2026-11-30 (teto 3%)", async () => {
    const carla = await loginAs("carla.menezes@muirapiranga-case.com.br");
    const db = getDb();

    const unidadesDisp = db
      .prepare(
        "SELECT id_unidade, preco_tabela FROM vw_unidade_canonica WHERE situacao_efetiva = 'Disponível' ORDER BY id_unidade ASC LIMIT 2"
      )
      .all() as Array<{ id_unidade: number; preco_tabela: number }>;
    assert.equal(unidadesDisp.length, 2);

    // Caso 1: 4% de desconto em 2025-06-15 (teto comercial era 5,0%) -> Nasce Ativo / Vendida
    const u1 = unidadesDisp[0];
    const valor4PctU1 = Math.round(u1.preco_tabela * 0.96 * 100) / 100;

    const resAntesCorte = await vendasPostHandler(
      jsonRequest("http://localhost:3000/api/vendas", "POST", carla.cookie, {
        id_unidade: u1.id_unidade,
        dt_assinatura: "2025-06-15",
        valor_contrato: valor4PctU1,
        forma_pagamento: "À vista",
        id_corretor: 1,
        modo_cliente: "existente",
        id_pessoa: 10,
      })
    );
    const bodyAntes = await resAntesCorte.json();
    assert.equal(resAntesCorte.status, 201);
    assert.equal(bodyAntes.resultado.situacao_contrato, "Ativo");
    assert.equal(bodyAntes.resultado.situacao_unidade, "Vendida");
    assert.equal(bodyAntes.resultado.alcada_aplicada_pct, 5.0);
    assert.equal(bodyAntes.resultado.qtd_parcelas_geradas, 1);

    // Caso 2: 4% de desconto em 2026-11-30 (teto comercial caiu para 3,0%) -> Nasce Aguardando Aprovação / Reservada
    const u2 = unidadesDisp[1];
    const valor4PctU2 = Math.round(u2.preco_tabela * 0.96 * 100) / 100;

    const resDepoisCorte = await vendasPostHandler(
      jsonRequest("http://localhost:3000/api/vendas", "POST", carla.cookie, {
        id_unidade: u2.id_unidade,
        dt_assinatura: "2026-11-30",
        valor_contrato: valor4PctU2,
        forma_pagamento: "Financiamento bancário",
        id_corretor: 1,
        modo_cliente: "existente",
        id_pessoa: 11,
      })
    );
    const bodyDepois = await resDepoisCorte.json();
    assert.equal(resDepoisCorte.status, 201);
    assert.equal(bodyDepois.resultado.situacao_contrato, "Aguardando Aprovação");
    assert.equal(bodyDepois.resultado.situacao_unidade, "Reservada");
    assert.equal(bodyDepois.resultado.alcada_aplicada_pct, 3.0);
    assert.equal(bodyDepois.resultado.qtd_parcelas_geradas, 0);
  });

  it("5. Segregação de funções e alçada: bloqueia autoaprovação e gerente_comercial em desconto de 9% pós-jul/2025 (aprovar e reprovar)", async () => {
    const carla = await loginAs("carla.menezes@muirapiranga-case.com.br"); // comercial (3%)
    const lia = await loginAs("lia.nogueira@muirapiranga-case.com.br"); // gerente_comercial (8%)
    const otavio = await loginAs("otavio.prado@muirapiranga-case.com.br"); // diretoria (100%)
    const db = getDb();

    const unidades = db
      .prepare(
        "SELECT id_unidade, preco_tabela FROM vw_unidade_canonica WHERE situacao_efetiva = 'Disponível' ORDER BY id_unidade ASC LIMIT 2"
      )
      .all() as Array<{ id_unidade: number; preco_tabela: number }>;

    // 5.A — Lia (gerente_comercial, teto 8%) registra venda com 9% -> nasce Aguardando Aprovação
    const uAuto = unidades[0];
    const valor9PctAuto = Math.round(uAuto.preco_tabela * 0.91 * 100) / 100;
    const vendaLiaRes = await vendasPostHandler(
      jsonRequest("http://localhost:3000/api/vendas", "POST", lia.cookie, {
        id_unidade: uAuto.id_unidade,
        dt_assinatura: "2026-11-30",
        valor_contrato: valor9PctAuto,
        forma_pagamento: "À vista",
        id_corretor: null,
        modo_cliente: "existente",
        id_pessoa: 12,
      })
    );
    const vendaLiaBody = await vendaLiaRes.json();
    assert.equal(vendaLiaRes.status, 201);
    const idContratoLia = String(vendaLiaBody.resultado.id_contrato);

    // Lia tentando autoaprovar -> 403 AUTOAPROVACAO_BLOQUEADA
    const autoAprov = await aprovacaoPostHandler(
      jsonRequest(`http://localhost:3000/api/aprovacoes/${idContratoLia}`, "POST", lia.cookie, {
        decisao: "aprovar",
      }),
      { params: Promise.resolve({ id: idContratoLia }) }
    );
    assert.equal(autoAprov.status, 403);
    assert.equal((await autoAprov.json()).code, "AUTOAPROVACAO_BLOQUEADA");

    // Lia tentando autorreprovar -> 403 AUTOAPROVACAO_BLOQUEADA
    const autoReprov = await aprovacaoPostHandler(
      jsonRequest(`http://localhost:3000/api/aprovacoes/${idContratoLia}`, "POST", lia.cookie, {
        decisao: "reprovar",
      }),
      { params: Promise.resolve({ id: idContratoLia }) }
    );
    assert.equal(autoReprov.status, 403);
    assert.equal((await autoReprov.json()).code, "AUTOAPROVACAO_BLOQUEADA");

    // 5.B — Carla (comercial) registra venda com 9% em 2026-11-30
    const u9 = unidades[1];
    const valor9PctCarla = Math.round(u9.preco_tabela * 0.91 * 100) / 100;
    const vendaCarlaRes = await vendasPostHandler(
      jsonRequest("http://localhost:3000/api/vendas", "POST", carla.cookie, {
        id_unidade: u9.id_unidade,
        dt_assinatura: "2026-11-30",
        valor_contrato: valor9PctCarla,
        forma_pagamento: "Direto com a incorporadora",
        id_corretor: 2,
        modo_cliente: "existente",
        id_pessoa: 15,
      })
    );
    const idContrato9 = String((await vendaCarlaRes.json()).resultado.id_contrato);

    // Lia (gerente_comercial, teto 8%) NÃO pode aprovar NEM reprovar venda de 9% -> 403 ALCADA_INSUFICIENTE
    const liaAprov9 = await aprovacaoPostHandler(
      jsonRequest(`http://localhost:3000/api/aprovacoes/${idContrato9}`, "POST", lia.cookie, {
        decisao: "aprovar",
      }),
      { params: Promise.resolve({ id: idContrato9 }) }
    );
    assert.equal(liaAprov9.status, 403);
    assert.equal((await liaAprov9.json()).code, "ALCADA_INSUFICIENTE");

    const liaReprov9 = await aprovacaoPostHandler(
      jsonRequest(`http://localhost:3000/api/aprovacoes/${idContrato9}`, "POST", lia.cookie, {
        decisao: "reprovar",
      }),
      { params: Promise.resolve({ id: idContrato9 }) }
    );
    assert.equal(liaReprov9.status, 403);
    assert.equal((await liaReprov9.json()).code, "ALCADA_INSUFICIENTE");

    // Otávio (diretoria, teto 100%) aprova idContrato9 (vira Ativo/Vendida) e reprova idContratoLia (volta p/ Disponível)
    const dirAprov = await aprovacaoPostHandler(
      jsonRequest(`http://localhost:3000/api/aprovacoes/${idContrato9}`, "POST", otavio.cookie, {
        decisao: "aprovar",
        observacao: "Aprovado pela Diretoria",
      }),
      { params: Promise.resolve({ id: idContrato9 }) }
    );
    const dirAprovBody = await dirAprov.json();
    assert.equal(dirAprov.status, 200);
    assert.equal(dirAprovBody.resultado.situacao_contrato, "Ativo");
    assert.equal(dirAprovBody.resultado.situacao_unidade, "Vendida");
    assert.ok(dirAprovBody.resultado.qtd_parcelas_geradas > 1);

    // Verifica que a unidade aprovada ficou efetivamente Vendida e soma das parcelas fecha 100%
    const somaParc = db
      .prepare("SELECT ROUND(SUM(valor_parcela), 2) AS s FROM parcela WHERE id_contrato = ?")
      .get(Number(idContrato9)) as { s: number };
    assert.equal(Number(somaParc.s), valor9PctCarla);

    const dirReprov = await aprovacaoPostHandler(
      jsonRequest(`http://localhost:3000/api/aprovacoes/${idContratoLia}`, "POST", otavio.cookie, {
        decisao: "reprovar",
        observacao: "Margem abaixo do piso do projeto",
      }),
      { params: Promise.resolve({ id: idContratoLia }) }
    );
    const dirReprovBody = await dirReprov.json();
    assert.equal(dirReprov.status, 200);
    assert.equal(dirReprovBody.resultado.situacao_contrato, "Reprovado");
    assert.equal(dirReprovBody.resultado.situacao_unidade, "Disponível");

    const unidAposReprov = db
      .prepare("SELECT situacao_efetiva FROM vw_unidade_canonica WHERE id_unidade = ?")
      .get(uAuto.id_unidade) as { situacao_efetiva: string };
    assert.equal(unidAposReprov.situacao_efetiva, "Disponível");
  });

  it("6. Bloqueio de venda dupla (409) em unidade vendida, reservada, permuta, aguardando aprovação e nas 8 inconsistentes do legado", async () => {
    const carla = await loginAs("carla.menezes@muirapiranga-case.com.br");
    const db = getDb();

    // (a) Unidade Vendida comum
    const uVendida = db
      .prepare(
        "SELECT id_unidade, preco_tabela FROM vw_unidade_canonica WHERE situacao_efetiva = 'Vendida' AND situacao_norm = 'Vendida' LIMIT 1"
      )
      .get() as { id_unidade: number; preco_tabela: number };

    // (b) Unidade Reservada comercial legada (sem contrato pendente)
    const uReservada = db
      .prepare(
        "SELECT id_unidade, preco_tabela FROM vw_unidade_canonica WHERE situacao_efetiva = 'Reservada' AND qtd_contratos_pendentes = 0 LIMIT 1"
      )
      .get() as { id_unidade: number; preco_tabela: number };

    // (c) Unidade em Permuta
    const uPermuta = db
      .prepare(
        "SELECT id_unidade, preco_tabela FROM vw_unidade_canonica WHERE situacao_efetiva = 'Permuta' LIMIT 1"
      )
      .get() as { id_unidade: number; preco_tabela: number };

    // (d) Unidade com venda Aguardando Aprovação (criada no teste 4)
    const uPendente = db
      .prepare(
        "SELECT id_unidade, preco_tabela FROM vw_unidade_canonica WHERE qtd_contratos_pendentes > 0 LIMIT 1"
      )
      .get() as { id_unidade: number; preco_tabela: number };

    // (e) Uma das 8 unidades inconsistentes do legado (unidade.situacao = 'Disponível', mas contrato Ativo vigente, ex.: id_unidade = 202)
    const uInconsistenteLegado = db
      .prepare(
        "SELECT id_unidade, preco_tabela, situacao_norm, situacao_efetiva FROM vw_unidade_canonica WHERE id_unidade = 202"
      )
      .get() as {
      id_unidade: number;
      preco_tabela: number;
      situacao_norm: string;
      situacao_efetiva: string;
    };
    assert.equal(uInconsistenteLegado.situacao_norm, "Disponível");
    assert.equal(uInconsistenteLegado.situacao_efetiva, "Vendida");

    for (const alvo of [uVendida, uReservada, uPermuta, uPendente, uInconsistenteLegado]) {
      const res = await vendasPostHandler(
        jsonRequest("http://localhost:3000/api/vendas", "POST", carla.cookie, {
          id_unidade: alvo.id_unidade,
          dt_assinatura: "2026-11-30",
          valor_contrato: alvo.preco_tabela,
          forma_pagamento: "À vista",
          modo_cliente: "existente",
          id_pessoa: 20,
        })
      );
      assert.equal(
        res.status,
        409,
        `Unidade #${alvo.id_unidade} deveria retornar HTTP 409 ao tentar revender`
      );
    }

    // Proteção contra erro 10x (> 2x preco_tabela) -> HTTP 422
    const uDisp = db
      .prepare(
        "SELECT id_unidade, preco_tabela FROM vw_unidade_canonica WHERE situacao_efetiva = 'Disponível' LIMIT 1"
      )
      .get() as { id_unidade: number; preco_tabela: number };

    const res10x = await vendasPostHandler(
      jsonRequest("http://localhost:3000/api/vendas", "POST", carla.cookie, {
        id_unidade: uDisp.id_unidade,
        dt_assinatura: "2026-11-30",
        valor_contrato: uDisp.preco_tabela * 10,
        forma_pagamento: "À vista",
        modo_cliente: "existente",
        id_pessoa: 20,
        confirmar_acima_tabela: true,
      })
    );
    assert.equal(res10x.status, 422);
    assert.equal((await res10x.json()).code, "VALOR_ABSURDO_10X");
  });

  it("7. Distrato em contrato normal devolve unidade para Disponível e suspende parcelas; distrato em venda dupla legada mantém Vendida", async () => {
    const carla = await loginAs("carla.menezes@muirapiranga-case.com.br");
    const bia = await loginAs("bia.fontes@muirapiranga-case.com.br"); // financeiro pode distratar
    const db = getDb();

    // 7.A — Cria venda direta À vista com cliente novo (CPF fictício sem módulo 11 válido) e distrata em seguida
    const uLivre = db
      .prepare(
        "SELECT id_unidade, preco_tabela FROM vw_unidade_canonica WHERE situacao_efetiva = 'Disponível' ORDER BY id_unidade DESC LIMIT 1"
      )
      .get() as { id_unidade: number; preco_tabela: number };

    const resNovaVenda = await vendasPostHandler(
      jsonRequest("http://localhost:3000/api/vendas", "POST", carla.cookie, {
        id_unidade: uLivre.id_unidade,
        dt_assinatura: "2026-11-20",
        valor_contrato: Math.round(uLivre.preco_tabela * 0.98 * 100) / 100,
        forma_pagamento: "À vista",
        id_corretor: 3,
        modo_cliente: "novo",
        novo_cliente: {
          nome: "Cliente Fictício Teste Fase Dois",
          cpf: "999.888.777-12", // DV inválido módulo 11 proposital — deve ser aceito!
          telefone: "(91) 99123-4567",
          cidade: "Belém",
          uf: "PA",
          origem: "Site",
        },
      })
    );
    const bodyNovaVenda = await resNovaVenda.json();
    assert.equal(resNovaVenda.status, 201);
    const idContratoNovo = Number(bodyNovaVenda.resultado.id_contrato);

    // Distrato com data anterior à assinatura deve falhar com 422
    const resDataInvalida = await distratoPostHandler(
      jsonRequest(`http://localhost:3000/api/distratos/${idContratoNovo}`, "POST", bia.cookie, {
        dt_distrato: "2026-11-10",
      }),
      { params: Promise.resolve({ id: String(idContratoNovo) }) }
    );
    assert.equal(resDataInvalida.status, 422);

    // Distrato válido em contrato normal
    const resDistNormal = await distratoPostHandler(
      jsonRequest(`http://localhost:3000/api/distratos/${idContratoNovo}`, "POST", bia.cookie, {
        dt_distrato: "2026-11-30",
        motivo: "Desistência dentro do prazo",
      }),
      { params: Promise.resolve({ id: String(idContratoNovo) }) }
    );
    const bodyDistNormal = await resDistNormal.json();
    assert.equal(resDistNormal.status, 200);
    assert.equal(bodyDistNormal.resultado.situacao_contrato, "Distratado");
    assert.equal(bodyDistNormal.resultado.situacao_unidade, "Disponível");
    assert.equal(bodyDistNormal.resultado.unidade_devolvida_estoque, true);
    assert.equal(bodyDistNormal.resultado.qtd_parcelas_suspensas, 1);

    // Confirma que a parcela não foi apagada, mas marcada com cancelada_distrato = 1 e saldo_aberto = 0
    const parcelaSuspensa = db
      .prepare(
        "SELECT cancelada_distrato, dt_cancelamento, saldo_aberto FROM vw_parcela_canonica WHERE id_contrato = ?"
      )
      .get(idContratoNovo) as {
      cancelada_distrato: number;
      dt_cancelamento: string;
      saldo_aberto: number;
    };
    assert.equal(Number(parcelaSuspensa.cancelada_distrato), 1);
    assert.equal(parcelaSuspensa.dt_cancelamento, "2026-11-30");
    assert.equal(Number(parcelaSuspensa.saldo_aberto), 0);

    // 7.B — Distrato em unidade com venda dupla legada (Unidade #330 possui contratos ativos #464 e #1525)
    const resDistDupla = await distratoPostHandler(
      jsonRequest("http://localhost:3000/api/distratos/1525", "POST", bia.cookie, {
        dt_distrato: "2026-11-30",
        motivo: "Saneamento jurídico de venda dupla legada",
      }),
      { params: Promise.resolve({ id: "1525" }) }
    );
    const bodyDistDupla = await resDistDupla.json();
    assert.equal(resDistDupla.status, 200);
    assert.equal(bodyDistDupla.resultado.situacao_contrato, "Distratado");
    assert.equal(bodyDistDupla.resultado.situacao_unidade, "Vendida");
    assert.equal(bodyDistDupla.resultado.unidade_devolvida_estoque, false);
    assert.deepEqual(bodyDistDupla.resultado.outros_contratos_vigentes_unidade, [464]);

    const unid330 = db
      .prepare("SELECT situacao_bruta, situacao_efetiva FROM vw_unidade_canonica WHERE id_unidade = 330")
      .get() as { situacao_bruta: string; situacao_efetiva: string };
    assert.equal(unid330.situacao_bruta, "Vendida");
    assert.equal(unid330.situacao_efetiva, "Vendida");

    // Consulta histórico e catálogo via API autenticada
    const resHist = await historicoGetHandler(
      jsonRequest("http://localhost:3000/api/historico?acao=DISTRATO", "GET", bia.cookie)
    );
    const histBody = await resHist.json();
    assert.equal(resHist.status, 200);
    assert.ok(histBody.itens.length >= 2);

    const resCat = await vendasGetHandler(
      jsonRequest("http://localhost:3000/api/vendas", "GET", bia.cookie)
    );
    assert.equal(resCat.status, 200);
  });

  it("8. Normalização explícita de acentos maiúsculos no SQLite e alerta preventivo de duplicidade de cliente", async () => {
    const carla = await loginAs("carla.menezes@muirapiranga-case.com.br");
    const db = getDb();

    // Confirma que 100% das linhas com 'DISPONÍVEL' em caixa alta acentuada foram normalizadas para 'Disponível'
    const dispMaiusculo = db
      .prepare(
        `SELECT
          SUM(CASE WHEN situacao_norm = 'Disponível' THEN 1 ELSE 0 END) AS ok,
          SUM(CASE WHEN situacao_norm != 'Disponível' THEN 1 ELSE 0 END) AS falhas
         FROM vw_unidade_canonica
         WHERE situacao_bruta = 'DISPONÍVEL'`
      )
      .get() as { ok: number; falhas: number };
    assert.ok(Number(dispMaiusculo.ok) >= 120);
    assert.equal(Number(dispMaiusculo.falhas), 0);

    const nomesMaiusculosAcentuados = db
      .prepare(
        `SELECT COUNT(*) AS c
         FROM vw_pessoa_canonica
         WHERE (nome_bruto LIKE '%Á%' OR nome_bruto LIKE '%É%' OR nome_bruto LIKE '%Ú%' OR nome_bruto LIKE '%Â%')
           AND (nome_limpo LIKE '%Á%' OR nome_limpo LIKE '%á%' OR nome_limpo LIKE '%É%' OR nome_limpo LIKE '%é%'
                OR nome_limpo LIKE '%Ú%' OR nome_limpo LIKE '%ú%' OR nome_limpo LIKE '%Â%' OR nome_limpo LIKE '%â%')`
      )
      .get() as { c: number };
    assert.equal(Number(nomesMaiusculosAcentuados.c), 0);

    // Alerta preventivo de duplicidade ao tentar cadastrar cliente novo com CPF já existente sem confirmação -> 409
    const pessoaExistente = db
      .prepare(
        "SELECT nome_canonico, cpf_canonico, telefone FROM vw_pessoa_canonica WHERE cpf_canonico IS NOT NULL LIMIT 1"
      )
      .get() as { nome_canonico: string; cpf_canonico: string; telefone: string };

    const uDisp = db
      .prepare(
        "SELECT id_unidade, preco_tabela FROM vw_unidade_canonica WHERE situacao_efetiva = 'Disponível' LIMIT 1"
      )
      .get() as { id_unidade: number; preco_tabela: number };

    const resDup = await vendasPostHandler(
      jsonRequest("http://localhost:3000/api/vendas", "POST", carla.cookie, {
        id_unidade: uDisp.id_unidade,
        dt_assinatura: "2026-11-30",
        valor_contrato: uDisp.preco_tabela,
        forma_pagamento: "À vista",
        modo_cliente: "novo",
        novo_cliente: {
          nome: pessoaExistente.nome_canonico.toUpperCase(),
          cpf: pessoaExistente.cpf_canonico,
          telefone: pessoaExistente.telefone,
          cidade: "Belém",
          uf: "PA",
          origem: "Plantão",
          confirmar_duplicidade_cliente: false,
        },
      })
    );
    assert.equal(resDup.status, 409);
    assert.equal((await resDup.json()).code, "CLIENTE_POSSIVEL_DUPLICADO");
  });
});
