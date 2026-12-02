// Regras de negócio das doações.
import * as repo from './repositorio.js';

function hojeEmSaoPaulo() {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const parte = tipo => partes.find(p => p.type === tipo).value;
  return `${parte('year')}-${parte('month')}-${parte('day')}`;
}

function validarValidade(validade) {
  const data = typeof validade === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(validade)
    ? new Date(`${validade}T00:00:00Z`) : new Date(NaN);
  if (!Number.isFinite(data.getTime()) || data.toISOString().slice(0, 10) !== validade) {
    throw new Error('Informe uma data de validade válida no formato AAAA-MM-DD');
  }
  if (validade < hojeEmSaoPaulo()) {
    throw new Error('A validade deve ser hoje ou uma data futura');
  }
}

function validarJanelaColeta(janela_inicio, janela_fim) {
  for (const limite of [janela_inicio, janela_fim]) {
    if (limite && Number.isNaN(Date.parse(limite))) {
      throw new Error('Informe datas válidas para a janela de coleta');
    }
  }
  if (janela_inicio && janela_fim && Date.parse(janela_fim) <= Date.parse(janela_inicio)) {
    throw new Error('O fim da janela de coleta deve ser depois do início');
  }
}

function validarJanelaAceite(doacao, agora) {
  const antesDoInicio = doacao.janela_inicio && agora < Date.parse(doacao.janela_inicio);
  const depoisDoFim = doacao.janela_fim && agora > Date.parse(doacao.janela_fim);
  if (antesDoInicio || depoisDoFim) {
    throw new Error('aceite fora da janela de coleta definida pelo doador');
  }
}

// Conta de ONG da sessão: { id, nome }. O nome vem do cadastro, não do navegador.
function validarContaOng(ong) {
  if (!Number.isInteger(ong?.id) || typeof ong.nome !== 'string' || !ong.nome.trim()) {
    throw new Error('ong é obrigatória');
  }
}

// História zero — "um doador publica uma doação".
// Critério: tipo, quantidade e validade são obrigatórios.
// `doador` é a conta da sessão ({ id }); grava quem publicou.
export async function criarDoacao(
  { tipo, quantidade, validade, janela_inicio = null, janela_fim = null } = {},
  doador = null,
) {
  if (!tipo || !quantidade || !validade) {
    throw new Error('tipo, quantidade e validade são obrigatórios');
  }
  validarValidade(validade);
  validarJanelaColeta(janela_inicio, janela_fim);
  return repo.inserir({
    tipo, quantidade, validade, janela_inicio, janela_fim, doador_id: doador?.id ?? null,
  });
}

// História zero — "uma ONG vê as doações disponíveis".
export async function listarDisponiveis() {
  return repo.listarDisponiveis();
}

// Lista todas as doações, em qualquer status (visão do doador/administração).
export async function listarTodas() {
  return repo.listarTodas();
}

// História zero — "uma ONG aceita uma doação".
// Regra do caso: uma doação aceita não fica disponível para outra ONG.
// `ong` é a conta da sessão ({ id, nome }).
export async function aceitar(id, ong) {
  validarContaOng(ong);

  // Regra 1: aplica a expiração das 22h antes de decidir o aceite.
  await repo.expirarVencidas();

  const existente = await repo.buscarPorId(id);
  if (!existente) {
    throw new Error('doação não encontrada');
  }
  if (existente.status === 'expirada') {
    throw new Error('doação expirada');
  }
  if (existente.status !== 'disponivel') {
    throw new Error('doação já foi aceita por outra ONG');
  }
  validarJanelaAceite(existente, Date.now());

  const atualizada = await repo.aceitar(id, ong);
  if (!atualizada) {
    throw new Error('doação já foi aceita por outra ONG');
  }
  return atualizada;
}

export async function expirarVencidas() {
  return repo.expirarVencidas();
}

export async function buscarPorId(id) {
  return repo.buscarPorId(id);
}

// `ong` é a conta da sessão ({ id, nome }); só a conta que aceitou confirma.
export async function confirmarRetirada(id, ong) {
  const existente = await repo.buscarPorId(id)
  if (!existente) {
    const erro = new Error('doação não encontrada')
    erro.status = 404
    throw erro
  }
  validarContaOng(ong)
  if (existente.status === 'retirada') {
    throw new Error('retirada já registrada')
  }
  if (existente.status !== 'aceita') {
    throw new Error('somente doações aceitas podem ter a retirada confirmada')
  }
  if (ong.id !== existente.ong_id) {
    throw new Error('a ONG deve ser a mesma registrada no aceite')
  }

  const atualizada = await repo.confirmarRetirada(id, ong.id, new Date())
  if (atualizada) return atualizada

  const atual = await repo.buscarPorId(id)
  if (atual?.status === 'retirada') {
    throw new Error('retirada já registrada')
  }
  throw new Error('retirada fora da janela de coleta ou do prazo de validade')
}
