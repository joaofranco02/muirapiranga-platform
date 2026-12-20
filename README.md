# muirapiranga-platform

Aplicação de demonstração da Muirapiranga Incorporações S.A. para registrar vendas, decidir descontos acima da alçada, distratar contratos e consultar o histórico de alterações. Usa Next.js, React, TypeScript e SQLite nativo do Node.js.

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

## Testes e restauração

| Comando | Finalidade |
| --- | --- |
| `pnpm test` | Executa os testes de domínio, API e integridade em uma cópia temporária do banco original. |
| `pnpm build` | Compila a aplicação e verifica os tipos. |
| `pnpm exec tsc --noEmit --incremental false` | Verifica os tipos. |
| `node --test qa/concorrencia.mjs` | Após o build, inicia dois servidores locais com a mesma cópia descartável e testa as tentativas simultâneas e as datas por HTTP. |
| `node --test qa/vendas.mjs` | Após o build, usa Chrome ou Chromium e outra cópia descartável para conferir bloqueios, respostas atrasadas, vendas e auditoria. |
| `pnpm reset-db` | Restaura a base de trabalho a partir do original. **Encerre o servidor antes. As operações locais serão perdidas.** |

Para o teste de navegador, use Playwright já disponível ou instale-o apenas em `qa` com `npm install --prefix qa --no-save --package-lock=false playwright`. Para instalar o navegador, use `npm exec --prefix qa -- playwright install chromium`. Outra opção é definir `QA_CHROMIUM` com o caminho do executável local. Os testes HTTP e de navegador escolhem portas livres em 127.0.0.1.

## Limites da demonstração

A senha compartilhada e o armazenamento em SHA-256 sem salt seguem o cenário de avaliação. O projeto inclui uma chave de sessão padrão para uso local. Essas configurações são exclusivas da demonstração com dados fictícios.

O assistente em linguagem natural e o radar de cobrança estão em planejamento. As páginas atuais desses módulos apresentam o escopo previsto.

## Uso de IA

O Codex (OpenAI) apoiou a implementação e a revisão do código. Nesta estabilização, reproduziu as falhas em bases descartáveis, ajustou o formulário, as regras de alçada, as datas e as parcelas, escreveu testes e conferiu os indicadores com SQLite e Python. A revisão detectou dois problemas nas próprias mudanças do Codex. Foi preciso vincular o ID como inteiro na consulta exata e encerrar o processo do servidor antes de remover o SQLite temporário no Windows. São ajustes feitos pela ferramenta durante os testes. O relato de decisões pessoais do candidato continua pendente de confirmação.

## Contribuição

Crie uma branch por tarefa a partir da `main` atualizada. Separe os commits por assunto e use Conventional Commits com descrição em português, como `feat(vendas): adiciona busca por unidade`. Valide as mudanças e abra um pull request para a `main`. As regras do projeto estão em [AGENTS.md](AGENTS.md).
