'use strict';
// Notifications (web push + APK), amis et invitations de duel.
const fs = require('fs'), path = require('path');
const webpush = require('web-push');
const AUTOFRIEND = String(process.env.AUTOFRIEND_EMAIL || '').trim().toLowerCase(); // (facultatif) ce compte voit tous les joueurs comme amis
module.exports = function push({ app, pool, auth, wrap, applyTime }) {
  const DATA = process.env.DATA_DIR || __dirname; try { fs.mkdirSync(DATA, { recursive: true }); } catch {}
  const file = path.join(DATA, 'vapid.json');
  let keys;
  try { keys = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {
    keys = webpush.generateVAPIDKeys();
    fs.writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
  }
  webpush.setVapidDetails(process.env.PUBLIC_URL || 'https://animouz.62-77-157-118.sslip.io', keys.publicKey, keys.privateKey);
  const q = (s, a) => pool.query(s, a);
  (async () => {
    await q(`CREATE TABLE IF NOT EXISTS push_subs(
      id SERIAL PRIMARY KEY, user_id INT NOT NULL, endpoint TEXT UNIQUE NOT NULL,
      p256dh TEXT, auth TEXT, last_sent DATE, created_at TIMESTAMPTZ DEFAULT now())`);
    await q(`CREATE TABLE IF NOT EXISTS friends(user_a INT NOT NULL, user_b INT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
      requester INT NOT NULL, created_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY(user_a,user_b))`);
    await q(`CREATE TABLE IF NOT EXISTS notifs(id SERIAL PRIMARY KEY, user_id INT NOT NULL, title TEXT, body TEXT, url TEXT,
      got_apk BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ DEFAULT now())`);
    await q('CREATE TABLE IF NOT EXISTS apk_users(user_id INT PRIMARY KEY, last_poll TIMESTAMPTZ DEFAULT now())');
    await q('CREATE TABLE IF NOT EXISTS daily_sent(user_id INT PRIMARY KEY, day DATE)');
    await autofriend().catch(() => {});
  })().catch((e) => console.error('push init', e.message));

  async function autofriend() {
    if (!AUTOFRIEND) return;
    await q(`INSERT INTO friends(user_a,user_b,status,requester)
      SELECT LEAST(u.id,m.id), GREATEST(u.id,m.id), 'ok', m.id FROM users u JOIN vivis vv ON vv.user_id=u.id,
      (SELECT id FROM users WHERE email=$1) m WHERE u.id<>m.id ON CONFLICT (user_a,user_b) DO NOTHING`, [AUTOFRIEND]);
  }

  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  function message(v) {
    if (v.health < 35) return pick([`Je suis malade… viens me soigner 🤒`, `J'ai mal au ventre… j'ai besoin de toi 🤒`, `Je ne me sens pas bien. Tu viens ? 🤒`]);
    if (v.satiety < 35) return pick([`J'ai trop faim ! Tu m'oublies ? 🍎`, `Mon ventre gargouille… à manger s'il te plaît 🍎`]);
    if (v.happiness < 35) return pick([`Je m'ennuie tout seul… 😢`, `Il n'y a rien à faire sans toi, viens jouer ! 😢`]);
    if (v.affection < 30) return pick([`Tu me manques 💔 Viens me voir !`, `Où es-tu ? Je pense à toi 💔`]);
    return pick([
      `Tu me manques ! Viens me faire un câlin 💕`, `J'ai fait un rêve avec toi cette nuit 🌙`,
      `J'ai fait une petite bêtise… viens voir ! 😈`, `J'ai appris un nouveau truc, viens voir ! ✨`,
      `Je m'ennuie un peu, on joue ? 🎮`, `Coucou ! Je pensais à toi 💛`,
    ]);
  }
  const wp = (r) => ({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } });
  async function sendRaw(row, payload) {
    try { await webpush.sendNotification(wp(row), JSON.stringify(payload), { TTL: 43200 }); return true; }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await q('DELETE FROM push_subs WHERE id=$1', [row.id]).catch(() => {}); return false; }
  }
  // Envoie une notification à un joueur : web push immédiat + file d'attente pour l'APK.
  async function notify(uid, title, body, url) {
    url = url || '/';
    const subs = (await q('SELECT * FROM push_subs WHERE user_id=$1', [uid])).rows;
    for (const s of subs) await sendRaw(s, { title, body, url });
    await q(`INSERT INTO notifs(user_id,title,body,url) SELECT $1,$2,$3,$4 WHERE EXISTS(SELECT 1 FROM apk_users WHERE user_id=$1)`, [uid, title, body, url]);
  }
  const myName = async (uid) => ((await q('SELECT name FROM vivis WHERE user_id=$1', [uid])).rows[0] || {}).name || 'Un ami';

  /* ----- Notifications ----- */
  app.get('/api/push/key', auth, (req, res) => res.json({ key: keys.publicKey }));
  app.post('/api/push/subscribe', auth, wrap(async (req, res) => {
    const s = req.body && req.body.sub, k = s && s.keys;
    if (!s || typeof s.endpoint !== 'string' || !k || !k.p256dh || !k.auth || s.endpoint.length > 1000) return res.status(400).json({ error: 'Abonnement invalide.' });
    await q(`INSERT INTO push_subs(user_id,endpoint,p256dh,auth) VALUES($1,$2,$3,$4)
      ON CONFLICT (endpoint) DO UPDATE SET user_id=$1,p256dh=$3,auth=$4`, [req.user.id, s.endpoint, k.p256dh, k.auth]);
    res.json({ ok: true });
  }));
  app.post('/api/push/unsubscribe', auth, wrap(async (req, res) => {
    await q('DELETE FROM push_subs WHERE user_id=$1 AND endpoint=$2', [req.user.id, String((req.body || {}).endpoint || '')]);
    res.json({ ok: true });
  }));
  app.post('/api/push/test', auth, wrap(async (req, res) => {
    const v = (await q('SELECT * FROM vivis WHERE user_id=$1', [req.user.id])).rows[0];
    const subs = (await q('SELECT * FROM push_subs WHERE user_id=$1', [req.user.id])).rows;
    if (!v || !subs.length) return res.status(400).json({ error: 'Pas d\'abonnement.' });
    const c = { ...v }; applyTime(c, Date.now());
    for (const s of subs) await sendRaw(s, { title: v.name || 'Animouz', body: message(c), url: '/' });
    res.json({ ok: true });
  }));
  // L'APK interroge cette route toutes les ~15 min et affiche les notifications reçues.
  app.get('/api/notif/poll', auth, wrap(async (req, res) => {
    await q('INSERT INTO apk_users(user_id,last_poll) VALUES($1,now()) ON CONFLICT (user_id) DO UPDATE SET last_poll=now()', [req.user.id]);
    const r = await q(`UPDATE notifs SET got_apk=true WHERE user_id=$1 AND got_apk=false AND created_at>now()-interval '1 day' RETURNING id,title,body,url`, [req.user.id]);
    res.json({ n: r.rows });
  }));

  /* ----- Amis ----- */
  const pair = (a, b) => (a < b ? [a, b] : [b, a]);
  app.get('/api/friends', auth, wrap(async (req, res) => {
    const me = req.user.id;
    const r = await q(`SELECT f.status, f.requester, v.user_id id, v.name, v.color, v.level, (v.last_seen_at > now()-interval '2 minutes') online
      FROM friends f JOIN vivis v ON v.user_id = CASE WHEN f.user_a=$1 THEN f.user_b ELSE f.user_a END
      WHERE f.user_a=$1 OR f.user_b=$1 ORDER BY online DESC, v.name ASC`, [me]);
    const row = (x) => ({ id: x.id, name: x.name, color: x.color, level: x.level, online: !!x.online });
    res.json({
      friends: r.rows.filter((x) => x.status === 'ok').map(row),
      incoming: r.rows.filter((x) => x.status === 'pending' && x.requester !== me).map(row),
      outgoing: r.rows.filter((x) => x.status === 'pending' && x.requester === me).map(row),
    });
  }));
  app.post('/api/friends/add', auth, wrap(async (req, res) => {
    const me = req.user.id, name = String((req.body || {}).name || '').trim().slice(0, 15);
    if (!name) return res.status(400).json({ error: 'Écris le nom de l\'Animouz de ton ami.' });
    const f = (await q('SELECT user_id FROM vivis WHERE lower(name)=lower($1) AND user_id<>$2 LIMIT 2', [name, me])).rows;
    if (!f.length) return res.status(404).json({ error: 'Aucun Animouz avec ce nom.' });
    if (f.length > 1) return res.status(409).json({ error: 'Plusieurs Animouz ont ce nom, demande à ton ami de le changer.' });
    const [a, b] = pair(me, f[0].user_id);
    const ex = (await q('SELECT status, requester FROM friends WHERE user_a=$1 AND user_b=$2', [a, b])).rows[0];
    if (ex && ex.status === 'ok') return res.json({ ok: true, message: 'Vous êtes déjà amis.' });
    if (ex && ex.requester === me) return res.json({ ok: true, message: 'Demande déjà envoyée.' });
    if (ex) { await q(`UPDATE friends SET status='ok' WHERE user_a=$1 AND user_b=$2`, [a, b]); return res.json({ ok: true, message: 'Vous êtes amis !' }); }
    await q(`INSERT INTO friends(user_a,user_b,status,requester) VALUES($1,$2,'pending',$3)`, [a, b, me]);
    notify(f[0].user_id, await myName(me), 'veut devenir ton ami 💛 Ouvre le menu → Amis', '/').catch(() => {});
    res.json({ ok: true, message: 'Demande envoyée !' });
  }));
  app.post('/api/friends/accept', auth, wrap(async (req, res) => {
    const me = req.user.id, id = parseInt((req.body || {}).id, 10), [a, b] = pair(me, id);
    const r = await q(`UPDATE friends SET status='ok' WHERE user_a=$1 AND user_b=$2 AND status='pending' AND requester<>$3 RETURNING 1`, [a, b, me]);
    if (r.rowCount) notify(id, await myName(me), 'a accepté ta demande d\'ami 🎉', '/').catch(() => {});
    res.json({ ok: true });
  }));
  app.post('/api/friends/remove', auth, wrap(async (req, res) => {
    const me = req.user.id, id = parseInt((req.body || {}).id, 10), [a, b] = pair(me, id);
    await q('DELETE FROM friends WHERE user_a=$1 AND user_b=$2', [a, b]);
    res.json({ ok: true });
  }));
  const lastInv = new Map();
  app.post('/api/friends/invite', auth, wrap(async (req, res) => {
    const me = req.user.id, id = parseInt((req.body || {}).id, 10), code = String((req.body || {}).code || '').toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) return res.status(400).json({ error: 'Code invalide.' });
    const [a, b] = pair(me, id);
    const ok = (await q(`SELECT 1 FROM friends WHERE user_a=$1 AND user_b=$2 AND status='ok'`, [a, b])).rowCount;
    if (!ok) return res.status(403).json({ error: 'Ce joueur n\'est pas dans tes amis.' });
    const key = me + ':' + id, now = Date.now();
    if (now - (lastInv.get(key) || 0) < 20000) return res.json({ ok: true, message: 'Invitation déjà envoyée.' });
    lastInv.set(key, now);
    if (lastInv.size > 5000) lastInv.clear();
    await notify(id, `${await myName(me)} te défie ! ⚔️`, 'Viens jouer un duel dans l\'Arène. Touche pour rejoindre !', '/?arene=' + code);
    res.json({ ok: true, message: 'Invitation envoyée ! 📣' });
  }));


  /* ----- Message quotidien ----- */
  async function daily() {
    await autofriend().catch(() => {});
    await q(`DELETE FROM notifs WHERE created_at < now() - interval '3 days'`);
    const r = await q(`SELECT v.* FROM vivis v
      WHERE (EXISTS(SELECT 1 FROM push_subs s WHERE s.user_id=v.user_id) OR EXISTS(SELECT 1 FROM apk_users a WHERE a.user_id=v.user_id AND a.last_poll > now()-interval '7 days'))
      AND NOT EXISTS(SELECT 1 FROM daily_sent d WHERE d.user_id=v.user_id AND d.day=(now() AT TIME ZONE 'Europe/Paris')::date)
      AND extract(hour from now() AT TIME ZONE 'Europe/Paris') = 10 + (v.user_id % 10)
      AND v.last_seen_at < now() - interval '3 hours'`);
    for (const v of r.rows) {
      await q(`INSERT INTO daily_sent(user_id,day) VALUES($1,(now() AT TIME ZONE 'Europe/Paris')::date) ON CONFLICT (user_id) DO UPDATE SET day=EXCLUDED.day`, [v.user_id]);
      v.updated_at = new Date(v.updated_at); applyTime(v, Date.now());
      await notify(v.user_id, v.name || 'Animouz', message(v), '/').catch(() => {});
    }
  }
  setInterval(() => daily().catch((e) => console.error('push daily', e.message)), 10 * 60 * 1000);
};
