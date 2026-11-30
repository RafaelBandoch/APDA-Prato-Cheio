// Camada de dados do Prato Cheio — acesso ao banco.
// Marcador de parâmetro é $1, $2... (PostgreSQL — evita injeção de SQL):
//   const { rows } = await query('SELECT * FROM doacoes WHERE id = $1', [id]);
import { query } from './db.js';

/**
 * Insere uma nova doação e devolve a linha criada.
 * Aceita opcionalmente janela_inicio e janela_fim (ISO 8601) para a Regra HU03
 * e doador_id (id da conta que publicou).
 */
export async function inserir({
  tipo, quantidade, validade, janela_inicio = null, janela_fim = null, doador_id = null,
}) {
  const { rows } = await query(
    `INSERT INTO doacoes (tipo, quantidade, validade, janela_inicio, janela_fim, doador_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [tipo, quantidade, validade, janela_inicio, janela_fim, doador_id],
  );
  return rows[0];
}

/** Insere um usuário; senhaHash deve ser um hash, nunca a senha em texto puro. */
export async function inserirUsuario({ nome, email, senhaHash, tipo }) {
  const { rows } = await query(
    `INSERT INTO usuarios (nome, email, senha_hash, tipo)
     VALUES ($1, lower(btrim($2)), $3, $4)
     RETURNING *`,
    [nome, email, senhaHash, tipo],
  );
  return rows[0];
}

/** Busca um usuário pelo e-mail, sem diferenciar maiúsculas e espaços externos. */
export async function buscarUsuarioPorEmail(email) {
  const { rows } = await query(
    'SELECT * FROM usuarios WHERE lower(email) = lower(btrim($1))',
    [email],
  );
  return rows[0];
}

/** Registra uma sessão; tokenHash é o SHA-256 do token, nunca o token em si. */
export async function inserirSessao({ tokenHash, usuarioId, expiraEm }) {
  await query(
    'INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES ($1, $2, $3)',
    [tokenHash, usuarioId, expiraEm],
  );
}

/**
 * Devolve o usuário dono da sessão, se ela existir e não tiver expirado em `agora`.
 * `agora` vem da aplicação, o mesmo relógio que calculou expira_em em inserirSessao;
 * comparar com o now() do banco misturaria dois relógios.
 */
export async function buscarUsuarioPorSessao(tokenHash, agora = new Date()) {
  const { rows } = await query(
    `SELECT u.* FROM sessoes s
     JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.token_hash = $1 AND s.expira_em > $2`,
    [tokenHash, agora],
  );
  return rows[0];
}

/** Apaga a sessão (logout). */
export async function removerSessao(tokenHash) {
  await query('DELETE FROM sessoes WHERE token_hash = $1', [tokenHash]);
}

/**
 * Devolve apenas as doações com status 'disponivel'.
 * Não inclui doações expiradas (status = 'expirada').
 */
export async function listarDisponiveis() {
  await expirarVencidas();
  const { rows } = await query(
    "SELECT * FROM doacoes WHERE status = 'disponivel' ORDER BY id",
  );
  return rows;
}

// Devolve todas as doações, em qualquer status.
export async function listarTodas() {
  await expirarVencidas();
  const { rows } = await query('SELECT * FROM doacoes ORDER BY id');
  return rows;
}

// Maior valor da coluna INTEGER do PostgreSQL; acima disso o id não pode existir.
const MAIOR_ID = 2147483647;

// Busca uma doação pelo id (devolve undefined se não existir).
export async function buscarPorId(id) {
  if (!/^[1-9]\d*$/.test(String(id)) || Number(id) > MAIOR_ID) return undefined;
  const { rows } = await query('SELECT * FROM doacoes WHERE id = $1', [id]);
  return rows[0];
}

/**
 * Marca como aceita pela ONG — atomicamente (Regra 2 / Decisão #2).
 * Devolve a linha atualizada, ou undefined se já foi aceita por outra ONG.
 */
export async function aceitar(id, ong) {
  const { rows } = await query(
    `UPDATE doacoes SET status = 'aceita', ong = $1, ong_id = $2
     WHERE id = $3 AND status = 'disponivel' RETURNING *`,
    [ong.nome, ong.id, id],
  );
  return rows[0];
}

/** Confirma a retirada; só a conta de ONG que aceitou (ongId) consegue. */
export async function confirmarRetirada(id, ongId, agora) {
  const { rows } = await query(`
    UPDATE doacoes SET status = 'retirada', retirada_em = $3::timestamptz
    WHERE id = $1 AND status = 'aceita' AND ong_id = $2
      AND ($3::timestamptz AT TIME ZONE 'America/Sao_Paulo') < validade::date + TIME '22:00'
      AND (NULLIF(janela_inicio, '') IS NULL OR $3::timestamptz >= NULLIF(janela_inicio, '')::timestamptz)
      AND (NULLIF(janela_fim, '') IS NULL OR $3::timestamptz <= NULLIF(janela_fim, '')::timestamptz)
    RETURNING *
  `, [id, ongId, agora])
  return rows[0]
}

/**
 * Regra 1 (analise.md): expira doações disponíveis às 22h de São Paulo
 * no dia da validade. Devolve as linhas expiradas.
 */
export async function expirarVencidas() {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const parte = tipo => partes.find(item => item.type === tipo).value;
  let vencidasAte = `${parte('year')}-${parte('month')}-${parte('day')}`;

  if (Number(parte('hour')) < 22) {
    const ontem = new Date(Date.UTC(
      Number(parte('year')),
      Number(parte('month')) - 1,
      Number(parte('day')) - 1,
    ));
    vencidasAte = ontem.toISOString().slice(0, 10);
  }

  const { rows } = await query(
    "UPDATE doacoes SET status = 'expirada' WHERE status = 'disponivel' AND validade <= $1 RETURNING *",
    [vencidasAte],
  );
  return rows;
}
