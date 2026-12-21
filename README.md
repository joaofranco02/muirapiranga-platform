# muirapiranga-platform

Aplicação de demonstração da Muirapiranga Incorporações S.A. para registrar vendas, decidir descontos acima da alçada, distratar contratos e consultar o histórico de alterações e os indicadores em português. Usa Next.js, React, TypeScript e SQLite nativo do Node.js.

## Execução local

Use Node.js 22.13.0 ou superior. O repositório inclui o banco fictício e dispensa serviços externos para os fluxos operacionais.

```sh
git clone https://github.com/joaofranco02/muirapiranga-platform.git
cd muirapiranga-platform
npm install && npm start
```

O primeiro início cria o banco de trabalho, aplica as extensões de esquema e compila a aplicação. Abra [localhost:3000](http://localhost:3000) e escolha um dos usuários de demonstração na tela de login.

Para desenvolver com o gerenciador fixado no projeto, use `pnpm install --frozen-lockfile` e `pnpm dev`. Para atualizar a versão de produção após modificar o código, execute `pnpm build` antes de `pnpm start`.

## Roteiro de verificação

1. Entre como Carla Menezes, do Comercial, e abra **Registrar Venda**. Pesquise um empreendimento e selecione uma unidade disponível.
2. Mantenha a data de 30/11/2026 e o preço de tabela. Pesquise o cliente por nome, CPF, telefone ou ID exato (por exemplo, `#187`). Escolha o comprador na lista. Editar o termo ou trocar de modo desfaz a seleção. Confira o resumo com a unidade, o valor e o corretor opcional antes de confirmar.
3. Em outra unidade, simule 4% de desconto. A venda ficará pendente porque a alçada comercial nessa data é de 3%.
4. Entre como Lia Nogueira, da Gerência Comercial, e decida a venda na **Fila de Aprovações**. A aprovação ativa o contrato. A reprovação libera a unidade.
5. Use **Contratos Ativos & Distrato** para distratar a primeira venda. Confira as ações em **Histórico de Auditoria**.

## Dados e regras

- O arquivo original em `data/seed/muirapiranga_case.db` contém 34.075 registros fictícios. A aplicação grava em `data/muirapiranga_case.db`, ignorado pelo Git.
- Comercial, Gerência Comercial e Diretoria registram vendas. Gerência e Diretoria decidem pendências. Esses dois perfis e o Financeiro podem distratar. Todos os perfis ativos consultam os indicadores e o histórico.
- A alçada depende da política vigente na assinatura. Aprovar ou reprovar exige alçada suficiente e um usuário diferente de quem registrou a venda. Com valores em centavos e limites em pontos-base (3% = 300), aplica-se `(tabela − contrato) × 10.000 ≤ tabela × limite`. O teto é inclusivo. O percentual exibido pode arredondar dois descontos diferentes para o mesmo valor. A decisão usa o valor integral em centavos.
- Contratos ativos ou quitados sem data de distrato prevalecem sobre o status cadastral da unidade. O distrato exige contrato ativo e data a partir da assinatura e da aprovação, quando houver. Suspende as parcelas em aberto e preserva o bloqueio quando há outra venda vigente.
- As [cinco views SQL](sql/schema_aditivo_e_views.sql) normalizam o legado. Para a referência de 30/11/2026, o atraso superior a 30 dias considera vencimentos anteriores a 31/10/2026 e o saldo residual após pagamentos parciais.

### Período da simulação

A simulação encerra em **30/11/2026**. A base contém o estado dos contratos e pagamentos, sem histórico completo para reconstituir qualquer posição passada. Assinatura, decisão e distrato têm essa data como limite inclusive na API. A fila usa 30/11 para decidir. A API aceita outra data válida entre assinatura e corte. A auditoria grava o instante real da ação.

Movimentos válidos até o corte alteram o painel e o estoque operacional. Parcelas a vencer depois dele continuam na carteira. A regra é preventiva e não reconstrói o passado de cópias antigas que já tenham recebido operações de dezembro. Nenhuma operação antiga é alterada pelo bootstrap.

### Parcelas

O contrato ativo gera parcelas em aberto. O pendente só as gera na aprovação. O valor à vista vence na assinatura. No financiamento bancário há entrada de 10%, cerca de 25% em mensais até a entrega prevista (mínimo de 6 e máximo de 36) e saldo nas chaves. No plano direto a entrada é de 15% e cerca de 60% são divididos em 24 mensais. Nos dois planos a entrada vence na assinatura e as chaves vencem um mês após a última mensal. O cálculo arredonda entrada e mensal em centavos e destina o saldo exato às chaves. Um plano com qualquer parcela nula ou negativa é recusado antes da reserva.

## Painel analítico

Abra [Painel analítico](http://localhost:3000/analitico) com qualquer perfil ativo. A tela consulta o banco operacional a cada abertura ou atualização. As alterações feitas na demonstração afetam os indicadores. Os números abaixo são resultados do seed original com os critérios adotados pelo projeto. O guia define a referência temporal e não fixa valores numéricos.

| Aba | Resultado em 30/11/2026 | Como conferir |
| --- | --- | --- |
| Inadimplência | R$ 12.373.031,36 em 431 parcelas de 139 pessoas, ou 3,09% da carteira de R$ 399.935.644,20 | Selecione um projeto para ver as parcelas. Alterne entre os cenários padrão e conservador. |
| Clientes | 1.314 compradores distintos e 79 com mais de uma unidade. Sem tratamento, seriam 1.362 e 41. | Compare os pares de barras e consulte os cadastros agrupados. |
| Alçadas | 31 contratos em 11 projetos, com 17 corretores. O desconto total foi de R$ 1.094.007,90 e o excedente sobre o maior teto dos envolvidos foi de R$ 306.718,48. | Alterne entre projeto e corretor e filtre o motivo da irregularidade. |

**Critérios de leitura**

- O cálculo desconta pagamentos parciais, considera quitações integrais com valor e sem data e mantém uma parcela por contrato, tipo e número, priorizando registros com pagamento e depois o menor ID. A carteira padrão considera quitadas as baixas com data e sem valor pago. O cenário conservador mantém esses saldos até a conciliação, elevando o atraso para R$ 12.474.809,84 em 450 parcelas de 153 clientes. Somar os clientes de cada projeto duplica quem tem débitos em mais de um empreendimento.
- O agrupamento usa CPF sem pontuação. Para preencher a falta de CPF, exige nome e telefone normalizados ligados a um único CPF. O cálculo de recorrência conta unidades distintas em vendas vigentes.
- A auditoria inclui distratados para avaliar a decisão no fechamento. O excedente sobre o teto de quem registrou soma R$ 533.626,58. O outro recorte compara o desconto ao maior teto entre registrador e aprovador distinto, mesmo se esse teto for insuficiente. Evite somar as duas medidas ou tratar todo o desconto como perda. As frações de centavo são arredondadas após a soma. Arredondar contrato a contrato daria R$ 533.626,57 no primeiro recorte.

**Conciliação da carteira vencida.** O [teste de conciliação](tests/painel.test.ts) usa as tabelas originais, elimina 15 clones pela chave de negócio e soma os saldos em centavos. As 565 parcelas com saldo vencido até 30/11 totalizam R$ 13.447.214,30. Desse valor, 92,01% têm mais de 30 dias de atraso. O registro anterior de R$ 13.447.349,05 na documentação superestimava a carteira em R$ 134,75. A conciliação preservou os registros originais.

## Assistente de consultas

Após o início normal, entre com um perfil ativo e abra [Assistente](http://localhost:3000/assistente). Escreva em português e pressione Enter. Shift+Enter insere uma linha. As sugestões também executam consultas. **Nova conversa** descarta o contexto e os resultados anteriores. A página mantém as oito últimas respostas em memória.

### Demonstração com a base original

| Pergunta | Como conferir |
| --- | --- |
| Por que a soma dos inadimplentes por projeto dá 140 e o total é 139? | Abra **Ver evidências**. A pessoa #187 aparece nos contratos #1319 e #1323 em projetos diferentes. |
| Qual a participação das dez maiores parcelas com mais de 30 dias de atraso? | Os dez saldos somam R$ 6.084.963,40. O denominador inclui as 431 parcelas, R$ 12.373.031,36. A participação é 49,18%. |
| E se as baixas sem valor continuarem pendentes? | A continuação compara todo o recorte. O saldo em atraso aumenta R$ 101.778,48 e as pessoas passam de 139 para 153. |
| Quais são os três projetos de Belém com maior saldo em atraso há mais de 60 dias, só parcelas mensais? | Veja as três primeiras linhas. O total dos quatro projetos é R$ 621.636,75. Experimente “E por tipo de parcela?” para incluir todos os tipos no mesmo recorte geográfico e de prazo. |
| Qual é o melhor corretor? | Informe o critério e o período. Tente “Por valor em 2026”. A classificação usa contratos vigentes com corretor identificado. |
| Quantas unidades de 2 quartos estão disponíveis? | A busca inclui 2Q e Casa 2Q. Continue com “E em Manaus?”. O rótulo “2Q” sozinho indica a tipologia exata. |

Os valores acima documentam uma execução sobre a base inicial. O assistente lê o SQLite operacional em cada pergunta. Vendas e distratos posteriores podem mudar os resultados. Cada resposta quantitativa informa referência, filtros, premissas, total de linhas e eventual truncamento. **Ver evidências → SQL e parâmetros** apresenta a instrução executada e os valores para vincular aos marcadores `?` na ordem exibida. Para reproduzir, use a mesma versão dos dados e das views. Saldos e preços são somados em centavos. Os excedentes de alçada usam a regra de arredondamento do painel.

### Fase 3.2.1 · filtros e continuações

| Experimente | O que verificar |
| --- | --- |
| Quanto somam as vendas sem corretor em 2025? | No seed são 13 contratos, R$ 7.910.257,92. Continue com “E com corretor?” para ver os outros 499. |
| Quais empreendimentos venderam menos em 2026? | Responda “Por quantidade” ou “Por valor”. Confira a ordenação crescente e o período mantido. |
| Quanto temos a receber até dezembro de 2026? | “Inclua os vencidos” soma R$ 20.737.357,26. “Só a vencer” soma R$ 7.290.142,96 na mesma base. |
| Quantos compradores adquiriram exatamente três unidades? | O total é de 12 pessoas reconciliadas. A quantidade de imóveis é uma condição da consulta. |
| Qual a situação do imóvel #202? | A venda vigente prevalece sobre a disponibilidade registrada no legado. O texto e a tabela mostram Vendida. |

“Durante” fecha o período solicitado. Nas vendas, “desde” vai até a referência e “até” inclui o histórico anterior. A cidade é a do empreendimento. É possível combinar situações de estoque. Para consultar um período de vendas, prefira pedir os imóveis vendidos ou os contratos assinados. O [guia técnico](docs/assistente.md) detalha essas escolhas, os critérios de alçada e os limites de interpretação.

### Interpretação, segurança e limites

- O [interpretador](lib/assistente/interpretar.ts) usa regras locais, o catálogo de projetos e um [plano validado com Zod](lib/assistente/contratos.ts). O [servidor](app/api/assistente/route.ts) recebe somente a pergunta e, opcionalmente, o plano anterior. O [gerador de consultas](lib/assistente/consultas.ts) escolhe campos, agregações, filtros e ordenação a partir de listas fechadas. Os valores são parametrizados.
- O servidor revalida a sessão, o perfil e a conta ativa. A autenticação da rota e as consultas usam `getReadOnlyDb()`, com abertura física somente leitura e `query_only`. O início da aplicação prepara as views. O assistente não cria nem migra o banco. Pessoas e corretores aparecem por ID. Evite inserir dados pessoais. A API não grava mensagens, nem inclui detalhes de exceções nas respostas.
- A referência da carteira é **30/11/2026**. O atraso padrão é estritamente maior que 30 dias. Períodos recortam vencimentos na carteira, assinaturas nas vendas e aprovações pendentes e a data do distrato nos distratos. O estoque usa a situação efetiva atual. Use ano, mês com ano, trimestre, semestre ou intervalo com duas datas completas. A consulta não reconstrói posições históricas.
- Exemplos de dimensões disponíveis conforme a métrica incluem projeto, cidade, mês, pessoa, corretor, tipologia, situação, tipo de parcela e motivo de irregularidade. Para distinguir registros, use referências como `contrato #1323` ou `parcela #28453`. A pergunta pode combinar filtros sem estar nas sugestões. O agrupamento por projeto conta uma pessoa em cada projeto. O consolidado deduplica no conjunto inteiro.
- O serviço limita o corpo a 8 KiB, a pergunta a 500 caracteres e a lista a 50 linhas. O orçamento local admite até 100 projetos e 100 mil linhas somadas em pessoa, unidade, contrato e parcela. Os limites de exibição se aplicam depois dos totais. O aplicativo usa SQLite síncrono e foi validado no volume do teste.
- A interpretação tem vocabulário limitado. Confira os filtros antes de usar o número. Um pedido ambíguo pode exigir reformulação. Lucro líquido exige custos e despesas ausentes da base. O assistente recusa operações, credenciais e comandos SQL. Falhas de leitura e comunicação são identificadas na tela. Resultados vazios não recebem valores substitutos.

## Testes e restauração

| Comando | Finalidade |
| --- | --- |
| `pnpm test` | Executa os testes de domínio, API e integridade em uma cópia temporária do banco original. |
| `pnpm build` | Compila a aplicação e verifica os tipos. |
| `pnpm exec tsc --noEmit --incremental false` | Verifica os tipos. |
| `node --test qa/concorrencia.mjs` | Após o build, inicia dois servidores locais com a mesma cópia descartável e testa as tentativas simultâneas e as datas por HTTP. |
| `node --test qa/vendas.mjs` | Após o build, usa Chrome ou Chromium e outra cópia descartável para conferir bloqueios, respostas atrasadas, vendas e auditoria. |
| `node --test qa/assistente.mjs` | Após o build, testa em navegador a consulta, as evidências, a continuidade, a largura de 360 px, a ausência de gravações e a recuperação de falha. |
| `node --import tsx --test tests/assistente-filtros.test.ts` | Compara as interpretações e consultas de leitura com cálculos independentes no SQLite. |
| `node --test qa/ciclo-assistente.mjs` | Após o build, valida no Chrome o ciclo da unidade, as vendas e a carteira no painel e no assistente. |
| `pnpm reset-db` | Restaura a base de trabalho a partir do original. **Encerre o servidor antes. As operações locais serão perdidas.** |

Para o teste de navegador, use Playwright já disponível ou instale-o apenas em `qa` com `npm install --prefix qa --no-save --package-lock=false playwright`. Para instalar o navegador, use `npm exec --prefix qa -- playwright install chromium`. Outra opção é definir `QA_CHROMIUM` com o caminho do executável local. Os testes HTTP e de navegador escolhem portas livres em 127.0.0.1.

## Limites da demonstração

A senha compartilhada e o armazenamento em SHA-256 sem salt seguem o cenário de avaliação. O projeto inclui uma chave de sessão padrão para uso local. Essas configurações são exclusivas da demonstração com dados fictícios.

O Radar de Cobrança continua em planejamento.

## Uso de IA

O Codex (OpenAI) apoiou a implementação e a revisão do código. Nesta estabilização, reproduziu as falhas em bases descartáveis, ajustou o formulário, as regras de alçada, as datas e as parcelas, escreveu testes e conferiu os indicadores com SQLite e Python. A revisão detectou dois problemas nas próprias mudanças do Codex. Foi preciso vincular o ID como inteiro na consulta exata e encerrar o processo do servidor antes de remover o SQLite temporário no Windows. São ajustes feitos pela ferramenta durante os testes. O relato de decisões pessoais do candidato continua pendente de confirmação.

Na Fase 3.2, o Codex implementou o interpretador local, a API, a interface e os testes. Na revisão, corrigiu desvios de contexto e de filtros e conferiu as maiores parcelas diretamente nas tabelas originais com Python. A aplicação dispensa provedor generativo e chave de API. Os testes consultam SQLite real sobre cópias descartáveis. A indisponibilidade foi exercitada com banco ausente e, no navegador, com uma resposta HTTP 503 simulada. Nenhuma resposta financeira foi simulada.

## Contribuição

Crie uma branch por tarefa a partir da `main` atualizada. Separe os commits por assunto e use Conventional Commits com descrição em português, como `feat(vendas): adiciona busca por unidade`. Valide as mudanças e abra um pull request para a `main`. As regras do projeto estão em [AGENTS.md](AGENTS.md).
