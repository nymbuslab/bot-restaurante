// ============================================================
// EQUIPE — bloqueio do PIN (D-01).
//
// 5 PINs errados seguidos bloqueiam aquela pessoa por 5 minutos; o Admin pode
// desbloquear antes. O bloqueio é por pessoa; o limite por IP fica com o
// limitador() da rota (D-19, D-36).
//
// avaliarTentativa é a regra pura. registrarTentativa a aplica na linha de
// equipe_usuarios com o relógio do banco, dentro da transação de quem chama
// (db.comTransacao), para a tentativa e a auditoria valerem juntas (D-14).
// ============================================================

const MAX_TENTATIVAS = 5;
const BLOQUEIO_SEGUNDOS = 5 * 60;

function comoData(v) {
  if (v === null || v === undefined) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

// { tentativas, bloqueadoAte }                 resultado da tentativa
// { tentativas, bloqueadoAte, bloqueado: true } recusada: bloqueio vigente
function avaliarTentativa(estado, acertou, agora) {
  const ate = comoData(estado && estado.bloqueadoAte);
  const tentativas = Number(estado && estado.tentativas) || 0;
  if (ate && ate.getTime() > agora.getTime()) {
    return { tentativas, bloqueadoAte: ate, bloqueado: true };
  }
  if (acertou) return { tentativas: 0, bloqueadoAte: null };
  // Bloqueio vencido recomeça do zero.
  const n = (ate ? 0 : tentativas) + 1;
  if (n >= MAX_TENTATIVAS) {
    return { tentativas: MAX_TENTATIVAS, bloqueadoAte: new Date(agora.getTime() + BLOQUEIO_SEGUNDOS * 1000) };
  }
  return { tentativas: n, bloqueadoAte: null };
}

// Trava a linha da pessoa, avalia com o now() do banco e grava. Devolve o
// resultado de avaliarTentativa, ou null se a pessoa não é desta empresa.
async function registrarTentativa(client, empresaId, usuarioId, acertou) {
  const r = await client.query(
    `select tentativas_pin, bloqueado_ate, now() as agora
       from public.equipe_usuarios
      where id = $1 and empresa_id = $2
      for update`,
    [usuarioId, empresaId]
  );
  if (!r.rows.length) return null;
  const linha = r.rows[0];
  const res = avaliarTentativa(
    { tentativas: linha.tentativas_pin, bloqueadoAte: linha.bloqueado_ate },
    acertou,
    comoData(linha.agora)
  );
  if (!res.bloqueado) {
    await client.query(
      `update public.equipe_usuarios
          set tentativas_pin = $3, bloqueado_ate = $4, atualizado_em = now()
        where id = $1 and empresa_id = $2`,
      [usuarioId, empresaId, res.tentativas, res.bloqueadoAte]
    );
  }
  return res;
}

module.exports = { MAX_TENTATIVAS, BLOQUEIO_SEGUNDOS, avaliarTentativa, registrarTentativa };
