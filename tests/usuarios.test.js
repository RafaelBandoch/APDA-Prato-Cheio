import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { encerrar, limparBanco, migrar } from '../src/db.js';
import { buscarUsuarioPorEmail, inserirUsuario } from '../src/repositorio.js';

beforeEach(async () => {
  await migrar();
  await limparBanco();
});

afterAll(async () => {
  await encerrar();
});

describe('persistência de usuários', () => {
  it('cria e encontra um usuário pelo e-mail', async () => {
    const usuario = await inserirUsuario({
      nome: 'ONG Esperança',
      email: '  CONTATO@EXEMPLO.ORG ',
      senhaHash: '$argon2id$hash-de-teste',
      tipo: 'ong',
    });

    expect(usuario).toMatchObject({
      nome: 'ONG Esperança',
      email: 'contato@exemplo.org',
      senha_hash: '$argon2id$hash-de-teste',
      tipo: 'ong',
    });
    expect(usuario.id).toBeDefined();
    expect(usuario.criado_em).toBeDefined();
    expect(await buscarUsuarioPorEmail('Contato@Exemplo.org')).toMatchObject({
      id: usuario.id,
      email: 'contato@exemplo.org',
    });
  });

  it('devolve undefined quando o e-mail não existe', async () => {
    expect(await buscarUsuarioPorEmail('inexistente@exemplo.org')).toBeUndefined();
  });

  it('impede e-mails duplicados mesmo com diferenças de caixa', async () => {
    const dados = {
      nome: 'Primeiro usuário',
      email: 'pessoa@exemplo.org',
      senhaHash: '$argon2id$hash-de-teste',
      tipo: 'doador',
    };
    await inserirUsuario(dados);

    await expect(inserirUsuario({
      ...dados,
      email: 'PESSOA@EXEMPLO.ORG',
    })).rejects.toMatchObject({ code: '23505' });
  });

  it('aceita somente os tipos de conta previstos', async () => {
    await expect(inserirUsuario({
      nome: 'Conta inválida',
      email: 'invalida@exemplo.org',
      senhaHash: '$argon2id$hash-de-teste',
      tipo: 'administrador',
    })).rejects.toMatchObject({ code: '23514' });
  });
});
