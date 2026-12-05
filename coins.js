'use strict';
// Pièces gagnées dans les jeux uniquement. Pas de plafond par jour : l'équilibre vient de petits gains,
// d'un plafond total par jeu pour les gains en solo (records/classement) et d'un délai entre deux gains.
async function award(pool, uid, n, key, o) {
  o = o || {};
  if (!(n > 0)) return { gained: 0 };
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query('SELECT id, counts FROM vivis WHERE user_id=$1 FOR UPDATE', [uid]);
    if (!r.rows[0]) { await c.query('ROLLBACK'); return { gained: 0 }; }
    const cn = r.rows[0].counts || {}, now = Date.now(), gl = cn.gl || {}, last = cn.gk || {};
    let gain = o.cap ? Math.min(n, Math.max(0, o.cap - (gl[key] || 0))) : n;
    if (now - (last[key] || 0) < (o.cool === undefined ? 20000 : o.cool)) gain = 0;
    const cur = cn.coins === undefined ? 40 : cn.coins;
    if (gain > 0) { gl[key] = (gl[key] || 0) + gain; last[key] = now; cn.gl = gl; cn.gk = last; cn.coins = cur + gain; await c.query('UPDATE vivis SET counts=$2 WHERE id=$1', [r.rows[0].id, cn]); }
    await c.query('COMMIT');
    return { gained: gain, coins: cur + gain };
  } catch (e) { try { await c.query('ROLLBACK'); } catch {} throw e; } finally { c.release(); }
}
async function transfer(pool, from, to) {
  if (from === to) return 0;
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query('SELECT id, user_id, counts FROM vivis WHERE user_id = ANY($1::int[]) ORDER BY id FOR UPDATE', [[from, to]]);
    const a = r.rows.find((x) => x.user_id === from), b = r.rows.find((x) => x.user_id === to);
    if (!a || !b) { await c.query('ROLLBACK'); return 0; }
    const ca = a.counts || {}, cb = b.counts || {}, cur = ca.coins === undefined ? 40 : ca.coins;
    if (cur < 1) { await c.query('ROLLBACK'); return 0; }
    ca.coins = cur - 1; cb.coins = (cb.coins === undefined ? 40 : cb.coins) + 1;
    await c.query('UPDATE vivis SET counts=$2 WHERE id=$1', [a.id, ca]); await c.query('UPDATE vivis SET counts=$2 WHERE id=$1', [b.id, cb]);
    await c.query('COMMIT'); return 1;
  } catch (e) { try { await c.query('ROLLBACK'); } catch {} throw e; } finally { c.release(); }
}
module.exports = { award, transfer };
