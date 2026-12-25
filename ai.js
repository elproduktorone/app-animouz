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
function brain(stage, chats, nfacts) {
  const b = BASE[stage] == null ? 2 : BASE[stage];
  const bonus = Math.min(3, (chats >= 300 ? 3 : chats >= 100 ? 2 : chats >= 25 ? 1 : 0) + (nfacts >= 8 ? 1 : 0)); // plus on se parle, plus il est fin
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
  if (a.length >= 60 || (a.length && now - a[a.length - 1] < 800)) { rate.set(id, a); return false; }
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

function systemPrompt(v, stage, br, owner, mem, recalled, tz, facts) {
  return 'Tu es ' + v.name + ', un petit compagnon virtuel mignon qui parle français. Ton prénom est « ' + v.name + ' » : tu le reconnais quand on t’appelle. ' +
    'Attention : quand la personne dit « moi », « je » ou « mon », elle parle d’elle-même, jamais de toi ; ne confonds pas ton prénom et le sien. ' +
    (/^(moi|toi|je|tu|lui|elle|nous|vous)$/i.test(v.name) ? 'Ton prénom ressemble à un petit mot : « ' + v.name + ' » est TON prénom à toi, pas celui de la personne. ' : '') +
    (owner ? 'La personne qui s’occupe de toi s’appelle ' + owner + '. ' : 'Tu ne connais pas encore le prénom de la personne qui s’occupe de toi ; tu peux le lui demander gentiment. ') +
    STYLE[br.t] + ' ' + factsText(facts, owner) + needsText(v) + nowText(tz) + ' Tu réponds toujours gentiment, sans jamais parler de violence, de sexe, de drogue, de mort ni de sujets pour adultes. ' +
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


/* ---- Apprentissage continu : Animouz retient ce que la personne lui dit d'elle (goûts, animaux, préférences) ---- */
const clip = (x) => String(x || '').trim().replace(/^(le |la |les |l['’]|un |une |des |du |de la |de l['’])/i, '').replace(/[.!?,;:]+$/, '').trim();
const okFact = (x) => x && x.length >= 2 && x.length <= 28 && safe(x) && !/^(que|qu|ça|ca|tout|rien|moi|toi|pas|bien|mal)\b/i.test(x) && x.split(/\s+/).length <= 4;
function factsFrom(text) {
  const t = String(text || '').trim(), out = { likes: [], dislikes: [], fav: {}, has: [] }; let m;
  const re = /\bj['’]?(?:aime(?! pas)|adore|kiffe)\s+(?:bien\s+|beaucoup\s+)?([^.!?,;]{2,40})/gi;
  while ((m = re.exec(t))) { const raw = m[1].split(/\s+(?:et|mais|parce)\s+/i)[0].trim().replace(/[.!?,;:]+$/, ''); if (okFact(clip(raw))) out.likes.push(raw.toLowerCase()); }
  const rd = /\bje (?:n['’]aime pas|deteste|déteste|hais pas)\s+([^.!?,;]{2,40})/gi;
  while ((m = rd.exec(t))) { const raw = m[1].trim().replace(/[.!?,;:]+$/, ''); if (okFact(clip(raw))) out.dislikes.push(raw.toLowerCase()); }
  const rf = /\b(?:mon|ma|mes)\s+([a-zéèêàç ]{3,18}?)\s+pr[ée]f[ée]r[ée]e?s?\s+(?:c['’]est|est|sont)\s+([^.!?,;]{2,30})/gi;
  while ((m = rf.exec(t))) { const k = clip(m[1]).toLowerCase(), x = clip(m[2]); if (okFact(x) && k.length >= 3) out.fav[k] = x.toLowerCase(); }
  const rh = /\bj['’]?ai\s+(?:un|une|deux)\s+(chien|chat|lapin|poisson|hamster|cheval|oiseau|perroquet|tortue|cochon d['’]inde|frère|frere|sœur|soeur)(?:\s+(?:qui s['’]appelle|appelé|nommé)\s+([A-Za-zÀ-ÿ-]{2,15}))?/gi;
  while ((m = rh.exec(t))) { const x = m[1].toLowerCase() + (m[2] && safe(m[2]) ? ' (' + m[2] + ')' : ''); out.has.push(x); }
  return out;
}
function mergeFacts(old, nw) {
  const f = Object.assign({ likes: [], dislikes: [], fav: {}, has: [] }, old || {}); let added = 0;
  const add = (k) => (nw[k] || []).forEach((x) => { if (!f[k].includes(x)) { f[k].unshift(x); added++; } f[k] = f[k].slice(0, 12); });
  add('likes'); add('dislikes'); add('has');
  Object.keys(nw.fav || {}).forEach((k) => { if (f.fav[k] !== nw.fav[k]) { added++; f.fav = Object.assign({}, f.fav, { [k]: nw.fav[k] }); } });
  f.dislikes = f.dislikes.filter((x) => !f.likes.includes(x)); // le dernier avis gagne
  return { f, added };
}
function factsText(f, owner) {
  if (!f) return '';
  const a = [];
  if (f.likes && f.likes.length) a.push('elle aime ' + f.likes.slice(0, 6).join(', '));
  if (f.dislikes && f.dislikes.length) a.push('elle n’aime pas ' + f.dislikes.slice(0, 4).join(', '));
  Object.keys(f.fav || {}).slice(0, 5).forEach((k) => a.push('son ' + k + ' préféré : ' + f.fav[k]));
  if (f.has && f.has.length) a.push('elle a ' + f.has.slice(0, 4).join(', '));
  return a.length ? 'Ce que tu sais de ' + (owner || 'la personne') + ' : ' + a.join(' ; ') + '. Utilise-le naturellement, sans tout réciter. ' : '';
}
const needsText = (v) => {
  const a = [];
  if (v.satiety != null && v.satiety < 30) a.push('tu as faim'); if (v.energy != null && v.energy < 25) a.push('tu as sommeil');
  if (v.happiness != null && v.happiness < 30) a.push('tu es un peu triste'); if (v.health != null && v.health < 40) a.push('tu ne te sens pas bien');
  if (v.affection != null && v.affection > 80) a.push('tu adores la personne');
  return a.length ? 'En ce moment ' + a.join(' et ') + ' : cela peut se sentir dans ta réponse. ' : '';
};
const countFacts = (f) => f ? (f.likes || []).length + (f.dislikes || []).length + (f.has || []).length + Object.keys(f.fav || {}).length : 0;
const pk = (a) => a[Math.floor(Math.random() * a.length)];
// Réponses calculées (sans IA externe) : elles utilisent le prénom, les goûts retenus, les besoins et l'âge.
function ruleReply(text, v, stage, owner, f, mem) {
  const t = String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), n = owner || '', has = (re) => re.test(t);
  const baby = stage === 'bébé', kid = stage === 'enfant';
  const say = (b, k, o) => (baby ? b : kid ? k : o);
  if (has(/\b(salut|bonjour|coucou|hello|bonsoir|hey)\b/)) return pk([say('Ba ba ' + (n || 'toi') + ' !', 'Coucou' + (n ? ' ' + n : '') + ' !', 'Salut' + (n ? ' ' + n : '') + ', content de te voir !'), say('Mimi !', 'Youpi, te voilà !', 'Hey ! Alors, quoi de neuf ?')]);
  if (has(/(ca va|comment vas|comment tu vas|la forme|tu vas bien)/)) {
    if (v.satiety < 30) return say('Miam ? Ba… faim !', 'J’ai un peu faim, tu as une pomme ?', 'Ça va, mais j’ai un petit creux.');
    if (v.energy < 25) return say('Dodo… mimi.', 'Je suis fatigué, je ferais bien un dodo.', 'Un peu fatigué, honnêtement.');
    if (v.happiness < 30) return say('Bou… ba.', 'Je suis un peu triste… on joue ?', 'Pas top, j’aurais besoin d’un câlin.');
    return say('Ba ! Bien !', 'Ça va super bien, merci !', 'Très bien, et toi' + (n ? ' ' + n : '') + ' ?');
  }
  if (has(/(comment (tu )?t.?appelle|ton (prenom|nom)|qui es.tu)/)) return say('' + v.name + ' !', 'Moi, c’est ' + v.name + ' !', 'Je m’appelle ' + v.name + ', et toi' + (n ? ', ' + n + ', tu le sais déjà' : ' ?') + ' !');
  if (has(/(je t.?aime|t.?es (gentil|mignon|beau|super|genial)|bravo)/)) return say('Mimi ! Ba !', 'Moi aussi, je t’aime fort !', 'Merci, ça me touche vraiment' + (n ? ', ' + n : '') + ' !');
  if (has(/(merci)/)) return say('Ba !', 'De rien !', 'Avec plaisir !');
  if (has(/(tu aimes|tu préfères|tu preferes|ton prefere|ta couleur|ton jeu)/)) return say('Miam ! Ba !', 'J’aime jouer et manger des pommes !', 'J’aime les câlins, jouer, et apprendre de nouveaux mots avec toi.');
  if (has(/(tu manges|faim|mange)/) && v.satiety < 40) return say('Miam miam !', 'Oui, j’ai faim !', 'Oui, un en-cas ne serait pas de refus.');
  if (has(/(dors|dodo|sommeil|fatigu)/)) return say('Dodo…', 'Je veux bien faire un dodo.', 'Un peu de repos me ferait du bien.');
  if (has(/(on joue|jouer|jeu|amuse)/)) return say('Hi hi ! Jouer !', 'Oh oui, on joue !', 'Avec plaisir, qu’est-ce que tu proposes ?');
  if (has(/(apprend|lecon|mot)/)) return say('Ba ! Mot !', 'Oh oui, apprends-moi un mot !', 'Je suis partant : apprends-moi quelque chose de nouveau.');
  if (f && f.likes && f.likes.length && Math.random() < .45) return say('Mimi ' + f.likes[0] + ' !', 'Tu aimes ' + (/^(le|la|les|l['’]|un|une|des|du)\b/.test(f.likes[0]) ? '' : '') + f.likes[0] + ', je m’en souviens !', 'Au fait, tu aimes ' + f.likes[0] + ', non ? J’y repensais.');
  if (f && f.has && f.has.length && Math.random() < .3) return say('Ba ' + f.has[0].split(' ')[0] + ' !', 'Comment va ton ' + f.has[0] + ' ?', 'Et ton ' + f.has[0] + ', il va bien ?');
  if (mem && mem.length && Math.random() < .35) return say('Ba ! Mot !', 'Je sais encore : ' + mem[0].replace(/^Il connaît : /, '') + ' !', 'Je repense à ce qu’on a appris : ' + mem[0].replace(/^Il connaît : /, '') + '.');
  if (/\?\s*$/.test(String(text))) return say('Hein ? Ba ?', 'Hmm, je ne sais pas… tu m’expliques ?', 'Bonne question ! Je ne suis pas sûr, tu en penses quoi ?');
  return pk([say('Ba ba !', 'Raconte-moi encore !', 'Intéressant, dis-m’en plus.'), say('Mimi !', 'Oh, je ne savais pas !', 'Je retiens ça' + (n ? ', ' + n : '') + '.')]);
}

module.exports = function mountAI({ app, auth, wrap, pool, withVivi, stageOf, view, cooldown, addXp, clamp }) {
  const initChat = (n) => pool.query('CREATE TABLE IF NOT EXISTS chat(id BIGSERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL, text TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())')
    .then(() => pool.query('CREATE INDEX IF NOT EXISTS chat_user_idx ON chat(user_id, id DESC)')).catch((e) => { if (n < 20) setTimeout(() => initChat(n + 1), 2000); else console.error('chat :', e.message); }); // réessaie : la table users peut ne pas encore exister au tout premier démarrage
  initChat(0);

  const infoOf = async (id) => { const r = await pool.query('SELECT name, level, counts, satiety, energy, happiness, health, affection FROM vivis WHERE user_id=$1', [id]); return r.rows[0] || null; };

  // Tout ce que l'Animouz « a en tête » avant de répondre (même contexte pour le serveur et pour le téléphone)
  async function context(id, v, text, tz) {
    const stage = stageOf(v.level), counts = v.counts || {}, br = brain(stage, counts.chat || 0, countFacts(counts.facts)), owner = counts.owner || null;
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
    return { stage, br, owner, system: systemPrompt(v, stage, br, owner, mem, recalled, tz, counts.facts), history: hist, mem, facts: counts.facts };
  }

  app.get('/api/vivi/ai/status', auth, wrap(async (req, res) => res.json({ server: await llmUp() })));

  // Contexte pour l'IA du téléphone (identique à celui du serveur)
  app.get('/api/vivi/ai/ctx', auth, wrap(async (req, res) => {
    const v = await infoOf(req.user.id);
    if (!v) return res.status(404).json({ error: 'Pas d’Animouz' });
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
    let ctxd = null;
    if (!reply) { try { ctxd = await context(req.user.id, v, text, String(req.body.tz || '')); reply = ruleReply(text, v, ctxd.stage, ctxd.owner, ctxd.facts, ctxd.mem); from = 'calcul'; } catch { return next(); } }
    if (!reply) return next();
    const owner = ownerFrom(text), nf = factsFrom(text);
    let learnedNow = 0;
    const out = await withVivi(req.user.id, (vv) => {
      const gain = cooldown(vv, 'lastTalk', 15e3) ? 1 : 0;
      vv.affection = clamp(vv.affection + 1);
      vv.counts = vv.counts || {}; vv.counts.chat = (vv.counts.chat || 0) + 1; if (owner) vv.counts.owner = owner;
      const mf = mergeFacts(vv.counts.facts, nf); vv.counts.facts = mf.f; learnedNow = mf.added;
      const levelUp = gain ? addXp(vv, gain) : false;
      return { ok: true, ai: true, from, message: reply, gain, levelUp, learnedNow, vivi: view(vv) };
    });
    if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
    try {
      await pool.query('INSERT INTO chat(user_id, role, text) VALUES($1,$2,$3),($1,$4,$5)', [req.user.id, 'user', text, 'assistant', reply]);
      await pool.query('DELETE FROM chat WHERE user_id=$1 AND id < (SELECT COALESCE(MIN(id),0) FROM (SELECT id FROM chat WHERE user_id=$1 ORDER BY id DESC LIMIT 300) t)', [req.user.id]);
    } catch (e) { console.error('chat :', e.message); }
    res.json(out);
  }));
};
