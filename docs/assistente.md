# Assistente de consultas · interpretação e conferência

O assistente responde em português a perguntas sobre os dados disponíveis na simulação. Cada resultado depende da base no momento da leitura. Para repetir um cálculo, abra **Ver evidências**, confira o escopo e execute o SQL com os parâmetros na ordem exibida, em uma cópia com as mesmas views e os mesmos movimentos.

## Como se forma uma consulta

1. A rota [POST /api/assistente](../app/api/assistente/route.ts) exige sessão e perfil ativo. Valida pergunta e plano anterior com [Zod](../lib/assistente/contratos.ts). O contexto possui campos enumerados, números limitados e datas ISO. O navegador deve iniciar outra conversa ao atualizar entre versões incompatíveis do plano. A interface mantém a conversa em memória. **Nova conversa** limpa o contexto.
2. O [interpretador](../lib/assistente/interpretar.ts) identifica a métrica e o que pode herdar. [Intenção](../lib/assistente/intencao.ts) separa vínculo, cardinalidade, agrupamento, medida, direção e limite. [Filtros](../lib/assistente/filtros.ts) resolve datas, tipologias e projetos com o catálogo da própria conexão.
3. A [validação semântica](../lib/assistente/validacao.ts) verifica termos fora do vocabulário, restrições incompatíveis e combinações permitidas por métrica. Quando faltam o critério do ranking ou o início da carteira, a resposta pode levar um plano parcial para a próxima pergunta. Esclarecimentos não incluem totais.
4. O [planejador SQL](../lib/assistente/consultas.ts) escolhe expressões fechadas e vincula os valores. O [serviço](../lib/assistente/servico.ts) lê catálogo e dados na mesma fotografia do SQLite, com abertura física somente leitura e `query_only`. A consulta calcula os totais antes do `LIMIT`. A [apresentação](../lib/assistente/resposta.ts) formata o resultado, mostra as premissas, a evidência e o truncamento.
5. Uma pergunta recusada, um esclarecimento, uma consulta sem registros, uma limitação de escopo e uma indisponibilidade têm estados distintos. Só resultados de consulta incluem SQL, mesmo quando a lista está vazia.

## Regras para interpretar os resultados

| Pedido | Interpretação |
| --- | --- |
| Vendas com ou sem corretor | Contratos vigentes, separados pela presença de `id_corretor`. Um ranking por corretor considera os vínculos identificados. Um código seleciona um corretor específico. |
| Maior número, menor valor, ticket médio | Contagem, soma e média por contrato são critérios diferentes. “Venderam menos” sem medida pede confirmação. Empates usam o rótulo ou o identificador da parcela. |
| Imóveis vendidos em um período | Conta imóveis distintos nos contratos vigentes assinados no período. Duas vendas vigentes da mesma unidade afetam o valor contratado, mas a unidade é contada uma vez. |
| Compradores com duas unidades | Conta imóveis distintos por pessoa reconciliada depois dos filtros. “Duas” significa exatamente duas. “Pelo menos duas” inclui os que compraram mais. O agrupamento por pessoa permite conferir essa condição. A lista pode estar truncada. |
| Cidade | Município do empreendimento. Pessoas são deduplicadas dentro de cada grupo e também no consolidado. Somar grupos pode duplicar compradores. |
| Disponíveis e reservadas | União das situações efetivas. Uma consulta por ID mostra identificação completa, situação e preço. O estoque é atual. Reservas de aprovação bloqueiam a venda. |
| Descontos concedidos | Valores positivos em contratos fechados, inclusive os distratados posteriormente. Os registros com ágio ou erro de escala não reduzem o total. |
| Acima da alçada | Considera o limite do registrador na assinatura. Inclui aprovações válidas. Para a auditoria de irregularidades, peça “sem aprovação válida”. |
| Atraso e baixas parciais | O padrão exige mais de 30 dias. “Pelo menos 30” inclui o dia 30. “Até 30 dias de atraso” inclui de 1 a 30. A carteira vencida inclui o dia de referência. Pagamentos parciais entram pelo saldo residual. |

## Períodos e continuidade

A data de referência é **30/11/2026**. As datas são inclusivas. Nas vendas, compradores, descontos e pendências, vale a assinatura. Nos distratos, vale a data de distrato conhecida. Na carteira, a data filtra o vencimento das parcelas na posição atual.

- “Durante maio de 2025” cobre maio. Nas vendas, “desde maio de 2025” começa no primeiro dia daquele mês e termina na referência. “Até maio de 2025” inclui todo o histórico até o último dia do mês. Um ano fechado usa janeiro a dezembro.
- Em “a receber até janeiro de 2027”, responda “inclua os vencidos” para manter todo o saldo aberto até o fim do mês ou “só a vencer” para começar em 01/12/2026. Para delimitar outro intervalo de vencimentos, informe as duas datas completas.
- “E em Manaus?” substitui o local da consulta anterior. “E sem filtro de projeto?” remove a restrição geográfica. Ao agrupar por tipo de parcela ou tipologia, a categoria anterior é reaberta, salvo se a pergunta especificar uma categoria.
- Em rankings, o total corresponde a todos os registros elegíveis no recorte. O primeiro grupo e as linhas visíveis não substituem esse total. A participação das maiores parcelas usa o saldo de todas as elegíveis.

## Limitações e testes

As regras são locais e determinísticas. O vocabulário é finito. Termos desconhecidos podem exigir uma reformulação mesmo em perguntas válidas. Uma combinação inédita de palavras conhecidas pode continuar ambígua. Confira o período, os filtros, o critério e a primeira linha antes de usar o número.

Não há reconstrução de posições históricas, previsão de caixa, cálculo de lucro, filtro por corretor ativo/inativo, exclusões arbitrárias, múltiplos agrupamentos livres ou filtro por faixa monetária. Use um limite de dias de cada vez. Para cardinalidade por comprador, selecione uma região ou projeto de cada vez. A lista mostra no máximo 50 linhas e o assistente não exporta a relação completa. Sem registros, a tela informa a ausência de dados.

Os [testes de filtros](../tests/assistente-filtros.test.ts) comparam planos, SQL reexecutado, resultados e consultas independentes. O [ciclo no navegador](../qa/ciclo-assistente.mjs) cria uma base descartável, registra uma venda com aprovação e distrato e confere a unidade, as vendas e a carteira após cada operação. Os comandos e requisitos de execução ficam no [README](../README.md).
