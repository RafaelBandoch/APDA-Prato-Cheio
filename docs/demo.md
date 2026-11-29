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
# opcional: apaga as doações do banco local para a demo começar vazia e os ids serem 1 e 2
docker exec prato-cheio-db psql -U postgres -d pratocheio -c 'TRUNCATE doacoes RESTART IDENTITY'
npm start
```

Deve aparecer `banco pronto` e `Prato Cheio rodando em http://localhost:3000`.

**3. Doação para o caso de erro (terminal 2).** Cria uma doação já aceita pela "ONG Vila Nova". Os nomes estão sem acento para não depender da codificação do terminal.

```bash
AMANHA=$(date -d '+1 day' +%F)    # no macOS: AMANHA=$(date -v+1d +%F)
curl -s -X POST http://localhost:3000/api/doacoes \
  -H 'Content-Type: application/json' \
  -d "{\"tipo\":\"Pao frances\",\"quantidade\":\"40 unidades\",\"validade\":\"$AMANHA\"}"
echo
curl -s -X POST http://localhost:3000/api/doacoes/1/aceitar \
  -H 'Content-Type: application/json' \
  -d '{"ong":"ONG Vila Nova"}'
echo
```

A segunda resposta deve ter `"status":"aceita"` e `"ong":"ONG Vila Nova"`. Se você não limpou o banco, use o `id` devolvido pela primeira resposta no lugar do `1`, aqui e no passo 9.

**4. Navegador.** Abra <http://localhost:3000> e deixe o terminal 2 visível ao lado. Confira que <http://localhost:3000/api/saude> mostra `{"ok":true}`.

## Roteiro (3 minutos)

| Tempo | O que mostrar | O que se prova |
|---|---|---|
| 0:00-0:20 | O problema em uma frase | por que o produto existe |
| 0:20-1:50 | Publicar, aceitar, acompanhar e confirmar retirada na interface (passos 1 a 8) | o produto executa ponta a ponta |
| 1:50-2:30 | Segunda ONG tenta aceitar uma doação já aceita (passos 9 e 10) | o limite foi pensado |
| 2:30-3:00 | O que falta e por quê | o grupo sabe onde está |

**Frase do problema (0:00-0:20):** "Restaurantes e mercados descartam comida em bom estado porque não têm um jeito rápido de oferecer o excedente a ONGs que consigam buscar a tempo; o Prato Cheio publica a doação com prazo e janela de coleta e deixa uma única ONG reservar e confirmar a retirada."

## Passo a passo reproduzível

**Fluxo principal (0:20-1:50)**

1. Em "Como você participa?", deixe **Doador**. Na seção "Publicar doação", preencha "Tipo de alimento" com `Sopa de legumes` e "Quantidade" com `10 porções`.
2. Em "Validade / retirar até", digite a data de amanhã no formato `dd/mm/aaaa` (ou use o botão **Calendário**). Nos dois campos de janela de coleta (início e fim, opcionais), coloque no início o horário atual menos 5 minutos e no fim o horário atual mais 2 horas.
3. Clique em **Publicar doação**. Deve aparecer o aviso "Doação publicada com sucesso!", o formulário é limpo e, em "Acompanhar doações", surge "Sopa de legumes", "10 porções · Retirar até ..." com a etiqueta **Disponível**.
4. Troque "Como você participa?" para **ONG**. Aparece a seção "Aceitar e retirar doação". Em "Nome da ONG", troque `Minha ONG` por `ONG Mesa Solidária`.
5. Em "Doações disponíveis" está só a "Sopa de legumes" (o pão já foi aceito na preparação), com "coleta até ..." no fim da linha. Clique em **Aceitar**. Deve aparecer "Doação aceita com sucesso!" e a lista passa a mostrar "Nenhuma doação disponível no momento."
6. Em "Acompanhar doações", a sopa aparece como **Aceita por ONG Mesa Solidária**, com o botão **Confirmar retirada** embaixo (o botão só aparece no modo ONG).
7. Clique em **Confirmar retirada** da sopa. Deve aparecer "Retirada confirmada com sucesso!".
8. A etiqueta muda para **Retirada por ONG Mesa Solidária** e aparece a linha "Retirada confirmada em dd/mm/aaaa, hh:mm:ss (São Paulo)". Se der tempo, mostre no terminal 2 o acompanhamento por ID: `curl -s http://localhost:3000/api/doacoes/2`, que devolve `"status":"retirada"`, a ONG e `retirada_em`.

**Caso de erro (1:50-2:30)**

9. No terminal 2, uma segunda ONG tenta aceitar o pão, que já está com a "ONG Vila Nova":

   ```bash
   curl -s -w '\nHTTP %{http_code}\n' -X POST http://localhost:3000/api/doacoes/1/aceitar \
     -H 'Content-Type: application/json' \
     -d '{"ong":"ONG Bairro Unido"}'
   ```

   Deve aparecer `{"erro":"doação já foi aceita por outra ONG"}` e `HTTP 400`.
10. No navegador, clique em **Atualizar**. O "Pao frances" continua **Aceita por ONG Vila Nova**: a ONG original não foi trocada. Explique que o aceite é um único `UPDATE ... WHERE status = 'disponivel'` no PostgreSQL, então só uma ONG consegue.

   Alternativa sem terminal: ainda no modo ONG, com "Nome da ONG" = `ONG Mesa Solidária`, clique em **Confirmar retirada** do pão. Deve aparecer o aviso vermelho "a ONG deve ser a mesma registrada no aceite" e o status não muda.

**Limitações (2:30-3:00)**

11. Fale das limitações, sem mostrar tela:
    - Não há login nem credenciamento sanitário: qualquer pessoa vê a lista, e o nome da ONG é só o texto digitado.
    - A doação expira às 22h de São Paulo do dia da validade, aplicada quando alguém consulta ou aceita, sem agendador. O aviso de expiração aparece só no navegador que publicou.
    - Se a ONG aceita e não retira, a doação fica reservada; a liberação automática está planejada (Decisão #3), não implementada.
    - Os cenários mostrados estão automatizados em `tests/integracao.test.js` (C1, C2, E1, E2) e rodam no CI com PostgreSQL 16.

## Conferência do roteiro

Em 28/11/2026, a preparação e os passos 1 a 10 (incluindo a alternativa sem terminal) foram executados em Chrome headless, nas larguras de 1366 e 390 pixels, contra o servidor de `npm start` e o contêiner `prato-cheio-db`. Avisos, etiquetas e respostas da API apareceram como descrito acima, sem erros de JavaScript e sem rolagem horizontal. Isso confere o texto do roteiro, mas não substitui a execução por outro integrante.

## Testado por

Outro integrante executou este roteiro sem ajuda: **Rafael**, em **28/11/2026**.

## Capturas

Capturas da mesma execução em Chrome headless, em [docs/evidencias/telas/](evidencias/telas/). Servem para conferir como cada passo deve ficar na tela.

| Passo | Captura |
|---|---|
| 1 e 2 | [01-publicar-preenchido.png](evidencias/telas/01-publicar-preenchido.png): formulário preenchido, com o pão já aceito pela "ONG Vila Nova" no acompanhamento |
| 3 | [02-publicada-disponivel.png](evidencias/telas/02-publicada-disponivel.png): aviso de publicação e sopa como Disponível |
| 4 e 5 | [03-modo-ong-lista.png](evidencias/telas/03-modo-ong-lista.png): modo ONG, só a sopa em "Doações disponíveis" |
| 5 e 6 | [04-aceita.png](evidencias/telas/04-aceita.png): aviso de aceite, lista vazia e sopa aceita pela "ONG Mesa Solidária" |
| 7 e 8 | [05-retirada-confirmada.png](evidencias/telas/05-retirada-confirmada.png): retirada confirmada com data e hora de São Paulo |
| 10 (alternativa) | [06-erro-retirada-outra-ong.png](evidencias/telas/06-erro-retirada-outra-ong.png): aviso vermelho ao confirmar a retirada do pão com a ONG errada |
| 4 e 5, celular | [07-celular-modo-ong-lista.png](evidencias/telas/07-celular-modo-ong-lista.png): mesma tela em 390 pixels |
| 7 e 8, celular | [08-celular-retirada-confirmada.png](evidencias/telas/08-celular-retirada-confirmada.png): retirada confirmada em 390 pixels |
