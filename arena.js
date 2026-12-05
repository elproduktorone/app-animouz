'use strict';
// Arène : tennis en direct (contre un bot, un joueur en attente ou un ami invité par code). Le serveur arbitre.
const { WebSocketServer } = require('ws');
const H = 1.5, HW = .12, R = .028, PY = .12, VMAX = 1.7, PSPD = 3.2;
const BOTS = [{ err: .2, spd: 1.0, n: 'Débutant' }, { err: .08, spd: 1.6, n: 'Malin' }, { err: .025, spd: 2.2, n: 'Champion' }];
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
module.exports = function arena({ server, pool, getCookie, sha }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 });
  const rooms = new Map(); let waiting = null;
  const send = (p, o) => { if (p && p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(o)); };
  const party = require('./party')({ pool, send, leave: (p) => leave(p) });
  const newCode = () => { for (;;) { let c = ''; for (let i = 0; i < 4; i++) c += ALPHA[Math.floor(Math.random() * ALPHA.length)]; if (!rooms.has(c)) return c; } };
  const info = (p) => ({ name: p.name, color: p.color, bot: !!p.bot });
  function mkRoom(code) { return { code, p: [null, null], ph: 'wait', t: 0, pts: [0, 0], games: [0, 0], serve: 0, ball: { x: .5, y: H / 2, vx: 0, vy: 0 }, ev: [], bt: 0, again: [false, false], tick: 0 }; }
  function begin(r) {
    r.pts = [0, 0]; r.games = [0, 0]; r.serve = Math.round(Math.random()); r.again = [false, false];
    r.p.forEach((p, i) => { p.x = .5; p.tx = .5; if (!p.bot) send(p, { t: 'start', side: i, you: info(p), opp: info(r.p[1 - i]), code: r.code }); });
    serveBall(r);
  }
  function serveBall(r) { r.ph = 'serve'; r.t = 1.4; r.ball = { x: .5, y: H / 2, vx: 0, vy: 0 }; r.p.forEach((p) => { p.err = 0; }); }
  function launch(r) {
    const dir = r.serve === 0 ? -1 : 1; // le serveur 0 (en bas) envoie vers le haut (y décroissant)
    r.ball.vx = (Math.random() - .5) * .5; r.ball.vy = dir * .85; r.ph = 'play';
  }
  function point(r, w) {
    r.pts[w]++; r.ev.push(['pt', w]);
    const a = r.pts[w], b = r.pts[1 - w];
    if (a >= 4 && a - b >= 2) { r.games[w]++; r.pts = [0, 0]; r.serve = 1 - r.serve; r.ev.push(['game', w]); }
    if (r.games[w] >= 2) return endMatch(r, w);
    serveBall(r);
  }
  async function endMatch(r, w) {
    r.ph = 'over'; r.again = [false, false];
    const pvp = !r.p[0].bot && !r.p[1].bot;
    r.p.forEach((p, i) => send(p, { t: 'end', win: i === w, pvp, games: i === 0 ? r.games : [r.games[1], r.games[0]] }));
    if (pvp) { try { await pool.query("INSERT INTO game_scores(user_id,game,best,plays) VALUES($1,'tennis',1,1) ON CONFLICT (user_id,game) DO UPDATE SET best=game_scores.best+1, plays=game_scores.plays+1, updated_at=now()", [r.p[w].uid]); } catch (e) { console.error('arene score', e.message); } }
  }
  function predict(b, y0) { // abscisse d'arrivée de la balle sur la ligne y0, rebonds compris
    if (!b.vy) return .5; const t = (y0 - b.y) / b.vy; if (t < 0) return .5;
    let x = (b.x + b.vx * t) % 2; if (x < 0) x += 2; return x > 1 ? 2 - x : x;
  }
  function botMove(r, i, dt) {
    const p = r.p[i], lv = BOTS[p.lvl], b = r.ball, y0 = i === 0 ? H - PY : PY, toward = i === 0 ? b.vy > 0 : b.vy < 0;
    if (r.ph === 'play' && toward) { if (!p.err) p.err = (Math.random() * 2 - 1) * lv.err; p.tx = predict(b, y0) + p.err; } else { p.err = 0; p.tx = .5; }
    const d = p.tx - p.x, m = lv.spd * dt; p.x += Math.abs(d) < m ? d : Math.sign(d) * m;
  }
  function step(r, dt) {
    r.p.forEach((p, i) => { if (p.bot) botMove(r, i, dt); else { const d = p.tx - p.x, m = PSPD * dt; p.x += Math.abs(d) < m ? d : Math.sign(d) * m; } p.x = Math.min(1, Math.max(0, p.x)); });
    if (r.ph === 'serve') { r.t -= dt; if (r.t <= 0) launch(r); return; }
    if (r.ph !== 'play') return;
    const b = r.ball, py = b.y; b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx); r.ev.push(['wall']); } else if (b.x > 1 - R) { b.x = 1 - R; b.vx = -Math.abs(b.vx); r.ev.push(['wall']); }
    for (const i of [0, 1]) {
      const p = r.p[i], y0 = i === 0 ? H - PY : PY, dir = i === 0 ? 1 : -1;
      if (b.vy * dir > 0 && (py - y0) * dir < 0 && (b.y - y0) * dir >= 0 && Math.abs(b.x - p.x) <= HW + R) {
        b.vy = -dir * Math.min(VMAX, Math.abs(b.vy) * 1.06 + .02); b.vx = Math.max(-.95, Math.min(.95, ((b.x - p.x) / HW) * .6 + b.vx * .3)); b.y = y0 - dir * .001;
        r.ev.push(['hit', i]); return;
      }
    }
    if (b.y > H + .08) return point(r, 1); if (b.y < -.08) return point(r, 0);
  }
  function view(r, i) {
    const f = i === 1, b = r.ball, me = r.p[i], op = r.p[1 - i], q = (v) => Math.round(v * 1000) / 1000;
    return { t: 's', ph: r.ph, cd: Math.max(0, Math.round(r.t * 10) / 10), b: [q(f ? 1 - b.x : b.x), q(f ? H - b.y : b.y), q(f ? -b.vx : b.vx), q(f ? -b.vy : b.vy)], me: q(f ? 1 - me.x : me.x), op: q(f ? 1 - op.x : op.x),
      pts: f ? [r.pts[1], r.pts[0]] : r.pts, g: f ? [r.games[1], r.games[0]] : r.games, srv: r.serve === i ? 1 : 0, ev: r.ev.map(([k, w]) => (k === 'pt' || k === 'game' ? [k, w === i ? 1 : 0] : [k, w === undefined ? 0 : w === i ? 1 : 0])) };
  }
  function leave(p) {
    party.leave(p);
    if (!p || !p.room) return; const r = p.room; p.room = null;
    if (waiting === p) waiting = null;
    const o = r.p.find((q) => q && q !== p && !q.bot);
    if (o) { send(o, { t: 'gone' }); o.room = null; }
    r.p = [null, null]; r.ph = 'dead'; rooms.delete(r.code);
  }
  function join(r, p, i) { r.p[i] = p; p.room = r; p.i = i; }
  function startBot(p, lvl) {
    leave(p); const r = mkRoom(newCode()); rooms.set(r.code, r); join(r, p, 0);
    const lv = BOTS[lvl]; join(r, { bot: true, lvl, name: lv.n + ' 🤖', color: '#8ecae6', x: .5, tx: .5 }, 1); begin(r);
  }
  function onMsg(p, m) {
    if (party.onMsg(p, m)) return;
    if (m.t === 'x') { const x = Number(m.x); if (Number.isFinite(x)) p.tx = Math.min(1, Math.max(0, p.i === 1 ? 1 - x : x)); return; }
    if (m.t === 'bot') return startBot(p, Math.max(0, Math.min(2, m.lvl | 0)));
    if (m.t === 'leave') return leave(p);
    if (m.t === 'again') { const r = p.room; if (!r || r.ph !== 'over') return; r.again[p.i] = true; const o = r.p[1 - p.i]; if (o.bot) r.again[1 - p.i] = true; if (r.again[0] && r.again[1]) begin(r); else send(o, { t: 'again' }); return; }
    if (m.t === 'quick') {
      leave(p);
      if (waiting && waiting !== p && waiting.ws.readyState === 1) { const w = waiting; waiting = null; const r = mkRoom(newCode()); rooms.set(r.code, r); join(r, w, 0); join(r, p, 1); return begin(r); }
      waiting = p; p.room = mkRoom('----'); p.room.p[0] = p; p.i = 0; return send(p, { t: 'wait' });
    }
    if (m.t === 'invite') { leave(p); const r = mkRoom(newCode()); rooms.set(r.code, r); join(r, p, 0); return send(p, { t: 'wait', code: r.code }); }
    if (m.t === 'join') {
      const code = String(m.code || '').toUpperCase().slice(0, 4), r = rooms.get(code);
      if (!r || r.ph !== 'wait' || !r.p[0] || r.p[1]) return send(p, { t: 'err', m: 'Ce code ne marche pas : l’ami est parti ou la partie est déjà commencée.' });
      if (r.p[0].uid === p.uid) return send(p, { t: 'err', m: 'C’est ton propre code ! Envoie-le à un ami.' });
      leave(p); join(r, p, 1); return begin(r);
    }
  }
  server.on('upgrade', async (req, socket, head) => {
    if (!/^\/ws\/arene(\?|$)/.test(req.url)) return socket.destroy();
    try {
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new Error('origine');
      const t = getCookie(req, 'sid'); if (!t || !/^[0-9a-f]{64}$/.test(t)) throw new Error('auth');
      const q = await pool.query('SELECT u.id, v.name, v.color FROM sessions s JOIN users u ON u.id=s.user_id JOIN vivis v ON v.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now()', [sha(t)]);
      if (!q.rows[0]) throw new Error('auth');
      wss.handleUpgrade(req, socket, head, (ws) => {
        const p = { ws, uid: q.rows[0].id, name: q.rows[0].name, color: q.rows[0].color, x: .5, tx: .5, room: null, i: 0, n: 0, nt: 0 };
        ws.on('message', (d) => { const now = Date.now(); if (now - p.nt > 1000) { p.nt = now; p.n = 0; } if (++p.n > 120) return; try { onMsg(p, JSON.parse(d)); } catch {} });
        ws.on('close', () => leave(p)); ws.on('error', () => {});
      });
    } catch { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); socket.destroy(); }
  });
  let last = Date.now();
  setInterval(() => {
    const now = Date.now(), dt = Math.min(.05, (now - last) / 1000); last = now;
    party.tick(dt);
    for (const r of rooms.values()) {
      if (!r.p[0] || !r.p[1]) continue;
      if (r.ph === 'serve' || r.ph === 'play') { step(r, dt); }
      if (++r.tick % 2 === 0) { r.p.forEach((p, i) => { if (!p.bot) send(p, view(r, i)); }); r.ev = []; }
    }
  }, 1000 / 60);
  return { stats: () => ({ rooms: rooms.size }) };
};
