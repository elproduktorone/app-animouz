'use strict';
// VIVI - serveur : API + fichiers statiques de la PWA
const express = require('express');
const { Pool } = require('pg');
const crypto = require('crypto');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

/* ---------- Schéma ---------- */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, pass_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions(
  token_hash TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS vivis(
  id SERIAL PRIMARY KEY, user_id INT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, color TEXT NOT NULL,
  satiety REAL NOT NULL DEFAULT 70, energy REAL NOT NULL DEFAULT 80,
  happiness REAL NOT NULL DEFAULT 70, health REAL NOT NULL DEFAULT 100,
  affection REAL NOT NULL DEFAULT 20, xp INT NOT NULL DEFAULT 0, level INT NOT NULL DEFAULT 1,
  counts JSONB NOT NULL DEFAULT '{}',
  born_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS memories(
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS memories_user ON memories(user_id, id DESC);
CREATE TABLE IF NOT EXISTS game_scores(
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, game TEXT NOT NULL,
  best INT NOT NULL DEFAULT 0, plays INT NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id, game));
CREATE INDEX IF NOT EXISTS game_scores_best ON game_scores(game, best DESC);
CREATE TABLE IF NOT EXISTS skills(
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, module TEXT NOT NULL, lesson TEXT NOT NULL,
  ok INT NOT NULL DEFAULT 0, tries INT NOT NULL DEFAULT 0, done BOOLEAN NOT NULL DEFAULT false, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id, module, lesson));
CREATE TABLE IF NOT EXISTS events(
  id BIGSERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS presence(
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, sec REAL NOT NULL DEFAULT 0, PRIMARY KEY(user_id, day));
`;

/* ---------- Sécurité de base ---------- */
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co; manifest-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  });
  next();
});
app.use(express.json({ limit: '10kb' }));
// Protection CSRF : pour les requêtes qui modifient, l'origine doit être notre site
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin) {
    try {
      if (new URL(req.headers.origin).host !== req.headers.host) return res.status(403).json({ error: 'Origine refusée' });
    } catch { return res.status(403).json({ error: 'Origine refusée' }); }
  }
  next();
});

const attempts = new Map();
function rateLimit(req, res, next) {
  const k = req.ip, now = Date.now();
  const a = attempts.get(k) || { n: 0, t: now };
  if (now - a.t > 15 * 60e3) { a.n = 0; a.t = now; }
  a.n++; attempts.set(k, a);
  if (a.n > 20) return res.status(429).json({ error: 'Trop de tentatives, réessaie dans 15 minutes.' });
  next();
}

/* ---------- Mots de passe et sessions ---------- */
const scrypt = (pw, salt) => new Promise((ok, ko) =>
  crypto.scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? ko(e) : ok(k))));
async function hashPw(pw) {
  const salt = crypto.randomBytes(16);
  return salt.toString('hex') + ':' + (await scrypt(pw, salt)).toString('hex');
}
async function verifyPw(pw, stored) {
  const [s, k] = stored.split(':');
  const h = await scrypt(pw, Buffer.from(s, 'hex'));
  const kb = Buffer.from(k, 'hex');
  return h.length === kb.length && crypto.timingSafeEqual(h, kb);
}
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const SESSION_DAYS = 30;

async function startSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await pool.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '" + SESSION_DAYS + " days')", [sha(token), userId]);
  res.append('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${req.secure ? '; Secure' : ''}`);
}
function clearCookie(req, res) {
  res.append('Set-Cookie', `sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${req.secure ? '; Secure' : ''}`);
}
function getCookie(req, name) {
  const m = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(name + '='));
  return m ? m.slice(name.length + 1) : null;
}
async function auth(req, res, next) {
  try {
    const t = getCookie(req, 'sid');
    if (!t || !/^[0-9a-f]{64}$/.test(t)) return res.status(401).json({ error: 'Non connecté' });
    const r = await pool.query(
      'SELECT u.id, u.email, s.token_hash FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()', [sha(t)]);
    if (!r.rows[0]) return res.status(401).json({ error: 'Non connecté' });
    req.user = r.rows[0];
    next();
  } catch (e) { next(e); }
}

/* ---------- Logique du jeu ---------- */
const COLORS = ['#ff8fab', '#ffb703', '#8ecae6', '#95d5b2', '#cdb4db', '#ff9770'];
const clamp = (x, a = 0, b = 100) => Math.min(b, Math.max(a, x));
const dec = (x, r, floor) => (x <= floor ? x : Math.max(floor, x - r));
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// Les besoins évoluent avec le temps écoulé (calculé à la lecture, plafonné à 48 h).
// VIVI ne meurt jamais : les valeurs ont des planchers et il redevient joyeux avec des soins.
function applyTime(v, now) {
  const h = clamp((now - new Date(v.updated_at).getTime()) / 36e5, 0, 48);
  if (h > 0.0005 && v.level <= 1) {
    // Dans son œuf, VIVI n'a pas de besoins : seule sa humeur remonte doucement.
    if (v.happiness < 70) v.happiness = Math.min(70, v.happiness + 2 * h);
  } else if (h > 0.0005) {
    const bad = (v.satiety < 25) + (v.energy < 20) + (v.happiness < 20);
    v.satiety = dec(v.satiety, 15 * h, 10);
    v.happiness = dec(v.happiness, 7.5 * h, 10);
    v.energy = dec(v.energy, 3.75 * h, 10);
    v.health = bad ? dec(v.health, 5.25 * bad * h, 20) : Math.min(100, v.health + 1.5 * h);
    v.affection = dec(v.affection, 3.9 * h, 0);
    if (v.health > 40 && Math.random() < 0.0417 * h) v.health = 18 + Math.random() * 14; // maladie soudaine
  }
  v.updated_at = new Date(now);
}
const xpNeeded = (lvl) => 30 * lvl;
const eraOf = (l) => (l >= 20 ? 'vieillard' : stageOf(l));
function stageOf(l) { return l <= 1 ? 'œuf' : l <= 4 ? 'bébé' : l <= 7 ? 'enfant' : l <= 11 ? 'adolescent' : 'adulte'; }
function moodOf(v) {
  if (v.level <= 1) return v.happiness < 30 ? 'triste' : 'content';
  if (v.health < 35) return 'malade';
  if (v.satiety < 25) return 'affamé';
  if (v.energy < 20) return 'fatigué';
  if (v.happiness < 30) return 'triste';
  if (v.happiness > 75 && v.satiety > 50) return 'joyeux';
  return 'content';
}
const BADGES = [
  ['premier-repas', '🍎 Premier repas', (v) => (v.counts.feed || 0) >= 1],
  ['joueur', '🎲 Petit joueur (5 jeux)', (v) => (v.counts.play || 0) >= 5],
  ['calin', '💗 Câlin (10 caresses)', (v) => (v.counts.pet || 0) >= 10],
  ['dodo', '🌙 Bon dormeur (3 siestes)', (v) => (v.counts.sleep || 0) >= 3],
  ['memoire', '📖 Élève (3 choses apprises)', (v) => (v.counts.learn || 0) >= 3],
  ['soigneur', '🩹 Bon soigneur', (v) => (v.counts.heal || 0) >= 1],
  ['niveau3', '⭐ Niveau 3', (v) => v.level >= 3],
  ['niveau6', '👑 Niveau 6', (v) => v.level >= 6]
];
const goodTz = (z) => { try { if (typeof z === 'string' && z.length < 60) { new Intl.DateTimeFormat('fr-CA', { timeZone: z }); return z; } } catch (e) {} return null; };
const dayKey = (z) => new Date().toLocaleDateString('fr-CA', { timeZone: goodTz(z) || 'Europe/Paris' });
const addPresence = (c, uid, day, sec) => c.query('INSERT INTO presence(user_id,day,sec) VALUES($1,$2,$3) ON CONFLICT (user_id,day) DO UPDATE SET sec=presence.sec+$3', [uid, day, sec]);
function view(v) {
  return {
    name: v.name, color: v.color,
    satiety: Math.round(v.satiety), energy: Math.round(v.energy), happiness: Math.round(v.happiness),
    health: Math.round(v.health), affection: Math.round(v.affection),
    xp: v.xp, xpNext: xpNeeded(v.level), level: v.level, stage: stageOf(v.level), mood: moodOf(v),
    ageHours: Math.floor((Date.now() - new Date(v.born_at).getTime()) / 36e5),
    ageSec: Math.floor((Date.now() - new Date(v.born_at).getTime()) / 1000),
    totalSec: Math.floor(v.counts.total || 0),
    todaySec: v.counts.day === dayKey(v.counts.tz) ? Math.floor(v.counts.today || 0) : 0,
    badges: BADGES.filter((b) => b[2](v)).map((b) => ({ id: b[0], label: b[1] })),
    coins: coinsOf(v), acc: shopAcc(v), cust: custOf(v)
  };
}
function cooldown(v, key, ms) {
  const now = Date.now();
  if (now - (v.counts[key] || 0) < ms) return false;
  v.counts[key] = now; return true;
}
function addXp(v, n) {
  let up = false;
  v.xp += n;
  while (v.xp >= xpNeeded(v.level)) { v.xp -= xpNeeded(v.level); v.level++; up = true; }
  return up;
}

// Chaque action a plusieurs objets au choix (comme dans un jeu de compagnie) : aliments, jeux, façons de le taquiner...
// fx = variation des jauges ; xp = expérience ; max = énergie maximale pour dormir ; egg = utilisable quand VIVI est encore un œuf.
const I = (e, n, o) => Object.assign({ e, n }, o);
const ITEMS = {
  feed: {
    pomme: I('🍎', 'Pomme', { fx: { satiety: 20, happiness: 2 }, xp: 3, msgs: ['Croc ! Une pomme, miam !', 'Merci pour la pomme !'] }),
    carotte: I('🥕', 'Carotte', { fx: { satiety: 18, health: 4 }, xp: 3, msgs: ['Croc croc, c’est bon pour la santé !', 'Une carotte ! Je vais voir dans le noir !'] }),
    pizza: I('🍕', 'Pizza', { fx: { satiety: 35, happiness: 6, energy: -4 }, xp: 5, msgs: ['Miam, une pizza !', 'Hmmm, ça c’est trop bon !'] }),
    gateau: I('🍰', 'Gâteau', { fx: { satiety: 25, happiness: 12, health: -3 }, xp: 4, msgs: ['Un gâteau ! Délicieux, mais très sucré…', 'Miam, de la crème !'] }),
    glace: I('🍦', 'Glace', { fx: { satiety: 14, happiness: 10 }, xp: 4, msgs: ['Brrr, c’est froid mais tellement bon !'] }),
    poisson: I('🐟', 'Poisson', { fx: { satiety: 28, happiness: 4 }, xp: 5, msgs: ['Un poisson ! Quel festin !'] }),
    soupe: I('🍲', 'Soupe', { fx: { satiety: 30, health: 5 }, xp: 4, msgs: ['Slurp… ça réchauffe !'] }),
    piment: I('🌶️', 'Piment', { fx: { satiety: 10, happiness: -4 }, xp: 3, react: 'pleurs', msgs: ['Aïe, ça pique ! De l’eau !'] })
  },
  play: {
    ballon: I('⚽', 'Ballon', { game: 'ball', fx: { energy: -8, happiness: 14, satiety: -4 }, xp: 8, msgs: ['Gooool !', 'Passe-moi le ballon !'] }),
    cache: I('🙈', 'Cache-cache', { game: 'hide', fx: { energy: -5, happiness: 11, satiety: -3 }, xp: 7, msgs: ['Coucou, tu m’as trouvé !', 'Je me cache… tu ne me vois pas !'] }),
    danse: I('💃', 'Danse', { game: 'dance', fx: { energy: -9, happiness: 16, satiety: -5 }, xp: 9, msgs: ['Youpi, on danse !', 'Regarde mes pas de danse !'] }),
    puzzle: I('🧩', 'Puzzle', { game: 'puzzle', fx: { energy: -3, happiness: 9, satiety: -2 }, xp: 8, msgs: ['J’ai trouvé la bonne pièce !', 'Encore un puzzle !'] }),
    trampoline: I('🤸', 'Trampoline', { game: 'jump', fx: { energy: -13, happiness: 20, satiety: -6 }, xp: 11, msgs: ['Boing boing boing !', 'Je vole !'] }),
    cerfvolant: I('🪁', 'Cerf-volant', { game: 'kite', fx: { energy: -7, happiness: 13, satiety: -4 }, xp: 8, msgs: ['Regarde comme il vole haut !'] }),
    labyrinthe: I('🧭', 'Labyrinthe', { game: 'maze', fx: { energy: -6, happiness: 16, satiety: -3 }, xp: 10, msgs: ['J’ai trouvé la sortie !', 'Quel labyrinthe !'] }),
    course: I('🏃', 'Course', { game: 'run', fx: { energy: -8, happiness: 18, satiety: -5 }, xp: 11, msgs: ['Hop, hop, j’ai tout sauté !', 'Quelle course !'] }),
    arene: I('🏟️', 'Arène', { game: 'arena', fx: { energy: -7, happiness: 18, satiety: -4 }, xp: 12, msgs: ['Quel match !', 'Bien joué !'] }),
    bulles: I('🫧', 'Bulles', { game: 'bubble', fx: { energy: -3, happiness: 10, satiety: -2 }, xp: 6, msgs: ['Pop ! Pop ! Pop !', 'Oh, les jolies bulles !'] })
  },
  sleep: {
    sieste: I('😴', 'Sieste', { fx: { energy: 25, happiness: 2, satiety: -3 }, xp: 4, max: 85, msgs: ['Zzz… une petite sieste, ça fait du bien.'] }),
    nuit: I('🌙', 'Toute la nuit', { fx: { energy: 50, happiness: 3, satiety: -8 }, xp: 6, max: 55, msgs: ['Quelle belle nuit ! Je suis en pleine forme.'] }),
    berceuse: I('🎵', 'Berceuse', { fx: { energy: 30, happiness: 4 }, xp: 5, max: 80, msgs: ['Lalala… Zzz…', 'Cette berceuse est si douce…'] }),
    doudou: I('🧸', 'Avec son doudou', { fx: { energy: 28, affection: 4 }, xp: 5, max: 85, msgs: ['Je dors avec mon doudou… Zzz…'] })
  },
  pet: {
    main: I('🤚', 'Caresse', { fx: { affection: 5, happiness: 5 }, xp: 2, egg: true, msgs: ['Hihi, ça chatouille !', 'J’adore les câlins !', 'Tu es gentil(le) !'], egm: ['L’œuf est tout chaud sous ta main.', 'L’œuf vibre doucement…'] }),
    bisou: I('💋', 'Bisou', { fx: { affection: 8, happiness: 4 }, xp: 2, egg: true, msgs: ['Mouah ! Un gros bisou !', 'Je t’aime !'], egm: ['L’œuf semble tout rose et heureux.'] }),
    chatouilles: I('🪶', 'Chatouilles', { fx: { happiness: 9, affection: 2 }, xp: 2, react: 'rire', msgs: ['Arrête, ça chatouille trop !'] }),
    massage: I('💆', 'Massage', { fx: { happiness: 6, affection: 4, energy: 4 }, xp: 2, msgs: ['Aaah… quel bien-être…'] }),
    gratouilles: I('🐾', 'Gratouilles', { fx: { affection: 6, happiness: 6 }, xp: 2, msgs: ['Oh oui, juste là, c’est parfait !'] })
  },
  heal: {
    pansement: I('🩹', 'Pansement', { fx: { health: 15, happiness: 1 }, xp: 3, msgs: ['Merci, je me sens mieux !', 'Ouf, ça va déjà mieux.'] }),
    sirop: I('🧴', 'Sirop', { fx: { health: 30, happiness: -3 }, xp: 4, react: 'yeux', msgs: ['Beurk, c’est amer… mais ça aide !'] }),
    vitamine: I('💊', 'Vitamine', { fx: { health: 22 }, xp: 3, msgs: ['Une vitamine ! Je sens la forme revenir.'] }),
    docteur: I('🩺', 'Câlin du docteur', { fx: { health: 18, happiness: 4 }, xp: 3, msgs: ['Docteur, je me sens mieux avec vous !'] })
  },
  cover: {
    couverture: I('🧸', 'Couverture', { fx: { happiness: 8, affection: 3, energy: 10 }, xp: 6, egg: true, msgs: ['Mmh, c’est tout chaud !', 'Merci pour la couverture !'], egm: ['L’œuf est bien au chaud sous sa couverture.', 'L’œuf semble apaisé…'] }),
    plaid: I('⭐', 'Plaid étoilé', { fx: { happiness: 9, affection: 3, energy: 8 }, xp: 6, egg: true, msgs: ['Un plaid plein d’étoiles, trop joli !'], egm: ['L’œuf scintille sous les étoiles.'] }),
    bouillotte: I('♨️', 'Bouillotte', { fx: { happiness: 7, affection: 4, energy: 12 }, xp: 6, egg: true, msgs: ['Une bouillotte chaude, quel bonheur !'], egm: ['L’œuf se réchauffe doucement.'] })
  },
  hit: { // frapper ne rapporte jamais d'XP : Animouz est moins heureux et moins affectueux (sauf les jeux rigolos)
    main: I('👋', 'Tape', { fx: { happiness: -8, affection: -4, health: -4, satiety: -3 }, xp: 0, egg: true, msgs: ['Aïe !', 'Ouille !'], egm: ['Toc ! L’œuf semble inquiet.'] }),
    balle: I('🏀', 'Balle', { fx: { happiness: -8, affection: -4, health: -4, satiety: -3 }, xp: 0, egg: true, msgs: ['Aïe !', 'Ouille !'], egm: ['Boing ! L’œuf tremble…'] }),
    gant: I('🥊', 'Gant de boxe', { fx: { happiness: -12, affection: -6, health: -7, satiety: -5 }, xp: 0, egg: true, msgs: ['Ouille, ça fait mal !', 'Pas drôle du tout !'], egm: ['L’œuf tremble… il n’a pas aimé.'] }),
    poele: I('🍳', 'Poêle', { fx: { happiness: -15, affection: -8, health: -9, satiety: -6 }, xp: 0, egg: true, react: 'pleurs', msgs: ['Aïe !'], egm: ['Bong ! L’œuf résonne et tremble.'] }),
    coussin: I('☁️', 'Coussin', { fx: { happiness: 4, affection: -1, satiety: -2 }, xp: 0, egg: true, react: 'rire', msgs: ['Bataille de coussins !'], egm: ['Pouf ! L’œuf rebondit doucement.'] }),
    marteau: I('🔨', 'Marteau en mousse', { fx: { happiness: -2, affection: -1, satiety: -2 }, xp: 0, egg: true, react: 'rire', msgs: ['Ça chatouille !'], egm: ['Pouet ! L’œuf se balance.'] }),
    tarte: I('🥧', 'Tarte à la crème', { fx: { happiness: 3, affection: -1, satiety: -2 }, xp: 0, egg: true, react: 'rire', msgs: ['J’ai de la crème partout !'], egm: ['Splaf ! L’œuf est tout crémeux.'] })
  }
};
function doAction(v, type, it) {
  const egg = v.level <= 1;
  if (type === 'feed' && v.satiety > 92) return { ok: false, msg: 'Je n’ai plus faim, merci !' };
  if (type === 'play') {
    if (v.energy < Math.max(15, -(it.fx.energy || 0))) return { ok: false, msg: 'Je suis trop fatigué pour jouer… une petite sieste ?' };
    if (v.satiety < 10) return { ok: false, msg: 'J’ai trop faim pour jouer…' };
  }
  if (type === 'sleep' && v.energy > it.max) return { ok: false, msg: 'Je n’ai pas assez sommeil pour ça, jouons plutôt !' };
  if (type === 'heal' && v.health > 90) return { ok: false, msg: 'Je suis en pleine forme, merci !' };
  if (type === 'cover' && !cooldown(v, 'lastCover', 30e3)) return { ok: false, msg: egg ? 'Il a déjà bien chaud, laisse-le se reposer un peu.' : 'Je suis déjà bien au chaud, merci !' };
  let xp = it.xp || 0;
  if (type === 'pet') { if (!cooldown(v, 'lastPet', 20e3)) xp = 0; else if (egg) xp = 3; }
  for (const k of Object.keys(it.fx)) { if (egg && k !== 'happiness' && k !== 'affection') continue; v[k] = clamp(v[k] + it.fx[k]); }
  return { ok: true, xp, msg: pick(egg && it.egm ? it.egm : it.msgs), reaction: egg ? undefined : it.react };
}

async function withVivi(userId, fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query('SELECT * FROM vivis WHERE user_id=$1 FOR UPDATE', [userId]);
    const v = r.rows[0];
    if (!v) { await c.query('ROLLBACK'); return null; }
    const prevSeen = new Date(v.last_seen_at).getTime();
    applyTime(v, Date.now());
    { const k = dayKey((v.counts || {}).tz), gap = (Date.now() - prevSeen) / 1000; v.counts = v.counts || {}; if (v.counts.day !== k) { v.counts.day = k; v.counts.today = 0; } v._cg = gap > 0 && gap <= 40 ? gap : 0; if (gap > 0 && gap <= 40) { v.counts.today = (v.counts.today || 0) + gap; v.counts.total = (v.counts.total || 0) + gap; await addPresence(c, userId, k, gap); } }
    const out = await fn(v, c, prevSeen);
    await c.query(
      'UPDATE vivis SET satiety=$2,energy=$3,happiness=$4,health=$5,affection=$6,xp=$7,level=$8,counts=$9,updated_at=$10,last_seen_at=now() WHERE id=$1',
      [v.id, v.satiety, v.energy, v.happiness, v.health, v.affection, v.xp, v.level, v.counts, v.updated_at]);
    await c.query('COMMIT');
    return out;
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/* ---------- Routes : compte ---------- */
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
app.post('/api/register', rateLimit, wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const pw = String(req.body.password || '');
  if (!EMAIL_RE.test(email) || email.length > 254) return res.status(400).json({ error: 'E-mail invalide.' });
  if (pw.length < 8 || pw.length > 200) return res.status(400).json({ error: 'Le mot de passe doit faire au moins 8 caractères.' });
  const ex = await pool.query('SELECT 1 FROM users WHERE email=$1', [email]);
  if (ex.rows[0]) return res.status(409).json({ error: 'Un compte existe déjà avec cet e-mail.' });
  const r = await pool.query('INSERT INTO users(email,pass_hash) VALUES($1,$2) RETURNING id', [email, await hashPw(pw)]);
  await startSession(req, res, r.rows[0].id);
  res.json({ user: { email } });
}));
app.post('/api/login', rateLimit, wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const pw = String(req.body.password || '');
  const r = await pool.query('SELECT id, pass_hash FROM users WHERE email=$1', [email]);
  const u = r.rows[0];
  const ok = u ? await verifyPw(pw, u.pass_hash) : (await scrypt(pw.slice(0, 200), Buffer.alloc(16)), false);
  if (!ok) return res.status(401).json({ error: 'E-mail ou mot de passe incorrect.' });
  await startSession(req, res, u.id);
  res.json({ user: { email } });
}));
app.post('/api/logout', wrap(async (req, res) => {
  const t = getCookie(req, 'sid');
  if (t) await pool.query('DELETE FROM sessions WHERE token_hash=$1', [sha(t)]);
  clearCookie(req, res);
  res.json({ ok: true });
}));
app.get('/api/me', auth, (req, res) => res.json({ user: { email: req.user.email } }));
app.delete('/api/account', auth, wrap(async (req, res) => {
  const r = await pool.query('SELECT pass_hash FROM users WHERE id=$1', [req.user.id]);
  if (!(await verifyPw(String(req.body.password || ''), r.rows[0].pass_hash))) return res.status(401).json({ error: 'Mot de passe incorrect.' });
  await pool.query('DELETE FROM users WHERE id=$1', [req.user.id]); // supprime tout en cascade
  clearCookie(req, res);
  res.json({ ok: true });
}));

/* ---------- Routes : VIVI ---------- */
async function recentMemories(userId) {
  const r = await pool.query('SELECT text, created_at FROM memories WHERE user_id=$1 ORDER BY id DESC LIMIT 5', [userId]);
  return r.rows;
}
app.post('/api/vivi', auth, wrap(async (req, res) => {
  const name = String(req.body.name || '').trim().replace(/\s+/g, ' ');
  const color = String(req.body.color || '');
  if (name.length < 1 || name.length > 15) return res.status(400).json({ error: 'Le nom doit faire entre 1 et 15 caractères.' });
  if (!COLORS.includes(color)) return res.status(400).json({ error: 'Couleur invalide.' });
  const r = await pool.query('INSERT INTO vivis(user_id,name,color) VALUES($1,$2,$3) ON CONFLICT (user_id) DO NOTHING RETURNING id', [req.user.id, name, color]);
  if (!r.rows[0]) return res.status(409).json({ error: 'Tu as déjà un Animouz.' });
  res.json({ ok: true });
}));
app.get('/api/vivi', auth, wrap(async (req, res) => {
  const out = await withVivi(req.user.id, (v, c, prevSeen) => {
    const away = (Date.now() - prevSeen) / 36e5;
    let message = null;
    if (away >= 2) message = pick(['Tu m’as manqué…', 'Te revoilà ! Tu m’as manqué !']);
    if (moodOf(v) === 'malade') message = 'Je ne me sens pas très bien.';
    return { vivi: view(v), message };
  });
  if (!out) return res.json({ vivi: null });
  out.memories = await recentMemories(req.user.id);
  res.json(out);
}));
// Records des mini-jeux : meilleur score de chaque VIVI, visible par tous (seul le nom du VIVI est affiché).
const GAME_IDS = ['ball', 'hide', 'dance', 'puzzle', 'jump', 'kite', 'bubble', 'maze', 'run', 'tennis', 'amaze', 'sumo', 'candy', 'tennis2', 'quiz'];
async function gameBoard(game, uid) {
  const top = await pool.query('SELECT g.user_id, g.best, v.name FROM game_scores g JOIN vivis v ON v.user_id=g.user_id WHERE g.game=$1 AND g.best>0 ORDER BY g.best DESC, g.updated_at ASC LIMIT 10', [game]);
  const me = await pool.query('SELECT best, plays, (SELECT count(*)+1 FROM game_scores WHERE game=$1 AND best>g.best) AS rank, (SELECT count(*) FROM game_scores WHERE game=$1 AND best>0) AS total FROM game_scores g WHERE game=$1 AND user_id=$2', [game, uid]);
  const m = me.rows[0];
  return { top: top.rows.map((r) => ({ name: r.name, score: r.best, me: r.user_id === uid })), me: m ? { best: m.best, plays: m.plays, rank: Number(m.rank), total: Number(m.total) } : null };
}
app.post('/api/games/score', auth, wrap(async (req, res) => {
  const game = String(req.body.game || ''), score = Math.floor(Number(req.body.score));
  if (!GAME_IDS.includes(game) || !Number.isFinite(score) || score < 0 || score > 99999) return res.status(400).json({ error: 'Score invalide' });
  const v = await pool.query('SELECT 1 FROM vivis WHERE user_id=$1', [req.user.id]);
  if (!v.rows[0]) return res.status(404).json({ error: 'Pas d’Animouz' });
  const old = await pool.query('SELECT best FROM game_scores WHERE user_id=$1 AND game=$2', [req.user.id, game]);
  const prev = old.rows[0] ? old.rows[0].best : 0;
  const rb = old.rows[0] ? Number((await pool.query('SELECT count(*)+1 AS r FROM game_scores WHERE game=$1 AND best>$2', [game, prev])).rows[0].r) : null;
  await pool.query('INSERT INTO game_scores(user_id,game,best,plays) VALUES($1,$2,$3,1) ON CONFLICT (user_id,game) DO UPDATE SET plays=game_scores.plays+1, best=GREATEST(game_scores.best,$3), updated_at=CASE WHEN $3>game_scores.best THEN now() ELSE game_scores.updated_at END', [req.user.id, game, score]);
  const board = await gameBoard(game, req.user.id);
  let want = 0; const why = [];
  if (score > prev && score > 0) {
    if (prev === 0) want += 2;
    else {
      want += 4; why.push('record battu');
      const ra = board.me ? board.me.rank : 0;
      if (rb && ra && ra < rb) { want += 3; why.push('tu montes au classement'); }
      if (ra === 1 && rb !== 1 && board.me.total >= 2) { want += 6; why.push('n°1 !'); }
    }
  }
  let gain = 0;
  if (want) { try { gain = (await require('./coins').award(pool, req.user.id, want, game, { cool: 0 })).gained; } catch (e) { console.error('pièces', e.message); } }
  res.json(Object.assign({ record: score > prev, gain, gainWhy: why.join(', ') }, board));
}));
app.get('/api/games/top', auth, wrap(async (req, res) => {
  const game = String(req.query.game || '');
  if (!GAME_IDS.includes(game)) return res.status(400).json({ error: 'Jeu inconnu' });
  res.json(await gameBoard(game, req.user.id));
}));
// Battement de cœur : compte le temps réellement passé avec VIVI aujourd'hui (application ouverte et visible).
app.post('/api/vivi/ping', auth, wrap(async (req, res) => {
  const out = await withVivi(req.user.id, async (v, c) => {
    const tz = goodTz(req.body && req.body.tz); if (tz) v.counts.tz = tz;
    const off = Array.isArray(req.body && req.body.off) ? req.body.off.slice(0, 40) : [], k = dayKey(v.counts.tz);
    if (v.counts.day !== k) { v.counts.day = k; v.counts.today = 0; }
    for (const o of off) { const s = Math.floor(Number(o && o.s)); if (!(s > 0) || s > 172800) continue; v.counts.total = (v.counts.total || 0) + s; if (o.d === k) v.counts.today = (v.counts.today || 0) + s; await addPresence(c, req.user.id, /^\d{4}-\d{2}-\d{2}$/.test(String(o.d)) ? o.d : k, s); }
    const cs = Math.min(120, Math.max(0, Number(req.body && req.body.sec) || 0)), ex = cs - (v._cg || 0);
    if (ex >= 1) { v.counts.total = (v.counts.total || 0) + ex; if (v.counts.day === k) v.counts.today = (v.counts.today || 0) + ex; await addPresence(c, req.user.id, k, ex); }
    return { vivi: view(v) };
  });
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  res.json(out);
}));
app.get('/api/items', auth, (req, res) => {
  const out = {};
  for (const [t, m] of Object.entries(ITEMS)) out[t] = Object.entries(m).map(([id, i]) => ({ id, e: i.e, n: i.n, egg: !!i.egg, game: i.game || undefined, fx: i.fx, max: i.max, m: (i.msgs || []).slice(0, 3) }));
  res.json({ items: out });
});
app.post('/api/vivi/action', auth, wrap(async (req, res) => {
  const type = String(req.body.type || '');
  if (!Object.prototype.hasOwnProperty.call(ITEMS, type)) return res.status(400).json({ error: 'Action inconnue.' });
  const list = ITEMS[type], wanted = String(req.body.item || '');
  let it = Object.prototype.hasOwnProperty.call(list, wanted) ? list[wanted] : Object.values(list)[0];
  if (it.game) { // mini-jeu : le résultat (0 à 3 étoiles) module les gains
    const st = Math.max(0, Math.min(3, Math.floor(Number(req.body.score)) || 0)), k = 0.5 + st * 0.25;
    it = Object.assign({}, it, { xp: Math.round(it.xp * k), fx: Object.fromEntries(Object.entries(it.fx).map(([a, b]) => [a, b > 0 ? Math.round(b * k) : b])) });
  }
  const out = await withVivi(req.user.id, async (v, c) => {
    if (v.level <= 1 && !it.egg) // dans son œuf, VIVI ne peut être que caressé, couvert ou taquiné
      return { ok: false, message: 'Il est encore dans son œuf : tu peux seulement le caresser, le couvrir ou le taquiner.', gain: 0, levelUp: false, vivi: view(v) };
    const r = doAction(v, type, it);
    let levelUp = false, gain = 0;
    if (r.ok) {
      v.counts[type] = (v.counts[type] || 0) + 1;
      gain = r.xp || 0;
      const oldStage = eraOf(v.level);
      levelUp = gain ? addXp(v, gain) : false;
      await c.query('INSERT INTO events(user_id,type) VALUES($1,$2)', [req.user.id, type]);
      if (levelUp) r.msg = eraOf(v.level) !== oldStage ? 'Regarde, je grandis ! Je suis maintenant ' + eraOf(v.level) + ' !' : 'Regarde, je grandis !';
    }
    return { ok: r.ok, message: r.msg, reaction: r.ok ? r.reaction : undefined, gain, levelUp, vivi: view(v) };
  });
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  res.json(out);
}));

const words = (t) => new Set(t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length >= 4));
/* ---------- Leçons : VIVI apprend des mots et des phrases choisis dans une liste ---------- */
// d = difficulté (1 = très facile … 5 = très compliqué). Plus VIVI grandit, plus il sait répéter.
const LESSONS = [
  { id: 'maman', text: 'Maman', d: 1 }, { id: 'papa', text: 'Papa', d: 1 }, { id: 'coucou', text: 'Coucou', d: 1 },
  { id: 'miam', text: 'Miam', d: 1 }, { id: 'dodo', text: 'Dodo', d: 1 }, { id: 'calin', text: 'Câlin', d: 1 },
  { id: 'bonjour', text: 'Bonjour', d: 2 }, { id: 'merci', text: 'Merci', d: 2 }, { id: 'doudou', text: 'Doudou', d: 2 },
  { id: 'aurevoir', text: 'Au revoir', d: 2 }, { id: 'bonnenuit', text: 'Bonne nuit', d: 2 }, { id: 'jetaime', text: 'Je t’aime', d: 2 },
  { id: 'chat', text: 'Le chat dort sur le canapé', d: 3 }, { id: 'beau', text: 'Il fait beau aujourd’hui', d: 3 },
  { id: 'anniv', text: 'Joyeux anniversaire', d: 3 },
  { id: 'etoiles', text: 'Les étoiles brillent dans la nuit', d: 4 }, { id: 'promenade', text: 'Demain, on ira se promener dans la forêt', d: 4 },
  { id: 'chaussettes', text: 'Les chaussettes de l’archiduchesse sont-elles sèches', d: 5 },
  { id: 'anticonst', text: 'Anticonstitutionnellement', d: 5 }
];
// Thèmes pour « Apprendre » : on choisit un thème, puis un mot (d = difficulté 1 à 5).
const THEMES = [{ id: 'mots', name: 'Premiers mots', e: '👶' }, { id: 'poli', name: 'Politesse', e: '🙏' }, { id: 'fam', name: 'Famille', e: '👪' }, { id: 'ani', name: 'Animaux', e: '🐾' },
  { id: 'nat', name: 'Nature', e: '🌳' }, { id: 'mang', name: 'Manger', e: '🍽️' }, { id: 'jeux', name: 'Jeux', e: '🧸' }, { id: 'corps', name: 'Corps', e: '🖐️' }, { id: 'maison', name: 'Maison', e: '🏠' },
  { id: 'phr', name: 'Phrases', e: '💬' }, { id: 'def', name: 'Défis', e: '🏆' }];
const OLDC = { maman: 'fam', papa: 'fam', coucou: 'poli', miam: 'mang', dodo: 'mots', calin: 'fam', bonjour: 'poli', merci: 'poli', doudou: 'jeux', aurevoir: 'poli', bonnenuit: 'poli', jetaime: 'fam',
  chat: 'phr', beau: 'phr', anniv: 'phr', etoiles: 'phr', promenade: 'phr', chaussettes: 'def', anticonst: 'def' };
LESSONS.forEach((l) => { l.c = OLDC[l.id] || 'phr'; });
const slug = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 24);
const addL = (c, d, list) => list.split('|').forEach((t) => { const id = slug(t); if (!LESSONS.some((l) => l.id === id || l.text === t)) LESSONS.push({ id, text: t, d, c }); });
addL('mots', 1, 'Non|Oui|Bravo|Hop|Aïe|Bisou|Ballon|Pain|Eau|Lune|Pipi|Pouet|Bébé|Nounours');
addL('mots', 2, 'Soleil|Étoile|Bonbon|Gâteau|Biberon|Tétine');
addL('poli', 1, 'Salut|Pardon|Bravo');
addL('poli', 2, 'S’il te plaît|À demain|À bientôt|Bon appétit|Bonne journée|Excuse-moi');
addL('poli', 3, 'Comment vas-tu|Je suis content de te voir|Bonne année|Bon voyage');
addL('poli', 4, 'Je te remercie beaucoup|Je suis désolé de t’avoir fait de la peine');
addL('fam', 1, 'Papi|Mamie|Frère|Soeur|Tata|Tonton');
addL('fam', 2, 'Grand-mère|Grand-père|Mon frère|Ma soeur|Ma famille|Bisous');
addL('fam', 3, 'Je suis avec maman|Papa est là|Ma mamie est gentille|On rentre à la maison');
addL('fam', 4, 'Toute la famille est réunie ce soir');
addL('ani', 1, 'Chien|Chat|Vache|Lapin|Canard|Poule|Cheval|Mouton|Âne');
addL('ani', 2, 'Papillon|Poisson|Grenouille|Escargot|Éléphant|Girafe|Tortue|Coccinelle|Dauphin');
addL('ani', 3, 'Le chien aboie fort|La vache dit meuh|Le lapin mange une carotte|Le poisson nage dans l’eau|Le canard fait coin-coin');
addL('ani', 4, 'Les oiseaux chantent le matin|Le papillon vole de fleur en fleur|La tortue avance lentement');
addL('nat', 1, 'Fleur|Arbre|Pluie|Neige|Vent|Mer|Ciel|Feuille');
addL('nat', 2, 'Montagne|Rivière|Nuage|Forêt|Arc-en-ciel|Jardin|Soleil|Orage');
addL('nat', 3, 'Il pleut aujourd’hui|La neige est froide|Le soleil se lève|Les fleurs sentent bon');
addL('nat', 4, 'La rivière coule vers la mer|Les feuilles tombent en automne|Après la pluie vient le beau temps');
addL('mang', 1, 'Pomme|Lait|Gâteau|Pâtes|Riz|Soupe|Fruit|Jus');
addL('mang', 2, 'Banane|Fraise|Carotte|Chocolat|Fromage|Yaourt|Tomate|Confiture');
addL('mang', 3, 'J’ai faim|J’ai très soif|C’est très bon|Je veux un gâteau');
addL('mang', 4, 'Ce soir, on mange des pâtes|Je voudrais un grand verre d’eau');
addL('jeux', 1, 'Balle|Train|Poupée|Voiture|Cube|Puzzle|Ours');
addL('jeux', 2, 'Cache-cache|Toboggan|Peluche|Trottinette|Dessin|Chanson');
addL('jeux', 3, 'On joue ensemble|Je veux jouer|À toi de jouer|Chante avec moi');
addL('jeux', 4, 'Allons jouer dans le jardin|Je construis une grande tour');
addL('corps', 1, 'Main|Pied|Nez|Bouche|Yeux|Tête|Dos|Ventre');
addL('corps', 2, 'Oreilles|Jambes|Doigts|Cheveux|Genou|Épaule');
addL('corps', 3, 'J’ai mal au ventre|Je me lave les mains|Je saute à pieds joints');
addL('maison', 1, 'Lit|Porte|Table|Chaise|Lampe|Bain|Clé');
addL('maison', 2, 'Cuisine|Fenêtre|Canapé|Escalier|Salon|Jardin|Maison');
addL('maison', 3, 'Ferme la porte|Allume la lumière|Je range ma chambre|Le bain est chaud');
addL('phr', 3, 'Il fait chaud aujourd’hui|Je suis très content|Regarde le beau ballon|J’aime les gâteaux');
addL('phr', 4, 'Demain, on ira au parc|Le soleil brille dans le ciel bleu|Il était une fois un petit dragon|Je vais à l’école ce matin');
addL('phr', 5, 'Il faut toujours être gentil avec ses amis|Les nuages se transforment en pluie quand il fait froid');
addL('def', 4, 'Chocolatier|Extraordinaire|Hippopotame');
addL('def', 5, 'Un chasseur sachant chasser sait chasser sans son chien|Rhinocéros|Institutionnellement');
const ABILITY = { 'embryon': 1, 'bébé': 2, 'enfant': 3, 'adolescent': 4, 'adulte': 5 };
// VIVI répète comme un petit : de plus en plus clairement en grandissant.
function babble(text, stage) {
  if (stage === 'adolescent' || stage === 'adulte') return text;
  const V = 'aeiouyàâéèêëîïôûù';
  const baby = (w) => {
    const core = w.replace(/[^\p{L}]/gu, '').toLowerCase();
    if (!core) return '';
    if (stage === 'embryon') {
      const m = core.match(new RegExp('^[^' + V + ']*[' + V + ']+'));
      const syl = m ? m[0] : core.slice(0, 2);
      return syl + '… ' + syl;
    }
    if (stage === 'bébé') {
      const t = core.replace(/ch|j|s/g, 't').replace(/r/g, 'w').slice(0, Math.max(2, Math.ceil(core.length * 0.6)));
      return t.length <= 3 ? t + '-' + t : t;
    }
    return core.replace(/ch/g, 's').replace(/j/g, 'z').replace(/r/g, core.length > 6 ? 'w' : 'r');
  };
  return text.split(/\s+/).map(baby).filter(Boolean).join(' ');
}
async function learnedIds(userId) {
  const r = await pool.query('SELECT text FROM memories WHERE user_id=$1', [userId]);
  const have = new Set(r.rows.map((x) => x.text));
  return LESSONS.filter((l) => have.has(l.text)).map((l) => l.id);
}
// Texte libre : on nettoie, puis on estime la difficulté (longueur, nombre de mots, mots longs).
const cleanText = (x) => String(x || '').replace(/\s+/g, ' ').replace(/[^\p{L}\p{N} '’,.!?:;-]/gu, '').trim().slice(0, 100);
function difficultyOf(t) {
  const w = t.split(/[^\p{L}\p{N}'’-]+/u).filter(Boolean), n = w.length, longest = Math.max(0, ...w.map((x) => x.length)), total = w.join('').length;
  if (n <= 1) return longest <= 5 ? 1 : longest <= 9 ? 2 : longest <= 13 ? 4 : 5;
  if (n === 2) return total <= 12 ? 2 : 3;
  if (n <= 5) return longest <= 10 ? 3 : 4;
  if (n <= 9) return longest <= 12 ? 4 : 5;
  return 5;
}
app.get('/api/lessons', auth, wrap(async (req, res) => {
  res.json({ lessons: LESSONS, themes: THEMES, learned: await learnedIds(req.user.id) });
}));
app.post('/api/vivi/learn', auth, wrap(async (req, res) => {
  let lesson = LESSONS.find((l) => l.id === String(req.body.id || ''));
  const custom = !lesson && req.body.text !== undefined;
  if (custom) {
    const t = cleanText(req.body.text);
    if (!/\p{L}/u.test(t)) return res.status(400).json({ error: 'Écris un mot ou une phrase.' });
    lesson = { id: null, text: t, d: difficultyOf(t) };
  }
  if (!lesson) return res.status(400).json({ error: 'Choisis un mot ou une phrase dans la liste.' });
  const out = await withVivi(req.user.id, async (v, c) => {
    const none = (message, extra) => Object.assign({ ok: false, message, gain: 0, levelUp: false, vivi: view(v) }, extra);
    if (v.level <= 1) return none('Il est encore dans son œuf, il ne peut pas apprendre.');
    const stage = stageOf(v.level), gap = lesson.d - ABILITY[stage];
    if (gap > 0) { // trop compliqué : réaction bizarre, rien n'est retenu
      const reaction = gap === 1 ? pick(['rire', 'yeux']) : pick(['rire', 'yeux', 'pleurs']);
      const msg = { rire: 'Hihihi ! (il éclate de rire, il n’y comprend rien)', yeux: 'Il écarquille les yeux… il ne comprend pas du tout !', pleurs: 'Bouhouhou ! C’est trop compliqué pour lui…' }[reaction];
      return { ok: true, message: msg, reaction, learnedNow: false, gain: 0, levelUp: false, vivi: view(v) };
    }
    const dup = await c.query('SELECT 1 FROM memories WHERE user_id=$1 AND text=$2', [req.user.id, lesson.text]);
    if (dup.rows[0]) { // déjà appris : il le répète volontiers, sans gagner d'XP
      const again = babble(lesson.text, stage);
      return { ok: true, message: stage === 'adolescent' || stage === 'adulte' ? 'Je répète : « ' + again + ' » !' : 'Il répète : « ' + again.charAt(0).toUpperCase() + again.slice(1) + ' ! »', said: again, learnedNow: false, gain: 0, levelUp: false, vivi: view(v) };
    }
    const n = await c.query('SELECT count(*)::int AS n FROM memories WHERE user_id=$1', [req.user.id]);
    if (n.rows[0].n >= 1000) return none('Ma mémoire est pleine pour le moment.');
    if (custom && !cooldown(v, 'lastCustom', 10e3)) return none('Doucement, laisse-lui le temps de souffler !');
    await c.query('INSERT INTO memories(user_id,text) VALUES($1,$2)', [req.user.id, lesson.text]);
    v.counts.learn = (v.counts.learn || 0) + 1;
    const levelUp = addXp(v, 8);
    const said = babble(lesson.text, stage);
    const message = stage === 'adolescent' || stage === 'adulte' ? 'Merci, je m’en souviendrai : « ' + said + ' » !' : 'Il essaie de répéter : « ' + said.charAt(0).toUpperCase() + said.slice(1) + ' ! »';
    return { ok: true, message, said, learnedNow: true, gain: 8, levelUp, vivi: view(v) };
  });
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  out.memories = await recentMemories(req.user.id);
  out.learned = await learnedIds(req.user.id);
  res.json(out);
}));
/* ---------- Modules d'apprentissage : le carnet de chaque VIVI (sans IA) ---------- */
const Q = (q, ask, ch) => ({ q, ask, ch }); // ch[0] = bonne réponse (mélangée à l'envoi)
const MODULES = [
  { id: 'vocab', name: 'Vocabulaire', e: '🗣️', minLevel: 2, lessons: [
    { id: 'fruits', name: 'Les fruits', e: '🍎', qs: [Q('🍎', 'Quel est ce fruit ?', ['Pomme', 'Banane', 'Cerise']), Q('🍌', 'Quel est ce fruit ?', ['Banane', 'Fraise', 'Pomme']), Q('🍓', 'Quel est ce fruit ?', ['Fraise', 'Raisin', 'Citron']), Q('🍇', 'Quel est ce fruit ?', ['Raisin', 'Cerise', 'Banane']), Q('🍒', 'Quel est ce fruit ?', ['Cerise', 'Pomme', 'Fraise'])] },
    { id: 'animaux', name: 'Les animaux', e: '🐶', qs: [Q('🐶', 'Quel est cet animal ?', ['Chien', 'Chat', 'Lapin']), Q('🐱', 'Quel est cet animal ?', ['Chat', 'Chien', 'Poisson']), Q('🐰', 'Quel est cet animal ?', ['Lapin', 'Cheval', 'Chat']), Q('🐟', 'Quel est cet animal ?', ['Poisson', 'Oiseau', 'Chien']), Q('🐴', 'Quel est cet animal ?', ['Cheval', 'Lapin', 'Poisson'])] },
    { id: 'couleurs', name: 'Les couleurs', e: '🎨', qs: [Q('🔴', 'De quelle couleur est ce rond ?', ['Rouge', 'Bleu', 'Vert']), Q('🔵', 'De quelle couleur est ce rond ?', ['Bleu', 'Jaune', 'Rouge']), Q('🟢', 'De quelle couleur est ce rond ?', ['Vert', 'Rouge', 'Jaune']), Q('🟡', 'De quelle couleur est ce rond ?', ['Jaune', 'Vert', 'Bleu']), Q('🟠', 'De quelle couleur est ce rond ?', ['Orange', 'Rouge', 'Vert'])] }] },
  { id: 'maths', name: 'Maths', e: '🔢', minLevel: 5, needs: { module: 'vocab', lessons: 1, label: 'Apprends d’abord une leçon de Vocabulaire' }, lessons: [
    { id: 'compter', name: 'Compter jusqu’à 5', e: '🖐️', qs: [Q('🍎', 'Combien de pommes ?', ['1', '2', '3']), Q('⭐⭐', 'Combien d’étoiles ?', ['2', '3', '1']), Q('🐟🐟🐟', 'Combien de poissons ?', ['3', '2', '4']), Q('🎈🎈🎈🎈', 'Combien de ballons ?', ['4', '3', '5']), Q('🌸🌸🌸🌸🌸', 'Combien de fleurs ?', ['5', '4', '3'])] },
    { id: 'additions', name: 'Les additions', e: '➕', qs: [Q('1 + 1', 'Combien font…', ['2', '3', '1']), Q('2 + 1', 'Combien font…', ['3', '2', '4']), Q('2 + 2', 'Combien font…', ['4', '3', '5']), Q('3 + 2', 'Combien font…', ['5', '4', '6']), Q('4 + 3', 'Combien font…', ['7', '6', '8'])] }] },
  { id: 'anglais', name: 'Anglais', e: '🇬🇧', minLevel: 8, needs: { module: 'vocab', lessons: 3, label: 'Termine tout le Vocabulaire' }, lessons: [
    { id: 'hello', name: 'Les premiers mots', e: '👋', qs: [Q('👋', 'Comment dit-on bonjour ?', ['Hello', 'Thanks', 'Bye']), Q('🙏', 'Comment dit-on merci ?', ['Thank you', 'Hello', 'Please']), Q('✌️', 'Comment dit-on au revoir ?', ['Goodbye', 'Hello', 'Sorry']), Q('✅', 'Comment dit-on oui ?', ['Yes', 'No', 'Maybe']), Q('❌', 'Comment dit-on non ?', ['No', 'Yes', 'Hello'])] },
    { id: 'colors', name: 'Les couleurs', e: '🌈', qs: [Q('🔴', 'Red, c’est quelle couleur ?', ['Rouge', 'Bleu', 'Vert']), Q('🔵', 'Blue, c’est quelle couleur ?', ['Bleu', 'Jaune', 'Rouge']), Q('🟢', 'Green, c’est quelle couleur ?', ['Vert', 'Rouge', 'Bleu']), Q('🟡', 'Yellow, c’est quelle couleur ?', ['Jaune', 'Vert', 'Bleu']), Q('⚫', 'Black, c’est quelle couleur ?', ['Noir', 'Blanc', 'Rouge'])] }] }];
try { MODULES.find((m) => m.id === 'anglais').lessons.push(...require('./en2')); } catch (e) { console.error('en2', e.message); }
try { MODULES.push(...require('./modules2')); } catch (e) { console.error('modules2', e.message); }
// Regroupement : plus de doublons (tout le vocabulaire ensemble, tout le calcul ensemble, toutes les langues ensemble).
const MIGR = [];
(() => {
  const by = (id) => MODULES.find((m) => m.id === id);
  const tag = (m, pre) => m.lessons.forEach((l) => { if (!l.name.startsWith(pre + ' : ')) l.name = pre + ' : ' + l.name; });
  const eat = (to, ids, pre) => ids.forEach((id) => { const s = by(id), t = by(to); if (!s || !t) return; if (pre) tag(s, s.name); t.lessons.push(...s.lessons); MODULES.splice(MODULES.indexOf(s), 1); MIGR.push([id, to]); });
  const an = by('anglais'); if (an) { tag(an, 'Anglais'); an.name = 'Langues'; an.e = '\ud83c\udf0d'; if (an.needs) an.needs.label = 'Apprends 3 le\u00e7ons de Vocabulaire'; }
  eat('vocab', ['nature', 'corps', 'maison', 'cuisine', 'transports', 'formes']);
  eat('maths', ['calcul']);
  eat('anglais', ['espagnol', 'allemand'], true);
})();
pool.query('SELECT 1').then(() => Promise.all(MIGR.map((x) => pool.query('UPDATE skills SET module=$2 WHERE module=$1', x)))).catch(() => {});
const NEED_OK = 3; // bonnes réponses pour réussir une leçon
const CORE = ['vocab', 'maths', 'anglais']; // modules « de l'âge » (gratuits) ; les autres s'achètent dans la boutique
const packPrice = (m) => 25 + 10 * Math.max(0, (m.minLevel || 2) - 2);
const ownedMods = (v) => (v.counts && v.counts.mods) || [];
const wordsOf = (l) => l.qs.map((q) => q.ch[0]).filter((x, i, a) => a.indexOf(x) === i);
const listFr = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' et ' + a[a.length - 1] : a.join(''));
// Fin d'une leçon : bilan des mots retenus (dit à voix haute), pièces, et bonus quand tout le module est fini.
async function finishLesson(v, f, stage, rows) {
  v.counts = v.counts || {};
  const w = wordsOf(f.l), show = w.slice(0, 4), low = (x) => x.charAt(0).toLowerCase() + x.slice(1);
  let coins = 8, bonus = '';
  const doneAll = f.m.lessons.every((l) => l.id === f.l.id || (rows.get(f.m.id + '/' + l.id) || {}).done), md = v.counts.mdone || [];
  if (doneAll && !md.includes(f.m.id)) { v.counts.mdone = md.concat([f.m.id]); coins += 25; bonus = ' Module « ' + f.m.name + ' » terminé !'; }
  v.counts.coins = coinsOf(v) + coins;
  const b = show.map((x) => babble(low(x), stage)), pay = ' (+' + coins + ' pièces)';
  const said = { bébé: b.join(', ') + ' !', enfant: 'Je sais ! ' + listFr(show.map(low)) + ' !', adolescent: 'C’est dans la poche : ' + listFr(show.map(low)) + '.', adulte: 'Acquis : ' + listFr(show.map(low)) + '.' }[stage] || listFr(show);
  const message = { bébé: 'Il retient : ' + b.join(', ') + ' !', enfant: 'Youpi ! Maintenant je sais dire : ' + listFr(show.map(low)) + ' !', adolescent: 'OK, c’est dans la poche : ' + listFr(show.map(low)) + '.', adulte: 'Leçon acquise : ' + listFr(show.map(low)) + '.' }[stage] || '';
  return { said: said.slice(0, 190), message: message + pay + bonus };
}
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
async function skillRows(uid) {
  const r = await pool.query('SELECT module, lesson, ok, done FROM skills WHERE user_id=$1', [uid]);
  const m = new Map(); r.rows.forEach((x) => m.set(x.module + '/' + x.lesson, x)); return m;
}
function moduleState(mod, level, rows, own) {
  const doneIn = (id) => MODULES.find((x) => x.id === id).lessons.filter((l) => (rows.get(id + '/' + l.id) || {}).done).length;
  let locked = null;
  if (level < mod.minLevel) locked = 'Il doit grandir un peu (niveau ' + mod.minLevel + ')';
  else if (mod.needs && doneIn(mod.needs.module) < mod.needs.lessons) locked = mod.needs.label;
  return { id: mod.id, name: mod.name, e: mod.e, locked, core: CORE.includes(mod.id), owned: CORE.includes(mod.id) || (own || []).includes(mod.id), price: packPrice(mod), lessons: mod.lessons.map((l) => { const r = rows.get(mod.id + '/' + l.id) || {}; return { id: l.id, name: l.name, e: l.e, ok: Math.min(NEED_OK, r.ok || 0), need: NEED_OK, done: !!r.done }; }) };
}
async function modulesFor(uid, level) {
  const rows = await skillRows(uid), cr = await pool.query('SELECT counts FROM vivis WHERE user_id=$1', [uid]);
  const own = (cr.rows[0] && cr.rows[0].counts && cr.rows[0].counts.mods) || [];
  return { modules: MODULES.map((m) => moduleState(m, level, rows, own)), need: NEED_OK };
}
const findLesson = (mid, lid) => { const m = MODULES.find((x) => x.id === mid); const l = m && m.lessons.find((x) => x.id === lid); return m && l ? { m, l } : null; };
app.get('/api/modules', auth, wrap(async (req, res) => {
  const v = await pool.query('SELECT level FROM vivis WHERE user_id=$1', [req.user.id]);
  if (!v.rows[0]) return res.json({ modules: [], need: NEED_OK });
  res.json(await modulesFor(req.user.id, v.rows[0].level));
}));
app.post('/api/modules/buy', auth, wrap(async (req, res) => {
  const m = MODULES.find((x) => x.id === String(req.body.id || ''));
  if (!m || CORE.includes(m.id)) return res.status(400).json({ error: 'Module inconnu.' });
  const out = await withVivi(req.user.id, async (v) => {
    const no = (message) => ({ ok: false, message, gain: 0, levelUp: false, vivi: view(v) });
    if (v.level < m.minLevel) return no('Il doit grandir un peu (niveau ' + m.minLevel + ').');
    if (ownedMods(v).includes(m.id)) return no('Tu l’as déjà !');
    const c = coinsOf(v), p = packPrice(m);
    if (c < p) return no('Il te manque ' + (p - c) + ' pièces.');
    v.counts.coins = c - p; v.counts.mods = ownedMods(v).concat([m.id]);
    return { ok: true, message: '« ' + m.name + ' » acheté ! Tu peux maintenant l’apprendre à Animouz.', gain: 0, levelUp: false, vivi: view(v) };
  });
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  out.modules = (await modulesFor(req.user.id, out.vivi.level)).modules;
  res.json(out);
}));
app.post('/api/vivi/module/learn', auth, wrap(async (req, res) => {
  const f = findLesson(String(req.body.module || ''), String(req.body.lesson || ''));
  if (!f) return res.status(400).json({ error: 'Le\u00e7on inconnue.' });
  const out = await withVivi(req.user.id, async (v, c) => {
    const none = (message) => ({ ok: false, message, gain: 0, levelUp: false, vivi: view(v) });
    if (v.level <= 1) return none('Il est encore dans son \u0153uf, il ne peut pas apprendre.');
    const rows = await skillRows(req.user.id), st = moduleState(f.m, v.level, rows, ownedMods(v));
    if (st.locked) return none(st.locked + '.');
    if (!st.owned) return none('Achète d’abord ce module dans la boutique d’Animouz.');
    if (!cooldown(v, 'lastMod', 3e3)) return none('Laisse-lui le temps de souffler !');
    const stage = stageOf(v.level), cur = rows.get(f.m.id + '/' + f.l.id) || {}, first = !cur.done;
    if (first) {
      await c.query('INSERT INTO skills(user_id,module,lesson,ok,tries,done) VALUES($1,$2,$3,$4,1,true) ON CONFLICT(user_id,module,lesson) DO UPDATE SET ok=$4, done=true, updated_at=now()', [req.user.id, f.m.id, f.l.id, NEED_OK]);
      const t = 'Il conna\u00eet : ' + f.m.name + ' \u2013 ' + f.l.name;
      const dup = await c.query('SELECT 1 FROM memories WHERE user_id=$1 AND text=$2', [req.user.id, t]);
      if (!dup.rows[0]) await c.query('INSERT INTO memories(user_id,text) VALUES($1,$2)', [req.user.id, t]);
    }
    const gain = first ? 20 : 2, levelUp = addXp(v, gain);
    const n = f.l.name;
    const message = first
      ? { b\u00e9b\u00e9: 'Il \u00e9coute avec de grands yeux\u2026 et il retient !', enfant: 'Youpi ! J\u2019ai appris \u00ab ' + n + ' \u00bb !', adolescent: 'OK, c\u2019est not\u00e9 : \u00ab ' + n + ' \u00bb, je g\u00e8re.', adulte: 'Le\u00e7on apprise : \u00ab ' + n + ' \u00bb. Merci !' }[stage]
      : { b\u00e9b\u00e9: 'Il \u00e9coute encore, tout content.', enfant: 'Je r\u00e9vise \u00ab ' + n + ' \u00bb !', adolescent: 'Petite r\u00e9vision de \u00ab ' + n + ' \u00bb.', adulte: 'R\u00e9vision de \u00ab ' + n + ' \u00bb.' }[stage];
    const extra = first ? await finishLesson(v, f, stage, rows) : null;
    return { ok: true, message: extra ? extra.message : message, said: extra ? extra.said : undefined, lessonDone: first, gain, levelUp, vivi: view(v) };
  });
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  out.memories = await recentMemories(req.user.id);
  out.modules = (await modulesFor(req.user.id, out.vivi.level)).modules;
  res.json(out);
}));
app.post('/api/vivi/module/ask', auth, wrap(async (req, res) => {
  const f = findLesson(String(req.body.module || ''), String(req.body.lesson || ''));
  if (!f) return res.status(400).json({ error: 'Leçon inconnue.' });
  const v = await pool.query('SELECT level FROM vivis WHERE user_id=$1', [req.user.id]);
  if (!v.rows[0]) return res.status(404).json({ error: 'Pas d’Animouz' });
  const cr = await pool.query('SELECT counts FROM vivis WHERE user_id=$1', [req.user.id]);
  const st = moduleState(f.m, v.rows[0].level, await skillRows(req.user.id), (cr.rows[0] && cr.rows[0].counts && cr.rows[0].counts.mods) || []);
  if (st.locked) return res.status(400).json({ error: st.locked + '.' });
  if (!st.owned) return res.status(400).json({ error: 'Achète d’abord ce module dans la boutique.' });
  const qid = Math.floor(Math.random() * f.l.qs.length), q = f.l.qs[qid];
  res.json({ qid, q: q.q, ask: q.ask, choices: shuffle(q.ch) });
}));
app.post('/api/vivi/module/answer', auth, wrap(async (req, res) => {
  const f = findLesson(String(req.body.module || ''), String(req.body.lesson || ''));
  const qid = Number(req.body.qid), choice = String(req.body.choice || '');
  if (!f || !Number.isInteger(qid) || !f.l.qs[qid]) return res.status(400).json({ error: 'Question inconnue.' });
  const q = f.l.qs[qid], good = q.ch[0], right = choice === good;
  const out = await withVivi(req.user.id, async (v, c) => {
    const none = (message) => ({ ok: false, message, gain: 0, levelUp: false, vivi: view(v) });
    const rows = await skillRows(req.user.id), st = moduleState(f.m, v.level, rows, ownedMods(v));
    if (st.locked) return none(st.locked + '.');
    if (!st.owned) return none('Achète d’abord ce module dans la boutique d’Animouz.');
    const stage = stageOf(v.level), cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
    const cur = rows.get(f.m.id + '/' + f.l.id) || { ok: 0, done: false };
    let gain = 0, levelUp = false, done = cur.done, ok = cur.ok, message, said, lessonDone = false;
    if (right) {
      ok = cur.done ? cur.ok : cur.ok + 1; gain = cur.done ? 1 : 6; said = babble(good, stage);
      if (!cur.done && ok >= NEED_OK) { done = true; lessonDone = true; gain += 15;
        const t = 'Il connaît : ' + f.m.name + ' – ' + f.l.name;
        const dup = await c.query('SELECT 1 FROM memories WHERE user_id=$1 AND text=$2', [req.user.id, t]);
        if (!dup.rows[0]) await c.query('INSERT INTO memories(user_id,text) VALUES($1,$2)', [req.user.id, t]); }
      message = lessonDone
        ? { bébé: 'Il saute de joie ! Il a compris : ' + f.l.name + ' !', enfant: 'Youpi ! Je sais tout sur « ' + f.l.name + ' » !', adolescent: 'Easy, j’ai validé « ' + f.l.name + ' » !', adulte: 'Leçon maîtrisée : « ' + f.l.name + ' ». Merci !' }[stage]
        : { bébé: 'Il dit : « ' + cap(said) + ' ! »', enfant: 'Je sais ! C’est « ' + good + ' » !', adolescent: 'Facile, c’est « ' + good + ' » !', adulte: 'Exact, c’est « ' + good + ' ».' }[stage];
    } else {
      message = { bébé: 'Euh… ? (il penche la tête)', enfant: 'Oups, je me suis trompé… on réessaie ?', adolescent: 'Euh non, j’ai séché là… on réessaie.', adulte: 'Hmm, je me suis trompé. Réessayons.' }[stage];
    }
    await c.query('INSERT INTO skills(user_id,module,lesson,ok,tries,done) VALUES($1,$2,$3,$4,1,$5) ON CONFLICT(user_id,module,lesson) DO UPDATE SET ok=$4, tries=skills.tries+1, done=$5, updated_at=now()', [req.user.id, f.m.id, f.l.id, ok, done]);
    if (gain) levelUp = addXp(v, gain);
    if (lessonDone) { const extra = await finishLesson(v, f, stage, rows); message = extra.message; said = extra.said; }
    return { ok: true, correct: right, answer: good, lessonDone, message, said: right ? said : undefined, reaction: right ? undefined : 'yeux', gain, levelUp, vivi: view(v), progress: Math.min(NEED_OK, ok), need: NEED_OK };
  });
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  out.memories = await recentMemories(req.user.id);
  out.modules = (await modulesFor(req.user.id, out.vivi.level)).modules;
  res.json(out);
}));
/* ---------- Boutique : accessoires gagnés avec des pièces ---------- */
const SHOP = [
  { id: 'bow', slot: 'bow', name: 'Nœud', e: '🎀', price: 0, lv: 3, mods: 3 },
  { id: 'flowerear', slot: 'bow', name: 'Fleur à l’oreille', e: '🌺', price: 25 }, { id: 'starpin', slot: 'bow', name: 'Barrette', e: '⭐', price: 30 },
  { id: 'butterfly', slot: 'bow', name: 'Papillon posé', e: '🦋', price: 70 }, { id: 'feather', slot: 'bow', name: 'Plume magique', e: '🪶', price: 85 }, { id: 'bolt', slot: 'bow', name: 'Éclair d’orage', e: '⚡', price: 60 },
  { id: 'crown', slot: 'head', name: 'Couronne', e: '👑', price: 0, lv: 6, mods: 3 }, { id: 'partyhat', slot: 'head', name: 'Chapeau de fête', e: '🎉', price: 30 },
  { id: 'beanie', slot: 'head', name: 'Bonnet', e: '🧢', price: 40 }, { id: 'flowercrown', slot: 'head', name: 'Couronne de fleurs', e: '🌸', price: 0, lv: 2, mods: 4 },
  { id: 'tophat', slot: 'head', name: 'Haut-de-forme', e: '🎩', price: 60, nc: 1 }, { id: 'halo', slot: 'head', name: 'Auréole', e: '😇', price: 90 },
  { id: 'catears', slot: 'head', name: 'Oreilles de chat', e: '🐱', price: 70 }, { id: 'propeller', slot: 'head', name: 'Casquette à hélice', e: '🚁', price: 80 },
  { id: 'unicorn', slot: 'head', name: 'Corne de licorne', e: '🦄', price: 100 }, { id: 'antennae', slot: 'head', name: 'Antennes lumineuses', e: '👽', price: 110 },
  { id: 'wizard', slot: 'head', name: 'Chapeau étoilé', e: '🧙', price: 120 }, { id: 'cloud', slot: 'head', name: 'Petit nuage', e: '☁️', price: 140 },
  { id: 'glasses', slot: 'face', name: 'Lunettes rondes', e: '👓', price: 35 }, { id: 'mustache', slot: 'face', name: 'Moustache', e: '🥸', price: 40, nc: 1 },
  { id: 'shades', slot: 'face', name: 'Lunettes de soleil', e: '🕶️', price: 45, nc: 1 }, { id: 'heartglasses', slot: 'face', name: 'Lunettes cœur', e: '💖', price: 50 },
  { id: 'freckles', slot: 'face', name: 'Taches de rousseur', e: '🟤', price: 40 }, { id: 'monocle', slot: 'face', name: 'Monocle à chaîne', e: '🧐', price: 65 },
  { id: 'spiral', slot: 'face', name: 'Lunettes spirale', e: '🌀', price: 75 }, { id: 'mask', slot: 'face', name: 'Masque de héros', e: '🦸', price: 95 },
  { id: 'bell', slot: 'neck', name: 'Clochette', e: '🔔', price: 20 }, { id: 'bowtie', slot: 'neck', name: 'Nœud papillon', e: '🤵', price: 25 },
  { id: 'scarf', slot: 'neck', name: 'Écharpe', e: '🧣', price: 35 }, { id: 'necklace', slot: 'neck', name: 'Collier de perles', e: '📿', price: 45 }, { id: 'medal', slot: 'neck', name: 'Médaille', e: '🏅', price: 60 },
  { id: 'moonpend', slot: 'neck', name: 'Pendentif lune', e: '🌙', price: 70 }, { id: 'ruff', slot: 'neck', name: 'Collerette royale', e: '👸', price: 90 }, { id: 'cape', slot: 'neck', name: 'Cape de héros', e: '🦸‍♂️', price: 130 },
  { id: 'chestStar', slot: 'chest', name: 'Étoile de poitrine', e: '⭐', price: 0, lv: 1, mods: 5 }, { id: 'badge', slot: 'chest', name: 'Écusson', e: '🛡️', price: 60 }, { id: 'gem', slot: 'chest', name: 'Gemme magique', e: '💎', price: 110 },
  { id: 'wingbut', slot: 'wings', name: 'Ailes papillon', e: '✿', price: 60 }, { id: 'wingbat', slot: 'wings', name: 'Ailes chauve-souris', e: '☾', price: 70 }, { id: 'wingangel', slot: 'wings', name: 'Ailes d’ange', e: '✦', price: 90 },
  { id: 'scarfstripe', slot: 'scarf', name: 'Écharpe rayée', e: '≋', price: 35 }, { id: 'scarfdots', slot: 'scarf', name: 'Écharpe à pois', e: '●', price: 35 },
  { id: 'ballstar', slot: 'ball', name: 'Étoile de queue', e: '★', price: 45 }, { id: 'ballheart', slot: 'ball', name: 'Cœur de queue', e: '♥', price: 45 },
  { id: 'medal', slot: 'chest', name: 'Médaille', e: '◉', price: 80 }, { id: 'ruby', slot: 'chest', name: 'Cœur de rubis', e: '♥', price: 50 }, { id: 'flowerpin', slot: 'chest', name: 'Broche fleur', e: '✿', price: 40 },
  { id: 'moonpin', slot: 'chest', name: 'Lune dorée', e: '☾', price: 45 }, { id: 'bolt', slot: 'chest', name: 'Éclair', e: '⚡', price: 55 }, { id: 'pearl', slot: 'chest', name: 'Perle', e: '●', price: 60 },
  { id: 'eyecat', slot: 'eyes', name: 'Yeux de chat', e: '◐', price: 70 }, { id: 'eyespiral', slot: 'eyes', name: 'Yeux spirale', e: '◎', price: 70 }, { id: 'eyeflower', slot: 'eyes', name: 'Yeux fleur', e: '✿', price: 60 }, { id: 'eyediamond', slot: 'eyes', name: 'Yeux diamant', e: '◆', price: 90 }
];
const COLS = 8, EYEMODS = 3, SLOTS = ['bow', 'head', 'face', 'neck', 'chest', 'wings', 'scarf', 'ball', 'eyes'], PARTS = ['body', 'wings', 'scarf', 'ball', 'sprout', 'belly', 'mark'];
const custOf = (v) => (v.counts && v.counts.cust) || {};
const coinsOf = (v) => (v.counts && v.counts.coins !== undefined ? v.counts.coins : 40);
const shopOwned = (v) => { const o = new Set((v.counts && v.counts.owned) || []); SHOP.forEach((i) => { if (i.lv && v.level >= i.lv) o.add(i.id); }); return o; };
const shopAcc = (v) => (v.counts && v.counts.acc) || { bow: v.level >= 3 ? 'bow' : null, head: v.level >= 6 ? 'crown' : null };
const shopState = (v) => ({ coins: coinsOf(v), owned: Array.from(shopOwned(v)), acc: shopAcc(v), cust: custOf(v), items: SHOP, level: v.level, cols: COLS, eyemods: EYEMODS });
app.get('/api/shop', auth, wrap(async (req, res) => {
  const out = await withVivi(req.user.id, async (v) => shopState(v));
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  res.json(out);
}));
app.post('/api/shop/buy', auth, wrap(async (req, res) => {
  const it = SHOP.find((i) => i.id === String(req.body.id || ''));
  if (!it) return res.status(400).json({ error: 'Objet inconnu.' });
  const out = await withVivi(req.user.id, async (v) => {
    const no = (message) => Object.assign({ ok: false, message }, shopState(v), { vivi: view(v) });
    if (shopOwned(v).has(it.id)) return no('Tu l’as déjà !');
    if (it.lv) return no('Il se débloque au niveau ' + it.lv + '.');
    const c = coinsOf(v);
    if (c < it.price) return no('Il te manque ' + (it.price - c) + ' pièces.');
    v.counts.coins = c - it.price; v.counts.owned = (v.counts.owned || []).concat([it.id]);
    v.counts.acc = Object.assign({}, shopAcc(v), { [it.slot]: it.id });
    return Object.assign({ ok: true, message: it.name + ' acheté !' }, shopState(v), { vivi: view(v) });
  });
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  res.json(out);
}));
app.post('/api/shop/style', auth, wrap(async (req, res) => {
  const id = String(req.body.id || ''), c = Math.floor(Number(req.body.c) || 0), m = Math.floor(Number(req.body.m) || 0), it = SHOP.find((i) => i.id === id);
  const maxM = id === 'eyes' ? EYEMODS : PARTS.includes(id) ? 1 : it && it.lv ? (it.mods || 1) : 0;
  if (!maxM || c < 0 || c >= COLS || m < 0 || m >= maxM) return res.status(400).json({ error: 'Choix inconnu.' });
  const out = await withVivi(req.user.id, async (v) => {
    if (id !== 'eyes' && !PARTS.includes(id) && !shopOwned(v).has(id)) return Object.assign({ ok: false, message: 'Tu ne l’as pas encore.' }, shopState(v), { vivi: view(v) });
    v.counts.cust = Object.assign({}, custOf(v), { [id]: { c, m } });
    return Object.assign({ ok: true, message: '' }, shopState(v), { vivi: view(v) });
  });
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  res.json(out);
}));
app.post('/api/shop/equip', auth, wrap(async (req, res) => {
  const slot = String(req.body.slot || ''), id = req.body.id ? String(req.body.id) : null, it = id && SHOP.find((i) => i.id === id);
  if (!SLOTS.includes(slot) || (id && (!it || it.slot !== slot))) return res.status(400).json({ error: 'Objet inconnu.' });
  const out = await withVivi(req.user.id, async (v) => {
    if (id && !shopOwned(v).has(id)) return Object.assign({ ok: false, message: 'Tu ne l’as pas encore.' }, shopState(v), { vivi: view(v) });
    v.counts.acc = Object.assign({}, shopAcc(v), { [slot]: id });
    return Object.assign({ ok: true, message: id ? 'Il le porte !' : 'Retiré.' }, shopState(v), { vivi: view(v) });
  });
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  res.json(out);
}));
app.post('/api/shop/reset', auth, wrap(async (req, res) => {
  const out = await withVivi(req.user.id, async (v) => {
    v.counts.acc = Object.fromEntries(SLOTS.map((k) => [k, null])); v.counts.cust = {};
    return Object.assign({ ok: true, message: 'Ton Animouz est revenu à la normale.' }, shopState(v), { vivi: view(v) });
  });
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  res.json(out);
}));
require('./push')({ app, pool, auth, wrap, applyTime });

/* ---------- Mode instinctif : VIVI invente seul des mots et des phrases selon son niveau ---------- */
const IW1 = ['Miam', 'Dodo', 'Papa', 'Maman', 'Lune', 'Chat', 'Pomme', 'Eau', 'Nuit', 'Fleur', 'Ciel', 'Bisou', 'Pain', 'Ami', 'Doux', 'Joli', 'Hop', 'Nez', 'Pied', 'Main'];
const IW2 = ['Bonjour', 'Merci', 'Doudou', 'Soleil', 'Papillon', 'Étoile', 'Gâteau', 'Bonbon', 'Nuage', 'Câlin', 'Jardin', 'Cheval', 'Poisson', 'Lapin', 'Bateau'];
const IADJ = ['Petit', 'Grand', 'Gros', 'Beau', 'Joli', 'Doux'], INOUN = ['chat', 'bisou', 'nuage', 'ballon', 'soleil', 'dodo', 'lapin', 'cœur'];
const ISUBJ = ['Le chat', 'Le chien', 'Maman', 'Papa', 'La lune', 'Le soleil', 'Le lapin', 'Mon doudou', 'La fée'];
const ISUBJ2 = ISUBJ.concat(['Le petit oiseau', 'La petite fée', 'Le gentil dragon', 'Le gros nuage', 'Mon ami le lapin']);
const IVERB = ['dort', 'joue', 'chante', 'danse', 'mange', 'rêve', 'court', 'sourit', 'brille', 'vole'];
const IPLACE = ['dans le jardin', 'sur le canapé', 'dans la forêt', 'près de la rivière', 'sous les étoiles', 'au bord de la mer', 'dans la nuit', 'sur la montagne'];
const lowFirst = (t) => t.charAt(0).toLowerCase() + t.slice(1);
const IGEN = [null,
  () => pick(IW1),
  () => (Math.random() < .5 ? pick(IW2) : pick(IADJ) + ' ' + pick(INOUN)),
  () => pick(ISUBJ) + ' ' + pick(IVERB),
  () => pick(ISUBJ2) + ' ' + pick(IVERB) + ' ' + pick(IPLACE),
  () => 'Demain, ' + lowFirst(pick(ISUBJ2)) + ' ' + pick(IVERB) + ' ' + pick(IPLACE) + ' pendant que ' + lowFirst(pick(ISUBJ)) + ' ' + pick(IVERB)];
let PF = [], PT = new Map(); try { const P = require('./party'); PF = P.FACTS || []; PT = P.TIER || PT; } catch (e) { console.error('faits du quiz', e.message); }
const PRE = 'Il connaît : ';
const FACTS = ['Chat miaule', 'Chien aboie', 'Vache fait meuh', 'Oiseau vole', 'Poisson nage', 'Soleil brille', 'Feu est chaud', 'Glace est froide', 'Neige est blanche', 'Citron est jaune',
  'Le ciel est bleu', 'L’herbe est verte', 'La neige est blanche', 'Le citron est jaune', 'Le feu brûle', 'Un chat a quatre pattes', 'Un oiseau a des plumes', 'Les poissons vivent dans l’eau',
  'Une araignée a huit pattes', 'Les abeilles font du miel', 'La vache donne du lait', 'La poule pond des œufs', 'Une semaine a sept jours', 'Un an a douze mois', 'Un triangle a trois côtés',
  'Un carré a quatre côtés', 'Le soleil est une étoile', 'Le soleil se lève le matin', 'La nuit, on voit la lune', 'Paris est la capitale de la France', 'La Seine traverse Paris',
  'La lune tourne autour de la Terre', 'La Terre tourne autour du soleil', 'Les baleines sont des mammifères', 'Les dauphins respirent de l’air', 'Les plantes ont besoin de lumière',
  'L’eau gèle à zéro degré', 'L’eau bout à cent degrés', 'Le cœur fait circuler le sang', 'Les chenilles deviennent des papillons', 'Les girafes ont un très long cou',
  'Les manchots vivent dans le froid', 'Le miel est fabriqué par les abeilles', 'Il y a sept couleurs dans l’arc-en-ciel', 'Les plantes fabriquent leur nourriture grâce à la lumière du soleil',
  'Le Mont Blanc est la plus haute montagne des Alpes', 'La France est un pays d’Europe', 'Un jour dure vingt-quatre heures', 'Une heure dure soixante minutes', 'Un mois compte environ trente jours'].concat(PF);
const FAKE_RE = /^(Le chat|Le chien|Maman|Papa|La lune|Le soleil|Le lapin|Mon doudou|La fée|Le petit oiseau|La petite fée|Le gentil dragon|Le gros nuage|Mon ami le lapin) (dort|joue|chante|danse|mange|rêve|court|sourit|brille|vole)|^Demain, /;
const unPre = (t) => (t.startsWith(PRE) ? t.slice(PRE.length) : t);
// Faits très simples pour le bébé (âge 2) : de vrais faits, en un ou deux mots.
const BABYF = ['Chat miaule', 'Chien aboie', 'Vache meuh', 'Canard coin-coin', 'Mouton bêê', 'Oiseau vole', 'Poisson nage', 'Lapin saute', 'Grenouille saute', 'Cheval court',
  'Soleil jaune', 'Ciel bleu', 'Herbe verte', 'Neige blanche', 'Citron jaune', 'Fraise rouge', 'Banane jaune', 'Feu chaud', 'Glace froide', 'Lune la nuit', 'Soleil le jour', 'Lait blanc',
  'Pomme ronde', 'Ballon rond', 'Eau mouille', 'Dodo la nuit', 'Main cinq doigts', 'Pied marche', 'Nez sent', 'Yeux voient', 'Oreilles entendent', 'Bouche mange', 'Voiture roule', 'Avion vole',
  'Bateau flotte', 'Papa et maman', 'Bébé dort', 'Abeille fait miel', 'Poule fait œuf', 'Éléphant est gros', 'Souris est petite', 'Girafe cou long', 'Tortue est lente', 'Lion rugit'];
const FACT_T = new Map();
BABYF.forEach((t) => FACT_T.set(t, 2));
FACTS.forEach((t) => { if (!FACT_T.has(t)) FACT_T.set(t, PT.get(t) || Math.max(3, difficultyOf(t))); });
const FACT_LIST = Array.from(FACT_T.keys());
// Il n'apprend que des faits vrais, adaptés à son âge : jamais au-dessus de son niveau, et plutôt proche de lui.
function improvise(ab) {
  const ok = FACT_LIST.filter((t) => FACT_T.get(t) <= ab), near = ok.filter((t) => FACT_T.get(t) >= ab - 1);
  const pool = near.length && Math.random() < .7 ? near : ok;
  return pool.length ? PRE + pick(pool) : null;
}
app.post('/api/vivi/instinct', auth, wrap(async (req, res) => {
  const out = await withVivi(req.user.id, async (v, c) => {
    const none = (message) => ({ ok: false, message, gain: 0, levelUp: false, vivi: view(v) });
    if (v.level <= 1) return none('Il est encore dans son œuf, il ne peut pas encore parler.');
    const stage = stageOf(v.level), ab = ABILITY[stage];
    if (!cooldown(v, 'lastInst', 4e3)) return none('Laisse-lui le temps de réfléchir !');
    const mem = (await c.query('SELECT text FROM memories WHERE user_id=$1 ORDER BY id DESC LIMIT 1000', [req.user.id])).rows.map((x) => x.text).filter((x) => !FAKE_RE.test(x));
    const have = new Set(mem);
    let text = null;
    if (mem.length < 1000 && !(mem.length && Math.random() < .25)) for (let i = 0; i < 60 && !text; i++) { const t = improvise(ab); if (t && !have.has(t)) text = t; }
    const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
    if (!text) { // il redit quelque chose qu'il connaît déjà
      if (!mem.length) return none('Il cherche ses mots… réessaie !');
      const old = pick(mem), again = babble(unPre(old), stage);
      return { ok: true, message: stage === 'adolescent' || stage === 'adulte' ? 'Je me souviens : « ' + again + ' » !' : 'Il redit : « ' + cap(again) + ' ! »', said: again, learnedNow: false, gain: 0, levelUp: false, vivi: view(v) };
    }
    await c.query('INSERT INTO memories(user_id,text) VALUES($1,$2)', [req.user.id, text]);
    v.counts.learn = (v.counts.learn || 0) + 1;
    const levelUp = addXp(v, 5), said = babble(unPre(text), stage);
    return { ok: true, message: stage === 'adolescent' || stage === 'adulte' ? 'Tiens, j’ai inventé : « ' + said + ' » !' : 'Il invente : « ' + cap(said) + ' ! »', said, learnedNow: true, gain: 5, levelUp, vivi: view(v) };
  });
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  out.memories = await recentMemories(req.user.id);
  out.learned = await learnedIds(req.user.id);
  res.json(out);
}));
try { require('./ai')({ app, auth, wrap, pool, withVivi, stageOf, view, cooldown, addXp, clamp }); } catch (e) { console.error('IA indisponible :', e.message); }
app.post('/api/vivi/talk', auth, wrap(async (req, res) => {
  const text = String(req.body.text || '').trim().slice(0, 200);
  if (!text) return res.status(400).json({ error: 'Dis quelque chose !' });
  const mem = (await pool.query('SELECT text FROM memories WHERE user_id=$1 ORDER BY id DESC LIMIT 200', [req.user.id])).rows;
  const q = words(text);
  let best = null, score = 0;
  for (const m of mem) { const s = [...words(m.text)].filter((w) => q.has(w)).length; if (s > score) { score = s; best = m.text; } }
  let message;
  if (best) message = 'Je me souviens : tu m’as dit « ' + (best.length > 120 ? best.slice(0, 117) + '…' : best) + ' »';
  else if (mem.length && Math.random() < 0.3) message = 'Je repense à ce que tu m’as appris : « ' + pick(mem).text.slice(0, 100) + ' »';
  else message = pick(['Hmm, je ne comprends pas tout, mais j’aime t’écouter !', 'Raconte-moi encore !', 'Tu peux m’apprendre des choses avec « Apprendre ».']);
  const out = await withVivi(req.user.id, (v) => {
    if (v.level <= 1) return { ok: false, message: 'Il est encore dans son œuf, il ne t’entend pas encore.', gain: 0, levelUp: false, vivi: view(v) };
    const gain = cooldown(v, 'lastTalk', 15e3) ? 1 : 0;
    v.affection = clamp(v.affection + 1);
    const levelUp = gain ? addXp(v, gain) : false;
    return { ok: true, message, gain, levelUp, vivi: view(v) };
  });
  if (!out) return res.status(404).json({ error: 'Pas d’Animouz' });
  res.json(out);
}));

/* ---------- Voix de VIVI : voix neuronale française (Piper), hauteur adaptée à l'âge ---------- */
const { spawn } = require('child_process');
const fs = require('fs');
const DATA_DIR = process.env.DATA_DIR || __dirname;
const TTS_DIR = path.join(DATA_DIR, 'tts-cache');
// [hauteur, rythme, voix Edge-TTS] : voix d'enfant pour les petits stades, voix d'homme (comme l'Assistant vocal) pour l'adulte
const VOICES = { 'embryon': [1.22, .92, 'fr-FR-EloiseNeural'], 'bébé': [1.18, .94, 'fr-FR-EloiseNeural'], 'enfant': [1.08, 1, 'fr-FR-EloiseNeural'], 'adolescent': [1, 1, 'fr-FR-VivienneMultilingualNeural'], 'adulte': [1, 1, 'fr-FR-RemyMultilingualNeural'] };
try { fs.mkdirSync(TTS_DIR, { recursive: true }); } catch {}
const ttsNorm = (t) => String(t).replace(/…/g, ', ').replace(/[«»]/g, '').replace(/\(.*?\)/g, '').replace(/\s+([,.!?;:])/g, '$1').replace(/\s+/g, ' ').trim();
const run = (cmd, args, input, low) => new Promise((ok, ko) => {
  const p = low ? spawn('nice', ['-n', '15', cmd].concat(args), { stdio: ['pipe', 'ignore', 'pipe'] }) : spawn(cmd, args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = ''; p.stderr.on('data', (d) => (err += d)); p.on('error', ko);
  p.on('close', (c) => (c === 0 ? ok() : ko(new Error(cmd + ' code ' + c + ' ' + err.slice(-300)))));
  p.stdin.on('error', () => {}); p.stdin.end(input || '');
});
// Émotions : le moteur de voix est neutre, alors on règle rythme, variation de hauteur, hauteur et volume selon le sens de la phrase
const EMO = {
  joie: { len: .9, ns: .98, nw: 1.1, pitch: 1.09, loud: -15.5 }, douleur: { len: .86, ns: 1, nw: 1.05, pitch: 1.14, loud: -13 },
  triste: { len: 1.32, ns: .5, nw: .7, pitch: .94, loud: -21 }, fatigue: { len: 1.28, ns: .55, nw: .75, pitch: .95, loud: -21 },
  froid: { len: 1.02, ns: .9, nw: 1, pitch: 1.03, loud: -17, fx: 'tremolo=f=11:d=0.4,' }, envie: { len: .93, ns: .92, nw: 1, pitch: 1.05, loud: -15.5 },
  surprise: { len: .93, ns: 1, nw: 1.05, pitch: 1.08, loud: -15 }, neutre: { len: 1, ns: .78, nw: .92, pitch: 1, loud: -17 } };
function emotionOf(t) {
  const x = t.toLowerCase();
  if (/(aïe|ouille|pas drôle|pourquoi tu fais|bong|mal partout|j’ai mal|j'ai mal|bobo)/.test(x)) return 'douleur';
  if (/(bou hou|bou\.\.\.|snif|ouin|triste|chagrin|cafard|morose|seul|moral)/.test(x)) return 'triste';
  if (/(brrr|froid|grelotte|tremblote|frigorifi|caille|ça gèle|frisquet|couverture|plaid)/.test(x)) return 'froid';
  if (/(dodo|nini|zzz|sommeil|fatigu|épuisé|crevé|pioncer|bailler|baille|écrouler)/.test(x)) return 'fatigue';
  if (/(hi hi|hihi|youpi|miam|bravo|super|merci|facile|je sais|stylé|ouiii|content|heureux|plaisir|jouons|on joue|viens|ballon|câlin|bisou)/.test(x)) return /(miam|faim|dalle|manger|table|grailler)/.test(x) && /(faim|dalle|grailler|creux|estomac|gargouille|gloups)/.test(x) ? 'envie' : 'joie';
  if (/(faim|dalle|manger|grailler|creux|estomac|gargouille|gloups|pomme)/.test(x)) return 'envie';
  if (/(hein|\?$)/.test(x)) return 'surprise';
  return 'neutre';
}
const voiceFile = (stage, text) => path.join(TTS_DIR, sha('v5|' + stage + '|' + text).slice(0, 32) + '.mp3');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
const pct = (x) => (x >= 1 ? '+' : '') + Math.round((x - 1) * 100) + '%';
async function edgeMp3(text, voice, rate, pitch, file) { // Edge-TTS : un fichier mp3 directement
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text, { rate, pitch });
    const chunks = [];
    await new Promise((ok, ko) => {
      const to = setTimeout(() => ko(new Error('délai dépassé')), 20000);
      audioStream.on('data', (d) => chunks.push(d));
      audioStream.on('end', () => { clearTimeout(to); ok(); });
      audioStream.on('error', (e) => { clearTimeout(to); ko(e); });
    });
    const buf = Buffer.concat(chunks);
    if (buf.length < 500) throw new Error('audio vide');
    fs.writeFileSync(file + '.tmp.mp3', buf); fs.renameSync(file + '.tmp.mp3', file);
  } finally { try { tts.close(); } catch {} }
}
let ttsChain = Promise.resolve(), ttsChainLow = Promise.resolve();
function makeVoice(stage, text, low) { // low : préparation à l'avance, jamais devant une demande du joueur
  const file = voiceFile(stage, text);
  if (fs.existsSync(file)) return Promise.resolve(file);
  const job = (low ? ttsChainLow : ttsChain).then(async () => {
    if (fs.existsSync(file)) return file;
    const [p0, t0, vc] = VOICES[stage], E = EMO[emotionOf(text)];
    await edgeMp3(text, vc, pct((1 / E.len) * (1 / t0)), pct(p0 * (1 + (E.pitch - 1) * .8)), file);
    return file;
  });
  if (low) ttsChainLow = job.catch(() => {}); else ttsChain = job.catch(() => {});
  return job;
}
const ttsUse = new Map();
app.get('/api/tts', auth, wrap(async (req, res) => {
  const stage = String(req.query.stage || ''), text = ttsNorm(req.query.text || '');
  if (!VOICES[stage] || !text || text.length > 200) return res.status(400).json({ error: 'Texte invalide.' });
  if (!fs.existsSync(voiceFile(stage, text))) { // limite la fabrication de nouvelles voix
    const now = Date.now(), u = ttsUse.get(req.user.id) || { n: 0, t: now };
    if (now - u.t > 10 * 60e3) { u.n = 0; u.t = now; }
    if (++u.n > 150) return res.status(429).json({ error: 'Trop de demandes de voix.' });
    ttsUse.set(req.user.id, u);
  }
  try {
    const f = await makeVoice(stage, text);
    res.set('Cache-Control', 'private, max-age=31536000'); res.type('audio/mpeg'); res.sendFile(f);
  } catch (e) { console.error('voix :', e.message); res.status(503).json({ error: 'Voix indisponible.' }); }
}));
// Prépare à l'avance les voix des mots appris et des réactions (en arrière-plan, une seule fois).
function prewarmVoices() {
  const jobs = [], seen = new Set(), add = (st, t) => { t = ttsNorm(t || ''); if (!t || t.length > 200 || !VOICES[st] || seen.has(st + '|' + t)) return; seen.add(st + '|' + t); jobs.push([st, t]); };
  const talking = Object.keys(VOICES).filter((st) => st !== 'embryon');
  for (const st of Object.keys(VOICES)) {
    for (const t of ['Hi hi hi hi !', 'Hein ?', 'Bou hou hou !']) add(st, t);
    for (const l of LESSONS) if (l.d <= ABILITY[st]) add(st, babble(l.text, st));
  }
  try { // phrases spontanées écrites dans l'appli (faim, froid, malade…) : on lit le tableau WANTS du client
    const src = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8'), i = src.indexOf('const WANTS = {'), j = src.indexOf('let wantAt', i);
    const W = new Function(src.slice(i, j) + '; return WANTS;')(), suf = { enfant: ' S’te plaît !', adolescent: ' Allez quoi !', adulte: ' Merci d’avance.' };
    for (const st of talking) for (const k of Object.keys(W)) for (const t of W[k][st] || []) { add(st, t); if (suf[st]) add(st, t + suf[st]); }
    add('bébé', 'Moi sait ! Moi sait !');
    for (const l of ['Les fruits', 'Les animaux', 'Les couleurs', 'Compter jusqu’à 5', 'Les additions', 'Les premiers mots']) {
      add('enfant', 'Tu veux voir ? Je sais « ' + l + ' » !'); add('adolescent', 'Au fait, j’ai bossé « ' + l + ' », je gère.'); add('adulte', 'Je me suis perfectionné : « ' + l + ' ».'); }
  } catch (e) { console.error('voix (phrases du client) :', e.message); }
  for (const st of talking) { // phrases des modules et des objets : prêtes avant que le joueur les entende
    for (const m of MODULES) for (const l of m.lessons) for (const q of l.qs) {
      add(st, q.ask);
      if (st === 'bébé') add(st, babble(q.ch[0], st));
      else add(st, { enfant: 'Je sais ! C’est « ' + q.ch[0] + ' » !', adolescent: 'Facile, c’est « ' + q.ch[0] + ' » !', adulte: 'Exact, c’est « ' + q.ch[0] + ' ».' }[st]);
    }
    if (st !== 'bébé') for (const sec of Object.values(ITEMS)) for (const it of Object.values(sec)) for (const t of it.msgs || []) add(st, t);
  }
  (async () => {
    let n = 0;
    for (const [s, t] of jobs) { try { if (!fs.existsSync(voiceFile(s, t))) { await makeVoice(s, t, true); n++; } } catch (e) { console.error('voix (préparation) :', e.message); } }
    console.log('Voix de VIVI prête (' + jobs.length + ' phrases, ' + n + ' fabriquées).');
  })();
}

app.get('/healthz', (req, res) => res.type('text').send('ok'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Introuvable' }));

/* ---------- Fichiers statiques (PWA) ---------- */
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, file) {
    if (/(sw\.js|\.html)$/.test(file)) res.set('Cache-Control', 'no-cache');
    else if (/manifest/.test(file)) res.set('Cache-Control', 'no-cache');
  }
}));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error(new Date().toISOString(), err);
  res.status(500).json({ error: 'Erreur du serveur.' });
});

(async () => {
  await pool.query(SCHEMA);
  setInterval(() => pool.query('DELETE FROM sessions WHERE expires_at<now()').catch(() => {}), 3600e3);
  const srv = app.listen(PORT, process.env.HOST || '0.0.0.0', () => console.log('Animouz up'));
  try { require('./arena')({ server: srv, pool, getCookie, sha }); } catch (e) { console.error('Arene indisponible :', e.message); }
  if (process.env.PREWARM_VOICES === '1') prewarmVoices(); // facultatif : prépare les voix à l'avance
})().catch((e) => { console.error('Démarrage impossible :', e.message); process.exit(1); });
