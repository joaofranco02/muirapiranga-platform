# AGENTS.md — Memória Arquitetural e Operacional (Muirapiranga Incorporações S.A.)

Este documento consolida as diretrizes arquiteturais, regras de negócio, referências de conferência e restrições inegociáveis do sistema operacional e analítico da **Muirapiranga Incorporações S.A.**

---

## 1. Stack Técnica Aprovada

- **Framework Full-Stack:** Next.js (App Router, React 19, TypeScript) com Route Handlers em runtime Node.js (`runtime = "nodejs"`).
- **Banco de Dados:** SQLite via módulo nativo `node:sqlite` (`DatabaseSync`, Node.js `>= 22.13.0` LTS) — zero dependências C++/`node-gyp`.
- **UI & Visualização:** Tailwind CSS + componentes acessíveis estilo `shadcn/ui` + `lucide-react` + `Recharts`.
- **Validação & Contratos:** `Zod` ponta a ponta (payloads REST, parâmetros e regras de domínio).
- **Testes Automatizados:** Runner nativo `node:test` + `node:assert/strict` sobre cópia temporária isolada do seed.
- **Execução em 1 Comando:** `npm install && npm start` (orquestrado por `scripts/start.mjs`, multiplataforma Windows/macOS/Linux).

---

## 2. Regra de Ouro do Banco de Dados (Intocabilidade do Legado)

1. **Proibição Absoluta de Mutação Destrutiva no Setup/Bootstrap:**
   - **NUNCA** executar `UPDATE`, `DELETE` ou `TRUNCATE` nos **34.075 registros históricos** (`projeto`: 14, `unidade`: 2.200, `pessoa`: 1.587, `corretor`: 24, `usuario`: 6, `politica_desconto`: 5, `contrato`: 1.528, `parcela`: 28.711) de `data/seed/muirapiranga_case.db` nem de `data/muirapiranga_case.db` durante `bootstrap`.
   - `data/seed/muirapiranga_case.db` permanece 100% imutável e somente leitura como fonte de restauração (`npm run reset-db`) e de isolamento da suíte de testes (`npm test`).
2. **Extensões Estritamente Aditivas e Idempotentes (`lib/db/bootstrap.ts` + `sql/schema_aditivo_e_views.sql`):**
   - Nova tabela `historico_auditoria` para trilha completa de escrita (`VENDA_DIRETA`, `VENDA_AGUARDANDO_APROVACAO`, `APROVACAO`, `REPROVACAO`, `DISTRATO`).
   - Novas colunas opcionais em `contrato`: `reprovado_por INTEGER REFERENCES usuario(id_usuario)`, `dt_reprovacao TEXT`, `observacao_fluxo TEXT`.
   - Novas colunas opcionais em `parcela`: `cancelada_distrato INTEGER NOT NULL DEFAULT 0`, `dt_cancelamento TEXT`.
   - **5 Views SQL Canônicas** em SQLite puro (sem UDFs externas), normalizando explicitamente letras acentuadas maiúsculas e minúsculas (`Á/á, À/à, Â/â, Ã/ã, É/é, Ê/ê, Í/í, Ó/ó, Ô/ô, Õ/õ, Ú/ú, Ç/ç`) — pois `LOWER()` nativo do SQLite é ASCII-only — e colapsando espaços múltiplos:
     - `vw_projeto_canonico`
     - `vw_pessoa_canonica` (deduplicação em 2 etapas com ponte de CPFs nulos via `nome_limpo + tel_limpo`, preservando os 22 pares de homônimos reais)
     - `vw_contrato_canonico`
     - `vw_unidade_canonica`
     - `vw_parcela_canonica` (deduplicando as 15 parcelas clonadas `id_parcela` `28697..28711` via `MIN(id_parcela)` por `(id_contrato, tipo, numero)` quando duplicadas em aberto)
3. **Segregação de Conexões SQLite:**
   - `lib/db/connection.ts`: conexão operacional de leitura/escrita com `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, `PRAGMA busy_timeout = 5000` e transação atômica `withImmediateTransaction()` (`BEGIN IMMEDIATE`).
   - `lib/db/connection-readonly.ts`: conexão física estrita `{ readOnly: true }`, `PRAGMA query_only = ON` e `PRAGMA busy_timeout = 5000` (uso exclusivo do Assistente de IA).

---

## 3. Data de Referência Oficial e Regras de Negócio Críticas

- **Data de referência analítica oficial:** `2026-11-30` (`30/11/2026`).
  - Fronteira estrita de atraso **há mais de 30 dias**: `julianday('2026-11-30') - julianday(dt_vencimento) > 30`, equivalente a **`dt_vencimento < '2026-10-31'`** (exclui a parcela `id_parcela = 28453` vencida em `2026-10-31`, que tem exatos 30 dias).
- **Alçada temporal de desconto:** avaliada sempre contra `politica_desconto` vigente na **`dt_assinatura`** da venda (`vigencia_inicio <= dt_assinatura <= COALESCE(vigencia_fim, '9999-12-31')`), nunca pela data atual do servidor.
- **Aprovação e Reprovação (Regra Literal do Edital):**
  - Tanto para **aprovar** quanto para **reprovar**, o usuário autenticado deve cumprir simultaneamente:
    1. `usuario.id_usuario !== contrato.registrado_por` (proibida autoaprovação e autorreprovação → HTTP `403`);
    2. `alcada_usuario_na_dt_assinatura >= desconto_pct` (usuário sem alçada suficiente não aprova nem reprova → HTTP `403`).
- **Prevenção de Venda Dupla e Identificação de Unidades:**
  - Só é permitido vender unidades com `vw_unidade_canonica.situacao_efetiva === 'Disponível'` dentro de `BEGIN IMMEDIATE` (bloqueando `Vendida` — inclusive as 8 unidades inconsistentes do legado —, `Reservada`, `Permuta` e `Aguardando Aprovação` com HTTP `409`).
  - Como há 318 combinações `(id_projeto, bloco, numero)` repetidas na base, toda UI identifica unidades como `#id_unidade — Bloco · Número (Tipologia · Área m²)`.
- **Distrato Seguro:**
  - Permitido apenas para contratos efetivamente `Ativo` (`dt_distrato IS NULL`), a partir da assinatura e da aprovação, quando houver.
  - Suspende parcelas em aberto (`cancelada_distrato = 1`, `dt_cancelamento = dt_distrato`) sem apagar registros e só devolve `unidade.situacao = 'Disponível'` se não houver outro contrato vigente na mesma unidade (proteção explícita para as 6 unidades com venda dupla legada).
- **CPF Fictício:** Nunca validar dígito verificador módulo 11 (CPFs da base possuem DV inválido propositalmente conforme edital); validar apenas 11 dígitos numéricos após limpeza.

---

## 4. Referência de conferência das views canônicas na base original

Estes resultados foram apurados sobre os **34.075 registros intactos** do seed original pelas regras deste projeto. O guia define a data de referência e deixa os critérios de tratamento em aberto. Os valores servem para regressão com o cenário padrão de baixas e pagamentos descrito no README.

| Dimensão / Pergunta | Indicador Canônico | Valor Exato no Seed |
|---|---|---|
| **Contratos (`vw_contrato_canonico`)** | Total de contratos brutos | **1.528** |
| | Contratos vigentes limpos (`venda_vigente = 1`: `Ativo` + `Quitado` sem `dt_distrato`) | **1.405** *(1.260 `Ativo` + 145 `Quitado`)* |
| | Contratos `Ativo` elegíveis a novo distrato (`situacao_efetiva = 'Ativo'`) | **1.260** |
| | Contratos efetivamente `Distratado` (`111` léxicos + `12` `Ativo` com `dt_distrato`) | **123** |
| **Estoque (`vw_unidade_canonica`)** | Unidades por `situacao_efetiva` (total `2.200`) | **1.399** `Vendida` \| **674** `Disponível` \| **55** `Reservada` \| **72** `Permuta` |
| **Clientes (`vw_pessoa_canonica` — Pergunta 2)** | Pessoas reais distintas na base total (`1.587` brutas − `40` CPF dup − `25` ponte CPF nulo) | **1.522** *(preservando os 22 pares de homônimos reais)* |
| | Clientes compradores distintos em vendas vigentes (`1.405`) | **1.314** *(vs. 1.362 sem tratamento)* |
| | Compradores vigentes com **> 1 unidade** | **79** *(67 com 2 unid. + 12 com 3 unid.; vs. 41 sem tratamento)* |
| **Parcelas & Inadimplência (`vw_parcela_canonica` — Pergunta 1, Cenário S1-A)** | Parcelas em contratos vigentes (`25.921` brutas − `15` clones `28697..28711`)* | **25.906** deduplicadas vigentes *(28.696 deduplicadas totais)* |
| | Carteira em atraso **> 30 dias** (`dt_vencimento < '2026-10-31'`, saldo residual) | **R$ 12.373.031,36** |
| | Quantidade de parcelas / clientes distintos em atraso > 30 dias | **431 parcelas** \| **139 clientes** |
| | Carteira em aberto total vigente / % em atraso > 30 dias | **R$ 399.935.644,20** \| **3,09%** *(3,093755...%)* |
| | Carteira vencida até `2026-11-30` (565 parcelas) / % concentrado > 30 dias | **R$ 13.447.214,30** \| **92,01%** *(92,011855...%)* |
| **Auditoria de Alçada (`vw_contrato_canonico` — Pergunta 3)** | Contratos fechados acima da alçada sem aprovação válida | **31 contratos** *(18 sem aprovador + 4 autoaprovados + 9 aprovador sem alçada)* |
| | Desconto total concedido nos 31 contratos irregulares | **R$ 1.094.007,90** |
| | Excedente sobre o maior teto dos participantes distintos / sobre o registrador | **R$ 306.718,48** *(maior teto)* \| **R$ 533.626,58** *(registrador)* |
| | Contratos com erro de escala `10x` isolados (`#181, #307, #744`) | **3 contratos** |

*\*Nota técnica de reconciliação de contagem:* Na base `seed`, os 1.405 contratos vigentes possuem `25.921` linhas brutas em `parcela` (`14.819` pagas integrais + `11.025` abertas normais + `43` parciais + `20` com data sem valor + `14` com valor sem data = `25.921`; o número `25.930` citado em rascunho anterior decorria de soma manual com `14.828` na linha 1 da Tabela 6.1 do Relatório 01, cujo rodapé já registrava o total real SQL `25.921`). Após deduplicar os `15` clones (`28697..28711`), restam `25.906` parcelas vigentes limpas deduplicadas (e `28.696` parcelas totais deduplicadas).

---

## 5. Privacidade, Segurança e Higiene de Repositório

- **Jamais commitar** a pasta `_contexto_local/`, arquivos `.env` / `.env.local` ou arquivos temporários `*.db-wal` / `*.db-shm`.
- **Jamais expor** `usuario.senha_hash` em respostas de API, payloads de cliente ou consultas do Assistente de IA.
- Todas as rotas `/api/**` (exceto `/api/auth/login` e `/api/auth/logout`) devem obrigatoriamente validar sessão e perfil ativo no banco via `requireAuth(allowedProfiles)`.

## 6. Fluxo de desenvolvimento

- Crie uma branch por tarefa a partir da `main` atualizada, com nome descritivo como `feat/painel-analitico`, `fix/filtro-unidades` ou `docs/guia-local`.
- Faça commits separados por assunto no padrão Conventional Commits, com escopo e descrição em português no presente. Exemplo de mensagem válida é `feat(vendas): adiciona busca de unidades por bloco`.
- Confira o diff e valide as alterações antes de publicar a branch. Para mudanças na aplicação, rode os testes e o build.
- Integre as mudanças à `main` por pull request. Preserve o histórico compartilhado.
- Versione apenas o banco original em `data/seed/`. A cópia operacional em `data/muirapiranga_case.db` é local e criada automaticamente.
