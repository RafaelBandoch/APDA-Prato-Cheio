# Roteiro da demo do Prato Cheio

*Trabalho 3 · 3 minutos · outra pessoa precisa conseguir reproduzir só lendo isto*

## Antes de começar

Requisitos: Node.js 22.13 ou superior, npm, Docker em execução e um terminal Bash (Linux, macOS, WSL ou Git Bash). Faça a preparação uns 10 minutos antes de apresentar. Não apresente depois das 22h de São Paulo usando validade de hoje: a doação expira na hora (por isso o roteiro usa a data de amanhã).

**1. Banco da aplicação.** Se o contêiner ainda não existe, crie conforme o [README](../README.md#banco-da-aplicação):

```bash
docker run --name prato-cheio-db --detach \
  --publish 127.0.0.1:54329:5432 \
  --env POSTGRES_HOST_AUTH_METHOD=trust \
  --env POSTGRES_DB=pratocheio \
  --volume prato-cheio-dados:/var/lib/postgresql/data \
  postgres:16
```

Se já existe, só inicie: `docker start prato-cheio-db`. Nos dois casos, espere `accepting connections`:

```bash
docker exec prato-cheio-db pg_isready -U postgres -d pratocheio
```

**2. Aplicação (terminal 1).**

```bash
export DATABASE_URL=postgresql://postgres@127.0.0.1:54329/pratocheio
npm ci
npm run db:migrar
# recomendado: apaga doações e contas do banco local, para a demo começar vazia,
# os ids das doações serem 1 e 2 e as contas do passo 3 poderem ser criadas de novo
docker exec prato-cheio-db psql -U postgres -d pratocheio -c 'TRUNCATE doacoes, sessoes, usuarios RESTART IDENTITY'
npm start
```

Deve aparecer `banco pronto` e `Prato Cheio rodando em http://localhost:3000`.

**3. Contas e doação para o caso de erro (terminal 2).** Publicar exige conta de doador; aceitar e retirar exigem conta de ONG. Os comandos abaixo criam quatro contas, todas com a senha `demo12345`, e uma doação já aceita pela "ONG Vila Nova". Cada `curl -c` guarda a sessão da conta num arquivo `.txt`, por isso eles rodam numa pasta temporária. Os nomes estão sem acento para não depender da codificação do terminal.

```bash
cd "$(mktemp -d)"
U=http://localhost:3000/api
conta() {  # uso: conta <arquivo e e-mail> <nome> <doador|ong>
  curl -s -c "$1.txt" -X POST $U/auth/cadastro -H 'Content-Type: application/json' \
    -d "{\"nome\":\"$2\",\"email\":\"$1@demo.local\",\"senha\":\"demo12345\",\"tipo\":\"$3\"}"
  echo
}
conta padaria 'Padaria Pao Quente' doador
conta mesa 'ONG Mesa Solidaria' ong
conta vilanova 'ONG Vila Nova' ong
conta bairro 'ONG Bairro Unido' ong

AMANHA=$(date -d '+1 day' +%F)    # no macOS: AMANHA=$(date -v+1d +%F)
curl -s -b padaria.txt -X POST $U/doacoes -H 'Content-Type: application/json' \
  -d "{\"tipo\":\"Pao frances\",\"quantidade\":\"40 unidades\",\"validade\":\"$AMANHA\"}"
echo
curl -s -b vilanova.txt -X POST $U/doacoes/1/aceitar
echo
```

Cada cadastro responde com `"usuario"`. Se responder `Este e-mail já está cadastrado`, o banco não foi limpo no passo 2: limpe e repita. A última resposta deve ter `"status":"aceita"` e `"ong":"ONG Vila Nova"`. Deixe este terminal aberto, na mesma pasta, para os passos 9 e 10.

**4. Navegador.** Abra <http://localhost:3000> numa janela anônima (para não reaproveitar sessão de outra execução) e deixe o terminal 2 visível ao lado. Confira que <http://localhost:3000/api/saude> mostra `{"ok":true}`.

## Roteiro (3 minutos)

| Tempo | O que mostrar | O que se prova |
|---|---|---|
| 0:00-0:20 | O problema em uma frase | por que o produto existe |
| 0:20-1:50 | Publicar, aceitar, acompanhar e confirmar retirada na interface (passos 1 a 8) | o produto executa ponta a ponta |
| 1:50-2:30 | Segunda ONG tenta aceitar e retirar uma doação que não é dela (passos 9 e 10) | o limite foi pensado |
| 2:30-3:00 | O que falta e por quê | o grupo sabe onde está |

**Frase do problema (0:00-0:20):** "Restaurantes e mercados descartam comida em bom estado porque não têm um jeito rápido de oferecer o excedente a ONGs que consigam buscar a tempo; o Prato Cheio publica a doação com prazo e janela de coleta e deixa uma única ONG reservar e confirmar a retirada."

## Passo a passo reproduzível

**Fluxo principal (0:20-1:50)**

1. Em "Sua conta", na aba **Entrar**, informe `padaria@demo.local` e `demo12345` e clique em **Entrar**. Aparece "Sessão ativa como Doador." e a seção "Publicar doação". Preencha "Tipo de alimento" com `Sopa de legumes` e "Quantidade" com `10 porções`.
2. Em "Validade / retirar até", digite a data de amanhã no formato `dd/mm/aaaa` (ou use o botão **Calendário**). Nos dois campos de janela de coleta (início e fim, opcionais), coloque no início o horário atual menos 5 minutos e no fim o horário atual mais 2 horas.
3. Clique em **Publicar doação**. Deve aparecer o aviso "Doação publicada com sucesso!", o formulário é limpo e, em "Acompanhar doações", surge "Sopa de legumes", "10 porções · Retirar até ..." com a etiqueta **Disponível**.
4. Clique em **Sair** e entre com `mesa@demo.local` e `demo12345`. Aparece "Sessão ativa como ONG." e a seção "Aceitar e retirar doação", com "Nome da ONG" preenchido com `ONG Mesa Solidaria` e sem edição: o nome vem da conta.
5. Em "Doações disponíveis" está só a "Sopa de legumes" (o pão já foi aceito na preparação), com "coleta até ..." no fim da linha. Clique em **Aceitar**. Deve aparecer "Doação aceita com sucesso!" e a lista passa a mostrar "Nenhuma doação disponível no momento."
6. Em "Acompanhar doações", a sopa aparece como **Aceita por ONG Mesa Solidaria**, com o botão **Confirmar retirada** embaixo. O pão, aceito pela "ONG Vila Nova", aparece sem o botão: só a conta que aceitou confirma a retirada.
7. Clique em **Confirmar retirada** da sopa. Deve aparecer "Retirada confirmada com sucesso!".
8. A etiqueta muda para **Retirada por ONG Mesa Solidaria** e aparece a linha "Retirada confirmada em dd/mm/aaaa, hh:mm:ss (São Paulo)". Se der tempo, mostre no terminal 2 o acompanhamento por ID, que é público: `curl -s $U/doacoes/2`, que devolve `"status":"retirada"`, a ONG e `retirada_em`.

**Caso de erro (1:50-2:30)**

9. No terminal 2, a "ONG Bairro Unido", com a própria sessão, tenta aceitar o pão, que já está com a "ONG Vila Nova":

   ```bash
   curl -s -w '\nHTTP %{http_code}\n' -b bairro.txt -X POST $U/doacoes/1/aceitar
   ```

   Deve aparecer `{"erro":"doação já foi aceita por outra ONG"}` e `HTTP 400`. Explique que o aceite é um único `UPDATE ... WHERE status = 'disponivel'` no PostgreSQL, então só uma ONG consegue.
10. Ela tenta então confirmar a retirada mandando o nome da "ONG Vila Nova", e depois alguém tenta sem login:

    ```bash
    curl -s -w '\nHTTP %{http_code}\n' -b bairro.txt -X POST $U/doacoes/1/retirar \
      -H 'Content-Type: application/json' -d '{"ong":"ONG Vila Nova"}'
    curl -s -w '\nHTTP %{http_code}\n' -X POST $U/doacoes/1/retirar
    ```

    A primeira responde `{"erro":"a ONG deve ser a mesma registrada no aceite"}` e `HTTP 400`: o nome enviado é ignorado e vale a conta da sessão. A segunda responde `{"erro":"Entre na sua conta para continuar"}` e `HTTP 401`. No navegador, clique em **Atualizar**: o "Pao frances" continua **Aceita por ONG Vila Nova**.

   Alternativa sem terminal: o passo 6 já mostra o pão da "ONG Vila Nova" sem o botão **Confirmar retirada** para a "ONG Mesa Solidaria".

**Limitações (2:30-3:00)**

11. Fale das limitações, sem mostrar tela:
    - Há contas de doador e de ONG, mas não há credenciamento sanitário: qualquer conta de ONG aceita doações, e a lista de disponíveis é pública.
    - A doação expira às 22h de São Paulo do dia da validade, aplicada quando alguém consulta ou aceita, sem agendador. O aviso de expiração aparece só no navegador em que a doação foi publicada, com a conta do doador logada.
    - Se a ONG aceita e não retira, a doação fica reservada; a liberação automática está planejada (Decisão #3), não implementada.
    - O segundo aceite é testado em sequência, não ao mesmo tempo. A confirmação de retirada simultânea tem teste; dois aceites no mesmo instante, não.
    - Os cenários mostrados estão automatizados em `tests/integracao.test.js` (C1, C2, E1, E2 e os de autorização A1 a A4) e rodam no CI com PostgreSQL 16.

## Conferência do roteiro

Em 28/11/2026, a versão anterior deste roteiro, ainda sem login, foi executada em Chrome headless nas larguras de 1366 e 390 pixels, e por outro integrante (**Rafael**, em **28/11/2026**).

Em 01/12/2026, depois da autorização por sessão (PR #29), o roteiro foi reescrito para usar as contas. O passo 3 e os comandos dos passos 8, 9 e 10 foram executados exatamente como escritos acima, contra `npm start` e um PostgreSQL 16 local limpo com o mesmo `TRUNCATE` do passo 2; os passos 1 a 8 da interface rodaram em Chrome headless, também em 390 pixels, sem erros de JavaScript nem rolagem horizontal. Mensagens, etiquetas e respostas da API apareceram como descritas.

Em 02/12/2026 o fluxo com login foi executado de novo no mesmo tipo de ambiente. O `curl` com sessão está em [fluxo-api.md](evidencias/fluxo-api.md). Os passos 1 a 8 da interface rodaram outra vez em Chrome headless, em 1366 e em 390 pixels, sem rolagem horizontal. As capturas 16 a 23 mostram a sessão do doador, a publicação, a sessão da ONG com o nome sem edição, o aceite, a lista vazia, o pão da "ONG Vila Nova" sem botão de retirada e a retirada confirmada.

## Testado por

A versão com login foi executada sem ajuda por outro integrante: **João Vitor Paranhos**, em **01/12/2026**.

## Capturas

As imagens estão em [docs/evidencias/telas/](evidencias/telas/).

### Roteiro com login (02/12/2026)

| Passo | Captura |
|---|---|
| 1 e 2 | [16-login-publicar-preenchido.png](evidencias/telas/16-login-publicar-preenchido.png): sessão de doador e formulário preenchido, com o pão já aceito pela "ONG Vila Nova" |
| 3 | [17-login-publicada-disponivel.png](evidencias/telas/17-login-publicada-disponivel.png): sopa como Disponível |
| 4 e 5 | [18-login-ong-lista.png](evidencias/telas/18-login-ong-lista.png): sessão de ONG, nome sem edição e só a sopa em "Doações disponíveis" |
| 5 e 6 | [19-login-aceita.png](evidencias/telas/19-login-aceita.png): lista vazia, sopa aceita pela "ONG Mesa Solidaria" com **Confirmar retirada**, e o pão da "ONG Vila Nova" sem esse botão |
| 7 e 8 | [20-login-retirada-confirmada.png](evidencias/telas/20-login-retirada-confirmada.png): retirada confirmada com data e hora de São Paulo |
| 4 e 5, celular | [22-login-celular-ong-lista.png](evidencias/telas/22-login-celular-ong-lista.png): mesma lista da ONG em 390 pixels |
| 7 e 8, celular | [23-login-celular-retirada.png](evidencias/telas/23-login-celular-retirada.png): retirada confirmada em 390 pixels |

### Entrar e cadastrar

| O que mostra | Captura |
|---|---|
| Entrar | [09-login.png](evidencias/telas/09-login.png) |
| Cadastrar | [10-cadastro.png](evidencias/telas/10-cadastro.png) |
| E-mail ou senha incorretos | [11-erro-credenciais.png](evidencias/telas/11-erro-credenciais.png) |
| Sessão de doador | [12-sessao-doador.png](evidencias/telas/12-sessao-doador.png) |
| Sessão de ONG | [13-sessao-ong.png](evidencias/telas/13-sessao-ong.png): a "ONG Esperança" ainda vê **Confirmar retirada** no pão da "ONG Vila Nova". Depois do PR #29 esse botão fica só com quem aceitou, como nas imagens 19 e 23 |
| E-mail já cadastrado | [14-email-duplicado.png](evidencias/telas/14-email-duplicado.png) |
| Entrar no celular | [15-celular-login.png](evidencias/telas/15-celular-login.png) |
