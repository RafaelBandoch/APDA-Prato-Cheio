// Cenários de integração da Unidade 3.
// Cada cenário percorre o sistema pela API, com PostgreSQL real, do jeito que
// doador e ONG usam a aplicação. Os nomes C1, C2, E1 e E2 são citados em
// docs/validacao.md.
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import { criarApp } from '../src/app.js';
import { migrar, limparBanco, encerrar } from '../src/db.js';
import { criarContas } from './apoio/contas.js';

const app = criarApp();

// 12h em São Paulo (UTC-3), no dia da validade usada nos cenários.
const MEIO_DIA_SP = '2026-08-01T15:00:00.000Z';

// Cada ação usa a sessão da conta certa; o nome da ONG vem do cadastro.
const contas = criarContas(app);

async function publicar(dados) {
  return (await contas.doador()).post('/api/doacoes').send(dados);
}

async function aceitar(id, ong) {
  return (await contas.ong(ong)).post(`/api/doacoes/${id}/aceitar`);
}

async function retirar(id, ong) {
  return (await contas.ong(ong)).post(`/api/doacoes/${id}/retirar`);
}

function acompanhar(id) {
  return request(app).get(`/api/doacoes/${id}`);
}

async function idsDisponiveis() {
  const res = await request(app).get('/api/doacoes');
  expect(res.status).toBe(200);
  return res.body.map(d => d.id);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(MEIO_DIA_SP));
  await migrar();
  await limparBanco();
  contas.esquecer();
});
afterEach(() => vi.useRealTimers());
afterAll(async () => { await encerrar(); });

describe('C1: fluxo completo publicar, aceitar, acompanhar e retirar', () => {
  it('C1: a doação passa por disponivel, aceita e retirada com a ONG e o horário registrados', async () => {
    // Doador publica com janela de coleta das 11h às 14h de São Paulo.
    const publicada = await publicar({
      tipo: 'Sopa de legumes',
      quantidade: '10 porções',
      validade: '2026-08-01',
      janela_inicio: '2026-08-01T14:00:00.000Z',
      janela_fim: '2026-08-01T17:00:00.000Z',
    });
    expect(publicada.status).toBe(201);
    expect(publicada.body.status).toBe('disponivel');
    const id = publicada.body.id;

    // ONG vê a doação na listagem.
    expect(await idsDisponiveis()).toEqual([id]);

    // ONG aceita dentro da janela.
    const aceite = await aceitar(id, 'ONG Mesa Solidária');
    expect(aceite.status).toBe(200);
    expect(aceite.body).toMatchObject({ id, status: 'aceita', ong: 'ONG Mesa Solidária' });

    // A doação sai da listagem pública.
    expect(await idsDisponiveis()).toEqual([]);

    // Acompanhamento por ID mostra o aceite.
    const aposAceite = await acompanhar(id);
    expect(aposAceite.status).toBe(200);
    expect(aposAceite.body).toMatchObject({ status: 'aceita', ong: 'ONG Mesa Solidária', retirada_em: null });

    // Meia hora depois, ainda dentro da janela, a ONG confirma a retirada.
    vi.setSystemTime(new Date('2026-08-01T15:30:00.000Z'));
    const retirada = await retirar(id, 'ONG Mesa Solidária');
    expect(retirada.status).toBe(200);
    expect(retirada.body.status).toBe('retirada');

    // Acompanhamento mostra retirada, a ONG e o horário definido pelo servidor.
    const final = await acompanhar(id);
    expect(final.status).toBe(200);
    expect(final.body).toMatchObject({
      status: 'retirada',
      ong: 'ONG Mesa Solidária',
      tipo: 'Sopa de legumes',
      quantidade: '10 porções',
      retirada_em: '2026-08-01T15:30:00.000Z',
    });

    // A doação retirada continua fora da oferta e aparece na visão geral.
    expect(await idsDisponiveis()).toEqual([]);
    const todas = await request(app).get('/api/doacoes/todas');
    expect(todas.body.map(d => [d.id, d.status])).toEqual([[id, 'retirada']]);
  });
});

describe('C2: expiração às 22h de São Paulo e aceite recusado', () => {
  it('C2: depois das 22h do dia da validade a doação aparece como expirada e não pode ser aceita', async () => {
    const publicada = await publicar({ tipo: 'Pão francês', quantidade: '40 unidades', validade: '2026-08-01' });
    expect(publicada.status).toBe(201);
    const id = publicada.body.id;
    expect(await idsDisponiveis()).toEqual([id]);

    // 21h59 em São Paulo: ainda disponível.
    vi.setSystemTime(new Date('2026-08-02T00:59:00.000Z'));
    expect((await acompanhar(id)).body.status).toBe('disponivel');

    // 22h30 em São Paulo. A primeira consulta já é o acompanhamento, sem listagem antes.
    vi.setSystemTime(new Date('2026-08-02T01:30:00.000Z'));
    const acompanhamento = await acompanhar(id);
    expect(acompanhamento.status).toBe(200);
    expect(acompanhamento.body).toMatchObject({ status: 'expirada', ong: null });

    // Não aparece na listagem pública.
    expect(await idsDisponiveis()).toEqual([]);

    // O aceite é recusado e nada muda no banco.
    const aceite = await aceitar(id, 'ONG Mesa Solidária');
    expect(aceite.status).toBe(400);
    expect(aceite.body.erro).toBe('doação expirada');
    expect((await acompanhar(id)).body).toMatchObject({ status: 'expirada', ong: null });
  });
});

describe('E1: segunda ONG tenta aceitar doação já aceita', () => {
  it('E1: responde 400 com mensagem de erro e mantém a ONG original', async () => {
    const { body: { id } } = await publicar({ tipo: 'Arroz', quantidade: '5 kg', validade: '2026-08-03' });

    expect((await aceitar(id, 'ONG Mesa Solidária')).status).toBe(200);

    const segunda = await aceitar(id, 'ONG Bairro Unido');
    expect(segunda.status).toBe(400);
    expect(segunda.body.erro).toBe('doação já foi aceita por outra ONG');

    const acompanhamento = await acompanhar(id);
    expect(acompanhamento.body).toMatchObject({ status: 'aceita', ong: 'ONG Mesa Solidária' });
    expect(await idsDisponiveis()).toEqual([]);

    // A segunda ONG também não consegue registrar a retirada no lugar da primeira.
    const retirada = await retirar(id, 'ONG Bairro Unido');
    expect(retirada.status).toBe(400);
    expect((await acompanhar(id)).body).toMatchObject({ status: 'aceita', ong: 'ONG Mesa Solidária', retirada_em: null });
  });
});

describe('E2: aceite fora da janela de coleta', () => {
  it('E2: recusa o aceite antes do início da janela, mantém a doação na listagem e aceita depois que a janela abre', async () => {
    // Janela das 13h às 15h de São Paulo; o relógio está em 12h.
    const { body: { id } } = await publicar({
      tipo: 'Frutas',
      quantidade: '3 caixas',
      validade: '2026-08-01',
      janela_inicio: '2026-08-01T16:00:00.000Z',
      janela_fim: '2026-08-01T18:00:00.000Z',
    });

    const cedo = await aceitar(id, 'ONG Mesa Solidária');
    expect(cedo.status).toBe(400);
    expect(cedo.body.erro).toBe('aceite fora da janela de coleta definida pelo doador');
    expect((await acompanhar(id)).body).toMatchObject({ status: 'disponivel', ong: null });
    expect(await idsDisponiveis()).toEqual([id]);

    // 13h30 em São Paulo: dentro da janela.
    vi.setSystemTime(new Date('2026-08-01T16:30:00.000Z'));
    const dentro = await aceitar(id, 'ONG Mesa Solidária');
    expect(dentro.status).toBe(200);
    expect(dentro.body.status).toBe('aceita');
  });
});

// Autorização (Integrante 4): doador publica; ONG aceita e confirma a retirada.
// A identidade vem do cookie de sessão, nunca de um nome enviado no corpo.
describe('A1: acesso anônimo às ações que alteram doações', () => {
  it('A1: sem sessão, publicar, aceitar e retirar respondem 401 e nada muda', async () => {
    const anonimo = request(app);
    const semLogin = await anonimo.post('/api/doacoes')
      .send({ tipo: 'Sopa', quantidade: '5L', validade: '2026-08-01' });
    expect(semLogin.status).toBe(401);
    expect(semLogin.body.erro).toMatch(/Entre na sua conta/);
    expect((await request(app).get('/api/doacoes/todas')).body).toEqual([]);

    const { body: { id } } = await publicar({ tipo: 'Sopa', quantidade: '5L', validade: '2026-08-01' });
    expect((await anonimo.post(`/api/doacoes/${id}/aceitar`).send({ ong: 'ONG Mesa Solidária' })).status).toBe(401);
    expect((await acompanhar(id)).body).toMatchObject({ status: 'disponivel', ong: null, ong_id: null });

    await aceitar(id, 'ONG Mesa Solidária');
    expect((await anonimo.post(`/api/doacoes/${id}/retirar`).send({ ong: 'ONG Mesa Solidária' })).status).toBe(401);
    expect((await acompanhar(id)).body).toMatchObject({ status: 'aceita', retirada_em: null });
  });

  it('A1: cookie de sessão inventado ou encerrado por logout também responde 401', async () => {
    const forjado = await request(app).post('/api/doacoes')
      .set('Cookie', 'sessao=token-inventado')
      .send({ tipo: 'Sopa', quantidade: '5L', validade: '2026-08-01' });
    expect(forjado.status).toBe(401);

    const doador = await contas.doador();
    expect((await doador.post('/api/auth/logout')).status).toBe(204);
    const aposSair = await doador.post('/api/doacoes')
      .send({ tipo: 'Sopa', quantidade: '5L', validade: '2026-08-01' });
    expect(aposSair.status).toBe(401);
    expect((await request(app).get('/api/doacoes/todas')).body).toEqual([]);
  });
});

describe('A2: conta de tipo sem permissão', () => {
  it('A2: ONG não publica e doador não aceita nem retira; respondem 403 sem alterar dados', async () => {
    const ong = await contas.ong('ONG Mesa Solidária');
    const doador = await contas.doador();

    const ongPublica = await ong.post('/api/doacoes')
      .send({ tipo: 'Sopa', quantidade: '5L', validade: '2026-08-01' });
    expect(ongPublica.status).toBe(403);
    expect(ongPublica.body.erro).toBe('Ação permitida somente para doadores');
    expect((await request(app).get('/api/doacoes/todas')).body).toEqual([]);

    const { body: { id } } = await publicar({ tipo: 'Sopa', quantidade: '5L', validade: '2026-08-01' });
    const doadorAceita = await doador.post(`/api/doacoes/${id}/aceitar`).send({ ong: 'ONG Mesa Solidária' });
    expect(doadorAceita.status).toBe(403);
    expect(doadorAceita.body.erro).toBe('Ação permitida somente para ONGs');
    expect((await acompanhar(id)).body).toMatchObject({ status: 'disponivel', ong: null });

    expect((await aceitar(id, 'ONG Mesa Solidária')).status).toBe(200);
    const doadorRetira = await doador.post(`/api/doacoes/${id}/retirar`);
    expect(doadorRetira.status).toBe(403);
    expect((await acompanhar(id)).body).toMatchObject({ status: 'aceita', retirada_em: null });
  });
});

describe('A3: operações autorizadas usam a identidade da sessão', () => {
  it('A3: registra o doador e a ONG pelas contas e ignora o nome enviado no corpo', async () => {
    const doador = await contas.doador('Padaria Pão Quente');
    const ong = await contas.ong('ONG Mesa Solidária');

    const publicada = await doador.post('/api/doacoes')
      .send({ tipo: 'Pão', quantidade: '30 unidades', validade: '2026-08-01', doador_id: 999 });
    expect(publicada.status).toBe(201);
    expect(publicada.body.doador_id).toBe(doador.usuario.id);
    const { id } = publicada.body;

    const aceite = await ong.post(`/api/doacoes/${id}/aceitar`).send({ ong: 'Outro Nome' });
    expect(aceite.status).toBe(200);
    expect(aceite.body).toMatchObject({ status: 'aceita', ong: 'ONG Mesa Solidária', ong_id: ong.usuario.id });

    // Outra conta de ONG, mesmo com o nome da primeira, não confirma a retirada.
    const outra = await contas.ong('ONG Bairro Unido');
    const indevida = await outra.post(`/api/doacoes/${id}/retirar`).send({ ong: 'ONG Mesa Solidária' });
    expect(indevida.status).toBe(400);

    const retirada = await ong.post(`/api/doacoes/${id}/retirar`);
    expect(retirada.status).toBe(200);
    expect(retirada.body).toMatchObject({ status: 'retirada', ong_id: ong.usuario.id });
  });
});

describe('A4: rotas públicas continuam sem login', () => {
  it('A4: saúde, listagens e acompanhamento por ID respondem sem sessão', async () => {
    const { body: { id } } = await publicar({ tipo: 'Leite', quantidade: '3L', validade: '2026-08-02' });
    const anonimo = request(app);

    expect((await anonimo.get('/api/saude')).body).toEqual({ ok: true });
    expect((await anonimo.get('/api/doacoes')).body.map(d => d.id)).toEqual([id]);
    expect((await anonimo.get('/api/doacoes/todas')).status).toBe(200);
    expect((await anonimo.get(`/api/doacoes/${id}`)).body.status).toBe('disponivel');
    // Aplicar a Regra 1 só expira o que já venceu; as consultas acima já fazem isso.
    expect((await anonimo.post('/api/doacoes/expirar')).status).toBe(200);
  });
});
