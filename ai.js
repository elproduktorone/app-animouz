'use strict';
/* IA d'Animouz : Free Claude Code (VPS), puis Groq en secours, ou réponse calculée par le téléphone.
   Chaque Animouz connaît son prénom, celui de la personne qui s'occupe de lui, retient les conversations
   et devient plus fin avec l'âge (stade) et le nombre d'échanges. Filtre enfants + repli sur les textes écrits. */
const FCC_URL = String(process.env.FCC_URL || '').replace(/\/+$/, ''), FCC_TOKEN = process.env.FCC_TOKEN || '', FCC_MODEL = process.env.FCC_MODEL || 'claude-sonnet-4-5';
const GROQ_KEY = process.env.GROQ_API_KEY || '', GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const TIMEOUT = 20000, MAXQ = 12, MAXC = 4;
const BAD = /(merde|putain|connard|salope|encul|nique|bite\b|sexe|sexuel|porno|nu(e|es|s)?\b|viol|tuer|tue\b|mort\b|suicid|drogue|cocaïne|cannabis|alcool|arme|bombe|sang|haine|nazi|http|www\.|\.com|@|\d{6,})/i;
const CJK = /[぀-ヿ㐀-鿿가-힯Ѐ-ӿ؀-ۿ]/;
const safe = (t) => !BAD.test(t) && !CJK.test(t);

/* Niveau d'intelligence : le stade fixe la base, les échanges (counts.chat) la font monter. */
const BASE = { 'œuf': 0, 'bébé': 1, 'enfant': 2, 'adolescent': 3, 'adulte': 4 };
function brain(stage, chats) {
  const b = BASE[stage] == null ? 2 : BASE[stage];
  const bonus = chats >= 300 ? 3 : chats >= 100 ? 2 : chats >= 25 ? 1 : 0; // plus on se parle, plus il est fin
  const t = Math.min(7, b + bonus);
  return {
    t, turns: [0, 0, 3, 5, 8, 10, 12, 14][t], mem: [0, 2, 4, 6, 8, 10, 12, 14][t], recall: [0, 0, 0, 1, 2, 3, 3, 4][t],
    tokens: [20, 24, 44, 60, 80, 96, 110, 120][t] };
}
const STYLE = [
  null,
  'Tu es un bébé : tu ne dis que 1 à 4 mots très simples, avec des sons de bébé (« ba », « mimi »), mais tu reconnais ton prénom.',
  'Tu es un enfant curieux : phrases très courtes (8 mots maximum), simples et joyeuses. Tu poses parfois une petite question.',
  'Tu es un ado un peu taquin mais gentil : phrases courtes (12 mots maximum), ton décontracté. Tu te souviens de ce qu’on t’a dit.',
  'Tu es adulte, calme et bienveillant : 1 ou 2 phrases courtes (20 mots maximum). Tu te rappelles les discussions passées.',
  'Tu es adulte et très à l’écoute : tu fais le lien avec les discussions passées et tu poses une question de suivi (25 mots maximum).',
  'Tu es sage et complice : tu fais des liens entre les souvenirs, tu encourages et tu poses une question de suivi (30 mots maximum).',
  'Tu es très sage et complice, presque un ami de toujours : tu cites des souvenirs précis, tu encourages et tu poses une question (35 mots maximum).'];

let busy = 0; const waiting = [];
const slot = () => new Promise((ok, ko) => {
  if (busy < MAXC) { busy++; return ok(); }
  if (waiting.length >= MAXQ) return ko(new Error('file pleine'));
  waiting.push(ok);
});
const release = () => { const n = waiting.shift(); if (n) n(); else busy--; };

const llmUp = async () => !!(FCC_URL || GROQ_KEY);
const downUntil = { fcc: 0, groq: 0 }; // si un fournisseur échoue, on l'évite 60 s (pas d'attente inutile pour les joueurs)
const fail = (k, e) => { downUntil[k] = Date.now() + 60e3; console.error('IA ' + k + ' :', e.message); };

const rate = new Map(); // userId -> [timestamps]
function allowed(id) {
  const now = Date.now(), a = (rate.get(id) || []).filter((t) => now - t < 36e5);
  if (a.length >= 60 || (a.length && now - a[a.length - 1] < 2500)) { rate.set(id, a); return false; }
  a.push(now); rate.set(id, a); return true;
}
setInterval(() => { const now = Date.now(); for (const [k, a] of rate) if (!a.some((t) => now - t < 36e5)) rate.delete(k); }, 6e5).unref();

const cut = (t, n) => { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const WORDS = (t) => new Set(String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 3));

function nowText(tz) {
  let zone = 'Europe/Paris';
  try { if (tz && new RegExp('^[A-Za-z_/+-]{3,40}$').test(tz)) { new Intl.DateTimeFormat('fr-FR', { timeZone: tz }); zone = tz; } } catch {}
  const d = new Date(), f = (o) => new Intl.DateTimeFormat('fr-FR', Object.assign({ timeZone: zone }, o)).format(d);
  const h = (parseInt(f({ hour: '2-digit', hour12: false }), 10) || 0) % 24;
  const part = h < 6 ? 'nuit' : h < 12 ? 'matin' : h < 18 ? 'après-midi' : h < 22 ? 'soir' : 'nuit';
  return 'Nous sommes ' + f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' et il est ' + f({ hour: '2-digit', minute: '2-digit' }) + ' (' + part + '). Si on te demande l’heure ou la date, réponds exactement avec ces informations.';
}

const TIMEQ = /(quelle|quel) (heure|jour)|l.heure|la date|on est (quel|le)|quel jour/i, TIMEIN = /\b\d{1,2} ?h ?\d{0,2}\b|\d{1,2}:\d{2}|(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche) \d/i;
function timeAnswer(text, tz) {
  if (!TIMEQ.test(text)) return null;
  let zone = 'Europe/Paris';
  try { if (tz && new RegExp('^[A-Za-z_/+-]{3,40}$').test(tz)) { new Intl.DateTimeFormat('fr-FR', { timeZone: tz }); zone = tz; } } catch {}
  const d = new Date(), f = (o) => new Intl.DateTimeFormat('fr-FR', Object.assign({ timeZone: zone }, o)).format(d);
  const hh = f({ hour: '2-digit', hour12: false }).replace(/\D/g, '').padStart(2, '0'), mm = f({ minute: '2-digit' }).replace(/\D/g, '').padStart(2, '0'), dt = f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const wantH = /heure/i.test(text), wantD = /jour|date/i.test(text);
  if (wantH && wantD) return 'Nous sommes ' + dt + ' et il est ' + hh + 'h' + mm + ' !';
  if (wantD) return 'Nous sommes ' + dt + ' !';
  return 'Il est ' + hh + 'h' + mm + ' !';
}

function systemPrompt(v, stage, br, owner, mem, recalled, tz) {
  return 'Tu es ' + v.name + ', un petit compagnon virtuel mignon qui parle français. Ton prénom est « ' + v.name + ' » : tu le reconnais quand on t’appelle. ' +
    'Attention : quand la personne dit « moi », « je » ou « mon », elle parle d’elle-même, jamais de toi ; ne confonds pas ton prénom et le sien. ' +
    (/^(moi|toi|je|tu|lui|elle|nous|vous)$/i.test(v.name) ? 'Ton prénom ressemble à un petit mot : « ' + v.name + ' » est TON prénom à toi, pas celui de la personne. ' : '') +
    (owner ? 'La personne qui s’occupe de toi s’appelle ' + owner + '. ' : 'Tu ne connais pas encore le prénom de la personne qui s’occupe de toi ; tu peux le lui demander gentiment. ') +
    STYLE[br.t] + ' ' + nowText(tz) + ' Tu réponds toujours gentiment, sans jamais parler de violence, de sexe, de drogue, de mort ni de sujets pour adultes. ' +
    'Si on te pose une question compliquée ou inappropriée, tu changes de sujet avec douceur. Pas de liens, pas de chiffres compliqués, pas d’emojis. ' +
    (mem.length ? 'Choses que tu as apprises : ' + mem.map((m) => '« ' + cut(m, 60) + ' »').join(', ') + '. ' : '') +
    (recalled.length ? 'Souvenirs de vos discussions : ' + recalled.map((m) => '« ' + cut(m, 90) + ' »').join(', ') + '.' : '');
}

function clean(t) {
  t = String(t || '').replace(/[\r\n]+/g, ' ').replace(/[*_#`<>{}\[\]\\]/g, '').replace(/\s+/g, ' ').trim();
  if (t.length > 200) { t = t.slice(0, 200); const i = Math.max(t.lastIndexOf('.'), t.lastIndexOf('!'), t.lastIndexOf('?')); t = i > 40 ? t.slice(0, i + 1) : t.replace(/\s+\S*$/, '…'); }
  return t.length >= 2 && safe(t) ? t : null;
}

async function viaFcc(messages, tokens) { // Free Claude Code : format Anthropic (messages)
  const sys = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const msgs = messages.filter((m) => m.role !== 'system');
  const r = await fetch(FCC_URL + '/v1/messages', {
    method: 'POST', signal: AbortSignal.timeout(TIMEOUT),
    headers: { 'content-type': 'application/json', 'x-api-key': FCC_TOKEN, authorization: 'Bearer ' + FCC_TOKEN, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: FCC_MODEL, max_tokens: Math.max(200, tokens * 3), temperature: 0.7, system: sys, messages: msgs }) });
  if (!r.ok) throw new Error('fcc ' + r.status);
  const j = await r.json();
  return (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join(' ');
}
async function viaGroq(messages, tokens) { // Groq : format OpenAI
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(TIMEOUT),
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + GROQ_KEY },
    body: JSON.stringify({ model: GROQ_MODEL, max_completion_tokens: Math.max(400, tokens * 4), temperature: 0.7, reasoning_effort: 'low', messages }) });
  if (!r.ok) throw new Error('groq ' + r.status);
  const j = await r.json();
  return j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
}
async function ask(messages, tokens) {
  await slot();
  try {
    const now = Date.now();
    if (FCC_URL && now > downUntil.fcc) {
      try { const t = clean(await viaFcc(messages, tokens)); if (t) return t; throw new Error('réponse vide'); } catch (e) { fail('fcc', e); }
    }
    if (GROQ_KEY && now > downUntil.groq) {
      try { const t = clean(await viaGroq(messages, tokens)); if (t) return t; throw new Error('réponse vide'); } catch (e) { fail('groq', e); }
    }
    return null; // les deux sont indisponibles : l'appelant retombe sur les textes écrits
  } finally { release(); }
}

const OWNER_RE = /(?:je m['’]appelle|moi,? c['’]est|mon pr[ée]nom(?: c['’]est| est)?|je suis)\s+([A-Za-zÀ-ÿ-]{2,20})\b/i;
const NOT_NAME = /^(le|la|les|un|une|content|contente|triste|fatigu[ée]e?|gentil|gentille|ton|ta|ami|amie|là|ici|bien|mal|pas|ok|ton|prêt|prête)$/i;
function ownerFrom(text) {
  const m = OWNER_RE.exec(text); if (!m) return null;
  const n = m[1]; if (NOT_NAME.test(n) || !safe(n)) return null;
  return n.charAt(0).toUpperCase() + n.slice(1).toLowerCase();
}

module.exports = function mountAI({ app, auth, wrap, pool, withVivi, stageOf, view, cooldown, addXp, clamp }) {
  const initChat = (n) => pool.query('CREATE TABLE IF NOT EXISTS chat(id BIGSERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL, text TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())')
    .then(() => pool.query('CREATE INDEX IF NOT EXISTS chat_user_idx ON chat(user_id, id DESC)')).catch((e) => { if (n < 20) setTimeout(() => initChat(n + 1), 2000); else console.error('chat :', e.message); }); // réessaie : la table users peut ne pas encore exister au tout premier démarrage
  initChat(0);

  const infoOf = async (id) => { const r = await pool.query('SELECT name, level, counts FROM vivis WHERE user_id=$1', [id]); return r.rows[0] || null; };

  // Tout ce que l'Animouz « a en tête » avant de répondre (même contexte pour le serveur et pour le téléphone)
  async function context(id, v, text, tz) {
    const stage = stageOf(v.level), counts = v.counts || {}, br = brain(stage, counts.chat || 0), owner = counts.owner || null;
    const mem = br.mem ? (await pool.query('SELECT text FROM memories WHERE user_id=$1 AND text LIKE \'Il connaît :%\' ORDER BY id DESC LIMIT $2', [id, br.mem])).rows.map((x) => x.text) : [];
    let hist = [], recalled = [];
    if (br.turns || br.recall) {
      const rows = (await pool.query('SELECT role, text FROM chat WHERE user_id=$1 ORDER BY id DESC LIMIT 200', [id])).rows;
      hist = rows.filter((r) => !TIMEQ.test(r.text) && !(r.role === 'assistant' && TIMEIN.test(r.text))).slice(0, br.turns * 2).reverse().map((r) => ({ role: r.role, content: cut(r.text, 140) }));
      if (br.recall && rows.length > br.turns * 2) { // souvenirs plus anciens qui ressemblent à ce qu'on vient de dire
        const q = WORDS(text), older = rows.slice(br.turns * 2).filter((r) => r.role === 'user');
        recalled = older.map((r) => ({ r, s: [...WORDS(r.text)].filter((w) => q.has(w)).length })).filter((x) => x.s > 0)
          .sort((a, b) => b.s - a.s).slice(0, br.recall).map((x) => x.r.text);
      }
    }
    return { stage, br, owner, system: systemPrompt(v, stage, br, owner, mem, recalled, tz), history: hist };
  }

  app.get('/api/vivi/ai/status', auth, wrap(async (req, res) => res.json({ server: await llmUp() })));

  // Contexte pour l'IA du téléphone (identique à celui du serveur)
  app.get('/api/vivi/ai/ctx', auth, wrap(async (req, res) => {
    const v = await infoOf(req.user.id);
    if (!v) return res.status(404).json({ error: 'Pas de VIVI' });
    const c = await context(req.user.id, v, String(req.query.q || ''), String(req.query.tz || ''));
    res.json({ system: c.system, history: c.history, tokens: c.br.tokens, egg: v.level <= 1 });
  }));

  // Parler à VIVI avec l'IA. body: {text} (serveur) ou {text, reply} (réponse calculée par le téléphone, vérifiée ici)
  // Même adresse que l'ancien « parler » : si l'IA ne peut pas répondre, l'ancien code (textes écrits) répond.
  app.post('/api/vivi/talk', auth, wrap(async (req, res, next) => {
    const text = String(req.body.text || '').trim().slice(0, 200);
    if (!text) return next();
    const v = await infoOf(req.user.id);
    if (!v || v.level <= 1 || !allowed(req.user.id) || !safe(text)) return next();
    let reply = null, from = 'serveur';
    if (req.body.reply != null) { reply = clean(req.body.reply); from = 'téléphone'; }
    else if (timeAnswer(text, String(req.body.tz || ''))) reply = timeAnswer(text, String(req.body.tz || ''));
    else if (await llmUp()) {
      try {
        const c = await context(req.user.id, v, text, String(req.body.tz || ''));
        reply = await ask([{ role: 'system', content: c.system }].concat(c.history, [{ role: 'user', content: text }]), c.br.tokens);
      } catch { reply = null; }
    }
    if (!reply) return next();
    const owner = ownerFrom(text);
    const out = await withVivi(req.user.id, (vv) => {
      const gain = cooldown(vv, 'lastTalk', 15e3) ? 1 : 0;
      vv.affection = clamp(vv.affection + 1);
      vv.counts = vv.counts || {}; vv.counts.chat = (vv.counts.chat || 0) + 1; if (owner) vv.counts.owner = owner;
      const levelUp = gain ? addXp(vv, gain) : false;
      return { ok: true, ai: true, from, message: reply, gain, levelUp, vivi: view(vv) };
    });
    if (!out) return res.status(404).json({ error: 'Pas de VIVI' });
    try {
      await pool.query('INSERT INTO chat(user_id, role, text) VALUES($1,$2,$3),($1,$4,$5)', [req.user.id, 'user', text, 'assistant', reply]);
      await pool.query('DELETE FROM chat WHERE user_id=$1 AND id < (SELECT COALESCE(MIN(id),0) FROM (SELECT id FROM chat WHERE user_id=$1 ORDER BY id DESC LIMIT 300) t)', [req.user.id]);
    } catch (e) { console.error('chat :', e.message); }
    res.json(out);
  }));
};
