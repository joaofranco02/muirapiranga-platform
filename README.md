# Muirapiranga — Gestão comercial e análise de carteira

Após a migração dos dados da Muirapiranga Incorporações S.A., oito imóveis apareciam como disponíveis apesar de já terem comprador. Havia também clientes com mais de um cadastro e parcelas lançadas em duplicidade. Para a equipe comercial, isso trazia o risco de vender a mesma unidade duas vezes. Para a gestão, mudava a leitura de quem voltava a comprar e de quanto ainda havia a receber.

A aplicação reúne o registro de vendas, a decisão sobre descontos e o distrato. Cada operação atualiza o estoque e, quando afeta a carteira, o painel financeiro. O assistente permite investigar um número em português e conferir os registros usados no cálculo.

Na base fictícia de **30/11/2026**, **3,09%** da carteira em aberto tinha mais de 30 dias de atraso. A conciliação revelou **79 compradores recorrentes** e a revisão das alçadas identificou **31 contratos sem aprovação válida**.

[Executar](#como-executar) · [Contas](#contas-de-demonstração) · [Roteiro](#roteiro-de-avaliação) · [Resultados](#três-perguntas-de-negócio) · [Critérios](#tratamento-dos-dados) · [Assistente](#assistente-de-consultas) · [Testes](#testes) · [Uso de IA](#como-usei-inteligência-artificial)

## Como executar

Use Git, **Node.js 22.13.0 ou superior** e npm. Com acesso ao repositório, execute em um terminal com suporte a `&&`.

```sh
git clone https://github.com/joaofranco02/muirapiranga-platform.git
cd muirapiranga-platform
npm install && npm start
```

No Windows PowerShell sem suporte a `&&`, após entrar na pasta do projeto, execute as duas etapas separadamente. Aguarde a instalação terminar com sucesso.

```powershell
npm install
npm start
```

Abra [http://localhost:3000/login](http://localhost:3000/login). A instalação requer acesso à internet. A demonstração, inclusive o assistente, funciona localmente sem arquivo `.env`, chave de API ou servidor de banco de dados.

Na primeira execução, o [script de início](scripts/start.mjs) copia `data/seed/muirapiranga_case.db` para `data/muirapiranga_case.db`, prepara as tabelas e visões SQL e compila a aplicação. Os próximos inícios preservam as operações e reutilizam a compilação. Ao trocar de versão, execute `npm run build` antes de `npm start`.

**Para recomeçar**, pare o servidor e execute `npm run reset-db` e depois `npm start`. A restauração substitui a cópia operacional e descarta as alterações locais da demonstração. O banco original permanece intacto.

O fluxo com npm foi verificado no Windows e no Ubuntu via WSL 2 com Node.js 22.23.3 e npm 10.9.9. O gerenciador indicado no [package.json](package.json) é o pnpm 12.14.0. O [arquivo de versões](pnpm-lock.yaml) fixa as dependências para esse gerenciador.

## Contas de demonstração

A senha inicial das contas fictícias é `muirapiranga2026`. Selecione uma conta no login ou preencha os campos. Todos os usuários ativos podem consultar operações, histórico, painel e assistente.

| Nome | E-mail | Perfil | Responsabilidade | Principais permissões |
| --- | --- | --- | --- | --- |
| Carla Menezes | carla.menezes@muirapiranga-case.com.br | Comercial | Atendimento | Cadastrar comprador e registrar venda |
| Rui Batista | rui.batista@muirapiranga-case.com.br | Comercial | Atendimento | Cadastrar comprador e registrar venda |
| Lia Nogueira | lia.nogueira@muirapiranga-case.com.br | Gerência Comercial | Revisão de propostas | Vender, aprovar, reprovar e distratar |
| Otávio Prado | otavio.prado@muirapiranga-case.com.br | Diretoria | Decisões de maior alçada | Vender, aprovar, reprovar e distratar |
| Bia Fontes | bia.fontes@muirapiranga-case.com.br | Financeiro | Encerramento de contratos | Consultar e distratar |
| Davi Lessa | davi.lessa@muirapiranga-case.com.br | Comercial inativo | Conta desativada | Acesso bloqueado mesmo com a senha correta |

## Roteiro de avaliação

Comece com a base recém-inicializada. Se quiser conferir os indicadores originais, consulte o painel antes da primeira venda. Para reproduzir os saldos, use **30/11/2026**, pagamento **À vista** e deixe o corretor em branco nas duas vendas. Em cada uma, pesquise `#187` e selecione a pessoa na lista. Digite os valores sem separador de milhar.

1. Entre como **Carla** e abra **Operações & Escrita → Registrar Venda**. Busque **Residencial Mirabel** e a unidade **#22**. Mantenha o preço de tabela de **R$ 686.217,03** e confirme a venda direta. O contrato fica ativo e a unidade, vendida.
2. Ainda como Carla, selecione **Edifício Alameda Norte**, unidade **#365**. Troque o preço de tabela de R$ 703.900,46 por **R$ 661.666,43**. Envie a proposta. O desconto de aproximadamente 6% supera a alçada comercial de 3%.
3. Abra o **Assistente** e pergunte “Qual a situação da unidade #365?”. A resposta deve indicar **Reservada**. A proposta aguarda aprovação e ainda não gerou parcelas.
4. Saia e entre como **Lia**. Em **Operações & Escrita → Fila de Aprovações**, escolha **Aprovar Venda**. Confira a situação **Vendida** no assistente e o novo saldo em **Painel Analítico → Inadimplência**.
5. Em **Histórico de Auditoria**, localize o segundo contrato e clique em **Inspecionar estado anterior e estado novo**. Anote o número do contrato, que será `#1530` se a sequência começar na base original.
6. Entre como **Bia**. Em **Operações & Escrita → Contratos Ativos & Distrato**, pesquise o contrato anotado. Selecione **Distratar**, informe 30/11/2026 e confirme. A unidade #365 volta a ficar **Disponível**.
7. Confira o painel e pergunte “Quanto temos em aberto?” no assistente. Abra **Ver evidências** e depois **SQL e parâmetros** para conferir o cálculo.

| Momento | Situação da #365 | Vendas vigentes assinadas em 2026 | Carteira em aberto |
| --- | --- | ---: | ---: |
| Base inicial | Disponível | 599 | R$ 399.935.644,20 |
| Venda da #22 | Disponível | 600 | R$ 400.621.861,23 |
| Reserva da #365 | Reservada | 600 | R$ 400.621.861,23 |
| Aprovação da #365 | Vendida | 601 | R$ 401.283.527,66 |
| Distrato da #365 | Disponível | 600 | R$ 400.621.861,23 |

A venda da #22 continua ativa. A modalidade à vista gera uma parcela em aberto na assinatura. Registrar a venda não confirma o recebimento do dinheiro.

## Como interpretei o problema

Ao revisar o fluxo, pedi que o efeito de cada operação fosse conferido no estoque, no painel e no assistente. A reserva já impede uma segunda venda, mas seria prematuro incluir a proposta na carteira. O distrato retira o saldo da cobrança e preserva a decisão de desconto para auditoria.

O banco original preserva os 34.075 registros recebidos nas oito tabelas. A aplicação interpreta as inconsistências em [cinco visões SQL](sql/schema_aditivo_e_views.sql). Operações, painel e assistente consultam essas definições comuns. Quando há mais de uma interpretação plausível, como numa baixa sem valor, o painel mostra o efeito de mudar a premissa.

## Três perguntas de negócio

Os valores a seguir correspondem à base original, antes do roteiro. Para conferi-los, abra as três abas do **Painel Analítico**.

### Quanto da carteira está em atraso há mais de 30 dias?

**R$ 12.373.031,36**, distribuídos entre **139 clientes**. Esse saldo representa **3,09%** de tudo o que está em aberto e **92,01%** do saldo vencido. A escolha do denominador muda a leitura do risco.

| Posição em 30/11/2026 | Parcelas | Clientes distintos | Saldo |
| --- | ---: | ---: | ---: |
| Em aberto, incluindo vencimentos futuros | 11.053 | 838 | R$ 399.935.644,20 |
| Vencidas até a data de referência, inclusive | 565 | 192 | R$ 13.447.214,30 |
| Com mais de 30 dias de atraso | 431 | 139 | R$ 12.373.031,36 |
| Mais de 30 dias, cenário conservador | 450 | 153 | R$ 12.474.809,84 |

O saldo com mais de 30 dias faz parte do vencido, que já integra a carteira em aberto. O último simula a manutenção das baixas sem valor como pendentes. Nesse cenário, 19 parcelas voltam ao recorte de mais de 30 dias, um acréscimo de **R$ 101.778,48**. Vale conciliá-las antes de cobrar os clientes.

A primeira revisão de cobrança pode começar por **Residencial Mirabel, Torre Jatobá e Pátio Ingá Offices**. Juntos, concentram R$ 5.815.505,08, ou 47,00% do atraso superior a 30 dias. No Mirabel, seis clientes respondem por R$ 2.597.716,87, equivalentes a 40,54% da carteira do próprio empreendimento.

<details>
<summary>Ver os 14 empreendimentos por valor em atraso</summary>

As contagens e o atraso consideram mais de 30 dias. A última coluna divide esse atraso pela carteira em aberto do respectivo projeto.

| Empreendimento | Parcelas | Clientes | Atraso (R$) | Em aberto (R$) | Atraso / aberto |
| --- | ---: | ---: | ---: | ---: | ---: |
| Residencial Mirabel | 13 | 6 | 2.597.716,87 | 6.407.396,68 | 40,54% |
| Torre Jatobá | 23 | 11 | 1.765.140,58 | 6.782.910,61 | 26,02% |
| Pátio Ingá Offices | 55 | 14 | 1.452.647,63 | 41.528.848,83 | 3,50% |
| Vila Andiroba | 77 | 18 | 1.043.100,40 | 39.232.233,94 | 2,66% |
| Cedro Azul | 31 | 9 | 1.012.110,99 | 49.040.223,03 | 2,06% |
| Monte Verde Residence | 7 | 4 | 907.870,82 | 23.507.489,93 | 3,86% |
| Horizonte Leste | 25 | 10 | 713.989,56 | 32.916.780,14 | 2,17% |
| Residencial Copaíba | 81 | 18 | 615.905,55 | 48.547.461,71 | 1,27% |
| Parque das Garças | 39 | 18 | 545.140,76 | 42.280.353,22 | 1,29% |
| Bacuri Business | 5 | 3 | 495.362,56 | 18.774.109,31 | 2,64% |
| Recanto Tucumã | 10 | 7 | 488.394,70 | 15.403.923,79 | 3,17% |
| Vista do Rio | 31 | 12 | 442.118,98 | 47.226.111,14 | 0,94% |
| Jardim Pupunha | 8 | 4 | 179.342,11 | 9.441.147,17 | 1,90% |
| Edifício Alameda Norte | 26 | 6 | 114.189,85 | 18.846.654,70 | 0,61% |

As linhas somam 140 clientes. A pessoa `#187` tem saldo em atraso no Pátio Ingá Offices e no Jardim Pupunha. Conta uma vez em cada projeto e uma vez no consolidado de 139 pessoas.

</details>

### Quantos compradores distintos adquiriram mais de uma unidade?

Há **1.314 compradores distintos** em vendas vigentes. Desses, **79 adquiriram mais de uma unidade**. A contagem considera imóveis distintos por pessoa.

| Critério | Compradores | Mais de uma unidade | Exatamente duas | Exatamente três |
| --- | ---: | ---: | ---: | ---: |
| Pelo código cadastral original | 1.362 | 41 | 39 | 2 |
| Após conciliação | 1.314 | 79 | 67 | 12 |

Na base inteira, 1.587 cadastros representam 1.522 pessoas pelo critério adotado. O agrupamento por CPF normalizado identificou 40 registros excedentes. Outros 25 sem CPF puderam ser associados por nome e telefone. Entre os compradores, a contagem bruta superestimava o alcance comercial em 48 pessoas e ocultava 38 casos de recorrência.

### Quantos contratos ultrapassaram a alçada sem aprovação válida?

Dos **438 contratos** fechados acima do limite de quem registrou a venda, **407** tiveram aprovação válida. Nos **31 restantes**, faltou aprovador em 18, o aprovador tinha alçada insuficiente em 9 e houve autoaprovação em 4.

A aprovação precisa vir de outra pessoa com alçada suficiente. A análise considera a política em vigor **na assinatura**, inclusive para contratos distratados depois. Aplicar os limites atuais ao passado mudaria a avaliação de decisões tomadas sob outra política. Até 30/06/2025, Comercial e Gerência podiam conceder 5% e 10%, respectivamente. Desde 01/07/2025, os tetos são 3% e 8%, na mesma ordem. A Diretoria tem alçada de 100% nos dois períodos.

| Medida nos 31 contratos | Valor | Interpretação |
| --- | ---: | --- |
| Desconto integral | R$ 1.094.007,90 | Diferença total entre preço de tabela e preço contratado |
| Excedente sobre a alçada do registrador | R$ 533.626,58 | Parte do desconto que exigia autorização de outra pessoa |
| Excedente sobre o maior teto dos participantes distintos | R$ 306.718,48 | Considera também o teto do aprovador, mesmo se insuficiente para autorizar a venda |

O último cálculo mede quanto ficou acima da maior alçada presente. A aprovação insuficiente continua irregular. As três medidas descrevem os mesmos contratos e não devem ser somadas. Para estimar perda financeira, seria preciso saber por qual preço cada venda teria ocorrido sem a concessão.

<details>
<summary>Ver os 11 projetos e os 17 corretores vinculados às irregularidades</summary>

O vínculo comercial identifica os contratos a revisar. A alçada é do usuário que registrou ou aprovou a venda. O corretor vinculado pode não ter participado da decisão.

| Projeto | Contratos | Desconto integral (R$) | Corretores vinculados |
| --- | ---: | ---: | --- |
| Vista do Rio | 5 | 219.172,71 | Flávia Freitas, Jéssica Nascimento, Kléber Mendes, Larissa Rocha, Valéria Silva |
| Monte Verde Residence | 4 | 204.792,10 | Beatriz Cardoso, Kléber Mendes, Natália Teixeira, Otávio Teixeira |
| Pátio Ingá Offices | 2 | 158.388,65 | Jéssica Nascimento, Kléber Mendes |
| Parque das Garças | 4 | 129.370,07 | Flávia Silva, Natália Lobato, Valéria Silva |
| Residencial Mirabel | 4 | 98.315,11 | Caio Moreira, Flávia Freitas, João Fernandes, Kléber Mendes |
| Horizonte Leste | 4 | 88.914,27 | Caio Moreira, Flávia Freitas, Larissa Barbosa, Yasmin Vieira |
| Torre Jatobá | 2 | 57.180,88 | Caio Moreira, João Fernandes |
| Residencial Copaíba | 2 | 41.189,06 | João Fernandes, Thiago Nascimento |
| Recanto Tucumã | 1 | 40.323,73 | Daniela Fernandes |
| Vila Andiroba | 2 | 30.522,83 | Beatriz Cardoso, Otávio Mendes |
| Cedro Azul | 1 | 25.838,49 | Thiago Nascimento |

Em **Alçadas**, alterne entre projeto e corretor e filtre pelo motivo da irregularidade para conferir os contratos.

</details>

## Tratamento dos dados

Os critérios abaixo explicam como a aplicação interpreta a base recebida. As premissas sobre registros incompletos podem ser revistas com a área responsável.

<details>
<summary>Ver regras, justificativas e efeitos nos indicadores</summary>

| Problema encontrado | Regra adotada | Justificativa | Impacto |
| --- | --- | --- | --- |
| Variações de grafia | Normalizar acentos, espaços, maiúsculas e situações equivalentes nas visões | A grafia varia após a migração | Um mesmo estado entra em uma única categoria |
| Venda vigente e situações contraditórias | Contar contratos ativos ou quitados sem data de distrato. A data de distrato prevalece sobre o rótulo ativo | Uma venda desfeita deixa de compor a carteira | 1.405 vigentes, sendo 1.260 ativos e 145 quitados. Dos 123 distratados, 12 ainda constavam como ativos |
| Unidade e contrato em desacordo | Verificar primeiro a pendência de aprovação, depois a venda vigente e, na ausência delas, preservar permuta ou reserva cadastral | O cadastro isolado pode induzir a uma segunda venda | Oito unidades cadastradas como disponíveis ficam bloqueadas. O estoque efetivo tem 674 disponíveis, 55 reservadas, 1.399 vendidas e 72 em permuta |
| Duas vendas vigentes na mesma unidade | Preservar os dois contratos e contar o imóvel uma vez no estoque | A base não determina qual contrato deve ser revisto | Seis imóveis explicam a diferença entre 1.405 contratos e 1.399 unidades vendidas |
| Cadastros duplicados | Priorizar CPF normalizado. Associar um cadastro sem CPF a um CPF conhecido apenas se nome e telefone coincidirem com um único CPF | Há homônimos. Nome sozinho é insuficiente | Sem vínculo seguro com um CPF, agrupar separadamente por nome e telefone ou usar o ID se faltar telefone. Contatos compartilhados ainda exigem revisão |
| Parcelas repetidas | Manter uma por contrato, tipo e número. Preferir indício de pagamento e depois o menor ID | Evitar somar a mesma obrigação duas vezes | Das 25.921 parcelas de vendas vigentes, restam 25.906 após retirar 15 repetições do cálculo |
| Pagamentos parciais | Deduzir o valor pago | Parte da dívida já foi liquidada | Só o saldo das 43 parcelas parciais entra na carteira |
| Baixa com data e sem valor | Presumir quitação no cenário padrão. Manter a dívida no conservador | A data indica uma baixa, mas falta confirmar o montante | 20 parcelas exigem conciliação, das quais 19 superam 30 dias |
| Valor integral sem data | Reconhecer o valor recebido e conservar a data desconhecida | Evitar cobrar de novo ou inventar uma data | 14 parcelas quitadas sem data de recebimento |
| Possível erro de escala | Sinalizar valores acima do dobro da tabela e impedir esse valor em novas vendas | A base não permite inferir o preço correto | Três contratos preservados podem distorcer o valor médio. Preços acima da tabela não geram desconto positivo |
| Corretor ausente | Incluir a venda no total e permitir filtrar a ausência de vínculo | O contrato existe mesmo sem atribuição a um corretor | 25 contratos vigentes ficam fora da classificação por corretor identificado |
| Aprovação irregular | Exigir outra pessoa com limite suficiente na assinatura | A autorização precisa cobrir todo o desconto | Os 31 casos ficam identificados para revisão, sem anular as vendas |
| Corte temporal | Fixar a posição em 30/11/2026. Separar vencido até o corte de atraso superior a 30 dias | Uma parcela de 31/10 tem exatamente 30 dias | Só vencimentos anteriores a 31/10/2026 entram no segundo grupo. A carteira aberta inclui os futuros |
| Arredondamento | Comparar preços em centavos e limites em pontos-base. Arredondar o excedente consolidado após a soma | O percentual exibido pode ocultar um centavo | O limite exato é aceito. Um centavo adicional de desconto exige aprovação |

</details>

## Da proposta ao distrato

Pesquise o projeto e a unidade pelo código. Bloco e número podem se repetir no mesmo empreendimento. Selecione o comprador existente ou cadastre um novo. Alterar a pesquisa desfaz a seleção anterior. Um possível duplicado precisa ser conferido antes de criar outro registro. Quando informado, o CPF fictício deve ter 11 dígitos. A base usa dígitos verificadores inválidos de propósito.

O [cálculo de desconto](lib/domain/desconto.ts) compara o preço de tabela com o valor proposto. Um preço acima da tabela exige confirmação. Só unidades com situação efetiva **Disponível** podem ser vendidas.

```mermaid
flowchart TD
    D["Unidade disponível"] -->|Dentro da alçada| V["Contrato ativo e unidade vendida"]
    D -->|Acima da alçada| P["Contrato aguardando aprovação e unidade reservada"]
    P -->|Aprovação| V
    P -->|Reprovação| R["Contrato reprovado"]
    R -->|Sem outra venda ou pendência| D
    V -->|Distrato| T["Contrato distratado"]
    T -->|Sem outra venda vigente| D
    T -->|Outra venda vigente| B["Unidade continua vendida"]
```

Para aprovar ou reprovar, é preciso ser da Gerência ou da Diretoria, ter alçada suficiente e ser uma pessoa diferente de quem registrou a proposta. A fila usa a data de referência para a decisão. O distrato exige contrato ativo e data igual ou posterior à assinatura e à aprovação, quando houver. Nenhuma dessas operações aceita data posterior ao corte.

A ativação gera as [parcelas em aberto](lib/domain/parcelas.ts). O distrato suspende as que ainda estiverem em aberto e preserva os registros. O **Histórico de Auditoria** identifica o responsável, o instante real da ação e os dados antes e depois da mudança.

<details>
<summary>Como o plano de pagamento fecha no valor do contrato</summary>

À vista, a parcela única vence na assinatura. No financiamento bancário, a entrada é de 10% e cerca de 25% se distribuem em 6 a 36 mensalidades, conforme a previsão de entrega. No plano direto com a incorporadora, a entrada é de 15% e cerca de 60% se dividem em 24 mensalidades.

Nos dois planos parcelados, a entrada vence na assinatura. Os valores são arredondados em centavos e o saldo exato fica para as chaves, um mês após a última mensalidade. Parcelas nulas ou negativas impedem até mesmo a reserva.

</details>

## Arquitetura

| Tecnologia | Responsabilidade | Motivo da escolha |
| --- | --- | --- |
| Next.js, React e TypeScript | Páginas, componentes interativos e rotas HTTP no mesmo projeto | Compartilhar tipos entre tela e servidor e executar a aplicação em um processo local |
| SQLite e `node:sqlite` | Dados, visões e transações | Trabalhar com a base recebida sem instalar um serviço de banco ou compilar um driver adicional |
| Zod | Validar dados da API e planos do assistente | Restringir campos e combinações antes de consultar ou gravar |
| Tailwind CSS e Lucide React | Estilos e ícones dos componentes | Manter a navegação e os formulários consistentes em telas de diferentes tamanhos |
| Recharts | Gráficos do painel | Comparar os projetos e mostrar o efeito da conciliação |
| `node:test`, `tsx` e Playwright | Testes em TypeScript, HTTP e navegador | Conferir regras isoladas e reproduzir a sequência usada pelas equipes |

Os [componentes](components) apresentam os dados. Os [Route Handlers](app/api) validam a sessão e o perfil ativo nas rotas protegidas. A [camada de domínio](lib/domain) aplica as regras de venda, alçada, distrato e indicadores.

A [conexão operacional](lib/db/connection.ts) usa chaves estrangeiras, WAL e espera de até cinco segundos por um bloqueio. Com `BEGIN IMMEDIATE`, a aplicação obtém acesso de escrita antes de conferir novamente a unidade ou a pendência. Assim, duas solicitações simultâneas não conseguem confirmar a mesma venda ou decidir o mesmo contrato duas vezes. Contrato, estoque, parcelas e histórico são gravados na mesma transação. Se uma etapa falhar, as mudanças são desfeitas.

## Assistente de consultas

Comece uma **Nova conversa** a cada grupo. Para testar uma continuação, envie a segunda frase na mesma conversa. Os resultados são da base inicial.

| Pergunta ou continuação | Resultado esperado |
| --- | --- |
| Quanto temos em atraso há mais de 30 dias? | R$ 12.373.031,36 em 431 parcelas de 139 pessoas |
| ↳ E se as baixas sem valor continuarem pendentes? | R$ 12.474.809,84 em 450 parcelas de 153 pessoas |
| Quantas vendas foram realizadas sem corretor? | 25 contratos vigentes, R$ 14.848.826,18 |
| ↳ E em 2025? | 13 contratos sem corretor, R$ 7.910.257,92 |
| Quais projetos venderam menos em 2026? | Pede que se escolha entre quantidade de vendas e valor contratado |
| ↳ Por quantidade. | Edifício Alameda Norte tem a menor quantidade, 16 das 599 vendas vigentes do período |
| Qual cidade tem mais clientes inadimplentes? | Belém, com 43 clientes. A cidade é a do empreendimento |
| Quantos compradores adquiriram exatamente duas unidades? | 67 pessoas |
| Qual a situação da unidade #365? | Disponível no Edifício Alameda Norte, com preço de tabela de R$ 703.900,46 |

Confira os filtros e o período na resposta e abra **Premissas do cálculo**. Em **Ver evidências**, examine as linhas do resultado. A opção **SQL e parâmetros** mostra a consulta e a ordem dos valores usados. Os totais são calculados antes do limite de **50 linhas**. Para repetir a consulta, use uma cópia operacional com as mesmas visões e os mesmos movimentos.

O interpretador local identifica a intenção, extrai filtros e resolve períodos. Nas vendas, “durante 2025” restringe a assinatura ao ano, “desde janeiro de 2025” vai até a referência e “até 2025” inclui os anos anteriores. O navegador mantém o plano anterior em memória para completar escolhas pendentes. **Nova conversa** limpa esse contexto.

A validação semântica verifica se a medida admite as condições pedidas. O plano estruturado passa pelo Zod e o servidor monta SQL parametrizado a partir de expressões previstas. Os pedidos de escrita são recusados. A [conexão exclusiva de leitura](lib/db/connection-readonly.ts) abre o SQLite com `readOnly: true` e `PRAGMA query_only = ON`.

Esse caminho determinístico permite repetir um cálculo sem custo de API ou envio dos dados a um modelo externo. A cobertura linguística é limitada. Algumas negações, exclusões e combinações de filtros podem exigir reformulação. O assistente pode pedir esclarecimentos, como na classificação acima. Não executa SQL livre. Consulte os [critérios, exemplos e limites do assistente](docs/assistente.md).

## Testes

Após instalar as dependências, execute na raiz do projeto.

```sh
npx tsc --noEmit --incremental false
npm test
npm run build
node --test qa/concorrencia.mjs
```

Os **54 testes** de `npm test` cobrem domínio, integração, API, cálculos financeiros e regressões do assistente. Entre os casos estão o desconto no limite e um centavo além dele, parcelas inválidas, datas posteriores ao corte e distrato anterior à aprovação. Os [testes de filtros](tests/assistente-filtros.test.ts) comparam o significado da pergunta, o plano e os registros do SQLite.

Depois da compilação, o [teste HTTP](qa/concorrencia.mjs) usa duas instâncias sobre uma cópia descartável. Nas disputas pela mesma unidade ou pela decisão de uma venda, uma solicitação é aceita e a outra recebe conflito.

Para executar os **quatro testes de navegador**, instale o Playwright apenas na pasta `qa` e baixe o Chromium.

```sh
npm install --prefix qa --no-save --package-lock=false playwright
npm exec --prefix qa -- playwright install chromium
node --test --test-concurrency=1 qa/vendas.mjs qa/assistente.mjs qa/ciclo-assistente.mjs
```

Os testes verificam a seleção do comprador, inclusive com respostas de busca atrasadas, e a preservação da leitura do assistente sem gravação. O [ciclo da unidade](qa/ciclo-assistente.mjs) compara o navegador, a API, o painel e o SQLite. As suítes usam cópias temporárias do banco. As verificações das auditorias independentes ficam fora do repositório e dessa contagem.

## Como usei inteligência artificial

Usei o Gemini para estruturar o projeto e o Codex para implementar funcionalidades, investigar os dados no SQLite, escrever testes e revisar a documentação. Pedi que as revisões fossem feitas em cópias da base, com testes no navegador e conferência dos resultados no SQLite. O assistente da Muirapiranga funciona localmente, com regras de interpretação e consultas SQL, sem depender de um modelo generativo.

**1. Quem está comprando o imóvel?** Na primeira revisão, o formulário mostrou “Nenhum cliente encontrado” e ainda permitiu registrar uma venda de R$ 686.217,03 para o comprador anterior. Pedi que esse fluxo fosse corrigido antes de avançar com o assistente. Agora, alterar a busca desfaz a seleção e exige uma nova escolha. O [teste de venda no navegador](qa/vendas.mjs) também confirma que uma resposta atrasada não troca o comprador escolhido.

**2. Vendas sem corretor.** Os 43 testes do [PR #4](https://github.com/joaofranco02/muirapiranga-platform/pull/4) passaram. Mesmo assim, pedi uma segunda revisão para conferir se as respostas atendiam às perguntas de negócio. Ao receber “Liste as vendas sem corretor”, o assistente retornava os 1.380 contratos **com** corretor. Pedi ao Codex que reproduzisse o erro. A correção separou o filtro “sem corretor” do agrupamento “por corretor”. A consulta passou a trazer os **25 contratos sem corretor**, que somam R$ 14.848.826,18. O [teste de regressão](tests/assistente-filtros.test.ts) confere se as vendas com e sem corretor somam o total de cada ano, em quantidade e em valor.

**3. Qual versão o avaliador vai executar?** Pedi uma revisão do código disponível no GitHub. Ao repetir as 70 perguntas, o Codex obteve apenas 46 respostas iguais às da versão local corrigida. O PR #4 havia integrado uma versão anterior. Pedi ao Codex que verificasse se os cinco commits de correção tinham chegado à `main` pelo [PR #5](https://github.com/joaofranco02/muirapiranga-platform/pull/5). Depois da integração, as 70 respostas coincidiram. O [teste da unidade #365](qa/ciclo-assistente.mjs) também confirmou que o assistente acompanhava a reserva, a venda e a liberação do imóvel após o distrato.

Para a demonstração, usei o ChatGPT para preparar o roteiro e as instruções de gravação com o Skydive. Usei o Claude na edição do vídeo.

## Limites da demonstração

A autenticação segue o enunciado, com senha fictícia compartilhada, SHA-256 sem salt e configuração de sessão para uso local. O acesso deve ficar restrito à demonstração. Para uso real, seria necessário rever as credenciais e a gestão de sessões.

A base retrata uma posição em 30/11/2026. Filtrar por data não reconstrói a carteira de cada mês. A base não informa os custos e as despesas necessários ao cálculo do lucro. O cronograma de vencimentos também não prevê o recebimento efetivo. Em um ambiente com muitas gravações simultâneas, seria preciso medir o impacto da fila de escritas do SQLite.

Uma possível evolução seria priorizar a cobrança por concentração de saldo e idade da dívida, depois de conciliar as baixas incompletas.
