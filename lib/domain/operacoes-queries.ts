import type { DatabaseSync } from "node:sqlite";
import { plainRows } from "@/lib/db/connection";
import { formatDateBR, formatPct, formatPerfilLabel } from "@/lib/formatters";
import { listarPoliticasDesconto, obterAlcadaNaData, perfilMinimoExigidoNaData } from "./alcada";
import type { UsuarioPublico } from "./auth";

export function obterCatalogoOperacional(db: DatabaseSync) {
  const projetos = plainRows(
    db
      .prepare(
        `SELECT
          p.id_projeto,
          p.nome,
          p.cidade,
          p.uf,
          p.fase,
          p.segmento,
          p.regime_canonico,
          p.dt_entrega_prevista,
          SUM(CASE WHEN u.situacao_efetiva = 'Disponível' THEN 1 ELSE 0 END) AS unidades_disponiveis,
          COUNT(u.id_unidade) AS total_unidades
         FROM vw_projeto_canonico p
         LEFT JOIN vw_unidade_canonica u ON u.id_projeto = p.id_projeto
         GROUP BY p.id_projeto
         ORDER BY p.id_projeto ASC`
      )
      .all()
  );

  const unidadesDisponiveis = plainRows(
    db
      .prepare(
        `SELECT
          id_unidade,
          id_projeto,
          nome_projeto,
          fase_projeto,
          bloco,
          numero,
          tipologia,
          area_m2,
          preco_tabela,
          identificador_completo,
          flag_divergencia_legado,
          situacao_bruta
         FROM vw_unidade_canonica
         WHERE situacao_efetiva = 'Disponível'
         ORDER BY id_projeto ASC, bloco ASC, numero ASC, id_unidade ASC`
      )
      .all()
  );

  const corretoresAtivos = plainRows(
    db
      .prepare(
        `SELECT id_corretor, nome, imobiliaria
         FROM corretor
         WHERE ativo = 1
         ORDER BY nome ASC`
      )
      .all()
  );

  const politicas = listarPoliticasDesconto(db);

  const origensClientes = db
    .prepare("SELECT DISTINCT origem FROM pessoa WHERE origem IS NOT NULL ORDER BY origem ASC")
    .all()
    .map((r) => String((r as { origem: string }).origem));

  return {
    projetos,
    unidades_disponiveis: unidadesDisponiveis,
    corretores_ativos: corretoresAtivos,
    politicas_desconto: politicas,
    origens_clientes: origensClientes,
  };
}

export function buscarPessoasCanonicas(db: DatabaseSync, termo = "", limite = 40) {
  const lim = Math.min(Math.max(limite, 1), 100);
  const q = termo.trim().toLowerCase();
  const digits = termo.replace(/\D+/g, "");

  if (!q) {
    return plainRows(
      db
        .prepare(
          `SELECT
            id_pessoa_canonico AS id_pessoa,
            nome_canonico AS nome,
            cpf_canonico AS cpf,
            telefone,
            cidade,
            uf,
            qtd_cadastros_cluster
           FROM vw_pessoa_canonica
           WHERE eh_representante_canonico = 1
           ORDER BY nome_canonico ASC
           LIMIT ?`
        )
        .all(lim)
    );
  }

  const likeText = `%${q}%`;
  const likeDigits = digits.length >= 3 ? `%${digits}%` : "__NO_MATCH__";

  return plainRows(
    db
      .prepare(
        `SELECT
          id_pessoa_canonico AS id_pessoa,
          nome_canonico AS nome,
          cpf_canonico AS cpf,
          telefone,
          cidade,
          uf,
          qtd_cadastros_cluster
         FROM vw_pessoa_canonica
         WHERE eh_representante_canonico = 1
           AND (
             LOWER(nome_canonico) LIKE ?
             OR nome_limpo LIKE ?
             OR COALESCE(cpf_canonico, '') LIKE ?
             OR COALESCE(tel_limpo, '') LIKE ?
             OR CAST(id_pessoa_canonico AS TEXT) = ?
           )
         ORDER BY nome_canonico ASC
         LIMIT ?`
      )
      .all(likeText, likeText, likeDigits, likeDigits, q.replace(/^#/, ""), lim)
  );
}

export function listarFilaAprovacoes(db: DatabaseSync, usuario: UsuarioPublico) {
  const rows = db
    .prepare(
      `SELECT
        id_contrato,
        id_unidade,
        id_projeto,
        nome_projeto,
        identificador_unidade,
        id_pessoa_canonico,
        nome_cliente,
        cpf_cliente,
        nome_corretor,
        imobiliaria_corretor,
        registrado_por,
        nome_registrador,
        perfil_registrador,
        dt_assinatura,
        preco_tabela,
        valor_contrato,
        forma_pagamento,
        desconto_rs,
        desconto_pct,
        alcada_registrador_pct
       FROM vw_contrato_canonico
       WHERE situacao_efetiva = 'Aguardando Aprovação'
       ORDER BY dt_assinatura DESC, id_contrato DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const perfilAutorizadoRota = ["gerente_comercial", "diretoria"].includes(usuario.perfil);

  return rows.map((r) => {
    const dtAssinatura = String(r.dt_assinatura);
    const precoTabela = Number(r.preco_tabela);
    const valorContrato = Number(r.valor_contrato);
    const descontoPctRaw = ((precoTabela - valorContrato) / precoTabela) * 100.0;
    const descontoPct = Number(r.desconto_pct);

    const politicaUsuario = obterAlcadaNaData(db, usuario.perfil, dtAssinatura);
    const alcadaUsuarioNaAssinatura = politicaUsuario ? Number(politicaUsuario.desconto_max_pct) : 0;
    const exigido = perfilMinimoExigidoNaData(db, descontoPctRaw, dtAssinatura);

    let podeDecidir = true;
    let motivoBloqueio: string | null = null;

    if (!perfilAutorizadoRota) {
      podeDecidir = false;
      motivoBloqueio = `Seu perfil (${formatPerfilLabel(usuario.perfil)}) possui acesso apenas de leitura à fila de aprovações.`;
    } else if (Number(r.registrado_por) === usuario.id_usuario) {
      podeDecidir = false;
      motivoBloqueio =
        "Segregação de funções: você registrou esta venda e não pode aprová-la nem reprová-la.";
    } else if (alcadaUsuarioNaAssinatura + 1e-9 < descontoPctRaw) {
      podeDecidir = false;
      motivoBloqueio = `Alçada insuficiente em ${formatDateBR(dtAssinatura)}: seu teto era ${formatPct(alcadaUsuarioNaAssinatura)}, mas o desconto solicitado é ${formatPct(descontoPct)} (exige ${exigido ? `${formatPerfilLabel(exigido.perfil)} — até ${formatPct(exigido.teto_pct)}` : "Diretoria"}).`;
    }

    return {
      ...r,
      alcada_usuario_na_assinatura_pct: alcadaUsuarioNaAssinatura,
      perfil_exigido: exigido ? exigido.perfil : "diretoria",
      alcada_exigida_teto_pct: exigido ? exigido.teto_pct : 100,
      pode_decidir: podeDecidir,
      motivo_bloqueio: motivoBloqueio,
    };
  });
}

export function listarContratosAtivosParaDistrato(
  db: DatabaseSync,
  filtros: { id_projeto?: number; busca?: string; limite?: number } = {}
) {
  const conditions: string[] = ["c.elegivel_distrato = 1"];
  const params: Array<string | number> = [];

  if (filtros.id_projeto) {
    conditions.push("c.id_projeto = ?");
    params.push(filtros.id_projeto);
  }

  if (filtros.busca && filtros.busca.trim() !== "") {
    const raw = filtros.busca.trim().toLowerCase();
    const like = `%${raw}%`;
    const digits = raw.replace(/\D+/g, "");
    const likeDigits = digits.length >= 2 ? `%${digits}%` : "__NO_DIGITS__";
    conditions.push(
      `(LOWER(c.nome_cliente) LIKE ?
        OR LOWER(c.identificador_unidade) LIKE ?
        OR LOWER(c.nome_projeto) LIKE ?
        OR COALESCE(c.cpf_cliente, '') LIKE ?
        OR CAST(c.id_contrato AS TEXT) LIKE ?
        OR CAST(c.id_unidade AS TEXT) LIKE ?)`
    );
    params.push(like, like, like, likeDigits, `%${raw.replace(/^#/, "")}%`, `%${raw.replace(/^#/, "")}%`);
  }

  const limite = Math.min(Math.max(filtros.limite ?? 80, 1), 250);

  const totalElegiveisRow = db
    .prepare("SELECT COUNT(*) AS total FROM vw_contrato_canonico WHERE elegivel_distrato = 1")
    .get() as { total: number };

  const contratos = plainRows(
    db
      .prepare(
        `WITH resumo_parcelas AS (
          SELECT
            id_contrato,
            COUNT(*) AS total_parcelas,
            SUM(CASE WHEN saldo_aberto > 0 THEN 1 ELSE 0 END) AS qtd_parcelas_abertas,
            ROUND(COALESCE(SUM(saldo_aberto), 0.0), 2) AS saldo_aberto_rs,
            ROUND(COALESCE(SUM(CASE WHEN em_atraso_gt30 = 1 THEN saldo_aberto ELSE 0.0 END), 0.0), 2) AS atraso_gt30_rs
          FROM vw_parcela_canonica
          WHERE venda_vigente = 1
          GROUP BY id_contrato
        )
        SELECT
          c.id_contrato,
          c.id_unidade,
          c.id_projeto,
          c.nome_projeto,
          c.identificador_unidade,
          c.id_pessoa_canonico,
          c.nome_cliente,
          c.cpf_cliente,
          c.dt_assinatura,
          c.preco_tabela,
          c.valor_contrato,
          c.desconto_pct,
          c.forma_pagamento,
          c.situacao_efetiva,
          u.qtd_contratos_vigentes,
          u.flag_venda_dupla,
          COALESCE(rp.total_parcelas, 0) AS total_parcelas,
          COALESCE(rp.qtd_parcelas_abertas, 0) AS qtd_parcelas_abertas,
          COALESCE(rp.saldo_aberto_rs, 0.0) AS saldo_aberto_rs,
          COALESCE(rp.atraso_gt30_rs, 0.0) AS atraso_gt30_rs
        FROM vw_contrato_canonico c
        JOIN vw_unidade_canonica u ON u.id_unidade = c.id_unidade
        LEFT JOIN resumo_parcelas rp ON rp.id_contrato = c.id_contrato
        WHERE ${conditions.join(" AND ")}
        ORDER BY u.flag_venda_dupla DESC, c.dt_assinatura DESC, c.id_contrato DESC
        LIMIT ?`
      )
      .all(...params, limite)
  );

  return {
    total_ativos_elegiveis: Number(totalElegiveisRow.total),
    contratos,
  };
}
