// Testes de API de cadastro, login, logout e sessão (PostgreSQL real).
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { criarApp } from '../src/app.js';
import { encerrar, limparBanco, migrar, query } from '../src/db.js';
import { buscarUsuarioPorEmail } from '../src/repositorio.js';

const app = criarApp();

const ONG = {
  nome: 'ONG Esperança',
  email: 'contato@exemplo.org',
  senha: 'senha-bem-segura',
  tipo: 'ong',
};

function cadastrar(dados = ONG) {
  return request(app).post('/api/auth/cadastro').send(dados);
}

function entrar(email = ONG.email, senha = ONG.senha) {
  return request(app).post('/api/auth/login').send({ email, senha });
}

function cookieDe(resposta) {
  return resposta.headers['set-cookie'][0].split(';')[0];
}

beforeEach(async () => {
  await migrar();
  await limparBanco();
});

afterAll(async () => {
  await encerrar();
});

describe('POST /api/auth/cadastro', () => {
  it('cadastra, devolve o usuário sem senha e abre a sessão', async () => {
    const res = await cadastrar();

    expect(res.status).toBe(201);
    expect(res.body.usuario).toMatchObject({
      nome: 'ONG Esperança', email: 'contato@exemplo.org', tipo: 'ong',
    });
    expect(res.body.usuario.id).toBeDefined();
    expect(JSON.stringify(res.body)).not.toMatch(/senha/i);
    expect(res.headers['set-cookie'][0]).toMatch(/^sessao=.+; .*HttpOnly/);

    const sessao = await request(app).get('/api/auth/sessao').set('Cookie', cookieDe(res));
    expect(sessao.status).toBe(200);
    expect(sessao.body.usuario.email).toBe('contato@exemplo.org');
  });

  it('guarda a senha somente como hash', async () => {
    await cadastrar();

    const usuario = await buscarUsuarioPorEmail(ONG.email);
    expect(usuario.senha_hash).toMatch(/^scrypt\$/);
    expect(usuario.senha_hash).not.toContain(ONG.senha);
  });

  it('guarda somente o hash do token de sessão', async () => {
    const res = await cadastrar();
    const token = cookieDe(res).split('=')[1];

    const { rows } = await query('SELECT token_hash FROM sessoes');
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).not.toBe(token);
  });

  it.each([
    ['nome vazio', { nome: '   ' }, /nome/],
    ['e-mail inválido', { email: 'sem-arroba' }, /e-mail/],
    ['senha curta', { senha: '1234567' }, /senha/],
    ['senha que não é texto', { senha: 12345678 }, /senha/],
    ['tipo desconhecido', { tipo: 'administrador' }, /tipo/],
  ])('recusa %s com 400', async (_caso, alteracao, mensagem) => {
    const res = await cadastrar({ ...ONG, ...alteracao });

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(mensagem);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('recusa corpo vazio com 400', async () => {
    const res = await request(app).post('/api/auth/cadastro');
    expect(res.status).toBe(400);
  });

  it('recusa e-mail já cadastrado com 409, mesmo com outra caixa', async () => {
    await cadastrar();

    const res = await cadastrar({ ...ONG, email: 'CONTATO@EXEMPLO.ORG' });

    expect(res.status).toBe(409);
    expect(res.body.erro).toMatch(/já está cadastrado/);
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => { await cadastrar(); });

  it('autentica com e-mail e senha corretos e abre a sessão', async () => {
    const res = await entrar('  Contato@Exemplo.org ');

    expect(res.status).toBe(200);
    expect(res.body.usuario).toMatchObject({ email: 'contato@exemplo.org', tipo: 'ong' });
    expect(JSON.stringify(res.body)).not.toMatch(/senha/i);

    const sessao = await request(app).get('/api/auth/sessao').set('Cookie', cookieDe(res));
    expect(sessao.status).toBe(200);
  });

  it('responde 401 com a mesma mensagem para senha errada e e-mail inexistente', async () => {
    const senhaErrada = await entrar(ONG.email, 'senha-incorreta');
    const emailInexistente = await entrar('ninguem@exemplo.org', ONG.senha);

    expect(senhaErrada.status).toBe(401);
    expect(emailInexistente.status).toBe(401);
    expect(senhaErrada.body).toEqual(emailInexistente.body);
    expect(senhaErrada.headers['set-cookie']).toBeUndefined();
  });

  it('recusa dados ausentes com 400', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: ONG.email });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/auth/sessao', () => {
  it('responde 401 sem cookie', async () => {
    const res = await request(app).get('/api/auth/sessao');
    expect(res.status).toBe(401);
  });

  it('responde 401 para token desconhecido', async () => {
    const res = await request(app).get('/api/auth/sessao').set('Cookie', 'sessao=inventado');
    expect(res.status).toBe(401);
  });

  it('responde 401 para sessão expirada', async () => {
    const cookie = cookieDe(await cadastrar());
    await query("UPDATE sessoes SET expira_em = now() - interval '1 second'");

    const res = await request(app).get('/api/auth/sessao').set('Cookie', cookie);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/logout', () => {
  it('encerra a sessão: o mesmo cookie deixa de valer', async () => {
    const cookie = cookieDe(await cadastrar());

    const saida = await request(app).post('/api/auth/logout').set('Cookie', cookie);
    expect(saida.status).toBe(204);
    expect(saida.headers['set-cookie'][0]).toMatch(/^sessao=;/);

    const sessao = await request(app).get('/api/auth/sessao').set('Cookie', cookie);
    expect(sessao.status).toBe(401);
  });

  it('responde 204 mesmo sem sessão', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(204);
  });

  it('não encerra as outras sessões do mesmo usuário', async () => {
    const primeira = cookieDe(await cadastrar());
    const segunda = cookieDe(await entrar());

    await request(app).post('/api/auth/logout').set('Cookie', primeira);

    const sessao = await request(app).get('/api/auth/sessao').set('Cookie', segunda);
    expect(sessao.status).toBe(200);
  });
});

// A validade da sessão usa um único relógio (o da aplicação), o mesmo que
// calculou expira_em. Antes, a comparação usava o now() do banco e uma sessão
// criada com o relógio da aplicação adiantado/atrasado já nascia vencida.
describe('expiração da sessão', () => {
  afterEach(() => vi.useRealTimers());

  it('vale durante 7 dias pelo relógio da aplicação e expira depois', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-01T15:00:00.000Z'));
    const cookie = cookieDe(await cadastrar());

    const dentro = await request(app).get('/api/auth/sessao').set('Cookie', cookie);
    expect(dentro.status).toBe(200);

    vi.setSystemTime(new Date('2026-08-08T14:59:59.000Z'));
    expect((await request(app).get('/api/auth/sessao').set('Cookie', cookie)).status).toBe(200);

    vi.setSystemTime(new Date('2026-08-08T15:00:00.001Z'));
    expect((await request(app).get('/api/auth/sessao').set('Cookie', cookie)).status).toBe(401);
  });
});
