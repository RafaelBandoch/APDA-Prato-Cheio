import { describe, it, expect, beforeEach, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { criarApp } from '../src/app.js';
import { migrar, limparBanco, encerrar } from '../src/db.js';
import * as repositorio from '../src/repositorio.js';
import { buscarPorId, expirarVencidas } from '../src/doacoes.js';
import { cadastrarConta, criarContas } from './apoio/contas.js';

const app = criarApp();
// Publicar exige conta de doador; aceitar e retirar exigem conta de ONG.
const contas = criarContas(app);

beforeEach(() => {
  // Cada teste limpa o banco (e as contas), então começa sem contas em cache.
  contas.esquecer();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-08-01T15:00:00Z'));
});
afterEach(() => vi.useRealTimers());

// Este teste já passa e não depende do banco:
// prova que a aplicação sobe e que o CI está funcionando.
describe('a aplicação sobe', () => {
  it('responde na verificação de saúde', async () => {
    const res = await request(app).get('/api/saude');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('serve a página inicial', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/);
  });
});

describe('publicar e listar doações', () => {
  beforeEach(async () => {
    await migrar();
    await limparBanco();
  });

  afterAll(async () => {
    await encerrar();
  });

  it('mostra a doação publicada na lista de disponíveis', async () => {
    await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Sopa', quantidade: '10 porções', validade: '2026-08-01' });

    const res = await request(app).get('/api/doacoes');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].tipo).toBe('Sopa');
  });

  it('recusa data passada sem gravar no banco', async () => {
    const res = await (await contas.doador()).post('/api/doacoes')
      .send({ tipo: 'Sopa', quantidade: '2 porções', validade: '2026-07-31' });
    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/hoje ou uma data futura/);
    expect((await request(app).get('/api/doacoes/todas')).body).toEqual([]);
  });

  it.each(['2026-02-30', '2026-13-01', '01/08/2026', 'inválida', 123, {}])('recusa validade inválida: %j', async validade => {
    const res = await (await contas.doador()).post('/api/doacoes')
      .send({ tipo: 'Sopa', quantidade: '2 porções', validade });
    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/data de validade válida/);
  });

  it('aceita hoje no fuso de São Paulo mesmo quando UTC já mudou de dia', async () => {
    vi.setSystemTime(new Date('2026-08-02T01:00:00Z'));
    const res = await (await contas.doador()).post('/api/doacoes')
      .send({ tipo: 'Sopa', quantidade: '2 porções', validade: '2026-08-01' });
    expect(res.status).toBe(201);
  });

  it('recusa ontem após a meia-noite de São Paulo', async () => {
    vi.setSystemTime(new Date('2026-08-02T03:00:00Z'));
    const res = await (await contas.doador()).post('/api/doacoes')
      .send({ tipo: 'Sopa', quantidade: '2 porções', validade: '2026-08-01' });
    expect(res.status).toBe(400);
  });

  it('recusa doação sem os campos obrigatórios', async () => {
    const res = await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Sopa' });

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/obrigat/i);
  });

  it('devolve a doação criada com status disponível', async () => {
    const res = await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Arroz', quantidade: '5 kg', validade: '2026-09-10' });

    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.tipo).toBe('Arroz');
    expect(res.body.quantidade).toBe('5 kg');
    expect(res.body.validade).toBe('2026-09-10');
    expect(res.body.status).toBe('disponivel');
    expect(res.body.ong).toBeNull();
  });

  it('persiste a janela de coleta informada pelo doador', async () => {
    const res = await (await contas.doador())
      .post('/api/doacoes')
      .send({
        tipo: 'Arroz',
        quantidade: '5 kg',
        validade: '2026-09-10',
        janela_inicio: '2026-08-01T14:00:00.000Z',
        janela_fim: '2026-08-01T16:00:00.000Z',
      });

    expect(res.status).toBe(201);
    expect(res.body.janela_inicio).toBe('2026-08-01T14:00:00.000Z');
    expect(res.body.janela_fim).toBe('2026-08-01T16:00:00.000Z');
  });

  it('recusa doação sem o tipo', async () => {
    const res = await (await contas.doador())
      .post('/api/doacoes')
      .send({ quantidade: '10 porções', validade: '2026-08-01' });

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/obrigat/i);
  });

  it('recusa doação sem a validade', async () => {
    const res = await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Sopa', quantidade: '10 porções' });

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/obrigat/i);
  });

  it('recusa doação sem a quantidade', async () => {
    const res = await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Sopa', validade: '2026-08-01' });

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/obrigat/i);
  });

  it('recusa doação com campos em branco', async () => {
    const res = await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: '', quantidade: '', validade: '' });

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/obrigat/i);
  });

  it('publica sempre como disponível, mesmo se enviar status e ONG', async () => {
    const res = await (await contas.doador())
      .post('/api/doacoes')
      .send({
        tipo: 'Sopa',
        quantidade: '10 porções',
        validade: '2026-08-01',
        status: 'aceita',
        ong: 'ONG A',
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('disponivel');
    expect(res.body.ong).toBeNull();
  });

  it('não grava a doação recusada', async () => {
    await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Sopa' });

    const res = await request(app).get('/api/doacoes/todas');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0);
  });

  it('devolve lista vazia quando não há doações', async () => {
    const res = await request(app).get('/api/doacoes');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('lista as doações na ordem em que foram publicadas', async () => {
    await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Sopa', quantidade: '10 porções', validade: '2026-08-01' });
    await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Feijão', quantidade: '3 kg', validade: '2026-10-15' });

    const res = await request(app).get('/api/doacoes');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].tipo).toBe('Sopa');
    expect(res.body[1].tipo).toBe('Feijão');
  });

  it('expira disponíveis às 22h de São Paulo e preserva aceitas e futuras', async () => {
    vi.setSystemTime(new Date('2026-07-31T15:00:00Z'));
    const publicar = async validade => {
      const res = await (await contas.doador())
        .post('/api/doacoes')
        .send({ tipo: 'Sopa', quantidade: '2 porções', validade });
      return res.body;
    };

    const vencida = await publicar('2026-08-01');
    const futura = await publicar('2026-08-02');
    const aceita = await publicar('2026-08-01');
    await (await contas.ong('ONG Esperança'))
      .post(`/api/doacoes/${aceita.id}/aceitar`);

    vi.setSystemTime(new Date('2026-08-02T00:59:59Z'));
    expect(await expirarVencidas()).toEqual([]);

    vi.setSystemTime(new Date('2026-08-02T01:00:00Z'));
    const expiradas = await expirarVencidas();

    expect(expiradas.map(doacao => doacao.id)).toEqual([vencida.id]);
    expect((await buscarPorId(vencida.id)).status).toBe('expirada');
    expect((await buscarPorId(futura.id)).status).toBe('disponivel');
    expect((await buscarPorId(aceita.id)).status).toBe('aceita');
  });
});

describe('aceitar uma doação', () => {
  beforeEach(async () => {
    await migrar();
    await limparBanco();
  });

  afterAll(async () => {
    await encerrar();
  });

  async function publicar() {
    const res = await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Pão', quantidade: '20 unidades', validade: '2026-08-02' });
    return res.body;
  }

  it('marca a doação como aceita pela ONG', async () => {
    const doacao = await publicar();

    const res = await (await contas.ong('ONG Esperança'))
      .post(`/api/doacoes/${doacao.id}/aceitar`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('aceita');
    expect(res.body.ong).toBe('ONG Esperança');
  });

  it('recusa aceitar antes do início da janela de coleta', async () => {
    const resCriacao = await (await contas.doador())
      .post('/api/doacoes')
      .send({
        tipo: 'Pão',
        quantidade: '20 unidades',
        validade: '2026-08-02',
        janela_inicio: '2026-08-01T16:00:00.000Z',
        janela_fim: '2026-08-01T17:00:00.000Z',
      });

    const resAceite = await (await contas.ong('ONG Esperança'))
      .post(`/api/doacoes/${resCriacao.body.id}/aceitar`);

    expect(resAceite.status).toBe(400);
    expect(resAceite.body.erro).toMatch(/fora da janela de coleta/);
  });

  it('aceita dentro da janela de coleta', async () => {
    const resCriacao = await (await contas.doador())
      .post('/api/doacoes')
      .send({
        tipo: 'Pão',
        quantidade: '20 unidades',
        validade: '2026-08-02',
        janela_inicio: '2026-08-01T14:00:00.000Z',
        janela_fim: '2026-08-01T16:00:00.000Z',
      });

    const resAceite = await (await contas.ong('ONG Esperança'))
      .post(`/api/doacoes/${resCriacao.body.id}/aceitar`);

    expect(resAceite.status).toBe(200);
    expect(resAceite.body.status).toBe('aceita');
  });

  it('remove a doação da lista de disponíveis depois de aceita', async () => {
    const doacao = await publicar();

    await (await contas.ong('ONG Esperança'))
      .post(`/api/doacoes/${doacao.id}/aceitar`);

    const res = await request(app).get('/api/doacoes');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0);
  });

  it('recusa aceitar uma doação que já foi aceita por outra ONG', async () => {
    const doacao = await publicar();

    await (await contas.ong('ONG A'))
      .post(`/api/doacoes/${doacao.id}/aceitar`);

    const res = await (await contas.ong('ONG B'))
      .post(`/api/doacoes/${doacao.id}/aceitar`);

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/já foi aceita/i);
  });

  it('mostra a doação aceita no acompanhamento com status aceita', async () => {
    const doacao = await publicar();

    await (await contas.ong('ONG Esperança'))
      .post(`/api/doacoes/${doacao.id}/aceitar`);

    const res = await request(app).get('/api/doacoes/todas');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].id).toBe(doacao.id);
    expect(res.body[0].status).toBe('aceita');
  });

  it('mantém tipo, quantidade e validade depois de aceita', async () => {
    const doacao = await publicar();

    const res = await (await contas.ong('ONG Esperança'))
      .post(`/api/doacoes/${doacao.id}/aceitar`);

    expect(res.status).toBe(200);
    expect(res.body.tipo).toBe('Pão');
    expect(res.body.quantidade).toBe('20 unidades');
    expect(res.body.validade).toBe('2026-08-02');
  });

  it('mostra disponíveis e aceitas juntas no acompanhamento', async () => {
    const aceita = await publicar();
    const disponivel = await publicar();

    await (await contas.ong('ONG Esperança'))
      .post(`/api/doacoes/${aceita.id}/aceitar`);

    const res = await request(app).get('/api/doacoes/todas');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].id).toBe(aceita.id);
    expect(res.body[0].status).toBe('aceita');
    expect(res.body[1].id).toBe(disponivel.id);
    expect(res.body[1].status).toBe('disponivel');
  });

  it('recusa aceitar uma doação que não existe', async () => {
    const res = await (await contas.ong('ONG Esperança'))
      .post('/api/doacoes/9999/aceitar');

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/não encontrada/i);
  });

  it('recusa aceitar com um id que não é número', async () => {
    const res = await (await contas.ong('ONG Esperança'))
      .post('/api/doacoes/abc/aceitar');

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/não encontrada/i);
  });

  it('recusa aceitar sem sessão, mesmo informando o nome da ONG', async () => {
    const doacao = await publicar();

    const res = await request(app)
      .post(`/api/doacoes/${doacao.id}/aceitar`)
      .send({ ong: 'ONG Esperança' });

    expect(res.status).toBe(401);

    const acompanhamento = await request(app).get(`/api/doacoes/${doacao.id}`);
    expect(acompanhamento.body.status).toBe('disponivel');
    expect(acompanhamento.body.ong).toBeNull();
  });

  it('grava o nome da conta da sessão e ignora o nome enviado no corpo', async () => {
    const doacao = await publicar();
    const ong = await contas.ong('ONG Esperança');

    const res = await ong
      .post(`/api/doacoes/${doacao.id}/aceitar`)
      .send({ ong: 'ONG Impostora' });

    expect(res.status).toBe(200);
    expect(res.body.ong).toBe('ONG Esperança');
    expect(res.body.ong_id).toBe(ong.usuario.id);
  });

  it('aceita no dia da validade antes das 22h de São Paulo', async () => {
    const criada = await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Pão', quantidade: '20 unidades', validade: '2026-08-01' });
    expect(criada.status).toBe(201);

    vi.setSystemTime(new Date('2026-08-02T00:59:59Z'));
    const antes = await (await contas.ong('ONG Esperança'))
      .post(`/api/doacoes/${criada.body.id}/aceitar`);
    expect(antes.status).toBe(200);
    expect(antes.body.status).toBe('aceita');
  });

  it('recusa aceitar depois das 22h de São Paulo sem consulta prévia', async () => {
    const criada = await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Pão', quantidade: '20 unidades', validade: '2026-08-01' });
    expect(criada.status).toBe(201);

    vi.setSystemTime(new Date('2026-08-02T01:00:00Z'));
    const res = await (await contas.ong('ONG Esperança'))
      .post(`/api/doacoes/${criada.body.id}/aceitar`);

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/expirada/i);
    const gravada = await repositorio.buscarPorId(criada.body.id);
    expect(gravada.status).toBe('expirada');
    expect(gravada.ong).toBeNull();
  });

  it('mantém as outras doações disponíveis depois de aceitar uma', async () => {
    const primeira = await publicar();
    const segunda = await publicar();

    await (await contas.ong('ONG Esperança'))
      .post(`/api/doacoes/${primeira.id}/aceitar`);

    const res = await request(app).get('/api/doacoes');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].id).toBe(segunda.id);
    expect(res.body[0].status).toBe('disponivel');
  });
});

describe('expirar doações vencidas', () => {
  beforeEach(async () => {
    await migrar();
    await limparBanco();
  });

  afterAll(async () => {
    await encerrar();
  });

  it('marca como expirada uma doação disponível com validade passada', async () => {
    const doacao = await repositorio.inserir({
      tipo: 'Arroz',
      quantidade: '5kg',
      validade: '2020-01-01',
    });

    const expiradas = await repositorio.expirarVencidas();
    const atualizada = await repositorio.buscarPorId(doacao.id);

    expect(expiradas).toHaveLength(1);
    expect(expiradas[0].id).toBe(doacao.id);
    expect(atualizada.status).toBe('expirada');
  });

  it('expira ao atualizar as listas a partir das 22h de São Paulo', async () => {
    const criada = await (await contas.doador()).post('/api/doacoes')
      .send({ tipo: 'Sopa', quantidade: '5L', validade: '2026-08-01' });
    expect(criada.status).toBe(201);

    vi.setSystemTime(new Date('2026-08-02T00:59:59Z'));
    const antes = await request(app).get('/api/doacoes');
    expect(antes.status).toBe(200);
    expect(antes.body.map(doacao => doacao.id)).toContain(criada.body.id);

    vi.setSystemTime(new Date('2026-08-02T01:00:00Z'));
    const acompanhamento = await request(app).get('/api/doacoes/todas');
    expect(acompanhamento.status).toBe(200);
    expect(acompanhamento.body.find(doacao => doacao.id === criada.body.id).status).toBe('expirada');
    const disponiveis = await request(app).get('/api/doacoes');
    expect(disponiveis.status).toBe(200);
    expect(disponiveis.body).toHaveLength(0);
  });

  it('a lista de disponíveis expira vencidas e preserva aceitas e futuras', async () => {
    const publicar = async validade => {
      const res = await (await contas.doador()).post('/api/doacoes')
        .send({ tipo: 'Sopa', quantidade: '5L', validade });
      expect(res.status).toBe(201);
      return res.body;
    };
    const vencida = await publicar('2026-08-01');
    const futura = await publicar('2026-08-02');
    const aceita = await publicar('2026-08-01');
    const aceite = await (await contas.ong('ONG A')).post(`/api/doacoes/${aceita.id}/aceitar`);
    expect(aceite.status).toBe(200);

    vi.setSystemTime(new Date('2026-08-02T01:00:00Z'));
    const lista = await request(app).get('/api/doacoes');
    expect(lista.status).toBe(200);
    expect(lista.body.map(doacao => doacao.id)).toEqual([futura.id]);
    expect((await repositorio.buscarPorId(vencida.id)).status).toBe('expirada');
    expect((await repositorio.buscarPorId(aceita.id)).status).toBe('aceita');
    expect(await repositorio.expirarVencidas()).toEqual([]);
  });
});

describe('acompanhar doação por id', () => {
  beforeEach(async () => {
    await migrar();
    await limparBanco();
  });

  afterAll(async () => {
    await encerrar();
  });

  async function publicar(validade = '2026-08-02') {
    const res = await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Leite', quantidade: '3L', validade });
    expect(res.status).toBe(201);
    return res.body;
  }

  it('devolve a doação pelo id', async () => {
    const doacao = await publicar();

    const res = await request(app).get(`/api/doacoes/${doacao.id}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(doacao.id);
    expect(res.body.tipo).toBe('Leite');
    expect(res.body.status).toBe('disponivel');
  });

  it('mostra o status aceita depois do aceite', async () => {
    const doacao = await publicar();
    await (await contas.ong('ONG Esperança'))
      .post(`/api/doacoes/${doacao.id}/aceitar`);

    const res = await request(app).get(`/api/doacoes/${doacao.id}`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('aceita');
    expect(res.body.ong).toBe('ONG Esperança');
  });

  it('mostra o status expirada a partir das 22h de São Paulo sem passar pela listagem', async () => {
    const doacao = await publicar('2026-08-01');

    vi.setSystemTime(new Date('2026-08-02T00:59:59Z'));
    expect((await request(app).get(`/api/doacoes/${doacao.id}`)).body.status).toBe('disponivel');

    vi.setSystemTime(new Date('2026-08-02T01:00:00Z'));
    const res = await request(app).get(`/api/doacoes/${doacao.id}`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('expirada');
  });

  it.each(['99999', 'abc', '2147483648', '99999999999999999999'])(
    'responde 404 para o id %s',
    async id => {
      const res = await request(app).get(`/api/doacoes/${id}`);
      expect(res.status).toBe(404);
      expect(res.body.erro).toMatch(/não encontrada/);
    },
  );

  it('mantém /api/doacoes/todas como listagem', async () => {
    const doacao = await publicar();

    const res = await request(app).get('/api/doacoes/todas');
    expect(res.status).toBe(200);
    expect(res.body.map(d => d.id)).toEqual([doacao.id]);
  });
});

describe('expirar doações pela rota', () => {
  beforeEach(async () => {
    await migrar();
    await limparBanco();
  });

  afterAll(async () => {
    await encerrar();
  });

  it('devolve a lista das expiradas e uma lista vazia na segunda chamada', async () => {
    const vencida = await (await contas.doador()).post('/api/doacoes')
      .send({ tipo: 'Pão', quantidade: '10', validade: '2026-08-01' });
    const futura = await (await contas.doador()).post('/api/doacoes')
      .send({ tipo: 'Pão', quantidade: '10', validade: '2026-08-02' });

    vi.setSystemTime(new Date('2026-08-02T01:00:00Z'));
    const res = await request(app).post('/api/doacoes/expirar');
    expect(res.status).toBe(200);
    expect(res.body.expiradas.map(d => d.id)).toEqual([vencida.body.id]);
    expect(res.body.expiradas[0].status).toBe('expirada');

    const segunda = await request(app).post('/api/doacoes/expirar');
    expect(segunda.status).toBe(200);
    expect(segunda.body.expiradas).toEqual([]);

    expect((await request(app).get(`/api/doacoes/${futura.body.id}`)).body.status).toBe('disponivel');
  });

  it('devolve lista vazia quando não há nada vencido', async () => {
    const res = await request(app).post('/api/doacoes/expirar');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ expiradas: [] });
  });
});

describe('expirar doações vencidas', () => {
  beforeEach(async () => { await migrar(); await limparBanco(); });
  afterAll(async () => { await encerrar(); });

  it('doação com validade passada não aparece na lista de disponíveis', async () => {
    // Publica com validade passada (direto no repositório: a rota recusa validade passada)
    await repositorio.inserir({ tipo: 'Arroz', quantidade: '5kg', validade: '2020-01-01' });

    // Expira
    await request(app).post('/api/doacoes/expirar');

    const res = await request(app).get('/api/doacoes');
    expect(res.body).toHaveLength(0);
  });

  it('POST /api/doacoes/expirar retorna quantas foram expiradas', async () => {
    await repositorio.inserir({ tipo: 'Pão', quantidade: '10', validade: '2020-01-01' });

    const res = await request(app).post('/api/doacoes/expirar');
    expect(res.status).toBe(200);
    expect(res.body.expiradas.length).toBeGreaterThan(0);
  });
});

describe('janela de coleta', () => {
  beforeEach(async () => { await migrar(); await limparBanco(); });
  afterAll(async () => { await encerrar(); });

  it('aceite fora da janela de coleta retorna 400', async () => {
    const res1 = await (await contas.doador()).post('/api/doacoes').send({
      tipo: 'Sopa', quantidade: '5L', validade: '2030-01-01',
      janela_inicio: '2020-01-01T00:00:00Z',
      janela_fim:    '2020-01-01T01:00:00Z', // janela já passou
    });
    const res2 = await (await contas.ong('ONG X'))
      .post(`/api/doacoes/${res1.body.id}/aceitar`);

    expect(res2.status).toBe(400);
    expect(res2.body.erro).toMatch(/janela/i);
  });

  it('aceite antes do início da janela retorna 400 mesmo sem fim definido', async () => {
    const res1 = await (await contas.doador()).post('/api/doacoes').send({
      tipo: 'Sopa', quantidade: '5L', validade: '2030-01-01',
      janela_inicio: '2030-01-01T00:00:00Z', // janela ainda não começou
    });
    const res2 = await (await contas.ong('ONG X'))
      .post(`/api/doacoes/${res1.body.id}/aceitar`);

    expect(res2.status).toBe(400);
    expect(res2.body.erro).toMatch(/janela/i);
  });

  it('recusa publicar com o fim da janela antes do início', async () => {
    const res = await (await contas.doador()).post('/api/doacoes').send({
      tipo: 'Sopa', quantidade: '5L', validade: '2030-01-01',
      janela_inicio: '2030-01-01T02:00:00Z',
      janela_fim:    '2030-01-01T01:00:00Z',
    });

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/depois do início/i);
    expect((await request(app).get('/api/doacoes/todas')).body).toHaveLength(0);
  });

  it('recusa publicar com data inválida na janela', async () => {
    const res = await (await contas.doador()).post('/api/doacoes').send({
      tipo: 'Sopa', quantidade: '5L', validade: '2030-01-01',
      janela_fim: 'amanhã',
    });

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/janela/i);
  });

  it('aceite sem janela definida funciona normalmente', async () => {
    const res1 = await (await contas.doador()).post('/api/doacoes')
      .send({ tipo: 'Fruta', quantidade: '2kg', validade: '2030-01-01' });
    const res2 = await (await contas.ong('ONG Y'))
      .post(`/api/doacoes/${res1.body.id}/aceitar`);

    expect(res2.status).toBe(200);
    expect(res2.body.status).toBe('aceita');
  });
});

describe('acompanhar doação por ID', () => {
  beforeEach(async () => { await migrar(); await limparBanco(); });
  afterAll(async () => { await encerrar(); });

  it('GET /api/doacoes/:id retorna os dados da doação', async () => {
    const criada = await (await contas.doador()).post('/api/doacoes')
      .send({ tipo: 'Leite', quantidade: '3L', validade: '2030-01-01' });

    const res = await request(app).get(`/api/doacoes/${criada.body.id}`);
    expect(res.status).toBe(200);
    expect(res.body.tipo).toBe('Leite');
  });

  it('GET /api/doacoes/:id retorna 404 para ID inexistente', async () => {
    const res = await request(app).get('/api/doacoes/99999');
    expect(res.status).toBe(404);
    expect(res.body.erro).toMatch(/não encontrada/i);
  });
});

describe('HU04.4 — confirmar retirada', () => {
  beforeEach(async () => { await migrar(); await limparBanco(); });
  afterAll(async () => { await encerrar(); });

  const criarAceita = async (campos = {}) => {
    const criada = await (await contas.doador()).post('/api/doacoes').send({
      tipo: 'Sopa', quantidade: '10 porções', validade: '2026-08-01', ...campos,
    });
    expect(criada.status).toBe(201);
    const aceita = await (await contas.ong('ONG X')).post(`/api/doacoes/${criada.body.id}/aceitar`);
    expect(aceita.status).toBe(200);
    return aceita.body;
  };

  it('registra retirada com horário do servidor, preserva o aceite e persiste após reconectar', async () => {
    const aceita = await criarAceita();
    const res = await (await contas.ong('ONG X')).post(`/api/doacoes/${aceita.id}/retirar`)
      .send({ retirada_em: '2000-01-01T00:00:00Z' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'retirada', ong: 'ONG X', retirada_em: '2026-08-01T15:00:00.000Z' });
    await encerrar();
    const consulta = await request(criarApp()).get(`/api/doacoes/${aceita.id}`);
    expect(consulta.body).toEqual(res.body);
    expect((await request(app).get('/api/doacoes/todas')).body).toContainEqual(res.body);
    expect((await request(app).get('/api/doacoes')).body).toEqual([]);
    expect((await (await contas.ong('ONG Y')).post(`/api/doacoes/${aceita.id}/aceitar`)).status).toBe(400);
    expect((await request(app).get(`/api/doacoes/${aceita.id}`)).body).toEqual(res.body);
  });

  it('recusa a retirada por outra conta de ONG, mesmo enviando o nome da que aceitou', async () => {
    const aceita = await criarAceita();
    const res = await (await contas.ong('ONG Y')).post(`/api/doacoes/${aceita.id}/retirar`)
      .send({ ong: 'ONG X' });
    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/mesma registrada no aceite/);
    expect((await request(app).get(`/api/doacoes/${aceita.id}`)).body).toEqual(aceita);
  });

  it('recusa a retirada por outra conta de ONG com o mesmo nome', async () => {
    // O nome não é único; a identidade é a conta (ong_id).
    const aceita = await criarAceita();
    const homonima = await cadastrarConta(app, 'ong', 'ONG X');
    const res = await homonima.post(`/api/doacoes/${aceita.id}/retirar`);
    expect(res.status).toBe(400);
    expect((await request(app).get(`/api/doacoes/${aceita.id}`)).body).toEqual(aceita);
  });

  it.each(['disponivel', 'expirada'])('recusa doação %s sem alterar seus dados', async status => {
    const criada = await (await contas.doador()).post('/api/doacoes').send({ tipo: 'Sopa', quantidade: '1L', validade: '2026-08-01' });
    if (status === 'expirada') vi.setSystemTime(new Date('2026-08-02T01:00:00Z'));
    const antes = await request(app).get(`/api/doacoes/${criada.body.id}`);
    expect(antes.body.status).toBe(status);
    const res = await (await contas.ong('ONG X')).post(`/api/doacoes/${criada.body.id}/retirar`);
    expect(res.status).toBe(400);
    expect((await request(app).get(`/api/doacoes/${criada.body.id}`)).body).toEqual(antes.body);
  });

  it.each(['0', '-1', 'abc', '1.2', '2147483648', '999999'])('recusa ID inválido ou inexistente: %s', async id => {
    const res = await (await contas.ong('ONG X')).post(`/api/doacoes/${id}/retirar`);
    expect(res.status).toBe(404);
    expect(res.body.erro).toMatch(/não encontrada/);
  });

  it.each([
    ['2026-08-02T00:59:59.999Z', 200],
    ['2026-08-02T01:00:00.000Z', 400],
    ['2026-08-02T03:00:00.000Z', 400],
  ])('respeita a validade às 22h de São Paulo: %s', async (agora, esperado) => {
    const aceita = await criarAceita();
    vi.setSystemTime(new Date(agora));
    const res = await (await contas.ong('ONG X')).post(`/api/doacoes/${aceita.id}/retirar`);
    expect(res.status).toBe(esperado);
    if (esperado === 400) expect((await request(app).get(`/api/doacoes/${aceita.id}`)).body).toEqual(aceita);
  });

  it.each([
    [{ janela_inicio: '2026-08-01T14:00:00Z' }, '2026-08-01T13:59:59Z', 400],
    [{ janela_inicio: '2026-08-01T14:00:00Z' }, '2026-08-01T14:00:00Z', 200],
    [{ janela_fim: '2026-08-01T16:00:00Z' }, '2026-08-01T16:00:00Z', 200],
    [{ janela_fim: '2026-08-01T16:00:00Z' }, '2026-08-01T16:00:00.001Z', 400],
    [{ janela_inicio: '2026-08-01T14:00:00Z', janela_fim: '2026-08-01T16:00:00Z' }, '2026-08-01T15:30:00Z', 200],
  ])('respeita os limites independentes de coleta: %j em %s', async (campos, agora, esperado) => {
    const aceita = await criarAceita(campos);
    vi.setSystemTime(new Date(agora));
    const res = await (await contas.ong('ONG X')).post(`/api/doacoes/${aceita.id}/retirar`);
    expect(res.status).toBe(esperado);
    if (esperado === 400) expect((await request(app).get(`/api/doacoes/${aceita.id}`)).body).toEqual(aceita);
  });

  it('preserva o primeiro horário ao repetir a confirmação', async () => {
    const aceita = await criarAceita();
    const primeira = await (await contas.ong('ONG X')).post(`/api/doacoes/${aceita.id}/retirar`);
    expect(primeira.status).toBe(200);
    vi.setSystemTime(new Date('2026-08-01T16:00:00Z'));
    const segunda = await (await contas.ong('ONG X')).post(`/api/doacoes/${aceita.id}/retirar`);
    expect(segunda.status).toBe(400);
    expect(segunda.body.erro).toMatch(/já.*registrada/);
    expect((await request(app).get(`/api/doacoes/${aceita.id}`)).body).toEqual(primeira.body);
  });

  it('somente uma confirmação simultânea altera a doação', async () => {
    const aceita = await criarAceita();
    const ong = await contas.ong('ONG X');
    const respostas = await Promise.all(Array.from({ length: 5 }, () =>
      ong.post(`/api/doacoes/${aceita.id}/retirar`)));
    expect(respostas.map(res => res.status).sort()).toEqual([200, 400, 400, 400, 400]);
    const vencedora = respostas.find(res => res.status === 200);
    expect((await request(app).get(`/api/doacoes/${aceita.id}`)).body).toEqual(vencedora.body);
    for (const recusada of respostas.filter(res => res.status === 400)) {
      expect(recusada.body.erro).toMatch(/já.*registrada/);
    }
  });

  it('reaplica o schema sem apagar a retirada registrada', async () => {
    const aceita = await criarAceita();
    const retirada = await (await contas.ong('ONG X')).post(`/api/doacoes/${aceita.id}/retirar`);
    expect(retirada.status).toBe(200);
    await migrar();
    expect((await request(app).get(`/api/doacoes/${aceita.id}`)).body).toEqual(retirada.body);
  });
});

// Atividade 2 — casos limite que os critérios originais da HU00 não previam.
describe('casos limite da HU00', () => {
  beforeEach(async () => {
    await migrar();
    await limparBanco();
  });

  afterAll(async () => {
    await encerrar();
  });

  it('recusa publicar com só a quantidade vazia e não grava', async () => {
    const res = await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Sopa', quantidade: '', validade: '2026-08-01' });

    expect(res.status).toBe(400);
    expect(res.body.erro).toMatch(/obrigat/i);
    expect((await request(app).get('/api/doacoes/todas')).body).toEqual([]);
  });

  it('não troca a ONG quando uma segunda ONG tenta aceitar', async () => {
    const { body: doacao } = await (await contas.doador())
      .post('/api/doacoes')
      .send({ tipo: 'Pão', quantidade: '20 unidades', validade: '2026-08-02' });
    await (await contas.ong('Primeira ONG')).post(`/api/doacoes/${doacao.id}/aceitar`);

    await (await contas.ong('Segunda ONG')).post(`/api/doacoes/${doacao.id}/aceitar`);

    const res = await request(app).get(`/api/doacoes/${doacao.id}`);
    expect(res.body.status).toBe('aceita');
    expect(res.body.ong).toBe('Primeira ONG');
  });
});
