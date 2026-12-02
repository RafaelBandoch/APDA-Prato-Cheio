# Integração no Prato Cheio

## Integração contínua neste projeto

Integração contínua é juntar o trabalho de cada integrante na `main` com frequência e verificar automaticamente, a cada junção, que o sistema continua funcionando. No Prato Cheio isso significa:

- toda mudança entra na `main` por Pull Request, nunca por push direto;
- o workflow [.github/workflows/ci.yml](../.github/workflows/ci.yml) roda em todo PR para a `main` e em todo push na `main`;
- o job instala as dependências com `npm ci`, sobe um PostgreSQL 16 como serviço, roda `npm test` contra ele e, depois, faz uma verificação de fumaça: `npm run db:migrar`, servidor iniciado em segundo plano e `curl` em `/api/saude`, falhando se a resposta não for `{"ok":true}`.

O CI usa o mesmo SGBD da aplicação. Os testes não trocam o PostgreSQL por SQLite nem por mocks, porque as regras mais importantes (aceite exclusivo, retirada atômica, expiração) estão no SQL.

## Pull Requests e merges

Cada cenário entra com a conta do papel certo, criada por [tests/apoio/contas.js](../tests/apoio/contas.js).

O fluxo está no [README](../README.md#como-trabalhar-fluxo-de-pull-request): branch a partir da `main`, implementação com teste, PR preenchido com o [template](../.github/pull_request_template.md), CI verde e revisão de outro integrante antes do merge. A [definição de pronto](../README.md#definição-de-pronto-do-grupo) exige as duas coisas.

Os nomes das branches mudaram ao longo do semestre: `Tarefa_1` a `Tarefa_8` na Unidade 1 e prefixos por tipo de mudança depois (`feat/`, `fix/`, `docs/`, `refactor/`, `entrega-`). O histórico da `main` é formado pelos commits de merge desses PRs, do #1 ao #24.

## Como os conflitos aconteceram e foram resolvidos

Os conflitos vieram de branches que ficaram abertas enquanto a `main` avançava, quase sempre em `tests/doacoes.test.js`, que concentra os testes de API e é editado em quase toda história.

- `feat/migrar-postgresql` recebeu a `main` em `8c25933` (20/10). Os imports do topo do arquivo de testes foram juntados à mão, mantendo o `import * as repositorio` da branch e o `import { buscarPorId, expirarVencidas }` da `main`.
- `feat/logica-janela-coleta` e `feat/testes-interface-docs` também receberam a `main` antes do merge (`2caae57` e `9fb0be0`, 22/10).
- `entrega-atividade-2-testes` partiu de um commit de 05/09. No merge da `main` para dentro dela (`cc8a40c`), o conflito foi resolvido ficando com a versão da `main`, e a branch não tinha mais nada próprio. O trabalho foi refeito a partir da `main` atualizada em `atividade-2-testes` (PR #22). A branch antiga não foi integrada.

A resolução usada foi trazer a `main` para dentro da branch e atualizar o PR, para que o CI validasse o resultado do merge antes da revisão.

Na integração da Unidade 3 apareceu um conflito de outro tipo: dois arquivos de teste limpando o mesmo banco em paralelo. Ele foi resolvido em `vitest.config.js` (`fileParallelism: false`), como registrado na [retrospectiva 3](retrospectivas/3.md).

## O que os testes de integração cobrem

[tests/integracao.test.js](../tests/integracao.test.js) percorre a aplicação pela API, com PostgreSQL real e relógio fixado:

| Cenário | O que verifica |
|---|---|
| C1 | Publicar com janela, ver na listagem, aceitar dentro da janela, sumir da listagem, acompanhar como `aceita`, confirmar retirada e acompanhar como `retirada` com a ONG e o horário. |
| C2 | Doação disponível às 21h59 e `expirada` às 22h30 de São Paulo no dia da validade, fora da listagem, com aceite recusado. |
| E1 | Segunda ONG recebe 400 ao aceitar doação já aceita; a ONG original continua registrada e a segunda também não confirma a retirada. |
| E2 | Aceite antes da janela recusado com a doação ainda listada; aceite dentro da janela confirmado. |
| A1 | Sem sessão (ou com cookie inventado, ou depois do logout), publicar, aceitar e retirar respondem 401 e nada é gravado. |
| A2 | Conta de ONG não publica; conta de doador não aceita nem retira; as três respondem 403 sem alterar a doação. |
| A3 | Publicar, aceitar e retirar autorizados gravam `doador_id`, `ong_id` e o nome da ONG pela sessão, ignorando nomes enviados no corpo; outra conta de ONG não confirma a retirada. |
| A4 | Saúde, listagens, acompanhamento por ID e `POST /api/doacoes/expirar` continuam respondendo sem login. |

Os casos de borda de cada regra (datas inválidas, IDs, limites da janela, confirmações simultâneas de retirada) continuam em [tests/doacoes.test.js](../tests/doacoes.test.js). Os testes não cobrem a interface no navegador nem aceites simultâneos; o roteiro da [demo](demo.md) e a [validação](validacao.md) registram como isso foi conferido.
