import type { DatabaseSync } from "node:sqlite";
import { plainRows } from "@/lib/db/connection";
import { DATA_REFERENCIA_OFICIAL, formatDateBR, formatPct, formatPerfilLabel, normalizeTextKey } from "@/lib/formatters";
import type { PoliticaDescontoRow } from "./alcada";
import { listarPoliticasDesconto } from "./alcada";
import { calcularDesconto, perfilMinimoExigidoNaData, politicaNaData } from "./desconto";
import type { UsuarioPublico } from "./auth";

export interface ProjetoCatalogo {
  id_projeto: number;
  nome: string;
  cidade: string;
  uf: string;
  fase: string;
  segmento: string;
  regime_canonico: string;
  dt_entrega_prevista: string;
  unidades_disponiveis: number;
  total_unidades: number;
}

export interface UnidadeDisponivel {
  id_unidade: number;
  id_projeto: number;
  nome_projeto: string;
  fase_projeto: string;
  bloco: string;
  numero: string;
  tipologia: string;
  area_m2: number;
  preco_tabela: number;
  identificador_completo: string;
  flag_divergencia_legado: number;
  situacao_bruta: string;
}

export interface CorretorAtivo {
  id_corretor: number;
  nome: string;
  imobiliaria: string;
}

export interface PessoaBusca {
  id_pessoa: number;
  nome: string;
  cpf: string | null;
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  qtd_cadastros_cluster: number;
}

interface ContratoPendente {
  id_contrato: number;
  id_unidade: number;
  id_projeto: number;
  nome_projeto: string;
  identificador_unidade: string;
  id_pessoa_canonico: number;
  nome_cliente: string;
  cpf_cliente: string | null;
  nome_corretor: string | null;
  imobiliaria_corretor: string | null;
  registrado_por: number;
  nome_registrador: string;
  perfil_registrador: string;
  dt_assinatura: string;
  preco_tabela: number;
  valor_contrato: number;
  forma_pagamento: string;
  desconto_rs: number;
  desconto_pct: number;
  alcada_registrador_pct: number;
}

export interface ItemFilaAprovacao extends ContratoPendente {
  alcada_usuario_na_assinatura_pct: number;
  perfil_exigido: string;
  alcada_exigida_teto_pct: number;
  pode_decidir: boolean;
  motivo_bloqueio: string | null;
}

export interface ContratoAtivoItem {
  id_contrato: number;
  id_unidade: number;
  id_projeto: number;
  nome_projeto: string;
  identificador_unidade: string;
  id_pessoa_canonico: number;
  nome_cliente: string;
  cpf_cliente: string | null;
  dt_assinatura: string;
  inicio_vigencia: string;
  preco_tabela: number;
  valor_contrato: number;
  desconto_pct: number;
  forma_pagamento: string;
  situacao_efetiva: string;
  qtd_contratos_vigentes: number;
  flag_venda_dupla: number;
  total_parcelas: number;
  qtd_parcelas_abertas: number;
  saldo_aberto_rs: number;
  atraso_gt30_rs: number;
}

export interface CatalogoData {
  projetos: ProjetoCatalogo[];
  unidades_disponiveis: UnidadeDisponivel[];
  corretores_ativos: CorretorAtivo[];
  politicas_desconto: PoliticaDescontoRow[];
  origens_clientes: string[];
}

export function obterCatalogoOperacional(db: DatabaseSync) {
  const projetos = plainRows<ProjetoCatalogo>(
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

  const unidadesDisponiveis = plainRows<UnidadeDisponivel>(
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

  const corretoresAtivos = plainRows<CorretorAtivo>(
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
  const lim = Number.isInteger(limite) ? Math.min(Math.max(limite, 1), 100) : 40;
  const q = termo.trim();
  const parametros: Array<string | number | null> = [];
  let filtro = "";
  if (/^#\d+$/.test(q)) {
    filtro = "AND id_pessoa_canonico = ?";
    const id = Number(q.slice(1));
    if (!Number.isSafeInteger(id)) return [];
    parametros.push(id);
  } else if (q) {
    const digitos = q.replace(/\D/g, "");
    const parcial = digitos.length >= 3 ? `%${digitos}%` : null;
    filtro = `AND (
      nome_limpo LIKE ? OR cpf_canonico LIKE ? OR tel_limpo LIKE ?
      OR CAST(id_pessoa_canonico AS TEXT) = ?
    )`;
    parametros.push(`%${normalizeTextKey(q)}%`, parcial, parcial, q);
  }

  return plainRows<PessoaBusca>(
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
           ${filtro}
         ORDER BY nome_canonico ASC
         LIMIT ?`
      )
      .all(...parametros, lim)
  );
}

export function listarFilaAprovacoes(db: DatabaseSync, usuario: UsuarioPublico) {
  const rows = plainRows<ContratoPendente>(db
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
    .all());

  const perfilAutorizadoRota = ["gerente_comercial", "diretoria"].includes(usuario.perfil);
  const politicas = listarPoliticasDesconto(db);

  return rows.map((r) => {
    const dtAssinatura = r.dt_assinatura;
    const desconto = calcularDesconto(r.preco_tabela, r.valor_contrato);
    const descontoPct = r.desconto_pct;
    const politicaUsuario = politicaNaData(politicas, usuario.perfil, dtAssinatura);
    const alcadaUsuarioNaAssinatura = politicaUsuario?.desconto_max_pct ?? 0;
    const exigido = perfilMinimoExigidoNaData(politicas, desconto, dtAssinatura);

    let podeDecidir = true;
    let motivoBloqueio: string | null = null;

    if (!perfilAutorizadoRota) {
      podeDecidir = false;
      motivoBloqueio = `Seu perfil (${formatPerfilLabel(usuario.perfil)}) possui acesso apenas de leitura à fila de aprovações.`;
    } else if (Number(r.registrado_por) === usuario.id_usuario) {
      podeDecidir = false;
      motivoBloqueio =
        "Segregação de funções: você registrou esta venda e não pode aprová-la nem reprová-la.";
    } else if (dtAssinatura > DATA_REFERENCIA_OFICIAL) {
      podeDecidir = false;
      motivoBloqueio = "Assinatura posterior ao fim da simulação.";
    } else if (!politicaUsuario || !desconto.cabeNoTeto(alcadaUsuarioNaAssinatura)) {
      podeDecidir = false;
      motivoBloqueio = `Alçada insuficiente em ${formatDateBR(dtAssinatura)}: seu teto era ${formatPct(alcadaUsuarioNaAssinatura)}, mas o desconto solicitado é ${formatPct(descontoPct)} (exige ${exigido ? `${formatPerfilLabel(exigido.perfil)} — até ${formatPct(exigido.teto)}` : "Diretoria"}).`;
    }

    return {
      ...r,
      alcada_usuario_na_assinatura_pct: alcadaUsuarioNaAssinatura,
      perfil_exigido: exigido ? exigido.perfil : "diretoria",
      alcada_exigida_teto_pct: exigido?.teto ?? 100,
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

  const contratos = plainRows<ContratoAtivoItem>(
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
          MAX(c.dt_assinatura, COALESCE(c.dt_aprovacao, c.dt_assinatura)) AS inicio_vigencia,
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
