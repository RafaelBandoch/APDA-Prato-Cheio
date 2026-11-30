// Contas autenticadas para os testes de API.
//
// As rotas que alteram doações exigem sessão: doador publica; ONG aceita e
// confirma a retirada. Cada função devolve um agente do supertest que guarda o
// cookie `sessao`, como o navegador faria.
//
// Uso: const contas = criarContas(app);
//      beforeEach(() => contas.esquecer());   // depois de limparBanco()
//      await (await contas.doador()).post('/api/doacoes').send({...});
//      await (await contas.ong('ONG Esperança')).post(`/api/doacoes/${id}/aceitar`);
import request from 'supertest';

let sequencia = 0;

/** Cadastra uma conta nova e devolve o agente já com a sessão aberta. */
export async function cadastrarConta(app, tipo, nome) {
  const agente = request.agent(app);
  const res = await agente.post('/api/auth/cadastro').send({
    nome,
    email: `${tipo}-${++sequencia}@teste.prato-cheio.local`,
    senha: 'senha-de-teste',
    tipo,
  });
  if (res.status !== 201) {
    throw new Error(`cadastro de teste falhou (${res.status}): ${JSON.stringify(res.body)}`);
  }
  agente.usuario = res.body.usuario;
  return agente;
}

/**
 * Reaproveita uma conta por nome dentro do mesmo teste.
 * Chame esquecer() sempre que o banco for limpo, porque as contas somem junto.
 */
export function criarContas(app) {
  let cache = new Map();
  const obter = (tipo, nome) => {
    const chave = `${tipo}:${nome}`;
    if (!cache.has(chave)) cache.set(chave, cadastrarConta(app, tipo, nome));
    return cache.get(chave);
  };
  return {
    doador: (nome = 'Restaurante Bom Prato') => obter('doador', nome),
    ong: (nome = 'ONG Esperança') => obter('ong', nome),
    esquecer: () => { cache = new Map(); },
  };
}
