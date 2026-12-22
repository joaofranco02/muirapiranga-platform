# Muirapiranga — Gestão comercial e análise de carteira

Após a migração da base da Muirapiranga, oito imóveis com comprador apareciam como disponíveis. Um deles é a unidade **#202**, vinculada ao contrato **#1444**. Para evitar uma segunda venda, a aplicação cruza o cadastro de cada imóvel com os contratos vigentes e as propostas em aprovação. Assim, a equipe comercial vê o que pode vender e a diretoria consegue conferir os números a partir dos mesmos registros.

A base fictícia da Muirapiranga Incorporações S.A. reúne **34.075 registros em oito tabelas**. Em **30/11/2026**, as parcelas com mais de 30 dias de atraso representam **3,09%** da carteira em aberto. A conciliação identificou **79 compradores** com mais de uma unidade e **31 contratos** acima da alçada sem aprovação válida.

[Executar localmente](#como-executar) · [Seguir uma venda até o distrato](#roteiro-de-avaliação) · [Operação e recuperação](#operação-local-runbook)

| Área | Onde acessar | O que conferir |
| --- | --- | --- |
| [Autenticação e perfis](#autenticação-e-perfis) | `/login` | Quem pode entrar, vender, decidir e distratar |
| [Camada de escrita](#camada-de-escrita) | `/operacoes` | Disponibilidade, comprador, desconto, aprovação e parcelas |
| [Histórico de auditoria](#histórico-de-auditoria) | `/historico` | Quem fez cada alteração e o que mudou no contrato |
| [Camada analítica](#camada-analítica) | `/analitico` | Inadimplência, recorrência de compra e descontos irregulares |
| [Assistente em linguagem natural](#assistente-em-linguagem-natural) | `/assistente` | Perguntas em português, premissas, registros e SQL |

[Modelagem e dados](#decisões-de-modelagem-e-tratamento-dos-dados) · [Arquitetura e API](#arquitetura-e-api) · [Testes](#testes) · [Limitações](#limitações-conhecidas) · [Uso de IA](#como-usei-inteligência-artificial)

## Como executar

Instale Git, **Node.js 22.13.0 ou superior** e npm. O projeto usa o módulo nativo `node:sqlite`. O banco inicial acompanha o repositório.

```sh
git clone https://github.com/joaofranco02/muirapiranga-platform.git
cd muirapiranga-platform
npm install && npm start
```

Se o PowerShell não reconhecer `&&`, execute `npm install` e, quando a instalação terminar com sucesso, `npm start` em outra linha.

Abra [http://localhost:3000/login](http://localhost:3000/login). Na primeira execução, o [script de início](scripts/start.mjs) prepara uma cópia do SQLite, cria as estruturas adicionais e compila a aplicação. Aguarde o servidor ficar pronto. A instalação requer internet. A demonstração e o assistente funcionam localmente, sem arquivo `.env`, chave de API ou serviço de banco separado.

No primeiro acesso, selecione **Carla Menezes** e clique em **Entrar na Plataforma**. Para conferir os indicadores originais, abra **Painel Analítico** antes de gravar a primeira venda.

## Autenticação e perfis

Na tela de login, selecione um cartão para preencher os campos ou informe o e-mail e a senha de demonstração `muirapiranga2026`. Todos os usuários ativos podem consultar as quatro áreas internas. Para trocar de perfil, use **Sair**.

| Conta de demonstração | Perfil | Registrar venda | Aprovar ou reprovar | Distratar |
| --- | --- | :---: | :---: | :---: |
| **Carla Menezes**<br>`carla.menezes@muirapiranga-case.com.br` | Comercial | Sim | Não | Não |
| **Rui Batista**<br>`rui.batista@muirapiranga-case.com.br` | Comercial | Sim | Não | Não |
| **Lia Nogueira**<br>`lia.nogueira@muirapiranga-case.com.br` | Gerência Comercial | Sim | Sim | Sim |
| **Otávio Prado**<br>`otavio.prado@muirapiranga-case.com.br` | Diretoria | Sim | Sim | Sim |
| **Bia Fontes**<br>`bia.fontes@muirapiranga-case.com.br` | Financeiro | Não | Não | Sim |
| **Davi Lessa**<br>`davi.lessa@muirapiranga-case.com.br` | Comercial inativo | Acesso bloqueado | — | — |

O servidor aplica **controle de acesso por perfil (RBAC)**. Para [decidir uma proposta](lib/domain/aprovacoes.ts), a pessoa também precisa ter alçada suficiente na data da assinatura e ser diferente de quem registrou a venda. Em 30/11/2026, os limites são **3%** para Comercial, **8%** para Gerência e **100%** para Diretoria. O Financeiro não tem alçada comercial.

### Como o servidor valida o login e a sessão

1. O [login](app/api/auth/login/route.ts) procura o e-mail normalizado na tabela `usuario`, compara a senha em SHA-256 com `senha_hash` e exige `ativo = 1`. Com a senha correta, Davi recebe `403` por estar inativo.
2. O servidor emite um [cookie de sessão](lib/domain/auth.ts) chamado `muirapiranga_session`. O formato é próprio, sem JWT. A assinatura HMAC-SHA256 protege a integridade do ID do usuário e dos horários de emissão e expiração. O cookie vale sete dias, usa `HttpOnly` e `SameSite=Lax` e recebe o atributo `Secure` quando `COOKIE_SECURE=true`.
3. **Sair** chama [`POST /api/auth/logout`](app/api/auth/logout/route.ts) e expira o cookie no navegador. Consulte os [limites da autenticação e das sessões](#autenticação-e-sessões) antes de disponibilizar a aplicação fora do ambiente local.

### Proteção das páginas e da API

O [layout da área interna](app/(sistema)/layout.tsx) chama `getServerSessionUser()` e redireciona para `/login` se não obtiver um usuário ativo. As páginas de [operações](app/(sistema)/operacoes/page.tsx), [histórico](app/(sistema)/historico/page.tsx) e [análise](app/(sistema)/analitico/page.tsx) também verificam a sessão antes de consultar os dados.

O projeto usa Node.js para verificar a assinatura com `node:crypto` e consultar o perfil atual no SQLite com [`node:sqlite`](lib/db/connection.ts). Essas verificações ficam junto às operações de leitura e escrita, sem `middleware.ts` ou `proxy.ts`. O [Next.js pode reutilizar o layout durante a navegação](https://nextjs.org/docs/15/app/guides/authentication#layouts-and-auth-checks). Uma chamada direta à API também pode ocorrer sem passar pela página.

Por isso, cada rota protegida chama [`requireAuth()`](lib/domain/auth.ts). A função valida a assinatura e a expiração, relê `ativo` e `perfil` no banco e verifica as permissões da operação. Sessão ausente, inválida ou expirada resulta em `401`. Conta inativa ou perfil sem permissão resulta em `403`.

**Exemplo de autorização.** Bia, do Financeiro, pode consultar o [catálogo de vendas](app/api/vendas/route.ts) com `GET /api/vendas`. Se tentar registrar uma venda com `POST /api/vendas`, a API responde `403`. O [teste de autorização](tests/phase2.test.ts) confere esse bloqueio. No [assistente](app/api/assistente/route.ts), os quatro perfis ativos podem consultar os dados por uma conexão somente de leitura.

## Camada de escrita

### `/operacoes` — venda, aprovação e distrato

A tela **Operações & Escrita** tem três abas. O Financeiro entra diretamente na de distratos. Os demais perfis começam no registro de venda.

| Aba | Como usar | O que conferir |
| --- | --- | --- |
| **Registrar Venda** | Busque o empreendimento por nome, código ou cidade. Escolha a unidade pelo ID e informe data, valor, forma de pagamento e comprador. O corretor é opcional. | O simulador compara o desconto com a política da data e mostra se a venda é direta ou depende de aprovação. |
| **Fila de Aprovações** | Confira quem enviou a proposta, o preço de tabela, o valor negociado e a alçada exigida. Registre uma observação se necessário. | Quem tem permissão pode aprovar ou reprovar. A fila informa o motivo quando a decisão está bloqueada. |
| **Contratos Ativos & Distrato** | Filtre por projeto ou pesquise por contrato, unidade, cliente, CPF ou bloco. Selecione **Distratar** e informe a data. | Antes de confirmar, confira o saldo que deixará de ser cobrado e se o imóvel poderá voltar ao estoque. |

Como o bloco e o número podem se repetir no mesmo projeto, confira o **ID da unidade** antes de prosseguir.

**Na escolha do comprador**, busque por nome, CPF, telefone ou `#ID` e selecione o resultado. Alterar a busca desfaz a seleção anterior. Para um novo cadastro, informe nome, telefone com DDD, cidade, UF e origem. Se houver coincidência de CPF ou de nome e telefone, escolha o cadastro existente ou confirme que deseja criar outro. O CPF opcional exige 11 dígitos. Os documentos fictícios da base têm dígitos verificadores inválidos de propósito.

**Na simulação de preço**, o [simulador](lib/domain/desconto.ts) calcula o percentual de desconto por `(preço de tabela − valor contratado) ÷ preço de tabela × 100`. A decisão usa centavos e pontos-base para evitar que o arredondamento do percentual aprove um desconto um centavo acima do limite. Um preço acima da tabela exige confirmação. Acima do dobro da tabela, a gravação é bloqueada. Assinatura, decisão e distrato têm como limite 30/11/2026.

### Quando uma proposta vira cobrança

Uma reserva já impede outra venda. Só a ativação do contrato gera parcelas e aumenta a carteira em aberto.

```mermaid
flowchart TD
    D["Unidade disponível"] -->|Dentro da alçada| V["Contrato ativo · unidade vendida"]
    D -->|Acima da alçada| P["Aguardando aprovação · unidade reservada"]
    P -->|Aprovação| V
    P -->|Reprovação| R["Contrato reprovado · sem parcelas"]
    R -->|Sem outro vínculo ativo ou pendente| D
    V -->|Distrato| T["Contrato distratado · cobrança suspensa"]
    T -->|Sem outra venda vigente| D
    T -->|Outra venda vigente| B["Unidade permanece vendida"]
```

A [decisão](lib/domain/aprovacoes.ts) não pode anteceder a assinatura. A fila usa 30/11/2026 como data da decisão. A alçada aplicável é a vigente **na assinatura**. O [distrato](lib/domain/distratos.ts) exige contrato ativo e data igual ou posterior à assinatura e à aprovação, se houver. As parcelas em aberto ficam marcadas como suspensas, com a data do cancelamento. Os registros permanecem disponíveis para auditoria.

#### Como o plano de pagamento fecha no valor do contrato

O sistema [valida o plano](lib/domain/parcelas.ts) antes de reservar ou ativar a venda. Todas as parcelas devem ser positivas e a soma deve fechar em centavos.

| Forma de pagamento | Na assinatura | Mensalidades | Nas chaves |
| --- | --- | --- | --- |
| À vista | 100% | Nenhuma | Sem parcela adicional |
| Financiamento bancário | 10% | Cerca de 25% em 6 a 36 meses, conforme a entrega prevista | Saldo restante |
| Direto com a incorporadora | 15% | Cerca de 60% em 24 meses | Saldo restante |

Nos planos parcelados, as chaves vencem um mês após a última mensalidade e absorvem a diferença de arredondamento. Mesmo à vista, a parcela nasce em aberto. O registro da venda não comprova o recebimento.

### Histórico de auditoria

Em **Histórico de Auditoria** (`/historico`), filtre por ação e usuário ou pesquise pelo número do contrato ou da unidade. Use **Inspecionar estado anterior e estado novo** para comparar os valores. A [trilha](lib/domain/auditoria.ts) registra autor, perfil, instante real do evento, contrato, unidade, resumo e estados da operação. A data de efeito da venda pode ser diferente do instante em que alguém operou o sistema.

### Roteiro de avaliação

Comece com a base inicial. Se já registrou operações, confira [como restaurar a demonstração](#restaurar-a-base-de-demonstração). Nas duas vendas, escolha **30/11/2026**, **À vista**, comprador **#187** e nenhum corretor. Digite os valores sem separador de milhar.

1. **Carla · venda direta.** Em **Registrar Venda**, selecione Residencial Mirabel, unidade **#22**, e mantenha **R$ 686.217,03**. Confira o resumo e confirme a venda. Na sequência original, o contrato é **#1529**.
2. **Carla · reserva.** Escolha Edifício Alameda Norte, unidade **#365**, e altere o preço de R$ 703.900,46 para **R$ 661.666,43**. Envie a proposta. O desconto de aproximadamente 6% supera os 3% de Carla. Anote o contrato gerado, **#1530** nesta sequência.
3. **Carla · conferência.** Pergunte ao assistente “Qual a situação da unidade #365?”. A resposta deve ser **Reservada**. A unidade sai da lista de disponíveis e a carteira permanece igual.
4. **Lia · aprovação.** Troque de conta, abra **Fila de Aprovações** e escolha **Aprovar Venda** no contrato anotado. Os 8% de Lia cobrem a proposta. A unidade passa a **Vendida** e a nova parcela entra na carteira.
5. **Bia · distrato.** Em **Contratos Ativos & Distrato**, pesquise o número anotado. Selecione **Distratar**, informe 30/11/2026 e confirme. A unidade **#365** volta a ficar **Disponível**.
6. **Otávio · conferência final.** Procure `1530` no histórico para comparar a proposta de Carla, a aprovação de Lia e o distrato de Bia. Em **Painel Analítico → Inadimplência**, confira a carteira. No assistente, pergunte “Quanto temos em aberto?” e abra **Ver evidências → SQL e parâmetros**.

| Momento | Situação da #365 | Vendas vigentes assinadas em 2026 | Carteira em aberto |
| --- | --- | ---: | ---: |
| Base inicial | Disponível | 599 | R$ 399.935.644,20 |
| Venda da #22 | Disponível | 600 | R$ 400.621.861,23 |
| Reserva da #365 | Reservada | 600 | R$ 400.621.861,23 |
| Aprovação da #365 | Vendida | 601 | R$ 401.283.527,66 |
| Distrato da #365 | Disponível | 600 | R$ 400.621.861,23 |

A diferença final de **R$ 686.217,03** corresponde à venda da #22, que continua ativa. Para conferir a coluna de vendas, pergunte “Quantas vendas em 2026?”.

**Para testar a reprovação**, repita a proposta da #365 após o distrato e, como Lia, escolha **Reprovar & Liberar Unidade** no novo contrato. A unidade volta ao estoque sem gerar parcelas e o saldo permanece em R$ 400.621.861,23.

## Camada analítica

Cada aba do **Painel Analítico** (`/analitico`) reúne indicadores, gráficos, a seção **Regras de cálculo** e uma tabela com busca e paginação de dez registros por página. Use **Atualizar** para reler o banco após uma operação. Os números abaixo correspondem à **base original de 30/11/2026**, antes do roteiro.

### Inadimplência · quanto da carteira está em atraso há mais de 30 dias?

**R$ 12.373.031,36**, distribuídos entre **139 clientes**. Esse saldo representa **3,09%** de tudo o que está em aberto e **92,01%** do saldo vencido. A escolha do denominador muda a leitura do risco.

| Posição em 30/11/2026 | Parcelas | Clientes distintos | Saldo |
| --- | ---: | ---: | ---: |
| Em aberto, incluindo vencimentos futuros | 11.053 | 838 | R$ 399.935.644,20 |
| Vencidas até a data de referência, inclusive | 565 | 192 | R$ 13.447.214,30 |
| Com mais de 30 dias de atraso | 431 | 139 | R$ 12.373.031,36 |
| Mais de 30 dias, cenário conservador | 450 | 153 | R$ 12.474.809,84 |

As três primeiras linhas são recortes da mesma carteira e não devem ser somadas. O cenário conservador mantém como pendentes as baixas com data e sem valor pago. Nesse cenário, 19 parcelas voltam ao recorte de mais de 30 dias, um acréscimo de **R$ 101.778,48**. Vale conciliá-las antes de cobrar os clientes.

A primeira revisão de cobrança pode começar por **Residencial Mirabel, Torre Jatobá e Pátio Ingá Offices**. Juntos, concentram R$ 5.815.505,08, ou 47,00% do atraso superior a 30 dias. No Mirabel, seis clientes respondem por R$ 2.597.716,87, equivalentes a 40,54% da carteira do próprio empreendimento.

Para conferir os dados, alterne entre **Padrão** e **Conservador**. Selecione **Residencial Mirabel** na classificação por empreendimento para filtrar a tabela de parcelas. Confira o tipo de parcela no gráfico e pesquise por cliente, contrato ou parcela. Os cartões do topo continuam mostrando a carteira consolidada do cenário.

#### 14 empreendimentos por valor em atraso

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

### Clientes · quantos compraram mais de uma unidade?

Há **1.314 compradores distintos** em vendas vigentes. Desses, **79 adquiriram mais de uma unidade**. A contagem considera imóveis distintos por pessoa.

| Critério | Compradores | Mais de uma unidade | Exatamente duas | Exatamente três |
| --- | ---: | ---: | ---: | ---: |
| Pelo código cadastral original | 1.362 | 41 | 39 | 2 |
| Após conciliação | 1.314 | 79 | 67 | 12 |

Na base inteira, 1.587 cadastros representam 1.522 pessoas pelo critério adotado. O agrupamento por CPF normalizado identificou 40 registros excedentes. Outros 25 sem CPF puderam ser associados por nome e telefone. Entre os compradores, a contagem bruta superestimava o alcance comercial em 48 pessoas e ocultava 38 casos de recorrência.

Compare as barras de **Efeito da deduplicação** e o gráfico de unidades por comprador. Em **Conferência de clientes**, escolha **Cadastros agrupados** e procure `#106`. O sistema reúne os registros **#106 e #404** por coincidência de nome e telefone. São duas unidades compradas pela mesma pessoa segundo essa regra.

### Alçadas · quantos contratos foram fechados sem aprovação válida?

Dos **438 contratos** fechados acima do limite de quem registrou a venda, **407** tiveram aprovação válida. Nos **31 restantes**, faltou aprovador em 18, o aprovador tinha alçada insuficiente em 9 e houve autoaprovação em 4.

A aprovação precisa vir de outra pessoa com alçada suficiente. A análise considera a política em vigor **na assinatura**, inclusive para contratos distratados depois. Aplicar os limites atuais ao passado mudaria a avaliação de decisões tomadas sob outra política. Até 30/06/2025, Comercial e Gerência podiam conceder 5% e 10%, respectivamente. Desde 01/07/2025, os tetos são 3% e 8%, na mesma ordem. A Diretoria tem alçada de 100% nos dois períodos.

| Medida nos 31 contratos | Valor | Interpretação |
| --- | ---: | --- |
| Desconto integral | R$ 1.094.007,90 | Diferença total entre preço de tabela e preço contratado |
| Excedente sobre a alçada do registrador | R$ 533.626,58 | Parte do desconto que exigia autorização de outra pessoa |
| Excedente sobre o maior teto dos participantes distintos | R$ 306.718,48 | Considera também o teto do aprovador, mesmo se insuficiente para autorizar a venda |

O painel chama a última medida de **Excedente da política**. Uma autorização com teto insuficiente continua irregular. As três medidas descrevem os mesmos contratos e não devem ser somadas. Para estimar perda financeira, seria preciso saber por qual preço cada venda teria ocorrido sem a concessão.

Alterne entre **Projeto** e **Corretor** e escolha o motivo **Alçada insuficiente**. Pesquise `1330` em **Contratos irregulares**. Nesse contrato do Vista do Rio, o desconto foi de **9,83%**. Quem registrou podia conceder **3%** e quem aprovou tinha teto de **8%**. Dos R$ 91.218,67 de desconto, **R$ 16.944,79** ficaram acima do maior limite dos dois participantes.

#### 11 projetos e 17 corretores vinculados às irregularidades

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

## Assistente em linguagem natural

Em `/assistente`, faça uma pergunta em português e abra **Premissas do cálculo** para conferir o recorte. Em **Ver evidências**, examine os registros. Expanda **SQL e parâmetros** para reproduzir o resultado em uma cópia do banco com as mesmas visões e operações.

Inicie uma **Nova conversa** a cada pergunta independente. Nas linhas com ↳, continue na mesma conversa para reaproveitar o contexto. Os exemplos usam a base original.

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
| Venda a unidade #365. | Recusa a operação. O assistente é somente leitura. |

### Como a pergunta se transforma em uma consulta verificável

1. A [API](app/api/assistente/route.ts) valida a sessão, a pergunta e o contexto. O navegador mantém a conversa em memória. **Nova conversa** limpa o contexto.
2. O [interpretador](lib/assistente/interpretar.ts) identifica a medida e os filtros. Em vendas, “durante 2025” considera as assinaturas do ano. “Desde janeiro de 2025” vai até a data de referência. “Até 2025” inclui os anos anteriores.
3. A [validação semântica](lib/assistente/validacao.ts) verifica a compatibilidade dos filtros. Se faltar o critério de uma classificação, o assistente pede esclarecimento antes de calcular.
4. O [planejador](lib/assistente/consultas.ts) monta SQL parametrizado com operações previstas. O [serviço](lib/assistente/servico.ts) lê o catálogo e os dados na mesma transação. A [conexão](lib/db/connection-readonly.ts) abre o SQLite com `readOnly: true` e `PRAGMA query_only = ON`.
5. Os totais são calculados antes do limite de **50 linhas** de evidência. Uma consulta válida sem resultados ainda mostra o SQL. Uma solicitação de escrita é recusada.

O assistente usa regras locais e consultas parametrizadas para que o mesmo recorte seja reproduzível e a demonstração não dependa de um provedor externo. Consulte [perguntas e filtros aceitos](docs/assistente.md) e a [nota de calibração de confiança](#nota-de-calibração-de-confiança-do-assistente).

## Decisões de modelagem e tratamento dos dados

Na primeira execução, o [script de preparação](scripts/db-utils.mjs) copia o banco original e acrescenta à base de trabalho os campos de reprovação e observação em `contrato`, os de suspensão em `parcela`, a tabela `historico_auditoria` e índices. A inicialização preserva os registros recebidos. Cada venda, decisão ou distrato altera de fato a cópia operacional.

As [cinco visões SQL](sql/schema_aditivo_e_views.sql) permitem que a operação, o painel e o assistente usem as mesmas definições sem reescrever o histórico da migração.

| Visão | O que resolve |
| --- | --- |
| `vw_projeto_canonico` | Padroniza o regime do projeto e calcula o valor de tabela das unidades. Se faltar o VGV previsto, usa essa soma como referência. |
| `vw_pessoa_canonica` | Associa cadastros a uma mesma pessoa e preserva os IDs de origem. |
| `vw_contrato_canonico` | Determina se a venda está vigente, se admite distrato e se o desconto teve aprovação válida na assinatura. |
| `vw_unidade_canonica` | Confronta o cadastro com contratos e pendências para determinar a disponibilidade efetiva. |
| `vw_parcela_canonica` | Identifica parcelas repetidas e calcula saldo e atraso nos cenários padrão e conservador. |

**O que muda conforme a pergunta?** O estoque conta imóveis distintos. A carteira soma saldos de contratos vigentes. A auditoria de descontos preserva a decisão da assinatura, mesmo após o distrato.

### Regras de tratamento e impacto de cada decisão

| Situação | Critério adotado e motivo | Efeito na base inicial |
| --- | --- | --- |
| Grafias diferentes | Normalizar espaços, caixa, acentos e termos equivalentes antes de comparar situações. | Variações de “disponível” e de “distratado” entram na mesma categoria de cada estado. |
| Contrato ativo com data de distrato | A data de distrato prevalece sobre o rótulo. São vigentes os ativos e quitados sem distrato. | 1.405 vigentes, dos quais 1.260 ativos e 145 quitados. Entre os 123 distratados, 12 ainda traziam o rótulo de ativo. |
| Cadastro e contrato em desacordo | Primeiro verificar pendências de aprovação, depois vendas vigentes. Na ausência de ambas, preservar permuta ou reserva comercial. | Oito falsos disponíveis saem da oferta. As 2.200 unidades se dividem em 674 disponíveis, 55 reservadas, 1.399 vendidas e 72 em permuta. |
| Duas vendas vigentes do mesmo imóvel | Preservar os contratos até revisão documental e contar a unidade uma vez no estoque. | Seis imóveis explicam a diferença entre 1.405 vendas e 1.399 unidades vendidas. Distratar apenas um vínculo não libera o imóvel. |
| Identificação do comprador | Priorizar CPF normalizado. Sem CPF, associar a um CPF conhecido apenas quando nome e telefone indicarem um único CPF. Sem vínculo seguro, agrupar à parte por nome e telefone ou usar o ID se faltar telefone. | O menor ID representa o grupo. Os 1.587 cadastros correspondem a 1.522 pessoas. Usar só o nome confundiria homônimos. |
| Parcelas repetidas | Por contrato, tipo e número, priorizar a linha com data ou valor de pagamento. Em empate, usar o menor ID. | Das 25.921 linhas de vendas vigentes, 25.906 entram no cálculo. As 15 repetições ficam preservadas na origem. |
| Pagamento parcial | Deduzir o que já foi pago para evitar cobrança em duplicidade. | Nas 43 parcelas parciais, só o saldo residual entra na carteira. |
| Data de baixa sem valor | A data sugere quitação. No cenário conservador, manter o saldo até a conciliação. | 20 baixas merecem conferência, das quais 19 ultrapassam 30 dias. |
| Valor integral sem data | Reconhecer o valor pago sem inventar a data. | 14 parcelas têm saldo zero e data de recebimento desconhecida. |
| Possível erro de escala | Sinalizar valores acima do dobro da tabela. Preservar o valor original por falta de evidência para corrigi-lo. | Três contratos podem distorcer o valor médio. Preços acima da tabela não reduzem a soma dos descontos. |
| Corretor ausente | Incluir o contrato nos totais e separar a ausência de vínculo da classificação por profissional. | 25 contratos vigentes ficam fora do ranking de corretores identificados. |
| Aprovação insuficiente ou ausente | Conferir o registrador e o aprovador na data da venda, sem aplicar políticas posteriores. Excluir pendentes e reprovados da auditoria de vendas fechadas. | 31 contratos ficam sinalizados para revisão. A irregularidade não cancela automaticamente a venda. |
| Data de corte | A carteira em aberto inclui vencimentos futuros. A vencida inclui o dia 30/11/2026. | Uma parcela vencida em 31/10/2026 tem exatamente 30 dias de atraso no corte. Só vencimentos anteriores entram em “mais de 30 dias”. |
| Arredondamento | Comparar o desconto com o limite sem arredondar antes da decisão. Somar os excedentes antes de arredondar o total. | O limite exato é aceito. Um centavo adicional de desconto exige aprovação. |

### Cálculo da inadimplência em SQL

Execute na cópia operacional preparada pela aplicação. A visão já resolve a vigência, os pagamentos e as duplicidades. A consulta usa o cenário padrão.

```sql
SELECT COUNT(*) AS parcelas,
       COUNT(DISTINCT id_pessoa_canonico) AS clientes,
       ROUND(SUM(saldo_aberto), 2) AS saldo
FROM vw_parcela_canonica
WHERE venda_vigente = 1
  AND em_atraso_gt30 = 1;
```

Na base inicial, o resultado é **431 parcelas**, **139 pessoas** e **R$ 12.373.031,36**. A contagem distinta se aplica ao identificador da pessoa já conciliada.

## Arquitetura e API

O Next.js reúne [páginas](app), [componentes React](components) e [rotas HTTP](app/api) em um processo local. O TypeScript permite compartilhar tipos entre as telas e o [domínio](lib/domain). O Zod valida as entradas. Tailwind CSS e Lucide compõem a interface e o Recharts apresenta os gráficos. O uso de `node:sqlite` preserva o formato recebido e dispensa um servidor de banco separado.

Para evitar **vendas simultâneas da mesma unidade**, a [conexão operacional](lib/db/connection.ts) habilita chaves estrangeiras, WAL e espera de até cinco segundos por bloqueio. Com `BEGIN IMMEDIATE`, o servidor obtém acesso de escrita antes de reler a unidade ou a pendência. O [registro da venda](lib/domain/vendas.ts) reúne comprador novo, contrato, estoque, parcelas aplicáveis e histórico em uma transação. Se uma etapa falhar, a operação inteira é desfeita. Se duas pessoas tentarem vender a mesma unidade, a segunda encontra o estado atualizado e recebe um conflito.

### Pontos de entrada por responsabilidade

| Responsabilidade | Método e rota | Função |
| --- | --- | --- |
| Sessão | `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout` | Iniciar, consultar e encerrar a sessão |
| Compradores | `GET /api/pessoas` | Buscar cadastros ou conferir uma possível duplicidade |
| Vendas | `GET /api/vendas`, `POST /api/vendas` | Ler o catálogo ou registrar a venda, incluindo o novo comprador quando solicitado |
| Aprovações | `GET /api/aprovacoes`, `POST /api/aprovacoes/{id}` | Listar propostas e decidir pelo ID do contrato |
| Distratos | `GET /api/distratos`, `POST /api/distratos/{id}` | Buscar contratos elegíveis e registrar o distrato |
| Auditoria | `GET /api/historico` | Consultar eventos por ação, usuário, contrato, unidade ou texto |
| Assistente | `POST /api/assistente` | Receber a pergunta e o contexto para uma consulta somente leitura |

O [painel](lib/domain/painel.ts) lê as visões diretamente no servidor. Os [cálculos dos indicadores](lib/domain/indicadores.ts) consolidam os grupos e os cenários exibidos na tela. A página recebe o resultado sem uma chamada adicional do navegador a uma API do painel.

## Operação local (runbook)

O arquivo original fica em `data/seed/muirapiranga_case.db`. Por padrão, a aplicação grava em `data/muirapiranga_case.db`. O diretório `data/seed` deve permanecer intacto.

| Situação | Procedimento | Como confirmar |
| --- | --- | --- |
| Retomar uma sessão de trabalho | Execute `npm start` na raiz. O servidor reutiliza a compilação e a base existentes. | Procure o último contrato em **Histórico de Auditoria**. |
| Código atualizado, mas tela antiga | Pare o processo com `Ctrl+C`. Se as dependências mudaram, rode `npm install`. Execute `npm run build` e depois `npm start`. | Confira a nova tela. As operações anteriores devem permanecer. |
| Porta 3000 ocupada | No PowerShell, execute `$env:PORT="3001"` e depois `npm start`. No Bash, use `PORT=3001 npm start`. | Abra [http://localhost:3001/login](http://localhost:3001/login). |
| Falha ao carregar `node:sqlite` | Confira `node -v` no terminal que inicia a aplicação e use Node.js 22.13.0 ou superior. | Reinicie pelo mesmo terminal. |
| Unidade ausente ou proposta já decidida | Atualize a tela, confira a fila e pesquise o contrato no histórico antes de repetir a operação. | Verifique a situação efetiva do imóvel no assistente. |
| Saldo diferente do roteiro | Confira a base em uso, o cenário do painel, os filtros e as vendas já feitas. | Na base inicial, em **Padrão**, a carteira em aberto é de R$ 399.935.644,20. |

### Restaurar a base de demonstração

**Atenção.** A restauração descarta as operações locais, inclusive o histórico gerado na simulação. Se definiu `MUIRAPIRANGA_DB_PATH`, confira o destino antes de continuar. O comando atua sobre esse arquivo.

Pare todas as instâncias que usam essa base. Se precisar preservar o trabalho, faça uma cópia de segurança antes de prosseguir. Na raiz do projeto, execute o [script de restauração](scripts/reset-db.mjs) e inicie o servidor.

```sh
npm run reset-db
npm start
```

O script recria a base de trabalho e reaplica as visões. Confira se a unidade **#365** está disponível e se a carteira voltou ao saldo inicial.

### Configuração opcional e execução em desenvolvimento

- `npm run dev` prepara a base e inicia o servidor de desenvolvimento. Por padrão, usa a mesma cópia de dados de `npm start`.
- `MUIRAPIRANGA_DB_PATH` permite apontar para outro arquivo operacional. Use um caminho absoluto e exclusivo para cada simulação que deseja isolar.
- `SESSION_SECRET` substitui o segredo local de demonstração. `COOKIE_SECURE=true` ativa a marca `Secure` para uso com HTTPS.
- O fluxo com npm foi verificado no Windows e no Ubuntu via WSL 2 com Node.js 22.23.3 e npm 10.9.9. O [package.json](package.json) indica pnpm 12.14.0 e o [arquivo de versões](pnpm-lock.yaml) fixa as dependências para esse gerenciador.

## Testes

A suíte reúne **59 testes**. Após instalar as dependências, execute os comandos a seguir na raiz do projeto.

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

Os testes verificam a seleção do comprador, inclusive com respostas de busca atrasadas, e a preservação da leitura do assistente sem gravação. O [ciclo da unidade](qa/ciclo-assistente.mjs) compara o navegador, a API, o painel e o SQLite. As suítes usam cópias temporárias do banco. A revisão complementar de 70 perguntas do assistente fica fora dessa contagem.

## Limitações conhecidas

### Autenticação e sessões

**Restrinja a demonstração ao ambiente local.** Em `/login`, qualquer pessoa com acesso à aplicação pode selecionar uma conta ativa, inclusive a da Diretoria. O [controle por perfil](#autenticação-e-perfis) limita as ações da conta escolhida. As credenciais compartilhadas impedem atribuir uma operação a uma pessoa real com segurança.

- **Identidade.** O login usa a tabela local `usuario`. Não há integração com provedor externo via OAuth 2.0 ou OpenID Connect, nem login único corporativo (SSO).
- **Senhas e assinatura.** A base fictícia usa SHA-256 sem salt para as senhas. Se `SESSION_SECRET` não estiver definido, o servidor usa uma chave de assinatura conhecida, incluída no código.
- **Revogação.** O servidor não mantém um registro que permita revogar uma sessão individual. Após **Sair**, uma cópia do cookie ainda pode ser aceita até expirar, enquanto a conta estiver ativa e a chave permanecer a mesma. Desativar a conta bloqueia os próximos acessos de todas as sessões desse usuário enquanto ela estiver inativa.

### Dados, operação e escala

- **Posição temporal.** A data de referência é fixa. Um filtro de vencimento seleciona parcelas da posição atual. Para reconstruir o saldo de outro mês, seria necessário dispor do histórico de movimentações correspondente.
- **Qualidade dos dados.** Telefones compartilhados e homônimos podem exigir revisão. As vendas simultâneas do legado e os valores com possível erro de escala continuam registrados até conferência documental.
- **Escopo financeiro.** O calendário de parcelas mostra vencimentos. O recebimento efetivo depende das baixas. A base não oferece os custos e as despesas necessários para calcular lucro.
- **Escopo das consultas.** Algumas negações e combinações de filtros exigem reformulação. O assistente não executa SQL livre nem exporta a lista completa. Para limitar o processamento local, o serviço aceita até 100 projetos e até 100 mil linhas somadas entre `parcela`, `contrato`, `pessoa` e `unidade`.
- **Concorrência.** O SQLite serializa as escritas. Para uma operação com muitas gravações simultâneas, seria preciso medir a espera por bloqueio e a taxa de conflitos.

### Nota de calibração de confiança do assistente

Uma pergunta inédita pode produzir um **número plausível para uma regra de negócio diferente da pretendida**, sem aviso de erro. Isso pode acontecer quando a pergunta deixa implícitos o critério, o período ou o tipo de contagem.

Na base original, **438 contratos** tiveram desconto acima da alçada de quem registrou a venda. Destes, **407** tiveram aprovação válida. Para investigar irregularidades, pergunte “Quantos contratos foram fechados com desconto acima da alçada sem aprovação válida?”. O resultado esperado é **31**. Contar os 438 como irregulares incluiria os 407 casos autorizados.

**O que foi conferido.** A revisão complementar, feita fora dos 59 testes do repositório, repetiu 61 perguntas iniciais e 9 continuações. Os 70 textos coincidiram com as respostas de referência da versão corrigida após normalizar os espaços. Foram reexecutadas 62 consultas SQL e conferidas 433 linhas de evidência. Nos oito casos sem consulta, o assistente pediu cinco esclarecimentos, recusou duas solicitações e classificou uma pergunta como fora do escopo.

Essa comparação mede a repetibilidade dos casos revisados. Ela não estima a taxa de acerto para novas perguntas. Antes de usar um número em uma decisão, confira a métrica, o período e os filtros em **Premissas do cálculo**. Abra **Ver evidências** e **SQL e parâmetros**. Em caso de dúvida, compare o resultado com o painel ou com uma consulta independente que aplique a regra desejada.

## Como usei inteligência artificial

### Ferramentas e responsabilidades

| Etapa | Como trabalhei |
| --- | --- |
| Planejamento | Usei o Gemini para Arquitetar e estruturar a base do projeto. |
| Implementação e revisão | Usei o Codex para implementar funcionalidades, investigar os dados no SQLite, escrever testes e revisar a documentação. Pedi que as verificações usassem cópias da base, com testes no navegador e conferência dos resultados no SQLite. |
| Demonstração | Usei o ChatGPT para preparar o roteiro e as instruções de gravação com o Skydive. Usei o Claude na edição do vídeo. |

O arquivo [AGENTS.md](AGENTS.md) reúne as regras de negócio, os cuidados com o banco e os critérios de conferência usados nas revisões. O assistente da aplicação funciona com regras locais e consultas SQL, sem depender das ferramentas de desenvolvimento.

### Três decisões em que revi o trabalho da IA

**1. Quem está comprando o imóvel?** Na primeira revisão, o formulário mostrou “Nenhum cliente encontrado” e ainda permitiu registrar uma venda de R$ 686.217,03 para o comprador anterior. Pedi que esse fluxo fosse corrigido antes de avançar com o assistente. Agora, alterar a busca desfaz a seleção e exige uma nova escolha. O [teste de venda no navegador](qa/vendas.mjs) também confirma que uma resposta atrasada não troca o comprador escolhido.

**2. Vendas sem corretor.** Os 43 testes do [PR #4](https://github.com/joaofranco02/muirapiranga-platform/pull/4) passaram. Mesmo assim, pedi uma segunda revisão para conferir se as respostas atendiam às perguntas de negócio. Ao receber “Liste as vendas sem corretor”, o assistente retornava os 1.380 contratos **com** corretor. Pedi ao Codex que reproduzisse o erro. A correção separou o filtro “sem corretor” do agrupamento “por corretor”. A consulta passou a trazer os **25 contratos sem corretor**, que somam R$ 14.848.826,18. O [teste de regressão](tests/assistente-filtros.test.ts) confere se as vendas com e sem corretor somam o total de cada ano, em quantidade e em valor.

**3. Qual versão o avaliador vai executar?** Pedi uma revisão do código disponível no GitHub. Ao repetir as 70 perguntas, o Codex obteve apenas 46 respostas iguais às da versão local corrigida. O PR #4 havia integrado uma versão anterior. Pedi ao Codex que verificasse se os cinco commits de correção tinham chegado à `main` pelo [PR #5](https://github.com/joaofranco02/muirapiranga-platform/pull/5). Depois da integração, as 70 respostas coincidiram. O [teste da unidade #365](qa/ciclo-assistente.mjs) também confirmou que o assistente acompanhava a reserva, a venda e a liberação do imóvel após o distrato.
