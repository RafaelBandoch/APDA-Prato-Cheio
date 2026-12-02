# Fluxo pela API com sessão

Servidor de `npm start`, porta 3000. Data: 2026-12-02 13:04 -0300. PostgreSQL 16 local (contêiner `prato-cheio-db`), banco limpo antes do fluxo.

Contas criadas por `POST /api/auth/cadastro` e reabertas por `POST /api/auth/login`. Senha de todas: `demo12345`. O cookie HttpOnly fica no arquivo de cada conta; o valor do cookie não entra aqui.

| Arquivo | Conta |
|---|---|
| `padaria.txt` | Padaria Pao Quente, doador, `padaria@demo.local` |
| `mesa.txt` | ONG Mesa Solidaria, ong, `mesa@demo.local` |
| `bairro.txt` | ONG Bairro Unido, ong, `bairro@demo.local` |

Corpo enviado em `doacao.json`:

```json
{"tipo":"Sopa de legumes","quantidade":"10 porções","validade":"2026-12-03","janela_inicio":"2026-12-02T15:59:28.000Z","janela_fim":"2026-12-02T18:04:28.000Z"}
```

```text
$ curl -b padaria.txt -X POST /api/doacoes -d @doacao.json
{"id":1,"tipo":"Sopa de legumes","quantidade":"10 porções","validade":"2026-12-03","status":"disponivel","ong":null,"janela_inicio":"2026-12-02T15:59:28.000Z","janela_fim":"2026-12-02T18:04:28.000Z","criada_em":"2026-12-02T16:04:28.809Z","retirada_em":null,"doador_id":1,"ong_id":null}  [HTTP 201]

$ curl /api/doacoes
[{"id":1,"tipo":"Sopa de legumes","quantidade":"10 porções","validade":"2026-12-03","status":"disponivel","ong":null,"janela_inicio":"2026-12-02T15:59:28.000Z","janela_fim":"2026-12-02T18:04:28.000Z","criada_em":"2026-12-02T16:04:28.809Z","retirada_em":null,"doador_id":1,"ong_id":null}]  [HTTP 200]

$ curl -b mesa.txt -X POST /api/doacoes/1/aceitar
{"id":1,"tipo":"Sopa de legumes","quantidade":"10 porções","validade":"2026-12-03","status":"aceita","ong":"ONG Mesa Solidaria","janela_inicio":"2026-12-02T15:59:28.000Z","janela_fim":"2026-12-02T18:04:28.000Z","criada_em":"2026-12-02T16:04:28.809Z","retirada_em":null,"doador_id":1,"ong_id":2}  [HTTP 200]

$ curl -b bairro.txt -X POST /api/doacoes/1/aceitar
{"erro":"doação já foi aceita por outra ONG"}  [HTTP 400]

$ curl /api/doacoes
[]  [HTTP 200]

$ curl /api/doacoes/1
{"id":1,"tipo":"Sopa de legumes","quantidade":"10 porções","validade":"2026-12-03","status":"aceita","ong":"ONG Mesa Solidaria","janela_inicio":"2026-12-02T15:59:28.000Z","janela_fim":"2026-12-02T18:04:28.000Z","criada_em":"2026-12-02T16:04:28.809Z","retirada_em":null,"doador_id":1,"ong_id":2}  [HTTP 200]

$ curl -b bairro.txt -X POST /api/doacoes/1/retirar -d '{"ong":"ONG Mesa Solidaria"}'
{"erro":"a ONG deve ser a mesma registrada no aceite"}  [HTTP 400]

$ curl -X POST /api/doacoes/1/retirar
{"erro":"Entre na sua conta para continuar"}  [HTTP 401]

$ curl -b mesa.txt -X POST /api/doacoes/1/retirar
{"id":1,"tipo":"Sopa de legumes","quantidade":"10 porções","validade":"2026-12-03","status":"retirada","ong":"ONG Mesa Solidaria","janela_inicio":"2026-12-02T15:59:28.000Z","janela_fim":"2026-12-02T18:04:28.000Z","criada_em":"2026-12-02T16:04:28.809Z","retirada_em":"2026-12-02T16:04:29.064Z","doador_id":1,"ong_id":2}  [HTTP 200]

$ curl /api/doacoes/1
{"id":1,"tipo":"Sopa de legumes","quantidade":"10 porções","validade":"2026-12-03","status":"retirada","ong":"ONG Mesa Solidaria","janela_inicio":"2026-12-02T15:59:28.000Z","janela_fim":"2026-12-02T18:04:28.000Z","criada_em":"2026-12-02T16:04:28.809Z","retirada_em":"2026-12-02T16:04:29.064Z","doador_id":1,"ong_id":2}  [HTTP 200]
```
