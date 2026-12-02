# Planejamento da funcionalidade: login e cadastro

Este arquivo divide o trabalho futuro entre quatro integrantes. O sistema de login e cadastro ainda não foi implementado. Para manter as partes compatíveis, a equipe deve combinar antes do início um contrato comum para os endpoints e adotar como premissas contas de **Doador** e **ONG**, e senhas armazenadas somente como hash.

## Integrante 1 — Persistência de usuários

- Definir o registro de usuário com identificador, nome, e-mail único, hash da senha, tipo de conta (doador ou ONG) e data de criação.
- Atualizar `src/db.js` com a criação idempotente do schema e criar as operações de repositório necessárias para inserir e buscar usuários.
- Garantir no banco que e-mails não sejam duplicados e que nenhum campo de senha em texto puro seja persistido.
- Criar testes da persistência para cadastro, busca e conflito de e-mail.

**Contrato implementado:** tabela `usuarios` com `id`, `nome`, `email`, `senha_hash`, `tipo` (`doador` ou `ong`) e `criado_em`. Em `src/repositorio.js`, `inserirUsuario({ nome, email, senhaHash, tipo })` insere o registro e `buscarUsuarioPorEmail(email)` faz a busca sem diferenciar maiúsculas/minúsculas.

**Conclusão:** schema e repositório funcionam no PostgreSQL usado pelo CI, sem afetar os dados e fluxos de doações existentes. Os testes novos devem fazer parte de `npm test`; o workflow existente [.github/workflows/ci.yml](../.github/workflows/ci.yml) já inicia um PostgreSQL temporário e executa a suíte, portanto não é necessário adicionar Docker ao projeto nem configurar outro serviço de CI. A validação final do CI fica com o Integrante 4.

## Integrante 2 — Regras e endpoints de autenticação

- Implementar as regras de cadastro e login e os endpoints acordados para cadastrar, autenticar, encerrar sessão e consultar a sessão atual.
- Validar os dados recebidos, aplicar hash seguro de senha no cadastro e comparar o hash no login; nunca devolver senha ou hash na resposta.
- Definir respostas consistentes para dados inválidos, e-mail já cadastrado e credenciais incorretas.
- Criar testes de API para os cenários válidos e inválidos.

**Dependência:** utilizar o schema e as operações de persistência entregues pelo Integrante 1.

**Contrato implementado:** regras em `src/auth.js`, rotas em `src/app.js`. Erros seguem o formato `{ "erro": "mensagem" }`.

| Rota | Corpo | Sucesso | Erros |
| --- | --- | --- | --- |
| `POST /api/auth/cadastro` | `{ nome, email, senha, tipo }` | `201 { usuario }` e abre a sessão | `400` dados inválidos, `409` e-mail já cadastrado |
| `POST /api/auth/login` | `{ email, senha }` | `200 { usuario }` e abre a sessão | `400` dados ausentes, `401` credenciais incorretas |
| `POST /api/auth/logout` | — | `204` | — |
| `GET /api/auth/sessao` | — | `200 { usuario }` | `401` sem sessão válida |

- `usuario` é `{ id, nome, email, tipo, criado_em }`; a senha e o hash nunca saem na resposta.
- `tipo` é `doador` ou `ong`; a senha tem de 8 a 200 caracteres.
- Senha armazenada como hash scrypt (`node:crypto`, sem dependência nova).
- Sessão: cookie `sessao`, `HttpOnly` e `SameSite=Lax`, válido por 7 dias. O navegador envia o cookie sozinho, então a interface não guarda nada em `localStorage`. O banco guarda só o SHA-256 do token, na tabela `sessoes`.
- Para o Integrante 4: `auth.usuarioDaSessao(tokenDaSessao(req))` devolve o usuário autenticado ou `undefined` (`tokenDaSessao` é exportada por `src/app.js`).

**Conclusão:** os endpoints passam nos testes de API executados pelo CI e não expõem dados sensíveis.

## Integrante 3 — Telas e experiência de uso

- Criar na interface existente os formulários de cadastro e login, incluindo a escolha do tipo de conta.
- Conectar os formulários aos endpoints acordados, apresentar erros e estados de carregamento e permitir sair da conta.
- Exibir o estado autenticado e adaptar as ações disponíveis ao tipo de conta, mantendo a interface utilizável em telas pequenas e com teclado.
- Registrar um roteiro manual para verificar cadastro, login, erro de credenciais, sessão ativa e logout no navegador.

**Dependência:** alinhar nomes dos campos, respostas e comportamento de sessão com o Integrante 2 antes de integrar a interface.

**Conclusão:** uma pessoa consegue completar e encerrar a sessão pela interface, com mensagens claras e sem expor credenciais no armazenamento do navegador. A sessão fica no cookie `sessao` (HttpOnly); a página não grava e-mail, senha nem usuário em `localStorage`.

### Roteiro manual no navegador

Suba a aplicação como no [README](../README.md) (`npm run db:migrar` e `npm start`) e abra `http://localhost:3000`. Use uma janela anônima para não reaproveitar cookie de uma tentativa anterior.

1. **Cadastro.** Em "Sua conta", escolha "Cadastrar". Informe nome, e-mail ainda não usado, senha com pelo menos 8 caracteres e tipo Doador. O botão deve mostrar "Aguarde…" e, em seguida, "Sessão ativa como Doador." O formulário de publicar doação aparece; aceitar doação não aparece. Em Armazenamento do navegador não há senha nem token em `localStorage`.
2. **Ações por tipo.** Saia da conta. Cadastre outra conta com tipo ONG (outro e-mail). A sessão mostra "ONG", o nome da conta preenche "Nome da ONG" e só as ações de aceitar e confirmar retirada ficam disponíveis. A listagem "Acompanhar doações" continua visível nos dois tipos e também sem login.
3. **Logout.** Clique em "Sair". A mensagem de sessão some, os formulários de entrar e cadastrar voltam e publicar/aceitar ficam ocultos. Recarregar a página continua deslogado.
4. **Login.** Entre com o e-mail e a senha do doador. A sessão volta como Doador. Tente a mesma senha com um e-mail inexistente, ou a senha errada: a página mostra "E-mail ou senha incorretos" e permanece deslogada. E-mail já cadastrado no passo 1, repetido no cadastro, mostra "Este e-mail já está cadastrado".
5. **Teclado e tela estreita.** Percorra Entrar, os campos e Cadastrar só com Tab e Enter. Nas abas, setas esquerda/direita trocam Entrar e Cadastrar. Reduza a janela para cerca de 360px: os campos e os botões ocupam a largura útil e o texto de erro continua legível.

As capturas desse roteiro estão em [docs/demo.md](demo.md#entrar-e-cadastrar).

## Integrante 4 — Autorização e integração com os fluxos atuais

- Adicionar a verificação de autenticação nas ações que alteram doações e autorização por tipo de conta: doadores publicam; ONGs aceitam e confirmam retiradas.
- Usar a identidade da sessão nas ações de ONG em vez de confiar no nome enviado pelo navegador.
- Atualizar testes de integração para cobrir acesso anônimo, tipo de conta sem permissão e operações autorizadas; preservar listagem pública e consulta de saúde.
- Validar que a suíte completa, incluindo os testes de usuários, passa no GitHub Actions com o PostgreSQL temporário do workflow existente. Se falhar, investigar e corrigir a integração dos testes ou o código relacionado; não adicionar Docker nem alterar o CI sem necessidade.
- Atualizar a documentação de execução e revisar a integração das entregas dos demais integrantes.

**Dependências:** integrar após a definição dos endpoints e do formato da sessão pelos Integrantes 1 e 2; coordenar os testes de ponta a ponta com o Integrante 3.

**Contrato implementado:** middleware `exigirConta(tipo)` em `src/app.js`, aplicado às rotas que alteram doações.

| Rota | Conta exigida | Sem sessão | Outro tipo |
| --- | --- | --- | --- |
| `POST /api/doacoes` | `doador` | `401` | `403` |
| `POST /api/doacoes/:id/aceitar` | `ong` | `401` | `403` |
| `POST /api/doacoes/:id/retirar` | `ong` (a mesma do aceite) | `401` | `403` |

- A conta da sessão vai para o domínio: `criarDoacao(dados, doador)`, `aceitar(id, ong)` e `confirmarRetirada(id, ong)` recebem o usuário, não um nome. O campo `ong` do corpo é ignorado.
- `doacoes` ganhou `doador_id` e `ong_id` (`REFERENCES usuarios ON DELETE SET NULL`, migração idempotente). A coluna `ong` continua com o nome, para exibição. A retirada compara `ong_id`, então duas ONGs com o mesmo nome não se confundem.
- Rotas públicas mantidas: saúde, listagens, acompanhamento por ID e `POST /api/doacoes/expirar`.
- A interface deixou de enviar o nome da ONG e só mostra "Confirmar retirada" para a conta que aceitou. Como o desenho das listas depende da sessão, a página carrega a sessão antes das listas e, se uma atualização for pedida no meio de outra (login, logout, ação), faz mais uma rodada no fim em vez de reaproveitar a lista desenhada com a sessão antiga. Uma ação que recebe `401` volta a tela para deslogado. O aviso de expiração só considera doações da conta logada (`doador_id`).
- Testes: cenários A1 a A4 em `tests/integracao.test.js`; `tests/apoio/contas.js` cria contas e devolve agentes com sessão para os demais testes.

**Problema encontrado na integração:** `buscarUsuarioPorSessao` comparava `expira_em` (calculado com o relógio da aplicação em `auth.js`) com o `now()` do PostgreSQL. Os testes de doações fixam o relógio da aplicação em 2026-08-01, então toda sessão criada neles já nascia vencida. A comparação passou a usar o relógio da aplicação (`agora` passado pela função), o mesmo usado em `confirmarRetirada`; o teste `expiração da sessão` em `tests/auth.test.js` cobre o limite de 7 dias.

**Conclusão:** operações protegidas recusam acesso anônimo ou incompatível com o tipo de conta, os fluxos permitidos continuam funcionando e a suíte completa passa no CI.

## Ordem sugerida e integração

1. Os Integrantes 1 e 2 alinham o modelo de dados e o contrato da API; o Integrante 1 entrega a persistência primeiro.
2. O Integrante 2 implementa e testa cadastro e login sobre essa persistência.
3. Os Integrantes 3 e 4 integram em paralelo, usando o contrato acordado: interface e autorização dos fluxos existentes.
4. O grupo percorre o roteiro manual no navegador. O Integrante 4 abre/acompanha o Pull Request e confirma que o CI executou `npm test` com seu PostgreSQL temporário; se houver falha, identifica e resolve o problema com quem implementou a parte correspondente. Não é necessário instalar ou adicionar Docker localmente para essa validação.
