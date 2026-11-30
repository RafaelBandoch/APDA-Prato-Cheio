import express from 'express';
import * as doacoes from './doacoes.js';
import * as auth from './auth.js';

function tratarErros(handler, statusDoErro = () => 400) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (erro) {
      res.status(statusDoErro(erro)).json({ erro: erro.message });
    }
  };
}

const COOKIE_SESSAO = 'sessao';

function opcoesDoCookie() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
}

/** Lê o token de sessão do cabeçalho Cookie da requisição. */
export function tokenDaSessao(req) {
  for (const par of (req.headers.cookie ?? '').split(';')) {
    const [nome, ...valor] = par.trim().split('=');
    if (nome === COOKIE_SESSAO) return valor.join('=');
  }
  return undefined;
}

function iniciarSessao(res, status, { usuario, token }) {
  res.cookie(COOKIE_SESSAO, token, { ...opcoesDoCookie(), maxAge: auth.DURACAO_SESSAO_MS });
  res.status(status).json({ usuario });
}

const statusDeAuth = erro => erro.status ?? 500;

export function criarApp() {
  const app = express();
  app.use(express.json());
  app.use(express.static('public'));

  // Verificação de saúde: usada pelo CI para provar que a aplicação sobe.
  app.get('/api/saude', (req, res) => res.json({ ok: true }));

  app.post('/api/auth/cadastro', tratarErros(async (req, res) => {
    iniciarSessao(res, 201, await auth.cadastrar(req.body));
  }, statusDeAuth));

  app.post('/api/auth/login', tratarErros(async (req, res) => {
    iniciarSessao(res, 200, await auth.entrar(req.body));
  }, statusDeAuth));

  app.post('/api/auth/logout', tratarErros(async (req, res) => {
    await auth.sair(tokenDaSessao(req));
    res.clearCookie(COOKIE_SESSAO, opcoesDoCookie());
    res.status(204).end();
  }, statusDeAuth));

  app.get('/api/auth/sessao', tratarErros(async (req, res) => {
    const usuario = await auth.usuarioDaSessao(tokenDaSessao(req));
    if (!usuario) return res.status(401).json({ erro: 'não autenticado' });
    res.json({ usuario });
  }, statusDeAuth));

  app.get('/api/doacoes', tratarErros(async (req, res) => {
    res.json(await doacoes.listarDisponiveis());
  }));

  app.get('/api/doacoes/todas', tratarErros(async (req, res) => {
    res.json(await doacoes.listarTodas());
  }));

  app.get('/api/doacoes/:id', tratarErros(async (req, res) => {
    // Aplica a Regra 1 antes de ler, como as listagens: o status devolvido já sai atualizado.
    await doacoes.expirarVencidas();
    const doacao = await doacoes.buscarPorId(req.params.id);
    if (!doacao) return res.status(404).json({ erro: 'doação não encontrada' });
    res.json(doacao);
  }));

  app.post('/api/doacoes/expirar', tratarErros(async (req, res) => {
    const expiradas = await doacoes.expirarVencidas();
    res.json({ expiradas });
  }));

  app.post('/api/doacoes', tratarErros(async (req, res) => {
    res.status(201).json(await doacoes.criarDoacao(req.body));
  }));

  app.post('/api/doacoes/:id/aceitar', tratarErros(async (req, res) => {
    res.json(await doacoes.aceitar(req.params.id, req.body?.ong));
  }));

  app.post('/api/doacoes/:id/retirar', tratarErros(
    async (req, res) => {
      res.json(await doacoes.confirmarRetirada(req.params.id, req.body?.ong));
    },
    erro => erro.status === 404 ? 404 : 400,
  ));

  return app;
}
