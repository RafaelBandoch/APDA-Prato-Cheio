// Regras de cadastro, login e sessão.
//
// Senha: guardada somente como hash scrypt (node:crypto), no formato
//   scrypt$<sal em base64>$<hash em base64>
// Sessão: token aleatório entregue ao navegador em cookie HttpOnly; o banco
// guarda apenas o SHA-256 do token, então um vazamento da tabela não permite
// assumir sessões.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import * as repo from './repositorio.js';

const scryptAsync = promisify(scrypt);

export const TIPOS_DE_CONTA = ['doador', 'ong'];
export const DURACAO_SESSAO_MS = 7 * 24 * 60 * 60 * 1000;
const SENHA_MINIMA = 8;
const SENHA_MAXIMA = 200;
const TAMANHO_HASH = 64;

function erro(mensagem, status) {
  return Object.assign(new Error(mensagem), { status });
}

async function gerarHash(senha) {
  const sal = randomBytes(16);
  const hash = await scryptAsync(senha, sal, TAMANHO_HASH);
  return `scrypt$${sal.toString('base64')}$${hash.toString('base64')}`;
}

async function conferirSenha(senha, senhaHash) {
  const [algoritmo, sal, hash] = String(senhaHash).split('$');
  if (algoritmo !== 'scrypt' || !sal || !hash) return false;
  const esperado = Buffer.from(hash, 'base64');
  const obtido = await scryptAsync(senha, Buffer.from(sal, 'base64'), esperado.length);
  return timingSafeEqual(obtido, esperado);
}

// Hash usado quando o e-mail não existe, para o login levar o mesmo tempo
// e não revelar quais e-mails estão cadastrados.
const hashDeDescarte = gerarHash(randomBytes(16).toString('hex'));

function hashDoToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

/** Remove o que nunca deve sair numa resposta (hash da senha). */
function usuarioPublico({ id, nome, email, tipo, criado_em }) {
  return { id, nome, email, tipo, criado_em };
}

function validarCadastro({ nome, email, senha, tipo } = {}) {
  if (typeof nome !== 'string' || !nome.trim()) {
    throw erro('Informe o nome', 400);
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw erro('Informe um e-mail válido', 400);
  }
  if (typeof senha !== 'string' || senha.length < SENHA_MINIMA || senha.length > SENHA_MAXIMA) {
    throw erro(`A senha deve ter entre ${SENHA_MINIMA} e ${SENHA_MAXIMA} caracteres`, 400);
  }
  if (!TIPOS_DE_CONTA.includes(tipo)) {
    throw erro('O tipo de conta deve ser doador ou ong', 400);
  }
}

async function abrirSessao(usuario) {
  const token = randomBytes(32).toString('base64url');
  await repo.inserirSessao({
    tokenHash: hashDoToken(token),
    usuarioId: usuario.id,
    expiraEm: new Date(Date.now() + DURACAO_SESSAO_MS),
  });
  return { usuario: usuarioPublico(usuario), token };
}

/** Cadastra o usuário e já abre a sessão. Devolve { usuario, token }. */
export async function cadastrar(dados) {
  validarCadastro(dados);
  const { nome, email, senha, tipo } = dados;
  let usuario;
  try {
    usuario = await repo.inserirUsuario({
      nome: nome.trim(), email, senhaHash: await gerarHash(senha), tipo,
    });
  } catch (falha) {
    // 23505 = violação do índice único de e-mail.
    if (falha.code === '23505') throw erro('Este e-mail já está cadastrado', 409);
    throw falha;
  }
  return abrirSessao(usuario);
}

/** Confere e-mail e senha e abre a sessão. Devolve { usuario, token }. */
export async function entrar({ email, senha } = {}) {
  if (typeof email !== 'string' || !email.trim() || typeof senha !== 'string' || !senha) {
    throw erro('Informe e-mail e senha', 400);
  }
  const usuario = await repo.buscarUsuarioPorEmail(email);
  const senhaConfere = senha.length <= SENHA_MAXIMA
    && await conferirSenha(senha, usuario?.senha_hash ?? await hashDeDescarte);
  // Mesma mensagem para e-mail inexistente e senha errada.
  if (!usuario || !senhaConfere) throw erro('E-mail ou senha incorretos', 401);
  return abrirSessao(usuario);
}

/** Encerra a sessão do token, se existir. */
export async function sair(token) {
  if (token) await repo.removerSessao(hashDoToken(token));
}

/** Devolve o usuário da sessão ativa, ou undefined se não houver. */
export async function usuarioDaSessao(token) {
  if (!token) return undefined;
  const usuario = await repo.buscarUsuarioPorSessao(hashDoToken(token));
  return usuario && usuarioPublico(usuario);
}
