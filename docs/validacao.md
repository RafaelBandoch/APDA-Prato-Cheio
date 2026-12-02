# Validação do Prato Cheio

*Trabalho 3 · confronto do produto com os critérios de aceite escritos na Unidade 1*

Os critérios abaixo foram copiados de [docs/analise.md](analise.md#critérios-de-aceite) sem alteração. Cada classificação foi conferida contra o código em `src/` e contra os testes em `tests/`. As evidências de execução estão em [docs/evidencias/](evidencias/):

- [execucao-local.txt](evidencias/execucao-local.txt): `npm ci`, `npm run db:migrar`, `npm start` e `GET /api/saude` contra o PostgreSQL 16 da aplicação (contêiner `prato-cheio-db`).
- [fluxo-api.md](evidencias/fluxo-api.md): publicar, listar, aceitar, segunda ONG recusada, acompanhar e confirmar retirada, por `curl` com a sessão da conta, no servidor de `npm start` (02/12/2026). O segundo aceite foi feito em seguida ao primeiro, não ao mesmo tempo.
- [testes.txt](evidencias/testes.txt): suíte completa (105 testes em 4 arquivos) no banco exclusivo de testes (contêiner `prato-cheio-testes`), de 28/11/2026, antes do login. A suíte atual tem 127 testes, incluindo os cenários de autorização A1 a A4, e roda no CI.
- [telas/](evidencias/telas/): capturas da interface em [docs/demo.md](demo.md#capturas). As 16 a 20, 22 e 23 seguem o roteiro com login (02/12/2026). As 09 a 12, 14 e 15 mostram entrar e cadastrar. As 01 a 08 são de 28/11/2026, anteriores ao login, e ficam só como histórico.

Publicar, aceitar e retirar exigem a conta certa (ver [README](../README.md#contas-e-permissões)). O `curl` e as capturas 16 a 20, 22 e 23 mostram esse fluxo com sessão.

## Critérios de aceite

| # | Critério de aceite (da Unidade 1) | Atende? | Evidência |
|:--:|---|:--:|---|
| 1 | **HU01.** Dado que sou um doador autenticado, quando publico uma doação informando alimento, quantidade e prazo de validade, então a doação passa a aparecer na listagem para as ONGs credenciadas. | parcial | Publicação e listagem funcionam: `POST /api/doacoes` e `GET /api/doacoes`; cenário C1 em [tests/integracao.test.js](../tests/integracao.test.js); `mostra a doação publicada na lista de disponíveis` e os casos de campos obrigatórios em [tests/doacoes.test.js](../tests/doacoes.test.js); [fluxo-api.md](evidencias/fluxo-api.md); telas [16-login-publicar-preenchido](evidencias/telas/16-login-publicar-preenchido.png) e [17-login-publicada-disponivel](evidencias/telas/17-login-publicada-disponivel.png). Publicar exige conta de doador autenticada (cenários A1 e A2); não há credenciamento de ONGs. |
| 2 | **HU01.** Dado que uma doação publicada não é aceita por nenhuma ONG até 2 horas antes do prazo de validade, quando esse limite é atingido, então o sistema expira a doação, oculta-a da listagem e notifica o doador. | parcial | Expira às 22h de São Paulo no dia da validade (`expirarVencidas()` em `src/repositorio.js`), aplicada sob demanda antes das consultas e do aceite e por `POST /api/doacoes/expirar`. Cenário C2; `expira disponíveis às 22h de São Paulo e preserva aceitas e futuras` e `recusa aceitar depois das 22h de São Paulo sem consulta prévia` em [tests/doacoes.test.js](../tests/doacoes.test.js). O aviso ao doador é só um alerta na tela, no navegador em que a doação foi publicada e com a conta que a publicou logada (`localStorage` e `doador_id` em `public/index.html`), sem teste automatizado na suíte. |
| 3 | **HU02.** Dado que sou uma ONG com credenciamento sanitário aprovado e status "Ativo", quando acesso a listagem, então vejo somente doações disponíveis, não expiradas e ainda não aceitas por outra ONG. | parcial | O filtro funciona: `listarDisponiveis()` expira as vencidas e devolve só `status = 'disponivel'`. Cenários C1, C2 e E1 conferem que aceitas, retiradas e expiradas saem da listagem; `a lista de disponíveis expira vencidas e preserva aceitas e futuras` em [tests/doacoes.test.js](../tests/doacoes.test.js); telas [18-login-ong-lista](evidencias/telas/18-login-ong-lista.png) (o pão já aceito não aparece em "Doações disponíveis") e [19-login-aceita](evidencias/telas/19-login-aceita.png) (lista vazia depois do aceite). Existem contas de ONG (cadastro e login), mas não há credenciamento nem status "Ativo", e a listagem continua pública. |
| 4 | **HU02.** Dado que minha ONG está com credenciamento pendente ou reprovado, quando tento acessar a listagem, então o sistema bloqueia a visualização e informa a pendência. | não atende | A listagem é pública; qualquer pessoa vê as doações disponíveis. Há contas de ONG (tabela `usuarios`), mas nenhuma situação de credenciamento no banco. |
| 5 | **HU03.** Dado que uma doação está disponível, quando a ONG credenciada confirma o aceite, então o sistema trava o status da doação e a remove imediatamente da listagem pública, impedindo que outra ONG a aceite. | atende | `UPDATE ... WHERE id = $2 AND status = 'disponivel' RETURNING *` em `aceitar()` de `src/repositorio.js`. Cenários C1 (sai da listagem) e E1 (segunda ONG recebe 400 e a ONG original é mantida); `recusa aceitar uma doação que já foi aceita por outra ONG` e `não troca a ONG quando uma segunda ONG tenta aceitar` em [tests/doacoes.test.js](../tests/doacoes.test.js); tela [19-login-aceita](evidencias/telas/19-login-aceita.png) e o segundo `curl` em [fluxo-api.md](evidencias/fluxo-api.md). Aceitar exige conta de ONG logada, e a ONG gravada é a da sessão (`ong_id`), nunca um nome enviado pelo navegador (cenários A1 a A3). O teste do segundo aceite é sequencial, não ao mesmo tempo. A parte "ONG credenciada" depende do credenciamento, tratado nas linhas 3 e 4. |
| 6 | **HU03.** Dado que o doador definiu uma janela de coleta, quando a ONG aceita a doação, então o aceite só é confirmado se o horário de retirada estiver dentro dessa janela e dentro do prazo de validade à temperatura ambiente. | atende | `validarJanelaAceite()` em `src/doacoes.js` recusa aceite antes do início ou depois do fim; o aceite aplica a expiração antes de decidir. A confirmação de retirada repete as duas verificações no SQL de `confirmarRetirada()`. Cenários E2 (fora da janela recusado, dentro aceito), C1 (retirada dentro da janela) e C2 (validade); blocos `janela de coleta` e de confirmação de retirada (HU04.4) em [tests/doacoes.test.js](../tests/doacoes.test.js); telas [18-login-ong-lista](evidencias/telas/18-login-ong-lista.png) (fim da janela na lista da ONG) e [20-login-retirada-confirmada](evidencias/telas/20-login-retirada-confirmada.png). A temperatura ambiente não é modelada: a validade informada pelo doador é o único limite. |

O CI ([.github/workflows/ci.yml](../.github/workflows/ci.yml)) roda a suíte com Node.js 22 e PostgreSQL 16 em cada PR para a `main` e, a partir desta entrega, faz uma verificação de fumaça: aplica o schema, sobe o servidor e exige `{"ok":true}` em `/api/saude`. O script do passo de fumaça foi executado localmente com sucesso e com falha proposital (banco inexistente).

Execução do CI no PR #25: <https://github.com/RafaelBandoch/APDA-Prato-Cheio/actions/runs/46211966144/job/141187461553?pr=25>

Execução do CI da demo, com os testes e a fumaça no PostgreSQL 16: <https://github.com/RafaelBandoch/APDA-Prato-Cheio/actions/runs/46918317741>

## Cenários de integração

Os cenários estão em [tests/integracao.test.js](../tests/integracao.test.js) e rodam pela API (supertest) contra PostgreSQL real, com o relógio fixado por `vi.setSystemTime`. Todos começam às 12h de São Paulo (15h UTC) de 01/08/2026, com o banco limpo.

### C1: fluxo completo

| | |
|---|---|
| Passos | 1. Doador publica "Sopa de legumes", 10 porções, validade 01/08/2026, janela das 11h às 14h de São Paulo. 2. Consulta a listagem. 3. "ONG Mesa Solidária" aceita às 12h. 4. Consulta a listagem. 5. Consulta `GET /api/doacoes/:id`. 6. Às 12h30, a mesma ONG confirma a retirada. 7. Consulta `GET /api/doacoes/:id` e `GET /api/doacoes/todas`. |
| Resultado esperado | A doação aparece na listagem, sai dela depois do aceite, o acompanhamento mostra `aceita` com a ONG e depois `retirada` com a ONG e o horário da confirmação. |
| Resultado obtido | 201 na publicação; listagem com a doação; 200 no aceite com `status: aceita`; listagem vazia; acompanhamento `aceita`, `retirada_em: null`; 200 na retirada; acompanhamento `retirada`, ONG mantida, `retirada_em: 2026-08-01T15:30:00.000Z`; visão geral com a doação em `retirada`. Passou. |
| Evidência | [testes.txt](evidencias/testes.txt), linha do C1. O mesmo fluxo, com horário real e sessão, está em [fluxo-api.md](evidencias/fluxo-api.md) e, pela interface, nas telas [17-login-publicada-disponivel](evidencias/telas/17-login-publicada-disponivel.png), [18-login-ong-lista](evidencias/telas/18-login-ong-lista.png), [19-login-aceita](evidencias/telas/19-login-aceita.png) e [20-login-retirada-confirmada](evidencias/telas/20-login-retirada-confirmada.png); no celular, [22-login-celular-ong-lista](evidencias/telas/22-login-celular-ong-lista.png) e [23-login-celular-retirada](evidencias/telas/23-login-celular-retirada.png). |

### C2: expiração com aceite

| | |
|---|---|
| Passos | 1. Doador publica "Pão francês" com validade 01/08/2026. 2. Relógio em 21h59 de São Paulo: consulta por ID. 3. Relógio em 22h30: consulta por ID (primeira operação depois das 22h, sem listagem antes). 4. Consulta a listagem. 5. Uma ONG tenta aceitar. 6. Consulta por ID de novo. |
| Resultado esperado | Disponível às 21h59; expirada às 22h30; fora da listagem; aceite recusado sem alterar a doação. |
| Resultado obtido | `disponivel` às 21h59; `expirada` e `ong: null` às 22h30; listagem vazia; 400 com `doação expirada`; status e ONG inalterados. Passou. |
| Evidência | [testes.txt](evidencias/testes.txt), linha do C2. |

### E1: segunda ONG tenta aceitar doação já aceita

| | |
|---|---|
| Passos | 1. Doador publica "Arroz", 5 kg. 2. "ONG Mesa Solidária" aceita. 3. "ONG Bairro Unido" tenta aceitar. 4. Consulta por ID e a listagem. 5. "ONG Bairro Unido" tenta confirmar a retirada. |
| Resultado esperado | 400 com mensagem de erro no segundo aceite; a ONG original continua registrada; a segunda ONG também não consegue confirmar a retirada. |
| Resultado obtido | 400 com `doação já foi aceita por outra ONG`; acompanhamento `aceita` com "ONG Mesa Solidária"; listagem vazia; retirada pela segunda ONG recusada com 400 e `retirada_em` continua `null`. Passou. |
| Evidência | [testes.txt](evidencias/testes.txt), linha do E1; o mesmo erro aparece com o servidor real e com sessão em [fluxo-api.md](evidencias/fluxo-api.md). Na interface, a tela [19-login-aceita](evidencias/telas/19-login-aceita.png) mostra o pão aceito pela "ONG Vila Nova" sem o botão **Confirmar retirada** para a "ONG Mesa Solidaria". |

### E2: aceite fora da janela

| | |
|---|---|
| Passos | 1. Doador publica "Frutas" com janela das 13h às 15h de São Paulo. 2. Às 12h, uma ONG tenta aceitar. 3. Consulta por ID e a listagem. 4. Às 13h30, a ONG tenta de novo. |
| Resultado esperado | Aceite recusado antes da janela, doação continua disponível e listada; aceite confirmado dentro da janela. |
| Resultado obtido | 400 com `aceite fora da janela de coleta definida pelo doador`; doação `disponivel`, sem ONG, ainda na listagem; 200 com `status: aceita` às 13h30. Passou. |
| Evidência | [testes.txt](evidencias/testes.txt), linha do E2. |

Ao rodar a suíte com o novo arquivo, os testes de `tests/doacoes.test.js` e `tests/integracao.test.js` falharam juntos, embora cada arquivo passasse sozinho. O Vitest roda arquivos em paralelo e os dois chamam `limparBanco()` no mesmo banco. A correção foi rodar os arquivos em sequência (`fileParallelism: false` em `vitest.config.js`), sem mexer na aplicação.

Os quatro cenários passaram contra o código da `main`. A revisão desta validação, porém, encontrou um problema no aceite: se o corpo de `POST /api/doacoes/:id/aceitar` viesse sem o campo `ong`, a rota completava o nome com o texto "ONG" e a doação ficava aceita por uma ONG que ninguém informou. A rota passou a repassar o campo como veio, e `aceitar()` em `src/doacoes.js` recusa com 400 ("ong é obrigatória") tanto o campo ausente quanto um nome só com espaços, como `confirmarRetirada()` já fazia. Com a integração do login, o nome deixou de vir do corpo: a rota usa a conta da sessão. Os casos `recusa aceitar sem sessão, mesmo informando o nome da ONG` e `grava o nome da conta da sessão e ignora o nome enviado no corpo`, em [tests/doacoes.test.js](../tests/doacoes.test.js), substituíram os testes de nome ausente ou só com espaços, e os cenários A1 a A4 de [tests/integracao.test.js](../tests/integracao.test.js) cobrem acesso anônimo, tipo de conta errado e operações autorizadas.

## Critérios que não atendem: por quê

**Linha 1 (HU01, publicar), parcial.** A parte "doador autenticado" foi atendida no fim da Unidade 3: publicar exige conta de doador e a doação grava quem publicou (`doador_id`). Falta a outra metade do critério, a listagem "para as ONGs credenciadas": não há credenciamento, pelo mesmo motivo das linhas 3 e 4.

**Linha 2 (HU01, expirar e notificar), parcial.** A expiração acontece às 22h do dia da validade e só quando alguma operação a aplica (consulta, aceite ou `POST /api/doacoes/expirar`), sem agendador. O aviso ao doador depende de o navegador em que a doação foi publicada estar aberto, com a conta que a publicou logada; ele usa `localStorage` e não chega a outro dispositivo. Ficou assim porque o produto não tem canal de envio e porque a expiração sob demanda resolve a regra sem processo extra (decisão da [retrospectiva 2](retrospectivas/2.md)). Como a doação já guarda quem publicou (`doador_id`) e a conta tem e-mail, faltariam um canal de notificação (e-mail ou push) e um agendador que rode `expirarVencidas()` periodicamente.

**Linha 3 (HU02, listagem), parcial.** O filtro de disponíveis está correto, mas o critério também pede que só ONGs credenciadas e com status "Ativo" vejam a lista. A conta de ONG existe, mas não tem status. Ficou de fora junto com o credenciamento sanitário (Regra 3), que dependia da autenticação e não coube depois dela. Seria necessário guardar na conta de ONG a documentação, a situação do credenciamento e a data de validade, e checar isso na rota de listagem.

**Linha 4 (HU02, bloqueio de ONG pendente), não atende.** Pelo mesmo motivo da linha 3: a conta de ONG não tem situação de credenciamento para bloquear. Seria necessário o mesmo cadastro de credenciamento, uma resposta de erro específica para credenciamento pendente ou reprovado e a tela correspondente na interface. A mudança automática para "Pendente" quando o credenciamento vence (Risco 2 da análise) também depende disso.

**Itens não implementados nesta entrega.** Credenciamento sanitário e liberação automática quando a ONG aceita e não retira (Decisão #3 de [docs/projeto.md](projeto.md#decisões-de-projeto) e Risco 1 da análise). A confirmação de retirada (HU04.4) existe, mas se a ONG nunca confirmar, a doação fica em `aceita` até o fim.

**Autenticação.** Cadastro, login e sessão entraram pelos PRs #26 a #28, e a autorização das ações pelo PR #29: publicar exige conta de doador; aceitar e retirar exigem conta de ONG, e a ONG é gravada pela conta da sessão (`ong_id`), então uma ONG não consegue agir com o nome de outra. Doações aceitas antes dessa mudança não têm `ong_id`; nenhuma conta confirma a retirada delas até que `ong_id` seja preenchido à mão no banco.

## Mudanças de critério ao longo do semestre

- **"2 horas antes do prazo de validade" virou 22h de São Paulo no dia da validade.** A validade é só uma data (`AAAA-MM-DD`), sem horário, então "2h antes" não tinha referência. O grupo assumiu o fim do dia (meia-noite) como prazo e definiu 22h. O aprendizado foi que o critério dependia de um dado que o modelo não tinha; isso só apareceu na implementação.
- **"Horário de retirada" na janela de coleta.** No aceite não existe horário de retirada informado; o sistema verifica o instante do aceite contra a janela. Depois, com a HU04.4, a confirmação de retirada também passou a ser verificada contra a janela e a validade. Na prática o critério ficou dividido em duas checagens.
- **"Temperatura ambiente" não foi modelada.** O doador informa uma única validade, e ela é tratada como o limite. Representar validade em temperatura ambiente exigiria outro campo e uma regra sanitária que o grupo não tinha.
- **Expiração sob demanda em vez de "quando esse limite é atingido".** O efeito para quem consulta é o mesmo, porque toda leitura aplica a regra antes, mas nada acontece no banco às 22h em ponto se ninguém usar o sistema.
- **Autenticação e credenciamento como pré-condição.** Os critérios da Unidade 1 começavam com "doador autenticado" e "ONG credenciada". A autenticação só entrou no fim da Unidade 3, como trabalho próprio dividido entre quatro integrantes ([docs/tarefas-login-registro.md](tarefas-login-registro.md)), e o credenciamento continua fora. Isso mostrou que a pré-condição deveria ter virado uma história própria desde o início, com critérios próprios, em vez de ficar embutida nos critérios das outras.

## Uso de IA

Nesta entrega, usamos Claude para subir os contêineres PostgreSQL locais, executar os comandos e salvar as saídas em `docs/evidencias/`, acrescentar a verificação de fumaça ao CI, escrever os testes de integração, corrigir o aceite sem nome de ONG e redigir a primeira versão deste documento, que o grupo revisou.

O grupo definiu os cenários C1, C2 e E1 e a leitura inicial de cada critério. As classificações foram conferidas contra `src/doacoes.js`, `src/repositorio.js` e `public/index.html`. A falha dos testes rodando em paralelo no mesmo banco apareceu na primeira execução da suíte e foi corrigida na configuração do Vitest. O aceite gravando "ONG" quando faltava o nome apareceu na revisão desta validação e foi corrigido em commit próprio, com teste. O passo de fumaça foi testado localmente com sucesso e com falha antes de ir para o workflow. A conferência do roteiro da demo e as capturas foram feitas com o Claude Code, numa execução automatizada em Chrome headless; a execução manual por um integrante fica registrada em "Testado por", em [docs/demo.md](demo.md).
