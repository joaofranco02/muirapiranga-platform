-- ============================================================================
-- MUIRAPIRANGA INCORPORAÇÕES S.A.
-- Extensões Aditivas Não Destrutivas + 5 Views SQL Canônicas
-- Data de referência analítica oficial: 2026-11-30
-- ATENÇÃO: LOWER() nativo do SQLite é ASCII-only. Todas as views normalizam
-- explicitamente vogais acentuadas e cedilha em MAIÚSCULAS e MINÚSCULAS, além
-- de colapsar espaços consecutivos.
-- ============================================================================

-- 1. Tabela Aditiva de Trilha de Auditoria (Camada de Escrita)
CREATE TABLE IF NOT EXISTS historico_auditoria (
    id_historico          INTEGER PRIMARY KEY AUTOINCREMENT,
    acao                  TEXT NOT NULL,
    id_contrato           INTEGER REFERENCES contrato(id_contrato),
    id_unidade            INTEGER REFERENCES unidade(id_unidade),
    id_usuario            INTEGER NOT NULL REFERENCES usuario(id_usuario),
    perfil_usuario        TEXT NOT NULL,
    dt_evento             TEXT NOT NULL,
    estado_anterior_json  TEXT,
    estado_novo_json      TEXT,
    resumo                TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_historico_dt_evento ON historico_auditoria(dt_evento DESC, id_historico DESC);
CREATE INDEX IF NOT EXISTS idx_historico_acao ON historico_auditoria(acao);
CREATE INDEX IF NOT EXISTS idx_historico_contrato ON historico_auditoria(id_contrato);
CREATE INDEX IF NOT EXISTS idx_historico_unidade ON historico_auditoria(id_unidade);
CREATE INDEX IF NOT EXISTS idx_historico_usuario ON historico_auditoria(id_usuario);

-- Índices aditivos não destrutivos para aceleração de joins e views canônicas
CREATE INDEX IF NOT EXISTS idx_unidade_id_projeto ON unidade(id_projeto);
CREATE INDEX IF NOT EXISTS idx_contrato_id_unidade ON contrato(id_unidade);
CREATE INDEX IF NOT EXISTS idx_contrato_id_pessoa ON contrato(id_pessoa);
CREATE INDEX IF NOT EXISTS idx_contrato_dt_assinatura ON contrato(dt_assinatura);
CREATE INDEX IF NOT EXISTS idx_parcela_contrato_tipo_num ON parcela(id_contrato, tipo, numero);
CREATE INDEX IF NOT EXISTS idx_parcela_dt_vencimento ON parcela(dt_vencimento);
CREATE INDEX IF NOT EXISTS idx_politica_perfil_vigencia ON politica_desconto(perfil, vigencia_inicio);

-- Recriação idempotente das 5 Views SQL Canônicas (em ordem reversa de dependência)
DROP VIEW IF EXISTS vw_parcela_canonica;
DROP VIEW IF EXISTS vw_unidade_canonica;
DROP VIEW IF EXISTS vw_contrato_canonico;
DROP VIEW IF EXISTS vw_pessoa_canonica;
DROP VIEW IF EXISTS vw_projeto_canonico;

-- ============================================================================
-- VIEW 1: vw_projeto_canonico
-- Normaliza as 11 grafias de `projeto.regime` em 3 categorias canônicas
-- ('SPE', 'Associação', 'Consórcio') e concilia VGV previsto vs. soma da tabela.
-- ============================================================================
CREATE VIEW vw_projeto_canonico AS
WITH proj_norm AS MATERIALIZED (
    SELECT
        p.id_projeto,
        p.nome,
        p.cidade,
        p.uf,
        p.segmento,
        p.regime AS regime_bruto,
        LOWER(
            REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(
                REPLACE(REPLACE(REPLACE(TRIM(COALESCE(p.regime, '')), '  ', ' '), '  ', ' '), '  ', ' '),
                '.', ''), ' ', ''),
                'Á','a'),'À','a'),'Â','a'),'Ã','a'),'Ä','a'),'á','a'),'à','a'),'â','a'),'ã','a'),'ä','a'),
                'É','e'),'È','e'),'Ê','e'),'Ë','e'),'é','e'),'è','e'),'ê','e'),'ë','e'),
                'Í','i'),'Ì','i'),'Î','i'),'Ï','i'),'í','i'),'ì','i'),'î','i'),'ï','i'),
                'Ó','o'),'Ò','o'),'Ô','o'),'Õ','o'),'Ö','o'),'ó','o'),'ò','o'),'ô','o'),'õ','o'),'ö','o'),
                'Ú','u'),'Ù','u'),'Û','u'),'Ü','u'),'ú','u'),'ù','u'),'û','u'),'ü','u'),
                'Ç','c'),'ç','c')
        ) AS regime_token,
        p.dt_lancamento,
        p.dt_entrega_prevista,
        p.fase,
        p.vgv_previsto
    FROM projeto p
)
SELECT
    pn.id_projeto,
    pn.nome,
    pn.cidade,
    pn.uf,
    pn.segmento,
    pn.regime_bruto,
    CASE
        WHEN pn.regime_token LIKE 'spe%' THEN 'SPE'
        WHEN pn.regime_token LIKE 'associacao%' THEN 'Associação'
        WHEN pn.regime_token LIKE 'consorcio%' THEN 'Consórcio'
        ELSE TRIM(pn.regime_bruto)
    END AS regime_canonico,
    pn.dt_lancamento,
    pn.dt_entrega_prevista,
    pn.fase,
    pn.vgv_previsto,
    COUNT(u.id_unidade) AS qtd_unidades,
    ROUND(COALESCE(SUM(u.preco_tabela), 0.0), 2) AS vgv_tabela_calculado,
    COALESCE(pn.vgv_previsto, ROUND(COALESCE(SUM(u.preco_tabela), 0.0), 2)) AS vgv_efetivo
FROM proj_norm pn
LEFT JOIN unidade u ON u.id_projeto = pn.id_projeto
GROUP BY
    pn.id_projeto, pn.nome, pn.cidade, pn.uf, pn.segmento,
    pn.regime_bruto, pn.regime_token, pn.dt_lancamento,
    pn.dt_entrega_prevista, pn.fase, pn.vgv_previsto;

-- ============================================================================
-- VIEW 2: vw_pessoa_canonica
-- Deduplicação determinística O(N log N) via Window Functions em 2 etapas:
-- 1) Normalização completa de nome (maiúsculas/minúsculas acentuadas + espaços),
--    CPF (11 dígitos) e telefone (dígitos).
-- 2) Ponte (bridge) dos CPFs nulos para CPFs existentes via (nome_limpo, tel_limpo)
--    quando houver correspondência unívoca (MIN(cpf_limpo) = MAX(cpf_limpo)),
--    preservando integralmente os 22 pares de homônimos reais.
-- ============================================================================
CREATE VIEW vw_pessoa_canonica AS
WITH base_normalizada AS MATERIALIZED (
    SELECT
        pe.id_pessoa,
        pe.nome AS nome_bruto,
        TRIM(REPLACE(REPLACE(REPLACE(TRIM(pe.nome), '  ', ' '), '  ', ' '), '  ', ' ')) AS nome_exibicao,
        LOWER(
            REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(
                REPLACE(REPLACE(REPLACE(TRIM(COALESCE(pe.nome, '')), '  ', ' '), '  ', ' '), '  ', ' '),
                'Á','a'),'À','a'),'Â','a'),'Ã','a'),'Ä','a'),'á','a'),'à','a'),'â','a'),'ã','a'),'ä','a'),
                'É','e'),'È','e'),'Ê','e'),'Ë','e'),'é','e'),'è','e'),'ê','e'),'ë','e'),
                'Í','i'),'Ì','i'),'Î','i'),'Ï','i'),'í','i'),'ì','i'),'î','i'),'ï','i'),
                'Ó','o'),'Ò','o'),'Ô','o'),'Õ','o'),'Ö','o'),'ó','o'),'ò','o'),'ô','o'),'õ','o'),'ö','o'),
                'Ú','u'),'Ù','u'),'Û','u'),'Ü','u'),'ú','u'),'ù','u'),'û','u'),'ü','u'),
                'Ç','c'),'ç','c'),
                'Ñ','n'),'ñ','n')
        ) AS nome_limpo,
        pe.cpf AS cpf_bruto,
        NULLIF(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                TRIM(COALESCE(pe.cpf, '')),
                '.', ''), '-', ''), ' ', ''), '/', ''), '(', ''), ')', ''), '+', ''),
            ''
        ) AS cpf_limpo,
        pe.telefone,
        NULLIF(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                TRIM(COALESCE(pe.telefone, '')),
                '(', ''), ')', ''), '-', ''), ' ', ''), '.', ''), '+', ''), '/', ''),
            ''
        ) AS tel_limpo,
        pe.cidade,
        pe.uf,
        pe.origem,
        pe.dt_cadastro
    FROM pessoa pe
),
ponte_enriquecida AS MATERIALIZED (
    SELECT
        b.*,
        MIN(b.cpf_limpo) OVER w_ponte AS min_cpf_ponte,
        MAX(b.cpf_limpo) OVER w_ponte AS max_cpf_ponte
    FROM base_normalizada b
    WINDOW w_ponte AS (PARTITION BY b.nome_limpo, b.tel_limpo)
),
com_chave AS MATERIALIZED (
    SELECT
        p.id_pessoa,
        p.nome_bruto,
        p.nome_exibicao,
        p.nome_limpo,
        p.cpf_bruto,
        p.cpf_limpo,
        p.telefone,
        p.tel_limpo,
        p.cidade,
        p.uf,
        p.origem,
        p.dt_cadastro,
        CASE
            WHEN p.cpf_limpo IS NOT NULL THEN p.cpf_limpo
            WHEN p.nome_limpo != ''
             AND p.tel_limpo IS NOT NULL
             AND p.min_cpf_ponte IS NOT NULL
             AND p.min_cpf_ponte = p.max_cpf_ponte
            THEN p.min_cpf_ponte
            ELSE NULL
        END AS cpf_efetivo,
        CASE
            WHEN p.cpf_limpo IS NULL
             AND p.nome_limpo != ''
             AND p.tel_limpo IS NOT NULL
             AND p.min_cpf_ponte IS NOT NULL
             AND p.min_cpf_ponte = p.max_cpf_ponte
            THEN 1
            ELSE 0
        END AS teve_ponte_cpf_nulo,
        CASE
            WHEN p.cpf_limpo IS NOT NULL THEN 'CPF:' || p.cpf_limpo
            WHEN p.nome_limpo != ''
             AND p.tel_limpo IS NOT NULL
             AND p.min_cpf_ponte IS NOT NULL
             AND p.min_cpf_ponte = p.max_cpf_ponte
            THEN 'CPF:' || p.min_cpf_ponte
            ELSE 'SEM_CPF:' || p.nome_limpo || '|' || COALESCE(p.tel_limpo, CAST(p.id_pessoa AS TEXT))
        END AS chave_pessoa_canonica
    FROM ponte_enriquecida p
),
clusterizado AS MATERIALIZED (
    SELECT
        cc.*,
        MIN(cc.id_pessoa) OVER w_cluster AS id_pessoa_canonico,
        FIRST_VALUE(cc.nome_exibicao) OVER w_cluster AS nome_canonico,
        MAX(cc.cpf_efetivo) OVER w_cluster AS cpf_canonico,
        COUNT(*) OVER w_cluster AS qtd_cadastros_cluster
    FROM com_chave cc
    WINDOW w_cluster AS (
        PARTITION BY cc.chave_pessoa_canonica
        ORDER BY cc.id_pessoa ASC
        ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING
    )
)
SELECT
    cl.id_pessoa,
    cl.id_pessoa_canonico,
    CASE WHEN cl.id_pessoa = cl.id_pessoa_canonico THEN 1 ELSE 0 END AS eh_representante_canonico,
    cl.chave_pessoa_canonica,
    cl.nome_bruto,
    cl.nome_limpo,
    cl.nome_canonico,
    cl.cpf_bruto,
    cl.cpf_limpo,
    cl.cpf_canonico,
    cl.teve_ponte_cpf_nulo,
    cl.qtd_cadastros_cluster,
    CASE WHEN cl.qtd_cadastros_cluster > 1 THEN 1 ELSE 0 END AS eh_cadastro_duplicado,
    cl.telefone,
    cl.tel_limpo,
    cl.cidade,
    cl.uf,
    cl.origem,
    cl.dt_cadastro
FROM clusterizado cl;

-- ============================================================================
-- VIEW 3: vw_contrato_canonico
-- Reconcilia situação contratual (precedência de dt_distrato), calcula desconto
-- sobre preco_tabela e audita conformidade com politica_desconto na dt_assinatura.
-- ============================================================================
CREATE VIEW vw_contrato_canonico AS
WITH pessoas_map AS MATERIALIZED (
    SELECT
        id_pessoa,
        id_pessoa_canonico,
        nome_canonico,
        cpf_canonico
    FROM vw_pessoa_canonica
),
base_contrato AS MATERIALIZED (
    SELECT
        c.id_contrato,
        c.id_unidade,
        c.id_pessoa,
        c.id_corretor,
        c.registrado_por,
        c.dt_assinatura,
        c.valor_contrato,
        c.forma_pagamento,
        c.aprovado_por,
        c.dt_aprovacao,
        c.reprovado_por,
        c.dt_reprovacao,
        c.observacao_fluxo,
        c.situacao AS situacao_bruta,
        c.dt_distrato,
        LOWER(
            REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                REPLACE(REPLACE(REPLACE(TRIM(COALESCE(c.situacao, '')), '  ', ' '), '  ', ' '), '  ', ' '),
                'Á','a'),'À','a'),'Â','a'),'Ã','a'),'Ä','a'),'á','a'),'à','a'),'â','a'),'ã','a'),'ä','a'),
                'É','e'),'È','e'),'Ê','e'),'Ë','e'),'é','e'),'è','e'),'ê','e'),'ë','e'),
                'Í','i'),'Ì','i'),'Î','i'),'Ï','i'),'í','i'),'ì','i'),'î','i'),'ï','i'),
                'Ó','o'),'Ò','o'),'Ô','o'),'Õ','o'),'Ö','o'),'ó','o'),'ò','o'),'ô','o'),'õ','o'),'ö','o'),
                'Ú','u'),'Ù','u'),'Û','u'),'Ü','u'),'ú','u'),'ù','u'),'û','u'),'ü','u'),
                'Ç','c'),'ç','c')
        ) AS sit_token,
        u.id_projeto,
        u.bloco,
        u.numero AS numero_unidade,
        u.tipologia,
        u.area_m2,
        u.preco_tabela,
        pr.nome AS nome_projeto,
        pr.fase AS fase_projeto,
        pe.id_pessoa_canonico,
        pe.nome_canonico AS nome_cliente,
        pe.cpf_canonico AS cpf_cliente,
        co.nome AS nome_corretor,
        co.imobiliaria AS imobiliaria_corretor,
        co.ativo AS corretor_ativo,
        ur.nome AS nome_registrador,
        ur.perfil AS perfil_registrador,
        ua.nome AS nome_aprovador,
        ua.perfil AS perfil_aprovador,
        urep.nome AS nome_reprovador,
        urep.perfil AS perfil_reprovador,
        COALESCE(pd_reg.desconto_max_pct, 0.0) AS alcada_registrador_pct,
        CASE
            WHEN c.aprovado_por IS NOT NULL THEN COALESCE(pd_apr.desconto_max_pct, 0.0)
            ELSE NULL
        END AS alcada_aprovador_pct,
        ((u.preco_tabela - c.valor_contrato) / u.preco_tabela) * 100.0 AS desconto_pct_raw
    FROM contrato c
    JOIN unidade u ON u.id_unidade = c.id_unidade
    JOIN projeto pr ON pr.id_projeto = u.id_projeto
    JOIN pessoas_map pe ON pe.id_pessoa = c.id_pessoa
    LEFT JOIN corretor co ON co.id_corretor = c.id_corretor
    JOIN usuario ur ON ur.id_usuario = c.registrado_por
    LEFT JOIN politica_desconto pd_reg
        ON pd_reg.perfil = ur.perfil
       AND pd_reg.vigencia_inicio <= c.dt_assinatura
       AND (pd_reg.vigencia_fim IS NULL OR c.dt_assinatura <= pd_reg.vigencia_fim)
    LEFT JOIN usuario ua ON ua.id_usuario = c.aprovado_por
    LEFT JOIN politica_desconto pd_apr
        ON c.aprovado_por IS NOT NULL
       AND pd_apr.perfil = ua.perfil
       AND pd_apr.vigencia_inicio <= c.dt_assinatura
       AND (pd_apr.vigencia_fim IS NULL OR c.dt_assinatura <= pd_apr.vigencia_fim)
    LEFT JOIN usuario urep ON urep.id_usuario = c.reprovado_por
),
classificado AS MATERIALIZED (
    SELECT
        bc.*,
        CASE
            WHEN bc.sit_token = 'aguardando aprovacao' THEN 'Aguardando Aprovação'
            WHEN bc.sit_token = 'reprovado' THEN 'Reprovado'
            WHEN bc.sit_token = 'quitado' THEN 'Quitado'
            WHEN bc.sit_token = 'ativo' THEN 'Ativo'
            WHEN bc.sit_token IN ('distratado', 'distrato') THEN 'Distratado'
            ELSE TRIM(bc.situacao_bruta)
        END AS situacao_norm,
        CASE
            WHEN bc.dt_distrato IS NOT NULL THEN 'Distratado'
            WHEN bc.sit_token = 'aguardando aprovacao' THEN 'Aguardando Aprovação'
            WHEN bc.sit_token = 'reprovado' THEN 'Reprovado'
            WHEN bc.sit_token = 'quitado' THEN 'Quitado'
            WHEN bc.sit_token = 'ativo' THEN 'Ativo'
            WHEN bc.sit_token IN ('distratado', 'distrato') THEN 'Distratado'
            ELSE TRIM(bc.situacao_bruta)
        END AS situacao_efetiva,
        MAX(
            bc.alcada_registrador_pct,
            CASE
                WHEN bc.aprovado_por IS NOT NULL AND bc.aprovado_por != bc.registrado_por
                    THEN COALESCE(bc.alcada_aprovador_pct, 0.0)
                ELSE 0.0
            END
        ) AS maior_alcada_valida_pct
    FROM base_contrato bc
)
SELECT
    cl.id_contrato,
    cl.id_unidade,
    cl.id_projeto,
    cl.nome_projeto,
    cl.fase_projeto,
    cl.bloco,
    cl.numero_unidade,
    cl.tipologia,
    cl.area_m2,
    '#' || cl.id_unidade || ' — Bloco ' || cl.bloco || ' · ' || cl.numero_unidade || ' (' || cl.tipologia || ' · ' || REPLACE(PRINTF('%.1f', cl.area_m2), '.', ',') || ' m²)' AS identificador_unidade,
    cl.id_pessoa,
    cl.id_pessoa_canonico,
    cl.nome_cliente,
    cl.cpf_cliente,
    cl.id_corretor,
    cl.nome_corretor,
    cl.imobiliaria_corretor,
    cl.corretor_ativo,
    cl.registrado_por,
    cl.nome_registrador,
    cl.perfil_registrador,
    cl.dt_assinatura,
    cl.preco_tabela,
    cl.valor_contrato,
    cl.forma_pagamento,
    cl.aprovado_por,
    cl.nome_aprovador,
    cl.perfil_aprovador,
    cl.dt_aprovacao,
    cl.reprovado_por,
    cl.nome_reprovador,
    cl.perfil_reprovador,
    cl.dt_reprovacao,
    cl.observacao_fluxo,
    cl.situacao_bruta,
    cl.situacao_norm,
    cl.situacao_efetiva,
    cl.dt_distrato,
    CASE WHEN cl.situacao_efetiva IN ('Ativo', 'Quitado') THEN 1 ELSE 0 END AS venda_vigente,
    CASE WHEN cl.situacao_efetiva = 'Ativo' THEN 1 ELSE 0 END AS elegivel_distrato,
    CASE WHEN cl.situacao_norm = 'Ativo' AND cl.dt_distrato IS NOT NULL THEN 1 ELSE 0 END AS flag_contradicao_ativo_dt_distrato,
    CASE WHEN cl.situacao_norm = 'Distratado' AND cl.dt_distrato IS NULL THEN 1 ELSE 0 END AS flag_distratado_sem_data,
    CASE WHEN cl.valor_contrato > cl.preco_tabela * 2.0 THEN 1 ELSE 0 END AS flag_erro_escala_10x,
    ROUND(cl.preco_tabela - cl.valor_contrato, 2) AS desconto_rs_bruto,
    CASE
        WHEN cl.preco_tabela > cl.valor_contrato THEN ROUND(cl.preco_tabela - cl.valor_contrato, 2)
        ELSE 0.0
    END AS desconto_rs,
    ROUND(cl.desconto_pct_raw, 4) AS desconto_pct,
    cl.alcada_registrador_pct,
    cl.alcada_aprovador_pct,
    cl.maior_alcada_valida_pct,
    CASE
        WHEN cl.situacao_efetiva = 'Aguardando Aprovação' THEN 'AGUARDANDO_APROVACAO'
        WHEN cl.situacao_efetiva = 'Reprovado' THEN 'REPROVADO'
        WHEN cl.valor_contrato > cl.preco_tabela THEN 'ERRO_ESCALA_OU_AGIO'
        WHEN cl.desconto_pct_raw <= cl.alcada_registrador_pct THEN 'DENTRO_ALCADA_REGISTRADOR'
        WHEN cl.aprovado_por IS NULL THEN 'IRREGULAR_SEM_APROVADOR'
        WHEN cl.aprovado_por = cl.registrado_por THEN 'IRREGULAR_AUTOAPROVACAO'
        WHEN COALESCE(cl.alcada_aprovador_pct, 0.0) < cl.desconto_pct_raw THEN 'IRREGULAR_APROVADOR_SEM_ALCADA'
        ELSE 'APROVACAO_VALIDA'
    END AS conformidade_alcada,
    CASE
        WHEN cl.situacao_efetiva IN ('Ativo', 'Quitado', 'Distratado')
         AND cl.desconto_pct_raw > cl.alcada_registrador_pct
         AND (
              cl.aprovado_por IS NULL
              OR cl.aprovado_por = cl.registrado_por
              OR COALESCE(cl.alcada_aprovador_pct, 0.0) < cl.desconto_pct_raw
         )
        THEN 1
        ELSE 0
    END AS eh_irregular_alcada,
    CASE
        WHEN cl.situacao_efetiva IN ('Ativo', 'Quitado', 'Distratado')
         AND cl.desconto_pct_raw > cl.alcada_registrador_pct
         AND (
              cl.aprovado_por IS NULL
              OR cl.aprovado_por = cl.registrado_por
              OR COALESCE(cl.alcada_aprovador_pct, 0.0) < cl.desconto_pct_raw
         )
        THEN (cl.preco_tabela - cl.valor_contrato) - (cl.preco_tabela * cl.alcada_registrador_pct / 100.0)
        ELSE 0.0
    END AS desconto_excedente_registrador_rs,
    CASE
        WHEN cl.situacao_efetiva IN ('Ativo', 'Quitado', 'Distratado')
         AND cl.desconto_pct_raw > cl.alcada_registrador_pct
         AND (
              cl.aprovado_por IS NULL
              OR cl.aprovado_por = cl.registrado_por
              OR COALESCE(cl.alcada_aprovador_pct, 0.0) < cl.desconto_pct_raw
         )
        THEN (cl.preco_tabela - cl.valor_contrato) - (cl.preco_tabela * cl.maior_alcada_valida_pct / 100.0)
        ELSE 0.0
    END AS desconto_excedente_maior_alcada_valida_rs
FROM classificado cl;

-- ============================================================================
-- VIEW 4: vw_unidade_canonica
-- Reconcilia `unidade` × contratos garantindo precedência estrita:
-- 1) Contrato 'Aguardando Aprovação' -> 'Reservada' (bloqueada)
-- 2) Contrato com venda_vigente = 1  -> 'Vendida' (protege as 8 inconsistentes!)
-- 3) 'Permuta' ou 'Reservada'        -> mantidas (bloqueadas)
-- 4) Demais ('Disponível', 'Distratada' legada, pós-distrato) -> 'Disponível'
-- ============================================================================
CREATE VIEW vw_unidade_canonica AS
WITH unid_norm AS MATERIALIZED (
    SELECT
        u.id_unidade,
        u.id_projeto,
        u.bloco,
        u.numero,
        u.tipologia,
        u.area_m2,
        u.preco_tabela,
        u.situacao AS situacao_bruta,
        LOWER(
            REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                REPLACE(REPLACE(REPLACE(TRIM(COALESCE(u.situacao, '')), '  ', ' '), '  ', ' '), '  ', ' '),
                'Á','a'),'À','a'),'Â','a'),'Ã','a'),'Ä','a'),'á','a'),'à','a'),'â','a'),'ã','a'),'ä','a'),
                'É','e'),'È','e'),'Ê','e'),'Ë','e'),'é','e'),'è','e'),'ê','e'),'ë','e'),
                'Í','i'),'Ì','i'),'Î','i'),'Ï','i'),'í','i'),'ì','i'),'î','i'),'ï','i'),
                'Ó','o'),'Ò','o'),'Ô','o'),'Õ','o'),'Ö','o'),'ó','o'),'ò','o'),'ô','o'),'õ','o'),'ö','o'),
                'Ú','u'),'Ù','u'),'Û','u'),'Ü','u'),'ú','u'),'ù','u'),'û','u'),'ü','u'),
                'Ç','c'),'ç','c')
        ) AS sit_token
    FROM unidade u
),
contratos_status AS MATERIALIZED (
    SELECT
        c.id_unidade,
        c.dt_distrato,
        LOWER(
            REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                REPLACE(REPLACE(REPLACE(TRIM(COALESCE(c.situacao, '')), '  ', ' '), '  ', ' '), '  ', ' '),
                'Á','a'),'À','a'),'Â','a'),'Ã','a'),'Ä','a'),'á','a'),'à','a'),'â','a'),'ã','a'),'ä','a'),
                'É','e'),'È','e'),'Ê','e'),'Ë','e'),'é','e'),'è','e'),'ê','e'),'ë','e'),
                'Í','i'),'Ì','i'),'Î','i'),'Ï','i'),'í','i'),'ì','i'),'î','i'),'ï','i'),
                'Ó','o'),'Ò','o'),'Ô','o'),'Õ','o'),'Ö','o'),'ó','o'),'ò','o'),'ô','o'),'õ','o'),'ö','o'),
                'Ú','u'),'Ù','u'),'Û','u'),'Ü','u'),'ú','u'),'ù','u'),'û','u'),'ü','u'),
                'Ç','c'),'ç','c')
        ) AS sit_token
    FROM contrato c
),
contratos_por_unidade AS MATERIALIZED (
    SELECT
        cs.id_unidade,
        COUNT(*) AS qtd_contratos_total,
        SUM(CASE WHEN cs.dt_distrato IS NULL AND cs.sit_token IN ('ativo', 'quitado') THEN 1 ELSE 0 END) AS qtd_contratos_vigentes,
        SUM(CASE WHEN cs.dt_distrato IS NULL AND cs.sit_token = 'ativo' THEN 1 ELSE 0 END) AS qtd_contratos_ativos,
        SUM(CASE WHEN cs.dt_distrato IS NULL AND cs.sit_token = 'quitado' THEN 1 ELSE 0 END) AS qtd_contratos_quitados,
        SUM(CASE WHEN cs.dt_distrato IS NULL AND cs.sit_token = 'aguardando aprovacao' THEN 1 ELSE 0 END) AS qtd_contratos_pendentes,
        SUM(CASE WHEN cs.dt_distrato IS NOT NULL OR cs.sit_token IN ('distratado', 'distrato') THEN 1 ELSE 0 END) AS qtd_contratos_distratados
    FROM contratos_status cs
    GROUP BY cs.id_unidade
),
unid_classificada AS (
    SELECT
        un.*,
        pr.nome AS nome_projeto,
        pr.cidade AS cidade_projeto,
        pr.uf AS uf_projeto,
        pr.fase AS fase_projeto,
        pr.segmento AS segmento_projeto,
        pr.dt_entrega_prevista,
        CASE
            WHEN un.sit_token = 'vendida' THEN 'Vendida'
            WHEN un.sit_token = 'disponivel' THEN 'Disponível'
            WHEN un.sit_token = 'reservada' THEN 'Reservada'
            WHEN un.sit_token = 'permuta' THEN 'Permuta'
            WHEN un.sit_token = 'distratada' THEN 'Distratada'
            ELSE TRIM(un.situacao_bruta)
        END AS situacao_norm,
        COALESCE(cpu.qtd_contratos_total, 0) AS qtd_contratos_total,
        COALESCE(cpu.qtd_contratos_vigentes, 0) AS qtd_contratos_vigentes,
        COALESCE(cpu.qtd_contratos_ativos, 0) AS qtd_contratos_ativos,
        COALESCE(cpu.qtd_contratos_quitados, 0) AS qtd_contratos_quitados,
        COALESCE(cpu.qtd_contratos_pendentes, 0) AS qtd_contratos_pendentes,
        COALESCE(cpu.qtd_contratos_distratados, 0) AS qtd_contratos_distratados
    FROM unid_norm un
    JOIN projeto pr ON pr.id_projeto = un.id_projeto
    LEFT JOIN contratos_por_unidade cpu ON cpu.id_unidade = un.id_unidade
)
SELECT
    uc.id_unidade,
    uc.id_projeto,
    uc.nome_projeto,
    uc.cidade_projeto,
    uc.uf_projeto,
    uc.fase_projeto,
    uc.segmento_projeto,
    uc.dt_entrega_prevista,
    uc.bloco,
    uc.numero,
    uc.tipologia,
    uc.area_m2,
    uc.preco_tabela,
    '#' || uc.id_unidade || ' — Bloco ' || uc.bloco || ' · ' || uc.numero || ' (' || uc.tipologia || ' · ' || REPLACE(PRINTF('%.1f', uc.area_m2), '.', ',') || ' m²)' AS identificador_completo,
    uc.situacao_bruta,
    uc.situacao_norm,
    CASE
        WHEN uc.qtd_contratos_pendentes > 0 THEN 'Reservada'
        WHEN uc.qtd_contratos_vigentes > 0 THEN 'Vendida'
        WHEN uc.situacao_norm = 'Permuta' THEN 'Permuta'
        WHEN uc.situacao_norm = 'Reservada' THEN 'Reservada'
        ELSE 'Disponível'
    END AS situacao_efetiva,
    CASE
        WHEN uc.qtd_contratos_pendentes > 0 THEN 'Aguardando Aprovação'
        WHEN uc.qtd_contratos_vigentes = 0 AND uc.situacao_norm = 'Reservada' THEN 'Reserva Comercial'
        ELSE NULL
    END AS subtipo_reserva,
    CASE
        WHEN uc.qtd_contratos_pendentes = 0
         AND uc.qtd_contratos_vigentes = 0
         AND uc.situacao_norm NOT IN ('Permuta', 'Reservada')
        THEN 1
        ELSE 0
    END AS disponivel_para_venda,
    uc.qtd_contratos_total,
    uc.qtd_contratos_vigentes,
    uc.qtd_contratos_ativos,
    uc.qtd_contratos_quitados,
    uc.qtd_contratos_pendentes,
    uc.qtd_contratos_distratados,
    CASE WHEN uc.qtd_contratos_vigentes > 1 THEN 1 ELSE 0 END AS flag_venda_dupla,
    CASE
        WHEN (uc.situacao_norm = 'Disponível' AND uc.qtd_contratos_vigentes > 0)
          OR (uc.situacao_norm = 'Vendida' AND uc.qtd_contratos_vigentes = 0 AND uc.qtd_contratos_pendentes = 0)
          OR uc.situacao_norm = 'Distratada'
        THEN 1
        ELSE 0
    END AS flag_divergencia_legado
FROM unid_classificada uc;

-- ============================================================================
-- VIEW 5: vw_parcela_canonica
-- Deduplica as 15 parcelas clonadas (id_parcela 28697..28711 mantendo
-- MIN(id_parcela) por (id_contrato, tipo, numero)), suspende parcelas de
-- contratos distratados ou marcadas com cancelada_distrato = 1, trata
-- valor_pago >= valor_parcela sem dt_pagamento como quitada e calcula
-- saldo_aberto pelo residual nos pagamentos parciais (data-base 2026-11-30).
-- ============================================================================
CREATE VIEW vw_parcela_canonica AS
WITH contratos_map AS MATERIALIZED (
    SELECT
        id_contrato,
        id_unidade,
        id_projeto,
        nome_projeto,
        fase_projeto,
        id_pessoa,
        id_pessoa_canonico,
        nome_cliente,
        cpf_cliente,
        forma_pagamento,
        situacao_efetiva AS situacao_contrato,
        venda_vigente
    FROM vw_contrato_canonico
),
parcelas_rank AS MATERIALIZED (
    SELECT
        p.*,
        ROW_NUMBER() OVER (
            PARTITION BY p.id_contrato, p.tipo, p.numero
            ORDER BY
                CASE WHEN p.dt_pagamento IS NOT NULL OR p.valor_pago IS NOT NULL THEN 0 ELSE 1 END ASC,
                p.id_parcela ASC
        ) AS rn_dedup,
        COUNT(*) OVER (
            PARTITION BY p.id_contrato, p.tipo, p.numero
        ) AS qtd_mesma_chave
    FROM parcela p
),
parcelas_unicas AS (
    SELECT
        pr.*,
        c.id_unidade,
        c.id_projeto,
        c.nome_projeto,
        c.fase_projeto,
        c.id_pessoa,
        c.id_pessoa_canonico,
        c.nome_cliente,
        c.cpf_cliente,
        c.forma_pagamento,
        c.situacao_contrato,
        c.venda_vigente,
        CASE
            WHEN pr.cancelada_distrato = 1 OR c.venda_vigente = 0 THEN 0.0
            WHEN COALESCE(pr.valor_pago, 0.0) >= pr.valor_parcela THEN 0.0
            WHEN pr.dt_pagamento IS NOT NULL AND pr.valor_pago IS NULL THEN 0.0
            ELSE ROUND(pr.valor_parcela - COALESCE(pr.valor_pago, 0.0), 2)
        END AS saldo_aberto_calc,
        CASE
            WHEN pr.cancelada_distrato = 1 OR c.venda_vigente = 0 THEN 0.0
            WHEN COALESCE(pr.valor_pago, 0.0) >= pr.valor_parcela THEN 0.0
            ELSE ROUND(pr.valor_parcela - COALESCE(pr.valor_pago, 0.0), 2)
        END AS saldo_aberto_conservador_calc
    FROM parcelas_rank pr
    JOIN contratos_map c ON c.id_contrato = pr.id_contrato
    WHERE pr.rn_dedup = 1
)
SELECT
    pu.id_parcela,
    pu.id_contrato,
    pu.id_unidade,
    pu.id_projeto,
    pu.nome_projeto,
    pu.fase_projeto,
    pu.id_pessoa,
    pu.id_pessoa_canonico,
    pu.nome_cliente,
    pu.cpf_cliente,
    pu.forma_pagamento,
    pu.situacao_contrato,
    pu.venda_vigente,
    pu.tipo,
    pu.numero,
    pu.dt_vencimento,
    pu.valor_parcela,
    pu.dt_pagamento,
    pu.valor_pago,
    pu.cancelada_distrato,
    pu.dt_cancelamento,
    CASE WHEN pu.qtd_mesma_chave > 1 THEN 1 ELSE 0 END AS teve_clone_deduplicado,
    CASE WHEN pu.dt_pagamento IS NOT NULL AND pu.valor_pago IS NULL THEN 1 ELSE 0 END AS flag_baixa_sem_valor,
    CASE WHEN pu.dt_pagamento IS NULL AND COALESCE(pu.valor_pago, 0.0) >= pu.valor_parcela THEN 1 ELSE 0 END AS flag_valor_sem_dt,
    CASE WHEN COALESCE(pu.valor_pago, 0.0) > 0.0 AND pu.valor_pago < pu.valor_parcela THEN 1 ELSE 0 END AS flag_pagamento_parcial,
    CASE
        WHEN pu.cancelada_distrato = 1 OR pu.venda_vigente = 0 THEN 'Suspensa (Distrato)'
        WHEN COALESCE(pu.valor_pago, 0.0) >= pu.valor_parcela THEN 'Quitada'
        WHEN pu.dt_pagamento IS NOT NULL AND pu.valor_pago IS NULL THEN 'Quitada (Baixa s/ Valor)'
        WHEN COALESCE(pu.valor_pago, 0.0) > 0.0 AND pu.valor_pago < pu.valor_parcela THEN 'Parcial em Aberto'
        ELSE 'Em Aberto'
    END AS status_parcela,
    pu.saldo_aberto_calc AS saldo_aberto,
    pu.saldo_aberto_conservador_calc AS saldo_aberto_conservador,
    CAST(julianday('2026-11-30') - julianday(pu.dt_vencimento) AS INTEGER) AS dias_atraso_ref,
    CASE
        WHEN pu.saldo_aberto_calc > 0.0 AND pu.dt_vencimento <= '2026-11-30' THEN 1
        ELSE 0
    END AS vencida_ate_ref,
    CASE
        WHEN pu.saldo_aberto_calc > 0.0 AND pu.dt_vencimento < '2026-10-31' THEN 1
        ELSE 0
    END AS em_atraso_gt30,
    CASE
        WHEN pu.saldo_aberto_conservador_calc > 0.0 AND pu.dt_vencimento < '2026-10-31' THEN 1
        ELSE 0
    END AS em_atraso_gt30_conservador
FROM parcelas_unicas pu;
