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
2. Mantenha a data de 30/11/2026 e o preço de tabela. Escolha o comprador e confirme a venda direta.
3. Em outra unidade, simule 4% de desconto. A venda ficará pendente porque a alçada comercial nessa data é de 3%.
4. Entre como Lia Nogueira, da Gerência Comercial, e decida a venda na **Fila de Aprovações**. A aprovação ativa o contrato. A reprovação libera a unidade.
5. Use **Contratos Ativos & Distrato** para distratar a primeira venda. Confira as ações em **Histórico de Auditoria**.

## Dados e regras

- O arquivo original em `data/seed/muirapiranga_case.db` contém 34.075 registros fictícios. A aplicação grava em `data/muirapiranga_case.db`, ignorado pelo Git.
- A alçada depende da política vigente na assinatura. Aprovar ou reprovar exige alçada suficiente e um usuário diferente de quem registrou a venda.
- Contratos ativos ou quitados sem data de distrato prevalecem sobre o status cadastral da unidade. Um distrato suspende a cobrança das parcelas em aberto e preserva o bloqueio quando há outra venda vigente.
- As [cinco views SQL](sql/schema_aditivo_e_views.sql) normalizam o legado. Para a referência de 30/11/2026, o atraso superior a 30 dias considera vencimentos anteriores a 31/10/2026 e o saldo residual após pagamentos parciais.

## Testes e restauração

| Comando | Finalidade |
| --- | --- |
| `pnpm test` | Executa os testes de domínio, API e integridade em uma cópia temporária do banco original. |
| `pnpm build` | Compila a aplicação e verifica os tipos. |
| `pnpm reset-db` | Restaura a base de trabalho a partir do original. **Encerre o servidor antes. As operações locais serão perdidas.** |

## Limites da demonstração

A senha compartilhada e o armazenamento em SHA-256 sem salt seguem o cenário de avaliação. O projeto inclui uma chave de sessão padrão para uso local. Essas configurações são exclusivas da demonstração com dados fictícios.

O painel analítico, o assistente em linguagem natural e o radar de cobrança estão em planejamento. As páginas atuais desses módulos apresentam o escopo previsto.

## Contribuição

Crie uma branch por tarefa a partir da `main` atualizada. Separe os commits por assunto e use Conventional Commits com descrição em português, como `feat(vendas): adiciona busca por unidade`. Valide as mudanças e abra um pull request para a `main`. As regras do projeto estão em [AGENTS.md](AGENTS.md).
