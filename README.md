# Prato Cheio (NoBug)

Projeto da disciplina **Análise, Projeto e Desenvolvimento Ágil**.
Conecta doadores de alimentos excedentes a ONGs, antes que a comida se perca.

> Este repositório é a base do produto que evolui nas três unidades:
> walking skeleton (U1) → incremento guiado pelo projeto (U2) → produto refatorado (U3).

## Integrantes
- Anttonio Osório Molinaro Maccagnini (@anttonio06)
- Gabriel Lengert Guedes (@GabrielLengertGuedes)
- João Vitor Paranhos (@joaoparanhoss)
- João Pedro Alves de Lima (@CapJao)
- Rafael Alexandre Alves Bandoch (@RafaelBandoch)

## Documentação e evidências

- [Análise, histórias de usuário e regras de negócio](docs/analise.md)
- [HU04.4: confirmar retirada da doação, priorizada para o encontro de 04/11](docs/historia-confirmar-retirada.md)
- [Decisões de projeto e requisitos não funcionais](docs/projeto.md)
- [Registros de decisões arquiteturais (ADRs)](docs/adr/)
- [Atividade de diagramas: escolha dos tipos, versões, críticas e PRs](docs/projeto.md#diagramas)
- [Diagrama de sequência do aceite: versões inicial e corrigida](docs/diagramas/sequencia-aceite.md)
- [Análise crítica do diagrama de sequência](docs/diagramas/critica-sequencia.md)
- [Diagrama de estados da doação: versões inicial e final, análise e reflexão](docs/diagramas/estados-doacao.md)
- [Análise crítica do diagrama de estados](docs/diagramas/critica-estados.md)
- [Análise geral dos diagramas](docs/diagramas/analise-geral.md)
- [Retrospectivas](docs/retrospectivas/), incluindo a [retrospectiva da iteração 3](docs/retrospectivas/3.md)
- [Refatorações](docs/refatoracoes.md)
- [Validação contra os critérios de aceite da Unidade 1](docs/validacao.md)
- [Roteiro da demo de 3 minutos](docs/demo.md)
- [Integração contínua, PRs e conflitos](docs/integracao.md)
- [Evidências de execução e testes](docs/evidencias/)
- Testes automatizados: [por regra e história](tests/doacoes.test.js), [cenários de integração C1, C2, E1, E2 e de autorização A1 a A4](tests/integracao.test.js) e [testes unitários das refatorações](tests/)
- [Pipeline de integração contínua](.github/workflows/ci.yml)

## Como rodar sem Supabase

**A equipe utiliza PostgreSQL hospedado no Supabase.** Se o professor quiser executar o projeto com o banco utilizado pelo grupo, pode solicitar a conexão e a senha à equipe, que fornecerá os dados por um canal privado. As credenciais não são publicadas no repositório.

Como alternativa, o procedimento abaixo permite executar o projeto com PostgreSQL local via Docker, sem acesso ao Supabase e sem precisar solicitar a senha.

Requisitos: **Node.js 22.13 ou superior**, npm e Docker em execução. Os comandos abaixo usam Bash (Linux, macOS ou WSL). A aplicação usa PostgreSQL; SQLite pertence à versão inicial.

Não é necessário conhecer a senha do Supabase. O caminho local cria um PostgreSQL 16 independente, com dados próprios, e fornece `DATABASE_URL` diretamente em cada comando. Essa variável tem precedência sobre o `.env` existente. A autenticação sem senha abaixo é para a demonstração local, com a porta publicada apenas em `127.0.0.1`.

### Banco da aplicação

Na primeira execução:

```bash
npm ci
docker run --name prato-cheio-db --detach \
  --publish 127.0.0.1:54329:5432 \
  --env POSTGRES_HOST_AUTH_METHOD=trust \
  --env POSTGRES_DB=pratocheio \
  --volume prato-cheio-dados:/var/lib/postgresql/data \
  postgres:16
docker exec prato-cheio-db pg_isready -U postgres -d pratocheio
```

Aguarde o último comando informar `accepting connections`; se o banco ainda estiver iniciando, repita a verificação. Depois:

```bash
DATABASE_URL=postgresql://postgres@127.0.0.1:54329/pratocheio npm run db:migrar
DATABASE_URL=postgresql://postgres@127.0.0.1:54329/pratocheio npm start
```

Abra <http://localhost:3000>. A rota <http://localhost:3000/api/saude> responde `{ "ok": true }`. Para desenvolver com recarga automática, use a mesma variável com `npm run dev`.

O schema é criado por `npm run db:migrar` e também ao iniciar o servidor. O projeto ainda usa `CREATE TABLE IF NOT EXISTS` e adições idempotentes de colunas em `src/db.js`, sem um sistema de migrações versionadas.

### Banco exclusivo de testes

**Os testes apagam as doações do banco indicado por `DATABASE_URL`.** Use este segundo contêiner, separado do banco da aplicação e do Supabase:

```bash
docker run --name prato-cheio-testes --detach \
  --publish 127.0.0.1:54330:5432 \
  --env POSTGRES_HOST_AUTH_METHOD=trust \
  --env POSTGRES_DB=pratocheio_testes \
  postgres:16
docker exec prato-cheio-testes pg_isready -U postgres -d pratocheio_testes
```

Após `accepting connections`, execute:

```bash
DATABASE_URL=postgresql://postgres@127.0.0.1:54330/pratocheio_testes npm test
```

A suíte usa PostgreSQL real e cria o schema necessário. Os arquivos de teste rodam um de cada vez (`vitest.config.js`), porque todos limpam o mesmo banco. O CI faz o mesmo com Node.js 22 e PostgreSQL 16 e, depois dos testes, sobe o servidor e confere `/api/saude`; os testes não usam SQLite em memória.

### Execuções seguintes

Os comandos `docker run` criam os contêineres uma única vez. Para parar e retomar os mesmos contêineres:

```bash
docker stop prato-cheio-db prato-cheio-testes
docker start prato-cheio-db prato-cheio-testes
```

Confira a prontidão novamente e repita os comandos da aplicação ou dos testes. As portas `54329` e `54330` precisam estar livres na primeira criação; se escolher outras, atualize também as URLs correspondentes.

### Usar o Supabase da equipe

Para usar o banco compartilhado, solicite à equipe a conexão e a senha; forneceremos os dados por um canal privado. Configure sua `DATABASE_URL` somente no `.env` local, seguindo [`.env.example`](.env.example), e execute `npm ci`, `npm run db:migrar` e `npm start`. Para executar de forma independente, use o caminho com Docker acima. Em ambos os casos, mantenha os testes no banco exclusivo documentado.

## Evolução do banco

O projeto começou com SQLite e já foi migrado para PostgreSQL, usando `pg.Pool` e consultas parametrizadas em `src/repositorio.js`. O banco pode ser local ou remoto, conforme `DATABASE_URL`; o código não exige recursos específicos do Supabase. Os [ADRs](docs/adr/) preservam os registros iniciais e incluem notas datadas sobre o que foi efetivamente implementado.

## Estrutura

```
src/server.js        entrypoint (npm start)
src/db.js            conexão e schema do banco (pronto)
src/app.js           rotas da API
src/doacoes.js       regras de negócio das doações
src/repositorio.js   acesso ao PostgreSQL (SQL)
public/index.html    interface (funciona no celular)
tests/               testes automatizados
docs/analise.md      documento de análise   (Trabalho 1)
docs/projeto.md      documento de projeto   (Trabalho 2)
docs/adr/            decisões arquiteturais (Trabalho 2)
docs/validacao.md    validação e testes     (Trabalho 3)
docs/refatoracoes.md refatorações feitas    (Trabalho 3)
docs/demo.md         roteiro da demo        (Trabalho 3)
docs/retrospectivas/ retrospectiva de cada iteração
.github/workflows/   pipeline de CI
```

## Como trabalhar (fluxo de Pull Request)

A partir da Unidade 2, **nada entra direto na `main`**:

```bash
git checkout -b historia/ong-aceita-doacao
# ... implementa, escreve o teste, roda npm test ...
git commit -m "ONG aceita uma doação e ela sai da lista"
git push -u origin historia/ong-aceita-doacao
```

Abra o Pull Request no GitHub, preencha o template, espere o **CI ficar verde** e
peça a revisão de **outro integrante**. Só então faça o merge.

## Definição de pronto do grupo

Esta definição reúne as condições comuns que o grupo exige para concluir qualquer história. Os critérios de aceite descrevem o comportamento esperado de cada funcionalidade; o registro do que já foi entregue fica nas seções de evolução do produto e nos documentos das histórias.

Uma história só é considerada pronta quando todas as condições abaixo forem atendidas:

- A funcionalidade está implementada e atende aos critérios de aceite da história.
- Há testes automatizados cobrindo os critérios de aceite, e os testes passam localmente com `npm test`, usando um banco PostgreSQL exclusivo de testes.
- O fluxo afetado foi verificado; quando houver mudança na interface, os estados relevantes foram conferidos em desktop e mobile.
- A documentação afetada está atualizada, incluindo instruções de execução e decisões arquiteturais, quando aplicável.
- O Pull Request identifica a história, descreve as alterações, explica como verificar e informa eventuais limitações.
- Se houve uso de IA para gerar código, o PR registra o que foi mantido, o que foi alterado e por quê.
- O CI do Pull Request está verde, e outro integrante do grupo revisou e aprovou as alterações.
- O Pull Request foi integrado à `main` após a aprovação e o CI verde.

## Estado atual (integração da Unidade 3)

Implementados e integrados na `main`: publicar, listar e aceitar doações; acompanhar por ID; expirar disponíveis às 22h de São Paulo no dia da validade; informar e validar janela de coleta; confirmar retirada (HU04.4); persistir em PostgreSQL; cadastro, login e autorização por tipo de conta ([Contas e permissões](#contas-e-permissões)). As quatro refatorações da Unidade 3 estão em [docs/refatoracoes.md](docs/refatoracoes.md).

A branch `integracao/unidade-3` comprovou o sistema como um todo com PostgreSQL 16 local: `npm ci`, `npm run db:migrar`, `npm start` e `/api/saude` respondendo `{ "ok": true }`, e a suíte completa (105 testes) passando no banco exclusivo de testes. As saídas e as capturas da interface estão em [docs/evidencias/](docs/evidencias/). A revisão da validação encontrou o aceite gravando "ONG" quando o corpo vinha sem o nome da ONG; isso foi corrigido e agora a API responde 400. Os cenários C1 (fluxo completo), C2 (expiração), E1 (segunda ONG) e E2 (fora da janela) estão em [tests/integracao.test.js](tests/integracao.test.js).

A [validação](docs/validacao.md) confronta os seis critérios de aceite da Unidade 1 com o produto: dois atendem, três atendem parcialmente e um não atende. Credenciamento sanitário e liberação automática quando a ONG não retira não foram implementados. A autenticação entrou pelos PRs #26 a #29; a validação aponta o fluxo com sessão e as capturas de 02/12/2026. O aviso de expiração ao doador funciona apenas no navegador em que a doação foi publicada, com a conta que a publicou logada, por `localStorage` e atualização das listas; não há envio externo nem agendador.

O [roteiro da demo](docs/demo.md) tem a preparação e os passos para apresentar o produto em 3 minutos. A [retrospectiva 3](docs/retrospectivas/3.md) e o documento de [integração](docs/integracao.md) registram como as branches foram integradas.

### Histórico: estado da iteração 2

Na iteração 2 estavam implementados publicar, listar e aceitar doações; acompanhar por ID; expiração às 22h; janela de coleta; persistência em PostgreSQL. Os critérios e os testes correspondentes estão em [docs/projeto.md](docs/projeto.md#histórias-de-usuário). A entrega exigia um vídeo de 5 a 8 minutos com todos os integrantes, o branch `entrega-2` representando a versão entregue e os envios individuais no Teams.

## Incremento do encontro de 04/11

A [HU04.4, confirmar retirada](docs/historia-confirmar-retirada.md), foi implementada na branch `entrega-04/11` e integrada à `main` pelo PR #20. Entrando com a conta de ONG que aceitou, selecione **Confirmar retirada** no acompanhamento. A confirmação exige uma doação aceita, dentro da validade e dos limites da janela de coleta. O acompanhamento passa a mostrar `retirada`, a ONG e o horário em São Paulo. O cenário C1 de [tests/integracao.test.js](tests/integracao.test.js) percorre esse passo junto com o resto do fluxo.

Execute `npm run db:migrar` com o banco da aplicação antes de usar o incremento, ou inicie o servidor, que aplica o schema automaticamente. A atualização adiciona `retirada_em TIMESTAMPTZ` sem apagar dados. A API recebe `POST /api/doacoes/:id/retirar`; o horário é definido pelo servidor. Desde a integração do login, a ONG é identificada pela sessão (veja [Contas e permissões](#contas-e-permissões)).

A implementação e as verificações locais estão registradas no documento da história.

## Contas e permissões

As ações que alteram doações exigem login (cookie `sessao`, aberto por `POST /api/auth/cadastro` ou `POST /api/auth/login`; contrato em [docs/tarefas-login-registro.md](docs/tarefas-login-registro.md)):

| Rota | Quem pode | Sem sessão | Outro tipo de conta |
|---|---|---|---|
| `POST /api/doacoes` | doador | 401 | 403 |
| `POST /api/doacoes/:id/aceitar` | ONG | 401 | 403 |
| `POST /api/doacoes/:id/retirar` | a ONG que aceitou | 401 | 403 |

- A identidade vem da sessão. Um campo `ong` (ou `doador_id`) enviado no corpo é ignorado: a doação grava `doador_id`, `ong_id` e o nome da ONG a partir da conta.
- Só a mesma conta de ONG que aceitou confirma a retirada, mesmo que outra conta tenha o mesmo nome.
- Continuam públicas: `GET /api/saude`, `GET /api/doacoes`, `GET /api/doacoes/todas`, `GET /api/doacoes/:id` e `POST /api/doacoes/expirar` (este só aplica a Regra 1, que as consultas já aplicam).
- Doações aceitas antes desta mudança não têm `ong_id`, então nenhuma conta consegue confirmar a retirada delas (e, por já estarem `aceita`, também não voltam a ser aceitas). O sistema não adivinha a conta pelo nome, porque nomes não são únicos; se for preciso, preencha `ong_id` à mão no banco com o `id` da conta certa.

Para testar pela interface, cadastre uma conta de Doador e outra de ONG (o roteiro está em [docs/tarefas-login-registro.md](docs/tarefas-login-registro.md#roteiro-manual-no-navegador)). Nos testes automatizados, [tests/apoio/contas.js](tests/apoio/contas.js) cria as contas e devolve um agente do supertest já com a sessão.

## Uso de IA

A IA pode participar da produção, mas o grupo é responsável por verificar, testar,
corrigir e **defender** o resultado. Registre em cada Pull Request o que foi gerado
com IA e o que vocês alteraram.
