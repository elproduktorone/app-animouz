(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = ['#ff8fab', '#ffb703', '#8ecae6', '#95d5b2', '#cdb4db', '#ff9770'];
const root = $('#app');
let userEmail = '';
let mods = null, lastRes = null;
let vivi = null, items = null, memories = [], lessons = [], learned = [], react = null, reactT = null, offline = false, busy = false, installEvt = null, audio = null, muted = false;
try { muted = localStorage.getItem('vivi-muted') === '1'; } catch {}

/* ---------- Réseau ---------- */
function setOffline(v) { offline = v; const o = $('#offline'); o.hidden = !v; if (v) o.textContent = '📴 Hors ligne : mode entraînement. Soins et niveaux ne comptent pas, mais le temps passé et tes records seront enregistrés au retour du réseau.'; if (vivi) setBtns(); }
async function api(path, method = 'GET', body) {
  let r;
  try {
    r = await fetch('/api/' + path, { method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  } catch { setOffline(true); throw Object.assign(new Error('Pas de connexion.'), { offline: true }); }
  setOffline(false);
  let d = {}; try { d = await r.json(); } catch {}
  if (!r.ok) throw Object.assign(new Error(d.error || 'Une erreur est survenue.'), { status: r.status });
  return d;
}
window.addEventListener('online', () => start(true));
window.addEventListener('offline', () => setOffline(true));

/* ---------- Petits outils ---------- */
let toastT;
function toast(msg, action) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  if (action) { const b = document.createElement('button'); b.textContent = action.label; b.onclick = action.fn; t.append(b); }
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), action ? 15000 : 3500);
}
const APPV = 153; // numéro de version affiché dans le menu
document.addEventListener('contextmenu', (e) => { if (!(e.target.closest && e.target.closest('input,textarea'))) e.preventDefault(); });
function unlockAudio() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume(); loadSfx('bisou'); loadSfx('rire'); for (const k in HITSFX) loadSfx(HITSFX[k]); } catch {} }
addEventListener('pointerdown', unlockAudio, { passive: true }); addEventListener('keydown', unlockAudio, { passive: true });
// Vrais enregistrements (dossier /sfx) : chargés une fois, joués par le navigateur
const SFX = {}, HITSFX = { '👋': 'main', '🏀': 'balle', '🥊': 'gant', '🍳': 'poele', '☁️': 'coussin', '🔨': 'marteau', '🥧': 'tarte' };
function loadSfx(name) {
  if (SFX[name] !== undefined) return; SFX[name] = null;
  fetch('/sfx/' + name + '.mp3').then((r) => r.arrayBuffer()).then((b) => audio.decodeAudioData(b)).then((buf) => { SFX[name] = buf; }).catch(() => { SFX[name] = undefined; });
}
function playSfx(name, vol, rate) { // renvoie la durée en ms, ou 0 si le son n'est pas prêt
  if (muted || !SFX[name]) return 0;
  try { unlockAudio(); const n = audio.createBufferSource(), g = audio.createGain(); n.buffer = SFX[name]; if (rate) n.playbackRate.value = rate; g.gain.value = vol || 1; n.connect(g); g.connect(audio.destination); n.start(); return SFX[name].duration * 1000 / (rate || 1); } catch { return 0; }
}
function beep(notes) {
  if (muted) return;
  try {
    unlockAudio();
    let t = audio.currentTime;
    for (const [f, d] of notes) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.15, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
      o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + d); t += d * .9;
    }
  } catch {}
}
let talkT = null;
function mouthTalk(ms) { const s = $('#stage'); if (!s) return; s.classList.add('talking'); faceAnim('talk', ms); clearTimeout(talkT); talkT = setTimeout(() => { const t = $('#stage'); if (t) t.classList.remove('talking'); }, ms); }
setInterval(() => { if (!vivi || document.hidden || busy || !$('#stage') || document.querySelector('.game,.menuov')) return; if (vivi.mood === 'fatigué' || Math.random() < .35) return; animate(['wiggle', 'jump', 'wiggle'][Math.floor(Math.random() * 3)]); }, 9000);
// Paroles spontanees : Animouz demande ce dont il a besoin (faim, froid, maladie, envie de jouer...) et insiste s'il est ignore.
const WANTS = {
  malade: {
    'bébé': ['Aïe… bobo…', 'Bobo ! Bobo…', 'Mal… mal…'],
    enfant: ['J’ai mal au ventre… j’veux un bisou magique !', 'Je suis tout malade… soigne-moi, dis ?', 'Ouin… j’me sens pas bien…'],
    adolescent: ['Je suis pas bien là, vraiment… t’as de quoi me soigner ?', 'Grave mal au crâne… j’suis au bout de ma vie, là.', 'J’me sens trop nul… un petit soin, please ?'],
    adulte: ['Je ne me sens vraiment pas bien… un soin serait le bienvenu.', 'Je suis souffrant, j’ai besoin d’un peu d’aide.', 'Ça ne va pas du tout… pourrais-tu me soigner ?'] },
  faim: {
    'bébé': ['Miam-miam ? Miam-miam !', 'Miam ! Miam !', 'Mamam… miam…'],
    enfant: ['J’ai trop faim ! On mange, dis ?', 'Mon ventre fait des gloups-gloups !', 'Je veux une pomme, une pomme !'],
    adolescent: ['Wesh, j’ai la dalle… on mange quoi ?', 'J’ai trop faim, là, sérieux, je meurs.', 'Y a rien à grailler ? J’ai un creux de ouf.'],
    adulte: ['Je commence à avoir faim… on mange un morceau ?', 'Mon estomac proteste, il est temps de passer à table.', 'Un petit en-cas ne serait pas de refus.'] },
  froid: {
    'bébé': ['Brrr… brrr…', 'Froid… froid…', 'Couv… couv…'],
    enfant: ['Brrr, j’ai froid aux pieds ! Ma couverture ?', 'J’ai la tremblote ! Couvre-moi, dis ?', 'Il fait froid, j’veux ma doudou-couverture !'],
    adolescent: ['Il caille trop ici, t’as pas une couverture ?', 'J’suis frigorifié, c’est abusé.', 'Ça gèle, là… balance-moi un plaid, please.'],
    adulte: ['Il fait plutôt frais ici… une couverture serait agréable.', 'J’ai un peu froid, pourrais-tu me couvrir ?', 'Un plaid ne serait pas de refus, il fait frisquet.'] },
  sommeil: {
    'bébé': ['Dodo… dodo…', 'Zzz… zzz…', 'Nini… nini…'],
    enfant: ['J’ai sommeil… on fait dodo ?', 'Je baille… j’veux faire un gros dodo !', 'Je suis tout fatigué…'],
    adolescent: ['Trop crevé, j’vais m’écrouler là.', 'J’ai besoin de dormir, c’est vital, sérieux.', 'Laisse-moi pioncer, j’suis mort.'],
    adulte: ['Je suis épuisé… un peu de repos me ferait du bien.', 'La fatigue se fait sentir, je ferais bien une pause.', 'Je crois qu’il est temps d’aller dormir.'] },
  jouer: {
    'bébé': ['Jouer ? Jouer !', 'Ballon ! Ballon !', 'Ouiii… ouiii… jou !'],
    enfant: ['On joue ? On joue ? S’te plaît, s’te plaît !', 'Je m’ennuie ! Viens, on fait un jeu !', 'Youpi, jouons ensemble !'],
    adolescent: ['Je m’ennuie à mort… on se fait un jeu ?', 'Viens, on joue, ça va être stylé !', 'J’m’ennuie grave… on fait une partie ?'],
    adulte: ['Si on faisait une petite partie ? Ça nous détendrait.', 'J’ai envie de m’amuser un peu, tu te joins à moi ?', 'Un petit jeu pour se changer les idées ?'] },
  'câlin': {
    'bébé': ['Câlin… câlin…', 'Mama… bisou…', 'Bras ! Bras !'],
    enfant: ['Tu me fais un gros câlin, dis ?', 'J’veux un bisou ! Un bisou !', 'Viens me voir, j’suis tout seul…'],
    adolescent: ['Euh… t’es là ? J’voudrais juste pas être seul…', 'Un p’tit câlin, mais t’le dis à personne, hein.', 'J’me sens un peu seul, là… viens traîner avec moi.'],
    adulte: ['Un peu de compagnie me ferait du bien…', 'Je me sens un peu seul, viens me tenir compagnie.', 'Un petit moment de tendresse, ça fait toujours plaisir.'] },
  triste: {
    'bébé': ['Bou… bou…', 'Ouin… ouin…'],
    enfant: ['Je suis tout triste… reste avec moi, dis ?', 'Snif… j’ai un gros chagrin.'],
    adolescent: ['Ça va pas trop, là… ça te dit de rester un peu ?', 'J’ai le cafard, franchement… tu restes ?'],
    adulte: ['Je suis un peu morose aujourd’hui… ta présence me fait du bien.', 'Le moral n’est pas au beau fixe… tu restes un moment avec moi ?'] } };
let wantAt = 0, wantN = 0, lastWant = null;
function wantNow() {
  const v = vivi; if (!v || v.stage === 'œuf') return null;
  if (v.mood === 'malade' || v.health < 35) return 'malade';
  if (v.satiety < 35) return 'faim';
  if (v.energy < 30) return Math.random() < .5 ? 'froid' : 'sommeil';
  if (v.happiness < 40) return 'jouer';
  if (v.affection < 40) return 'câlin';
  if (v.happiness < 55 && Math.random() < .4) return 'triste';
  return null;
}
let lastAct = 0;
/* Mot d'appel « Animouz » : écoute en continu (navigateur, appli ouverte) puis agit comme le bouton micro */
let wakeOn = false, wakeR = null, wakeT = null;
try { wakeOn = localStorage.getItem('vivi-wake') === '1'; } catch {}
const WAKE = /\b(?:an+i+m+(?:ou+|u+|oo+|ous|oux|ouze|ouz|ouss)|animaux|anim ?ouze?|ani ?mous?|a ?nimouz)\b[\s,.!?]*/i;
function wakeStop() { try { if (window.AndroidSTT && window.AndroidSTT.wakeStop) window.AndroidSTT.wakeStop(); } catch {} try { if (wakeR) { wakeR.onend = null; wakeR.abort(); } } catch {} wakeR = null; }
function wakeStart() {
  clearInterval(wakeT);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, NAT = window.AndroidSTT && window.AndroidSTT.wakeStart ? window.AndroidSTT : null;
  if (!SR && !NAT) return;
  if (NAT) window.__wake = () => { const b = $('#tmic'); if (b && b.textContent === '🎤') b.click(); };
  wakeT = setInterval(() => {
    const mb = $('#tmic');
    const idle = wakeOn && mb && vivi && !document.hidden && mb.textContent === '🎤' && !document.querySelector('.game,.menuov') && !(voiceEl && !voiceEl.paused && !voiceEl.ended);
    if (!idle) { if (NAT || wakeR) wakeStop(); return; }
    if (NAT) { try { NAT.wakeStart(); } catch {} return; }
    if (window.AndroidSTT || wakeR) return;
    try {
      const r = new SR(); r.lang = 'fr-FR'; r.continuous = true; r.interimResults = true; wakeR = r;
      r.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = String(e.results[i][0].transcript || ''), m = t.match(WAKE);
          if (m) { const rest = t.slice(m.index + m[0].length).trim(); if (rest.length < 3) { wakeStop(); mb2().click(); return; } if (e.results[i].isFinal) { wakeStop(); talkText(rest.slice(0, 200)); return; } }
        }
      };
      r.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { wakeOn = false; try { localStorage.setItem('vivi-wake', '0'); } catch {} toast('Autorise le micro pour appeler Animouz par son nom.'); } };
      r.onend = () => { wakeR = null; };
      r.start();
    } catch { wakeR = null; }
  }, 2500);
}
const mb2 = () => $('#tmic');
function spontaneous() {
  if (Date.now() - lastAct < 25000 || (voiceEl && !voiceEl.paused && !voiceEl.ended) || ($('#bubble') && !$('#bubble').classList.contains('off') && $('#bubble').textContent)) return;
  if (!vivi || document.hidden || busy || !$('#stage') || document.querySelector('.game,.menuov')) return;
  const k = wantNow(); if (!k) { wantN = 0; lastWant = null; if (!mods) { mods = []; api('modules').then((d) => { mods = d.modules; }).catch(() => { mods = null; }); } else if (Date.now() - wantAt > 90000 && Math.random() < .15 && showOff()) wantAt = Date.now(); return; }
  const urgent = k === 'malade' || vivi.satiety < 15 || vivi.health < 25, gap = (urgent ? 30 : 75) * 1000;
  if (Date.now() - wantAt < gap) return;
  if (k === lastWant) wantN++; else { wantN = 0; lastWant = k; }
  const W = WANTS[k], list = W[vivi.stage] || W.enfant;
  let t = list[Math.floor(Math.random() * list.length)];
  if (wantN >= 2) t += { enfant: ' S’te plaît !', adolescent: ' Allez quoi !', adulte: ' Merci d’avance.' }[vivi.stage] || ' !';
  wantAt = Date.now(); speak(t, vivi.stage, t); animate(urgent ? 'shake' : 'wiggle');
  if (urgent && !muted) { try { beep(SOUNDS.no); } catch {} }
}
setInterval(spontaneous, 10000);
// Voix d’Animouz : voix française de qualité fabriquée par le serveur, plus aiguë et plus lente quand il est petit.
let voiceEl = null;
// Vrai rire enregistré : la voix lit mal « hihi », on joue donc le rire (plus grave quand il grandit) puis on dit le reste
const LAUGH = /(?:^|\s)(?:hi(?:\s?hi)+|ha(?:\s?ha)+|hé(?:\s?hé)+)\s*[!,.]?/gi, LRATE = { 'embryon': 1.15, 'bébé': 1.05, 'enfant': .95, 'adolescent': .85, 'adulte': .75 };
function speak(text, stage, show) {
  if (text && stage && stage !== 'œuf' && LAUGH.test(text)) {
    LAUGH.lastIndex = 0; const rest = String(text).replace(LAUGH, ' ').replace(/\s+/g, ' ').trim(), ms = muted ? 0 : playSfx('rire', 1, LRATE[stage] || 1);
    if (ms) { mouthTalk(ms); if (show) say(show, ms + 500); if (rest) setTimeout(() => speak(rest, stage, show), ms * .85); return; }
    if (!rest) { if (show) say(show); return; } text = rest;
  }
  LAUGH.lastIndex = 0;
  return speak2(text, stage, show);
}
function speak2(text, stage, show) { // `show` : texte de la bulle, affiché au moment exact où la voix démarre (voix, bouche et bulle restent synchronisées)
  const est = Math.min(4000, 500 + String(text || '').length * 70), talk = !!stage && stage !== 'œuf';
  let started = false;
  const go = (ms) => { if (started) return; started = true; if (show) say(show, (ms || est) + 450); if (text && talk) mouthTalk(ms || est); };
  if (!text || !talk) { if (show) say(show); return; }
  if (muted) return go(est);
  try {
    if (voiceEl) voiceEl.pause();
    const a = new Audio('/api/tts?v=5&stage=' + encodeURIComponent(stage) + '&text=' + encodeURIComponent(String(text).slice(0, 200)));
    voiceEl = a; a.preload = 'auto';
    a.addEventListener('playing', () => go(isFinite(a.duration) && a.duration > 0 ? a.duration * 1000 + 120 : est));
    a.addEventListener('error', () => go(est));
    setTimeout(() => go(est), 1800); // voix trop lente ou indisponible : on affiche quand même
    a.play().catch(() => go(est));
  } catch { go(est); }
}
// Bruits d'impact : chaque objet a son propre son (synthétisé, sans fichier)
let noiseBuf = null;
function impact(e) {
  if (muted) return;
  if (HITSFX[e] && playSfx(HITSFX[e])) return; // vrai enregistrement, sinon son synthétisé ci-dessous
  try {
    unlockAudio();
    const A = audio, t0 = A.currentTime;
    if (!noiseBuf) { noiseBuf = A.createBuffer(1, A.sampleRate, A.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const env = (g, at, dur, peak) => { g.gain.setValueAtTime(.0001, t0 + at); g.gain.exponentialRampToValueAtTime(peak, t0 + at + .006); g.gain.exponentialRampToValueAtTime(.0001, t0 + at + dur); };
    const tone = (type, f0, f1, dur, peak, at = 0) => { const o = A.createOscillator(), g = A.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t0 + at); o.frequency.exponentialRampToValueAtTime(f1, t0 + at + dur);
      env(g, at, dur, peak); o.connect(g); g.connect(A.destination); o.start(t0 + at); o.stop(t0 + at + dur + .02); };
    const noise = (ftype, f0, f1, q, dur, peak, at = 0) => { const n = A.createBufferSource(), f = A.createBiquadFilter(), g = A.createGain(); n.buffer = noiseBuf; f.type = ftype; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t0 + at); f.frequency.exponentialRampToValueAtTime(f1, t0 + at + dur); env(g, at, dur, peak); n.connect(f); f.connect(g); g.connect(A.destination); n.start(t0 + at, Math.random() * .5); n.stop(t0 + at + dur + .02); };
    if (e === '👋') { noise('highpass', 2200, 3500, 1, .09, .7); tone('triangle', 320, 160, .07, .25); } // claque
    else if (e === '🏀') { tone('sine', 170, 55, .24, .9); noise('lowpass', 500, 200, 1, .06, .3); tone('sine', 120, 70, .2, .4, .13); } // boing sourd
    else if (e === '🥊') { tone('sine', 120, 38, .28, 1); noise('lowpass', 1000, 250, 1, .14, .8); } // gros coup de poing
    else if (e === '🍳') { tone('sine', 520, 505, .6, .4); tone('sine', 1215, 1195, .45, .28); tone('sine', 2130, 2050, .3, .14); noise('highpass', 3000, 5000, 1, .04, .5); } // bong métallique
    else if (e === '☁️') { noise('lowpass', 380, 150, .7, .2, .55); tone('sine', 95, 50, .18, .35); } // pouf mou
    else if (e === '🔨') { tone('square', 600, 900, .12, .2); tone('square', 900, 520, .14, .2, .1); noise('highpass', 2500, 4000, 1, .03, .25); } // pouet
    else if (e === '💋') { // gros bisou : « mm » + succion qui monte + gros « smack » (pop de lèvres) + petit relâchement mouillé
      tone('sine', 190, 165, .15, .22); noise('bandpass', 600, 2400, 5, .17, .3, .02);
      tone('sine', 820, 230, .085, 1, .18); tone('triangle', 1500, 520, .05, .45, .18); noise('bandpass', 2600, 2200, 1.2, .03, .9, .18); noise('lowpass', 350, 200, 1, .07, .7, .18);
      noise('bandpass', 1700, 800, 7, .06, .3, .235); tone('sine', 380, 260, .05, .25, .25); }
    else if (e === '🥧') { noise('bandpass', 1100, 260, 2.5, .38, .95); tone('sine', 210, 70, .22, .35); tone('sine', 140, 90, .12, .2, .12); } // splaf
    else beep(SOUNDS.hit);
  } catch { beep(SOUNDS.hit); }
}
const SOUNDS = { feed: [[520, .1], [660, .15]], play: [[440, .08], [550, .08], [660, .12]], sleep: [[330, .25], [262, .3]],
  pet: [[700, .1], [880, .15]], heal: [[392, .1], [523, .2]], talk: [[600, .08]], learn: [[523, .1], [659, .1], [784, .2]],
  rire: [[700, .07], [900, .07], [700, .07], [900, .07], [800, .12]], yeux: [[300, .15], [250, .25]], pleurs: [[500, .25], [420, .3], [350, .4]],
  up: [[523, .1], [659, .1], [784, .1], [1046, .3]], no: [[220, .2]], hit: [[200, .1], [150, .2]], cover: [[392, .15], [330, .3]] };
const fmtT = (s) => { s = Math.max(0, Math.floor(s)); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return d ? d + ' j ' + h + ' h ' + m + ' min' : h ? h + ' h ' + String(m).padStart(2, '0') + ' min ' + String(x).padStart(2, '0') + ' s' : m ? m + ' min ' + String(x).padStart(2, '0') + ' s' : x + ' s'; };
let tAt = Date.now(), lastV = null, lastMood = null;
const parisF = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
function sinceMidnight() { const p = {}; parisF.formatToParts(new Date()).forEach((x) => (p[x.type] = +x.value)); return p.hour * 3600 + p.minute * 60 + p.second; }
function tickClock() {
  const c = $('#clock'); if (!c || !vivi || vivi.ageSec === undefined) return;
  const dt = (Date.now() - tAt) / 1000;
  const live = document.hidden ? 0 : dt;
  c.innerHTML = `🎂 Âge <b>${fmtC(vivi.ageSec + dt)}</b> · ⏱️ Ensemble <b>${fmtC((vivi.totalSec || 0) + live)}</b> · 📅 Aujourd’hui <b>${fmtC((vivi.todaySec || 0) + live)}</b>`;
}
setInterval(tickClock, 1000);
function tod() { const h = new Date().getHours(); document.body.dataset.tod = h < 6 ? 'nuit' : h < 11 ? 'matin' : h < 18 ? 'jour' : h < 21 ? 'soir' : 'nuit'; }
tod(); setInterval(tod, 60000);
let lastCnt = document.hidden ? 0 : Date.now();
const pDay = () => new Date().toLocaleDateString('fr-CA');
function offQ(add) { try { const q = JSON.parse(localStorage.getItem('vivi-offsec') || '{}'); if (add) { const k = pDay(); q[k] = (q[k] || 0) + add; localStorage.setItem('vivi-offsec', JSON.stringify(q)); } return q; } catch { return {}; } }
async function flushPing(force) {
  if (!vivi || !lastCnt) return; const now = Date.now(), sec = Math.min(120, (now - lastCnt) / 1000); lastCnt = document.hidden ? 0 : now; if (sec < 1 && !force) return;
  const q = offQ(), off = Object.keys(q).map((k) => ({ d: k, s: Math.round(q[k]) })).filter((o) => o.s > 0); let r;
  try { r = await fetch('/api/vivi/ping', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sec, off, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }) }); } catch { if (sec >= 1) offQ(sec); return; }
  if (!r.ok) { if (sec >= 1) offQ(sec); return; }
  try { const d = await r.json(); if (off.length) { try { localStorage.removeItem('vivi-offsec'); } catch {} } if (d.vivi && !busy) { vivi.ageSec = d.vivi.ageSec; vivi.todaySec = d.vivi.todaySec; vivi.totalSec = d.vivi.totalSec; tAt = Date.now(); } } catch {}
}
setInterval(flushPing, 10000);
addEventListener('online', () => flushPing(true)); setTimeout(() => flushPing(true), 4000);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushPing(); else lastCnt = Date.now(); });
addEventListener('pagehide', flushPing);
const fmtC = (s) => { s = Math.max(0, Math.floor(s)); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60, z = (n) => String(n).padStart(2, '0'); return d ? d + 'j ' + h + 'h' : h ? h + 'h' + z(m) : m ? m + 'm' + z(x) + 's' : x + 's'; };
const ageText = (h) => (h < 1 ? 'vient de naître' : h < 48 ? h + ' h' : Math.floor(h / 24) + ' jours');
const MOODS = { content: 'content 😊', joyeux: 'joyeux 🤩', triste: 'triste 😢', fatigué: 'fatigué 😴', affamé: 'affamé 🍽️', malade: 'malade 🤒' };
const IDLE = { content: 'Coucou ! On fait quelque chose ?', joyeux: 'Je suis super heureux !', triste: 'Tu m’as manqué…',
  fatigué: 'J’ai un peu sommeil…', affamé: 'J’ai un petit creux…', malade: 'Je ne me sens pas très bien.' };

/* ---------- Dessin d’Animouz : une petite créature-pousse qui change à chaque stade ---------- */
const mix = (h, t) => { const n = parseInt(h.slice(1), 16); const f = (v) => Math.round(t >= 0 ? v + (255 - v) * t : v * (1 + t)); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join(''); };
const OLD_LVL = 20, isOld = (v) => v.stage === 'adulte' && v.level >= OLD_LVL, stageName = (v) => (isOld(v) ? 'vieillard' : v.stage);
let PREV = null, PREVI = -1;
const HR = { 'bébé': 57, enfant: 48, adolescent: 43, adulte: 42, vieillard: 40 };
const LEAF = '#6fcf7f', LEAFD = '#3fa65a', GOLD = '#ffd23f', INK = '#3b2a3a';
const star = (cx, cy, r, fill, op = 1) => { let p = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r; p += (i ? 'L' : 'M') + (cx + rr * Math.cos(a)).toFixed(1) + ' ' + (cy + rr * Math.sin(a)).toFixed(1); } return `<path d="${p}Z" fill="${fill}" opacity="${op}"/>`; };
const sparkle = (x, y, r, col) => `<path class="tw" d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z" fill="${col}"/>`;
const leaf = (x, y, rot, len, fill = LEAF) => `<g class="sway"><g transform="translate(${x} ${y}) rotate(${rot})"><path d="M0 0Q${len * .5} ${-len * .42} ${len} 0Q${len * .5} ${len * .42} 0 0Z" fill="${fill}"/><path d="M2 0L${len * .85} 0" stroke="#fff" stroke-opacity=".55" stroke-width="1.5" stroke-linecap="round"/></g></g>`;
const flower = (x, y, r, petal) => { let p = ''; for (let i = 0; i < 5; i++) p += `<ellipse cx="0" cy="${-r * .8}" rx="${r * .5}" ry="${r * .62}" fill="${petal}" transform="rotate(${i * 72})"/>`; return `<g transform="translate(${x} ${y})">${p}<circle r="${r * .38}" fill="${GOLD}"/></g>`; };
const bowSvg = (x, y, rot = 0, s = 1) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M0 0l-17-10v20zM0 0l17-10v20z" fill="#e0577f"/><circle r="4.5" fill="#ffd1dc"/></g>`;
const crownSvg = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-22 12l5-22 10 12 7-18 7 18 10-12 5 22z" fill="${GOLD}" stroke="#e0a800" stroke-width="2" stroke-linejoin="round"/><circle cx="0" cy="-2" r="2.6" fill="#ff6b9d"/></g>`;

const accAt = (x, y, s, body) => `<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`;
let ACC_NOW = {}, CUST_NOW = {};
const HUES = [0, 45, 95, 150, 200, 250, 300, 335], NOCOL = ['tophat', 'mustache', 'shades'];
const EYEC = [['#a8f0dc', '#1f8f86'], ['#b8dcff', '#2a62c4'], ['#e0c8ff', '#6c3fc2'], ['#ffd0e6', '#d6408c'], ['#ffe9a8', '#c98a00'], ['#d2f5a8', '#3c9a2a'], ['#ffc4c0', '#c0392b'], ['#f0f0f8', '#7a7f99']];
const modOf = (id) => ((CUST_NOW[id] || {}).m | 0), colOf = (id) => ((CUST_NOW[id] || {}).c | 0);
const tint = (id, t) => { const c = colOf(id); return c > 0 && !NOCOL.includes(id) && t ? `<defs><filter id="hu${HUES[c]}" x="-40%" y="-40%" width="180%" height="180%" color-interpolation-filters="sRGB"><feColorMatrix type="hueRotate" values="${HUES[c]}"/></filter></defs><g filter="url(#hu${HUES[c]})">${t}</g>` : t; };
const heartP = (r) => `M0 ${r * .9}C${-r * 1.7} ${-r * .15} ${-r * .8} ${-r * 1.15} 0 ${-r * .35}C${r * .8} ${-r * 1.15} ${r * 1.7} ${-r * .15} 0 ${r * .9}Z`;
const moonP = (r) => `M${r * .3} ${-r}A${r} ${r} 0 1 0 ${r * .3} ${r}A${r * .75} ${r * .75} 0 1 1 ${r * .3} ${-r}Z`;
const boltP = (r) => `M${r * .25} ${-r}L${-r * .65} ${r * .15}H${-r * .05}L${-r * .25} ${r}L${r * .65} ${-r * .25}H${r * .05}Z`;
const spark4 = (r) => `M0 ${-r}Q0 0 ${r} 0Q0 0 0 ${r}Q0 0 ${-r} 0Q0 0 0 ${-r}Z`;
const shapeM = (m, r, fill, st) => { const sw = st ? ` stroke="${st}" stroke-width="2" stroke-linejoin="round"` : ''; return [star(0, 0, r, fill).replace('/>', sw + '/>'), `<path d="${heartP(r)}" fill="${fill}"${sw}/>`, `<path d="${moonP(r)}" fill="${fill}"${sw}/>`, `<path d="${spark4(r * 1.1)}" fill="${fill}"${sw}/>`, `<path d="${boltP(r)}" fill="${fill}"${sw}/>`][m] || ''; };
const flowerM = (x, y, r, petal, m = 0) => {
  if (m === 1) { let p = ''; for (let i = 0; i < 10; i++) p += `<ellipse cy="${-r * .85}" rx="${r * .2}" ry="${r * .62}" fill="${petal}" transform="rotate(${i * 36})"/>`; return `<g transform="translate(${x} ${y})">${p}<circle r="${r * .4}" fill="${GOLD}"/></g>`; }
  if (m === 2) return `<g transform="translate(${x} ${y})"><path d="M${-r * .7} ${r * .5}Q${-r * .9} ${-r} ${-r * .35} ${-r * .8}L0 ${-r * .3}L${r * .35} ${-r * .8}Q${r * .9} ${-r} ${r * .7} ${r * .5}Q0 ${r * 1.1} ${-r * .7} ${r * .5}Z" fill="${petal}"/><path d="M0 ${-r * .3}V${r * .8}" stroke="#fff" stroke-opacity=".5" stroke-width="1.4"/></g>`;
  if (m === 3) return `<g transform="translate(${x} ${y})"><circle r="${r * .95}" fill="${petal}"/><circle r="${r * .65}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.6"/><circle r="${r * .35}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.6"/></g>`;
  return flower(x, y, r, petal);
};
const ctr = (x, y, r, s, b) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${b}</g>`;
const bowM = (x, y, rot, s, c1, c2, m = 0) => ctr(x, y, rot, s, (m === 2 ? `<circle cx="-11" r="10" fill="${c1}"/><circle cx="11" r="10" fill="${c1}"/><g fill="${c2}"><circle cx="-12" cy="-3" r="2"/><circle cx="-9" cy="4" r="2"/><circle cx="12" cy="-3" r="2"/><circle cx="9" cy="4" r="2"/></g>` : `<path d="M0 0l-17-10v20zM0 0l17-10v20z" fill="${c1}"/>`) + (m === 1 ? `<path d="M-3 4L-11 24L-3 20L0 27L3 20L11 24L3 4Z" fill="${c1}" opacity=".85"/>` : '') + `<circle r="4.5" fill="${c2}"/>`);
const ACCH = { // tête : [x, y, échelle]
  crown: ([x, y, s], m) => accAt(x, y, s, m === 2 ? `<path d="M-24 12Q0-16 24 12Z" fill="${GOLD}" stroke="#e0a800" stroke-width="2" stroke-linejoin="round"/><circle cy="-2" r="4.5" fill="#6ec6ff"/><circle cx="-14" cy="6" r="2.2" fill="#ff6b9d"/><circle cx="14" cy="6" r="2.2" fill="#ff6b9d"/>` : `<path d="M-22 12l5-22 10 12 7-18 7 18 10-12 5 22z" fill="${GOLD}" stroke="#e0a800" stroke-width="2" stroke-linejoin="round"/>` + (m === 1 ? '<circle cx="-17" cy="-11" r="3.4" fill="#fff"/><circle cx="0" cy="-19" r="3.4" fill="#fff"/><circle cx="17" cy="-11" r="3.4" fill="#fff"/>' : '<circle cx="0" cy="-2" r="2.6" fill="#ff6b9d"/>')),
  partyhat: ([x, y, s]) => accAt(x, y, s, `<path d="M-15 12L0-28L15 12Z" fill="#ff6fb5" stroke="#d6408c" stroke-width="2" stroke-linejoin="round"/><path d="M-9 0H9M-5-11H5" stroke="#fff" stroke-width="3"/><circle cy="-29" r="5" fill="${GOLD}"/>`),
  beanie: ([x, y, s]) => accAt(x, y, s, `<path d="M-23 12Q-23-16 0-16Q23-16 23 12Z" fill="#4aa3df"/><rect x="-25" y="6" width="50" height="9" rx="4" fill="#2f7fb8"/><circle cy="-18" r="6" fill="#fff"/>`),
  tophat: ([x, y, s]) => accAt(x, y, s, `<rect x="-26" y="4" width="52" height="8" rx="4" fill="#2b2b3a"/><rect x="-16" y="-26" width="32" height="32" rx="3" fill="#2b2b3a"/><rect x="-16" y="-6" width="32" height="7" fill="#e0577f"/>`),
  halo: ([x, y, s]) => accAt(x, y, s, `<ellipse cy="-12" rx="22" ry="7" fill="none" stroke="${GOLD}" stroke-width="5"/><ellipse cy="-12" rx="22" ry="7" fill="none" stroke="#fff6b0" stroke-width="1.5"/>`),
  flowercrown: ([x, y, s], m) => accAt(x, y, s, `${flowerM(-20, 8, 7, '#ff8fab', m)}${flowerM(0, 2, 8, '#ffd23f', m)}${flowerM(20, 8, 7, '#8fd3ff', m)}`),
  catears: ([x, y, s]) => accAt(x, y, s, '<path d="M-26 12L-22-20L-4 6Z" fill="#ffb347"/><path d="M26 12L22-20L4 6Z" fill="#ffb347"/><path d="M-21 6L-20-9L-11 3Z" fill="#ff8fab"/><path d="M21 6L20-9L11 3Z" fill="#ff8fab"/>'),
  propeller: ([x, y, s]) => accAt(x, y, s, '<path d="M-21 12Q-21-8 0-8Q21-8 21 12Z" fill="#ff5c5c"/><rect x="-3" y="6" width="6" height="6" fill="#ffd23f"/><rect x="-2" y="-17" width="4" height="10" rx="1" fill="#555"/><g><animateTransform attributeName="transform" type="scale" values="1 1;.2 1;1 1" dur=".5s" repeatCount="indefinite"/><ellipse cx="-14" cy="-18" rx="14" ry="3.2" fill="#4aa3df"/><ellipse cx="14" cy="-18" rx="14" ry="3.2" fill="#ffd23f"/></g>'),
  unicorn: ([x, y, s]) => accAt(x, y, s, '<circle cx="-12" cy="8" r="6" fill="#ff9ecb"/><circle cx="12" cy="8" r="6" fill="#b5a1ff"/><path d="M-8 12L0-32L8 12Z" fill="#fff4ff" stroke="#e0a8ff" stroke-width="2" stroke-linejoin="round"/><path d="M-6 3L6 0M-4-8L4-11M-2-19L2-21" stroke="#c77dff" stroke-width="2.6" stroke-linecap="round"/><path class="tw" d="M0-38Q0-34 4-34Q0-34 0-30Q0-34-4-34Q0-34 0-38Z" fill="' + GOLD + '"/>'),
  antennae: ([x, y, s]) => accAt(x, y, s, '<path d="M-10 12Q-22-6-20-22M10 12Q22-6 20-22" fill="none" stroke="#555" stroke-width="3" stroke-linecap="round"/><circle cx="-20" cy="-23" r="6" fill="#7cff6b"><animate attributeName="opacity" values="1;.35;1" dur="1.2s" repeatCount="indefinite"/></circle><circle cx="20" cy="-23" r="6" fill="#ff6bd6"><animate attributeName="opacity" values=".35;1;.35" dur="1.2s" repeatCount="indefinite"/></circle>'),
  wizard: ([x, y, s]) => accAt(x, y, s, `<path d="M-24 12Q-8 8-4-10Q0-26 6-36Q10-14 14 0Q18 8 26 12Z" fill="#5b4bc4"/><ellipse cy="12" rx="31" ry="6" fill="#4a3aa8"/><path d="M-22 6Q0 14 24 6" fill="none" stroke="${GOLD}" stroke-width="2.5"/>${star(2, -8, 6, GOLD)}${star(-9, 3, 3.6, '#fff')}${star(10, 2, 3, '#fff')}`),
  cloud: ([x, y, s]) => accAt(x, y, s, '<g fill="#eaf4ff"><circle cx="-12" cy="-8" r="10"/><circle cx="2" cy="-14" r="13"/><circle cx="16" cy="-7" r="9"/><rect x="-18" y="-8" width="40" height="10" rx="5"/></g><g fill="#6ec6ff"><path d="M-8 8q-3 5 0 7q3-2 0-7z"><animateTransform attributeName="transform" type="translate" values="0 0;0 10" dur="1s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;0" dur="1s" repeatCount="indefinite"/></path><path d="M6 8q-3 5 0 7q3-2 0-7z"><animateTransform attributeName="transform" type="translate" values="0 0;0 10" dur="1s" begin=".35s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;0" dur="1s" begin=".35s" repeatCount="indefinite"/></path></g>')
};
const ACCB = { // nœud / oreille : [x, y, rotation, échelle]
  bow: ([x, y, r, s], m) => bowM(x, y, r, s, '#e0577f', '#ffd1dc', m), bowblue: ([x, y, r, s], m) => bowM(x, y, r, s, '#4aa3df', '#d6ecff', m), bowgold: ([x, y, r, s], m) => bowM(x, y, r, s, '#e0a800', '#fff2b0', m),
  flowerear: ([x, y, r, s], m) => ctr(x, y, r, s, flowerM(0, 0, 9, '#ff9a3c', m)),
  starpin: ([x, y, r, s], m) => ctr(x, y, r, s, shapeM(m, 11, GOLD)),
  butterfly: ([x, y, r, s]) => ctr(x, y, r, s, '<g><animateTransform attributeName="transform" type="scale" values="1 1;.5 1;1 1" dur="1.4s" repeatCount="indefinite"/><path d="M0 0C-6-14-22-12-18 0C-22 10-6 10 0 2Z" fill="#b57bff"/><path d="M0 0C6-14 22-12 18 0C22 10 6 10 0 2Z" fill="#ff8fd0"/><circle cx="-11" cy="-1" r="2.4" fill="#fff" opacity=".7"/><circle cx="11" cy="-1" r="2.4" fill="#fff" opacity=".7"/></g><ellipse rx="1.8" ry="7" fill="#3b2a3a"/><path d="M0-6Q-3-12-6-12M0-6Q3-12 6-12" fill="none" stroke="#3b2a3a" stroke-width="1.2"/>'),
  feather: ([x, y, r, s]) => ctr(x, y, r, s, '<path d="M0 16C-11 5-9-15 2-26C9-12 11 5 0 16Z" fill="#7fe0d0"/><path d="M0 16L2-24" stroke="#2a9d8f" stroke-width="1.8" stroke-linecap="round"/><path d="M1 4L-6 0M2-6L-5-10M2-14L8-18M1-2L8-5" stroke="#2a9d8f" stroke-width="1" opacity=".6"/>'),
  bolt: ([x, y, r, s]) => ctr(x, y, r, s, `<path d="${boltP(15)}" fill="${GOLD}" stroke="#e0a800" stroke-width="2" stroke-linejoin="round"/>`)
};
const spiralP = (cx, cy, r) => { let d = ''; for (let i = 0; i <= 40; i++) { const a = i * .42, rr = r * i / 40; d += (i ? 'L' : 'M') + (cx + rr * Math.cos(a)).toFixed(1) + ' ' + (cy + rr * Math.sin(a)).toFixed(1); } return d; };
const ACCF = { // visage : repère du visage (yeux en 76,100 et 124,100)
  glasses: '<g fill="rgba(255,255,255,.25)" stroke="#3b2a3a" stroke-width="4"><circle cx="76" cy="100" r="21"/><circle cx="124" cy="100" r="21"/><path d="M97 100h6"/></g>',
  shades: '<rect x="46" y="72" width="54" height="54" rx="20" fill="#222"/><rect x="100" y="72" width="54" height="54" rx="20" fill="#222"/><path d="M96 92h8" stroke="#222" stroke-width="6"/><path d="M56 82q8-6 18-6" stroke="#fff" stroke-opacity=".25" stroke-width="3" fill="none" stroke-linecap="round"/>',
  heartglasses: '<g fill="#ff5c8a" stroke="#c23764" stroke-width="3"><path transform="translate(76 104) scale(1.1)" d="M0 12C-26-6-16-26 0-14C16-26 26-6 0 12Z"/><path transform="translate(124 104) scale(1.1)" d="M0 12C-26-6-16-26 0-14C16-26 26-6 0 12Z"/></g>',
  mustache: '<path d="M100 134Q86 124 70 136Q84 148 100 140Q116 148 130 136Q114 124 100 134Z" fill="#4a2f2a"/>',
  freckles: '<g fill="#b5651d" opacity=".8"><circle cx="46" cy="120" r="2"/><circle cx="55" cy="127" r="2"/><circle cx="64" cy="121" r="2"/><circle cx="136" cy="121" r="2"/><circle cx="145" cy="127" r="2"/><circle cx="154" cy="120" r="2"/><circle cx="52" cy="136" r="1.6"/><circle cx="148" cy="136" r="1.6"/></g>',
  monocle: `<circle cx="124" cy="100" r="23" fill="rgba(255,255,255,.2)" stroke="${GOLD}" stroke-width="4"/><path d="M144 112Q166 140 152 176" fill="none" stroke="${GOLD}" stroke-width="2.2"/>`,
  spiral: `<g fill="#fff" stroke="#7b3fe4" stroke-width="3.5"><circle cx="76" cy="100" r="22"/><circle cx="124" cy="100" r="22"/></g><g fill="none" stroke="#7b3fe4" stroke-width="2.6" stroke-linecap="round"><path d="${spiralP(76, 100, 18)}"><animateTransform attributeName="transform" type="rotate" from="0 76 100" to="360 76 100" dur="3s" repeatCount="indefinite"/></path><path d="${spiralP(124, 100, 18)}"><animateTransform attributeName="transform" type="rotate" from="360 124 100" to="0 124 100" dur="3s" repeatCount="indefinite"/></path></g><path d="M98 100h4" stroke="#7b3fe4" stroke-width="4"/>`,
  mask: '<path fill-rule="evenodd" d="M44 100Q62 76 100 92Q138 76 156 100Q150 120 126 118Q112 116 100 106Q88 116 74 118Q50 120 44 100ZM62 100a14 11 0 1 0 28 0a14 11 0 1 0-28 0ZM110 100a14 11 0 1 0 28 0a14 11 0 1 0-28 0Z" fill="#e0456a" stroke="#a82a4a" stroke-width="2.5"/>'
};
const ruffP = () => { let s = ''; for (let i = 0; i < 11; i++) { const x = 56 + i * 8.8, u = (x - 100) / 46; s += `<circle cx="${x.toFixed(1)}" cy="${(152 + (1 - u * u) * 18).toFixed(1)}" r="8" fill="#fff" stroke="#e6d5e0" stroke-width="2"/>`; } return s; };
const ACCN = { // cou
  scarf: '<path d="M58 150Q100 172 142 150L146 166Q100 188 54 166Z" fill="#e0577f"/><rect x="118" y="160" width="16" height="30" rx="5" fill="#c9456d"/>',
  bowtie: '<path d="M100 162l-24-14v28zM100 162l24-14v28z" fill="#4aa3df"/><circle cx="100" cy="162" r="6" fill="#2f7fb8"/>',
  necklace: '<path d="M62 150Q100 184 138 150" fill="none" stroke="#fff" stroke-width="7" stroke-dasharray="0.1 11" stroke-linecap="round"/>',
  medal: '<path d="M86 150L100 172L114 150" fill="none" stroke="#e0577f" stroke-width="5"/><circle cx="100" cy="178" r="11" fill="#ffd23f" stroke="#e0a800" stroke-width="3"/>',
  bell: '<path d="M66 152Q100 168 134 152" fill="none" stroke="#e0577f" stroke-width="4"/><circle cx="100" cy="166" r="9" fill="#ffd23f" stroke="#e0a800" stroke-width="3"/><path d="M100 170v5" stroke="#b07a00" stroke-width="2"/>',
  moonpend: `<path d="M68 152Q100 178 132 152" fill="none" stroke="${GOLD}" stroke-width="2.6"/><g transform="translate(100 180) rotate(-20)"><path d="${moonP(11)}" fill="#d8ecff" stroke="#9cc4ea" stroke-width="2"/></g>${star(112, 170, 3.6, '#fff')}`,
  ruff: ruffP(),
  cape: `<path d="M56 148L36 202Q100 180 164 202L144 148Q100 166 56 148Z" fill="#d62839"/><path d="M56 148Q100 166 144 148" fill="none" stroke="#a81c2c" stroke-width="3"/><circle cx="60" cy="150" r="5" fill="${GOLD}"/><circle cx="140" cy="150" r="5" fill="${GOLD}"/>`
};
const ACCT = { // poitrine (repère du visage, sous le cou)
  chestStar: (m) => `<g transform="translate(100 202)">${shapeM(m, 14, GOLD, '#e0a800')}</g>`,
  badge: (m) => `<g transform="translate(100 202)">${m === 1 ? `<circle r="14" fill="#4aa3df" stroke="#2f7fb8" stroke-width="3"/><path transform="scale(.7)" d="${heartP(10)}" fill="#fff"/>` : m === 2 ? `<path d="M0-15L13-7.5V7.5L0 15L-13 7.5V-7.5Z" fill="#8e5bd6" stroke="#5f3aa5" stroke-width="3"/><path d="${boltP(8)}" fill="${GOLD}"/>` : `<path d="M-13-12H13V4Q13 13 0 17Q-13 13-13 4Z" fill="#e0577f" stroke="#a82a4a" stroke-width="3"/>${star(0, 0, 8, GOLD)}`}</g>`,
  medal: () => `<g transform="translate(100 202)"><path d="M-9-15L-2-2H2L9-15Z" fill="#e0577f"/><circle cy="6" r="11" fill="#ffd23f" stroke="#e0a800" stroke-width="2.5"/>${star(0, 6, 6, '#fff3b0')}</g>`,
  ruby: () => `<g transform="translate(100 203)"><path d="${heartP(11)}" fill="#e0306a" stroke="#a31f4c" stroke-width="2.5" stroke-linejoin="round"/><ellipse cx="-4" cy="-4" rx="3" ry="1.8" fill="#fff" opacity=".7"/></g>`,
  flowerpin: () => `<g transform="translate(100 202)">${flower(0, 0, 11, '#ff8fab')}</g>`,
  moonpin: () => `<g transform="translate(100 202)"><path d="M5-14A14 14 0 1 0 5 14A10 10 0 1 1 5-14Z" fill="#ffe27a" stroke="#e0a800" stroke-width="2"/></g>`,
  bolt: () => `<g transform="translate(100 202)"><path d="M3-16L-9 3H-1L-4 16L10-5H2Z" fill="#ffd23f" stroke="#e0a800" stroke-width="2" stroke-linejoin="round"/></g>`,
  pearl: () => `<g transform="translate(100 202)"><circle r="10" fill="#e8f4ff" stroke="#9cc8e8" stroke-width="2.5"/><circle cx="-3.5" cy="-3.5" r="3" fill="#fff"/></g>`,
  gem: () => `<g transform="translate(100 204)"><path d="M0-16L14-4L0 16L-14-4Z" fill="#6ec6ff" stroke="#2f8ad6" stroke-width="2.5" stroke-linejoin="round"/><path d="M-14-4H14M0-16L-5-4L0 16L5-4Z" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.5"/><path class="tw" d="M12-16Q12-13 15-13Q12-13 12-10Q12-13 9-13Q12-13 12-16Z" fill="#fff"/></g>`
};
// Visage (yeux, joues, bouche) : réutilisé à chaque stade. (fx, fy) = centre du visage, fs = taille.
function faceOrig(mood, rx, st, fx, fy, fs) {
  const sleepy = mood === 'fatigué';
  const RX = {
    rire: { eyes: `<path d="M64 104q14-16 28 0M108 104q14-16 28 0" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M62 112q-6 10-2 18M138 112q6 10 2 18" fill="none" stroke="#6ec6ff" stroke-width="4" stroke-linecap="round"/>`, mouth: `<path d="M74 126Q100 176 126 126Z" fill="#7a2e4a" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><ellipse cx="100" cy="150" rx="12" ry="7" fill="#ff8fab"/>` },
    yeux: { eyes: `<circle cx="76" cy="98" r="18" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="124" cy="98" r="18" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="76" cy="98" r="4" fill="${INK}"/><circle cx="124" cy="98" r="4" fill="${INK}"/><path d="M58 70l16-6M142 70l-16-6" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`, mouth: `<ellipse cx="100" cy="146" rx="8" ry="10" fill="#7a2e4a" stroke="${INK}" stroke-width="3"/>` },
    pleurs: { eyes: `<path d="M64 100q12 8 24 0M112 100q12 8 24 0" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><path d="M72 106q-4 24-2 40M128 106q4 24 2 40" fill="none" stroke="#6ec6ff" stroke-width="6" stroke-linecap="round"/>`, mouth: `<path d="M80 150Q100 126 120 150Z" fill="#7a2e4a" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` }
  }[rx];
  const eyes = RX ? RX.eyes : sleepy || st === 'embryon'
    ? `<path d="M68 102q10 8 20 0M112 102q10 8 20 0" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`
    : `<ellipse cx="78" cy="100" rx="11" ry="13" fill="${INK}"/><ellipse cx="122" cy="100" rx="11" ry="13" fill="${INK}"/><circle cx="82" cy="94" r="4.5" fill="#fff"/><circle cx="126" cy="94" r="4.5" fill="#fff"/><circle cx="74" cy="106" r="2" fill="#fff" opacity=".8"/><circle cx="118" cy="106" r="2" fill="#fff" opacity=".8"/>` +
      (mood === 'triste' ? `<path d="M64 82l24 7M136 82l-24 7" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>` : '');
  const mouth = { content: `<path d="M84 134Q100 148 116 134" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
    joyeux: `<path d="M78 128Q100 165 122 128Z" fill="#7a2e4a" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><ellipse cx="100" cy="146" rx="9" ry="5" fill="#ff8fab"/>`,
    triste: `<path d="M84 146Q100 130 116 146" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
    malade: `<path d="M80 140q7-7 13 0t13 0t13 0" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
    fatigué: `<path d="M90 142h20" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
    affamé: `<ellipse cx="100" cy="142" rx="9" ry="11" fill="#7a2e4a"/>` }[mood] || '';
  const brows = (RX || mood === 'triste' || sleepy || st === 'embryon') ? '' : `<g class="brows"><path d="M62 82q15-9 30 0M108 82q15-9 30 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" opacity=".5"/></g>`;
  const nose = '<ellipse cx="100" cy="116" rx="3.2" ry="2.2" fill="#d4728f" opacity=".8"/>';
  const talkm = `<g class="talkm" style="opacity:0"><ellipse cx="100" cy="141" rx="12" ry="10" fill="#7a2e4a" stroke="${INK}" stroke-width="3"/><ellipse cx="100" cy="147" rx="8" ry="4" fill="#ff8fab"/></g>`;
  return `<g transform="translate(${(fx - 100 * fs).toFixed(1)} ${(fy - 120 * fs).toFixed(1)}) scale(${fs})"><ellipse cx="58" cy="125" rx="12" ry="8" fill="#ff5c8a" opacity=".38"/><ellipse cx="142" cy="125" rx="12" ry="8" fill="#ff5c8a" opacity=".38"/><g class="eyes" style="animation-delay:-${(Math.random() * 4.5).toFixed(1)}s"><g class="look">${eyes}</g></g>${brows}${nose}<g class="mouth">${RX ? RX.mouth : mouth}</g>${talkm}</g>`;
}

/* ---------- Style anime : visage expressif (yeux, sourcils, bouche selon l'action et l'etat) ---------- */
const AMP = { smile: 'M-15 0Q0 13 15 0', sad: 'M-14 7Q0 -7 14 7', hap: 'M-19 -3Q-9 12 0 0Q9 12 19 -3', purr: 'M-16 0Q-8 9 0 2Q8 9 16 0', closed: 'M-12 3L12 3', wob: 'M-18 6Q-9 -4 0 6T18 6',
  open: 'M-15 -2Q0 28 15 -2Z', wide: 'M-22 -4Q0 40 22 -4Z', half: 'M-11 0Q0 14 11 0Z', chewL: 'M-11 0Q0 14 11 0Z', chewR: 'M-11 0Q0 14 11 0Z', shout: 'M-21 -5Q0 -10 21 -5L15 26Q0 33 -15 26Z',
  o: 'M-7 -7Q-8 9 0 9Q8 9 7 -7Q7 -10 0 -10Q-7 -10 -7 -7Z', cry: 'M-19 12Q0 -16 19 12Z' };
const FSEQ = { idle: ['smile'], eat: ['wide', 'closed', 'chewL', 'closed', 'chewR', 'closed'], pet: ['hap', 'hap', 'purr'], hit: ['shout', 'wob'], talk: ['open', 'half', 'closed', 'half', 'wide', 'half'] };
const FSPD = { eat: 170, pet: 420, hit: 130, talk: 120 };
const SPM = { laugh: 'wide', shock: 'o', cry: 'cry', sleepy: 'o', sick: 'wob' };
const aOpen = (m) => !['smile', 'sad', 'hap', 'purr', 'closed', 'wob'].includes(m);
const aOff = (m) => (m === 'chewL' ? -7 : m === 'chewR' ? 7 : 0);
function aMouth(m, t) {
  const op = aOpen(m); let inner = '';
  if (['open', 'wide', 'shout', 'half', 'chewL', 'chewR', 'cry'].includes(m)) { const cid = 'mc' + m + (t % 3), wide = m === 'wide' || m === 'shout', tiny = m === 'half' || m.startsWith('chew');
    inner = `<clipPath id="${cid}"><path d="${AMP[m]}"/></clipPath><g clip-path="url(#${cid})"><ellipse cx="0" cy="${wide ? 24 : 12}" rx="${tiny ? 7 : 11}" ry="${m === 'wide' ? 12 : 8}" fill="#ff7b9c"/>${wide ? '<rect x="-14" y="-6" width="28" height="7" rx="2" fill="#fff"/>' : ''}</g>`; }
  return `<g transform="translate(${100 + aOff(m)} 136) scale(1.05)"><path d="${AMP[m]}" fill="${op ? '#7a2e4a' : 'none'}" stroke="${INK}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>${inner}</g>`;
}
const pupil = (cx, cy) => { const k = ACC_NOW.eyes, m = modOf('eyes'); if (k === 'eyecat') return `<ellipse cx="${cx}" cy="${cy}" rx="2.8" ry="11" fill="#1b1030"/>`; if (k === 'eyespiral') return `<path d="M${cx} ${cy - 1}a2 2 0 1 1-2 2a4.4 4.4 0 1 1 4.4 4.4a7 7 0 1 1-7-7" fill="none" stroke="#1b1030" stroke-width="2.4" stroke-linecap="round"/>`; if (k === 'eyeflower') { let f = ''; for (let i = 0; i < 5; i++) f += `<ellipse cy="-4" rx="2.6" ry="3.6" transform="rotate(${i * 72})" fill="#1b1030"/>`; return `<g transform="translate(${cx} ${cy})">${f}<circle r="2.2" fill="#ffd23f"/></g>`; } if (k === 'eyediamond') return `<path transform="translate(${cx} ${cy})" d="M0-10L6.5 0L0 10L-6.5 0Z" fill="#1b1030"/>`; return m === 1 ? `<path transform="translate(${cx} ${cy + 1})" d="${heartP(6.5)}" fill="#1b1030"/>` : m === 2 ? star(cx, cy, 9.5, '#1b1030') : `<ellipse cx="${cx}" cy="${cy}" rx="5.5" ry="9" fill="#1b1030"/>`; };
function aEye(a, m, x, s) {
  const arcs = `<path d="M${x - 15} 106Q${x} 86 ${x + 15} 106" fill="none" stroke="${INK}" stroke-width="5.5" stroke-linecap="round"/><path d="M${x + s * 15} 106l${s * 7} -4" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`;
  if (a === 'pet' || (a === 'eat' && m === 'closed')) return arcs;
  if (a === 'laugh') return arcs + `<path d="M${x + s * 16} 108q${s * 6} 10 ${s * 2} 18" fill="none" stroke="#5ec4ff" stroke-width="5" stroke-linecap="round"/>`;
  if (a === 'shock') return `<ellipse cx="${x}" cy="100" rx="17" ry="22" fill="#fff" stroke="${INK}" stroke-width="4"/><circle cx="${x}" cy="102" r="4.5" fill="${INK}"/><circle cx="${x - 3}" cy="98" r="1.8" fill="#fff"/>`;
  if (a === 'cry') return `<path d="M${x - 14} 98Q${x} 112 ${x + 14} 98" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M${x - s * 4} 110q${-s * 5} 22 ${-s * 3} 38" fill="none" stroke="#5ec4ff" stroke-width="7" stroke-linecap="round"/>`;
  if (a === 'sleepy') return `<path d="M${x - 14} 102Q${x} 114 ${x + 14} 102" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/><path d="M${x + s * 14} 102l${s * 6} 3" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>`;
  if (a === 'sick') return `<circle cx="${x}" cy="100" r="15" fill="#fff" stroke="${INK}" stroke-width="3.5"/><path d="M${x} 100m0-2a2 2 0 1 1-2 2a5 5 0 1 1 5 5a9 9 0 1 1-9-9" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
  if (a === 'hit') return `<path d="M${x - s * 14} 88L${x + s * 12} 100L${x - s * 14} 112" fill="none" stroke="${INK}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M${x - s * 4} 112q${-s * 5} 22 ${-s * 3} 36" fill="none" stroke="#5ec4ff" stroke-width="7" stroke-linecap="round"/>`;
  const dn = a === 'eat' ? 3 : 0, sh = a === 'talk' ? 3 : 0, rx = 14, ry = 20;
  return `<ellipse cx="${x}" cy="100" rx="${rx}" ry="${ry}" fill="${INK}"/><ellipse cx="${x + sh}" cy="${104 + dn}" rx="${rx - 3}" ry="${ry - 4}" fill="url(#iranime${colOf('eyes')})"/>${pupil(x + sh, 105 + dn)}<circle cx="${x - 5 + sh}" cy="${92 + dn}" r="6.5" fill="#fff"/><circle cx="${x + 6 + sh}" cy="${112 + dn}" r="3.4" fill="#fff"/><path transform="translate(${x + 7 + sh} ${95 + dn})" d="M0 -4L1.2 -1.2L4 0L1.2 1.2L0 4L-1.2 1.2L-4 0L-1.2 -1.2Z" fill="#fff"/><path d="M${x - s * rx} 96Q${x} ${100 - ry - 3} ${x + s * rx} 90" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M${x + s * rx} 90l${s * 8} -6M${x + s * (rx - 4)} 87l${s * 6} -8" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>`;
}
function aBrows(a, mood) {
  const L = (d, o) => `<path d="${d}" stroke="${INK}" stroke-width="3.2" stroke-linecap="round" fill="none" opacity="${o || 1}"/>`;
  if (a === 'hit') return L('M60 70q14 6 30 14M140 70q-14 6 -30 14');
  if (a === 'pet') return L('M60 76q16-9 30 0M110 76q14-9 30 0', .7);
  if (a === 'laugh' || a === 'shock') return L('M58 66q16-10 32 0M110 66q16-10 32 0', .8);
  if (a === 'cry' || a === 'sick' || mood === 'triste') return L('M60 84L90 74M140 84L110 74', .75);
  if (a === 'sleepy') return L('M62 86q14-4 28 0M110 86q14-4 28 0', .5);
  const y = a === 'talk' ? -3 : 0;
  return L(`M62 ${76 + y}q15-9 30-2M108 ${74 + y}q15-7 30 2`, .75);
}
const oe = (st, x, e) => (st === 'vieillard' ? `<g transform="translate(${x} 100) scale(1 .8) translate(${-x} -100)">${e}</g>` : e);
const glass = (x) => `<ellipse cx="${x}" cy="102" rx="21" ry="25" fill="#fff" fill-opacity=".14" stroke="#7a5230" stroke-width="3.4"/><path d="M${x - 14} 82q6-5 12-5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/>`;
const oldBrows = `<path d="M54 76Q72 60 96 74" fill="none" stroke="#a9a294" stroke-width="10" stroke-linecap="round"/><path d="M54 76Q72 60 96 74" fill="none" stroke="#f6f3ec" stroke-width="6.4" stroke-linecap="round"/><path d="M146 76Q128 60 104 74" fill="none" stroke="#a9a294" stroke-width="10" stroke-linecap="round"/><path d="M146 76Q128 60 104 74" fill="none" stroke="#f6f3ec" stroke-width="6.4" stroke-linecap="round"/>`;
const oldFace = `<path d="M56 98l-9-4M56 106l-10 3M144 98l9-4M144 106l10 3M64 132q14 7 28 0M108 132q14 7 28 0" fill="none" stroke="#5a3a50" stroke-width="2" stroke-linecap="round" opacity=".5"/><path d="M98 98Q100 94 102 98" fill="none" stroke="#7a5230" stroke-width="3"/><path d="M72 126Q86 114 100 123Q114 114 128 126Q116 140 100 130Q84 140 72 126Z" fill="#f6f3ec" stroke="#a9a294" stroke-width="2.4" stroke-linejoin="round"/>`;
function faceInner(mood, st, a, m, t) {
  const bl = { pet: .85, hit: .1, cry: .8, laugh: .7, sleepy: .3, sick: .6 }[a] ?? .45, cc = a === 'sick' ? '#8fd19e' : '#ff5c8a';
  const defs = `<defs><radialGradient id="iranime${colOf('eyes')}" cx=".5" cy=".75" r=".8"><stop offset="0" stop-color="${(EYEC[colOf('eyes')] || EYEC[0])[0]}"/><stop offset="1" stop-color="${(EYEC[colOf('eyes')] || EYEC[0])[1]}"/></radialGradient></defs>`;
  const cheeks = `<ellipse cx="56" cy="126" rx="14" ry="8.5" fill="${cc}" opacity="${bl * .8}"/><ellipse cx="144" cy="126" rx="14" ry="8.5" fill="${cc}" opacity="${bl * .8}"/>` + [0, 1].map((i) => `<path d="M${44 + i * 88} 124l4 7M${50 + i * 88} 122l4 8M${56 + i * 88} 122l4 7" stroke="#fff" stroke-width="1.8" opacity=".7" stroke-linecap="round"/>`).join('');
  const extra = a === 'hit' ? `<g transform="translate(150 62)" stroke="#e0122b" stroke-width="3.2" stroke-linecap="round" fill="none"><path d="M-8 -3q5 3 3 8M8 -3q-5 3 -3 8M-3 -8q3 5 8 3M-3 8q3 -5 8 -3"/></g>`
    : a === 'sick' ? `<path d="M150 62q10 10 4 22-9-7-4-22z" fill="#7fd4ff" stroke="${INK}" stroke-width="1.5"/>` : '';
  return `${defs}${cheeks}<g class="eyes"><g class="look"><g class="eyL">${oe(st, 78, aEye(a, m, 78, -1))}${st === 'vieillard' ? glass(78) : ''}</g><g class="eyR">${oe(st, 122, aEye(a, m, 122, 1))}${st === 'vieillard' ? glass(122) : ''}</g></g></g>${st === 'vieillard' ? oldBrows : aBrows(a, mood)}<path d="M97 116q3 3 6 0" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>${aMouth(m, t)}${st === 'vieillard' ? oldFace : ''}${extra}`;
}
const WCOL = ['#fff', '#ff9ec4', '#8fc8ff', '#b79cff', '#8fe3a8', '#ffd75e', '#ffb070', '#9fb0c8'];
const BODYC = ['', '#ff8fab', '#ffb347', '#ffd23f', '#7fd6a0', '#6ec6ff', '#b39ddb', '#c9b6a0'];
const PARTS = [['body', 'Pelage'], ['wings', 'Ailes'], ['scarf', 'Écharpe'], ['ball', 'Boule de la queue'], ['sprout', 'Pousse de tête'], ['belly', 'Étoile du ventre'], ['mark', 'Marque du front']];
const PARTID = PARTS.map((p) => p[0]), BODYSL = ['wings', 'scarf', 'ball'], PVSL = ['wings', 'scarf', 'ball', 'chest', 'eyes'];
const bodyCol = (v) => { const b = (v.cust || {}).body; return b && b.c > 0 && BODYC[b.c] ? BODYC[b.c] : v.color; };
const wOrig = (cl, big) => big ? `<g class="wl"><path d="M72 116Q6 96 8 24Q56 26 82 92Z" fill="#fff" opacity=".6" stroke="${cl}" stroke-width="2.5"/><path d="M68 124Q22 130 14 80Q50 84 76 112Z" fill="#fff" opacity=".5" stroke="${cl}" stroke-width="2"/></g><g class="wr"><path d="M128 116Q194 96 192 24Q144 26 118 92Z" fill="#fff" opacity=".6" stroke="${cl}" stroke-width="2.5"/><path d="M132 124Q178 130 186 80Q150 84 124 112Z" fill="#fff" opacity=".5" stroke="${cl}" stroke-width="2"/></g>` : `<g class="wl"><path d="M70 118Q18 90 22 46Q58 58 78 100Z" fill="#fff" opacity=".55" stroke="${cl}" stroke-width="2"/></g><g class="wr"><path d="M130 118Q182 90 178 46Q142 58 122 100Z" fill="#fff" opacity=".55" stroke="${cl}" stroke-width="2"/></g>`;
const WSH = {
  wingbut: '<path d="M0 0Q-70 -20 -66 -92Q-24 -92 0 -26Z" fill="#ff8fc8" stroke="#d6408c" stroke-width="3"/><path d="M0 8Q-52 4 -46 48Q-14 50 0 16Z" fill="#ffb3dc" stroke="#d6408c" stroke-width="3"/><circle cx="-38" cy="-58" r="7" fill="#fff" opacity=".85"/><circle cx="-26" cy="26" r="5" fill="#fff" opacity=".85"/>',
  wingbat: '<path d="M0 0L-78 -70Q-70 -40 -58 -44Q-56 -24 -42 -28Q-36 -8 -22 -12Q-16 4 0 8Z" fill="#6a4aa0" stroke="#3d2870" stroke-width="3" stroke-linejoin="round"/><path d="M0 0L-60 -50M0 0L-44 -22" stroke="#3d2870" stroke-width="2" fill="none"/>',
  wingangel: '<path d="M0 0Q-76 -24 -70 -92Q-26 -80 0 -30Z" fill="#fff" stroke="#e0a800" stroke-width="3"/><path d="M0 8Q-60 0 -56 -50Q-24 -44 0 -4Z" fill="#fff8e1" stroke="#e0a800" stroke-width="2.5"/><path d="M0 14Q-46 14 -44 -14Q-18 -10 0 6Z" fill="#fff" stroke="#e0a800" stroke-width="2.2"/>'
};
const wingsSvg = (cl, big) => {
  const sh = WSH[ACC_NOW.wings];
  if (sh) { const rx = 75, ry = big ? 112 : 120, s = big ? 1 : .6; return `<g class="wl"><g transform="translate(${rx} ${ry}) scale(${s})">${sh}</g></g><g class="wr"><g transform="translate(${200 - rx} ${ry}) scale(${-s} ${s})">${sh}</g></g>`; }
  return wOrig(cl, big).replace(/fill="#fff"/g, `fill="${WCOL[colOf('wings')] || '#fff'}"`);
};
const scarfS = (orig, d) => {
  const k = ACC_NOW.scarf; if (k !== 'scarfstripe' && k !== 'scarfdots') return tint('scarf', orig);
  const cid = 'sc' + (++artN); let o = '';
  if (k === 'scarfstripe') for (let i = 0; i < 9; i++) o += `<path d="M${56 + i * 10} 96l-12 44" stroke="#fff" stroke-width="5" opacity=".7"/>`;
  else for (let r = 0; r < 3; r++) for (let i = 0; i < 8; i++) o += `<circle cx="${60 + i * 10 + (r % 2) * 5}" cy="${108 + r * 9}" r="2.6" fill="#fff" opacity=".85"/>`;
  return tint('scarf', orig) + `<clipPath id="${cid}"><path d="${d}"/></clipPath><g clip-path="url(#${cid})">${o}</g>`;
};
const ballS = (orig, x, y, r) => {
  const k = ACC_NOW.ball;
  if (k === 'ballstar') return `<circle cx="${x}" cy="${y}" r="${r * 1.9}" fill="${GOLD}" opacity=".25"/>${star(x, y, r * 1.6, '#ffd23f')}`;
  if (k === 'ballheart') return `<circle cx="${x}" cy="${y}" r="${r * 1.9}" fill="#ff6b9d" opacity=".22"/><path transform="translate(${x} ${y}) scale(${(r / 8).toFixed(2)})" d="${heartP(10)}" fill="#ff6b9d"/>`;
  return tint('ball', orig);
};
const huDef = (c) => `<filter id="hu${HUES[c]}" x="-40%" y="-40%" width="180%" height="180%" color-interpolation-filters="sRGB"><feColorMatrix type="hueRotate" values="${HUES[c]}"/></filter>`;
const partsPost = (s) => {
  const cs = colOf('sprout'), cm = colOf('mark'); if (!(cs > 0 || cm > 0)) return s;
  let o = s, d = '';
  if (cs > 0) { o = o.replace(/<g class="spw"/g, `<g class="spw" filter="url(#hu${HUES[cs]})"`); d += huDef(cs); }
  if (cm > 0) { o = o.replace('<circle cx="100" cy="47" r="3" fill="#ff6b9d"/>', `<circle cx="100" cy="47" r="3" fill="#ff6b9d" filter="url(#hu${HUES[cm]})"/>`); d += huDef(cm); }
  return o.replace(/<svg([^>]*)>/, (m) => m + '<defs>' + d + '</defs>');
};
const BALLP = '<circle cx="172" cy="88" r="11" fill="#ffd23f"/><circle cx="172" cy="88" r="19" fill="#ffd23f" opacity=".3"/>';
const partPrev = (id, c, k) => {
  CUST_NOW = { [id]: { c, m: 0 } }; ACC_NOW = k ? { [id]: k } : {}; let b = '', vb = '0 0 200 200';
  if (id === 'body') { b = `<ellipse cx="100" cy="100" rx="62" ry="56" fill="${c > 0 ? BODYC[c] : '#f4a98a'}" stroke="#8a5a44" stroke-width="5"/>`; vb = '30 36 140 128'; } else if (id === 'wings') { b = wingsSvg('#9a6f86', 1).replace(/opacity="\.\d+"/g, 'opacity="1"'); vb = k ? '10 10 180 160' : '0 15 200 115'; }
  else if (id === 'scarf') { b = scarfS('<path d="M68 108Q100 126 132 108L130 120Q100 136 70 120Z" fill="#ffd23f" opacity=".9"/>', 'M68 108Q100 126 132 108L130 120Q100 136 70 120Z'); vb = '58 100 84 40'; }
  else if (id === 'ball') { b = ballS(BALLP, 172, 88, 11); vb = '140 58 64 60'; }
  else if (id === 'sprout') { b = `<g class="spw"><path d="M70 58Q40 40 40 6" fill="none" stroke="${LEAFD}" stroke-width="5" stroke-linecap="round"/>${leaf(52, 40, -150, 18)}${leaf(42, 22, -110, 18, LEAFD)}${flower(40, 8, 9, '#ff8fab')}<path d="M130 58Q160 40 160 6" fill="none" stroke="${LEAFD}" stroke-width="5" stroke-linecap="round"/>${leaf(148, 40, -30, 18)}${leaf(158, 22, -70, 18, LEAFD)}${flower(160, 8, 9, '#ffd23f')}</g>`; vb = '28 -8 144 80'; }
  else if (id === 'belly') { b = tint('belly', `<circle cx="100" cy="146" r="9" fill="#7fe3ff"/><circle cx="100" cy="146" r="5" fill="#fff" opacity=".8"/>${star(100, 168, 7, GOLD)}`); vb = '78 132 44 44'; }
  else if (id === 'chest') { b = ACCT[k || 'chestStar'](0); vb = '68 176 64 54'; }
  else if (id === 'eyes') { b = `<defs><radialGradient id="iranime${c}" cx=".5" cy=".75" r=".8"><stop offset="0" stop-color="${EYEC[c][0]}"/><stop offset="1" stop-color="${EYEC[c][1]}"/></radialGradient></defs>` + aEye('idle', 'smile', 70, -1) + aEye('idle', 'smile', 130, 1); vb = '40 70 120 60'; }
  else if (id === 'mark') { b = '<circle cx="100" cy="47" r="3" fill="#ff6b9d"/>'; vb = '92 41 16 12'; }
  return partsPost(`<svg viewBox="${vb}" role="img">${b}</svg>`);
};
const IDLE_M = { content: 'smile', joyeux: 'open', triste: 'sad', affamé: 'half' };
let faceAct = 'idle', faceM = 'smile', faceTk = 0, faceTimer = null, faceEnd = null;
function faceSvg(mood, rx, st, fx, fy, fs) {
  const sp = rx === 'rire' ? 'laugh' : rx === 'yeux' ? 'shock' : rx === 'pleurs' ? 'cry' : mood === 'fatigué' ? 'sleepy' : mood === 'malade' ? 'sick' : '';
  const a = sp || faceAct, m = sp ? SPM[sp] : a === 'idle' ? (IDLE_M[mood] || 'smile') : faceM;
  const gear = (tb, slot) => { const id = ACC_NOW[slot], f = id && tb[id]; if (!f) return ''; const t = tint(id, typeof f === 'function' ? f(modOf(id)) : f); const dy = slot === 'chest' ? ({ 'bébé': -26, enfant: -12 }[st] || 0) : 0; return `<g transform="translate(${(fx - 100 * fs).toFixed(1)} ${(fy - 120 * fs).toFixed(1)}) scale(${fs})"><g transform="translate(0 ${dy})">${t}</g></g>`; };
  return gear(ACCN, 'neck') + gear(ACCT, 'chest') + `<g class="facew" data-fx="${fx}" data-fy="${fy}" data-hr="${HR[st] || 45}"><g class="vface" data-mood="${mood}" data-sp="${sp}" data-st="${st}" transform="translate(${(fx - 100 * fs).toFixed(1)} ${(fy - 120 * fs).toFixed(1)}) scale(${fs})">${faceInner(mood, st, a, m, faceTk)}</g>${gear(ACCF, 'face')}</g>`;
}
function faceAnim(act, ms) {
  if (act === 'talk' && faceAct !== 'idle') return;
  clearInterval(faceTimer); clearTimeout(faceEnd); faceAct = act; faceTk = 0;
  const step = () => { const g = document.querySelector('#art .vface'); if (!g || g.getAttribute('data-sp')) return; ACC_NOW = (vivi && vivi.acc) || ACC_NOW; CUST_NOW = (vivi && vivi.cust) || CUST_NOW; const mood = g.getAttribute('data-mood'), seq = FSEQ[faceAct];
    faceM = faceAct === 'idle' ? (IDLE_M[mood] || 'smile') : seq[faceTk % seq.length]; g.innerHTML = faceInner(mood, g.getAttribute('data-st'), faceAct, faceM, faceTk); faceTk++; };
  step();
  if (act !== 'idle') { faceTimer = setInterval(step, FSPD[act]); faceEnd = setTimeout(() => faceAnim('idle'), ms); }
}
function animePost(svg, v) { // rendu « peluche réaliste » : volumes en dégradé, contours fins, ombre portée douce
  const c = v.color, k = 'v' + (++artN), line = mix(c, -.55), W = 1.5;
  const rad = (id, col) => `<radialGradient id="${id}" cx=".34" cy=".28" r=".82" fx=".3" fy=".22"><stop offset="0" stop-color="${mix(col, .34)}"/><stop offset=".38" stop-color="${mix(col, .08)}"/><stop offset=".78" stop-color="${col}"/><stop offset="1" stop-color="${mix(col, -.26)}"/></radialGradient>`;
  const cols = [['b', c], ['d', mix(c, -.22)], ['l', mix(c, .45)], ['y', mix(c, .72)], ['m', mix(c, .55)]];
  const defs = `<defs>${cols.map(([n, col]) => rad(k + n, col)).join('')}<radialGradient id="${k}s" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#2b1a2a" stop-opacity=".42"/><stop offset=".6" stop-color="#2b1a2a" stop-opacity=".16"/><stop offset="1" stop-color="#2b1a2a" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="${k}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".0"/><stop offset=".72" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".22"/></linearGradient></defs>`;
  svg = svg.replace(/(<svg[^>]*>)/, '$1' + defs);
  svg = svg.split('fill="#0001"').join(`fill="url(#${k}s)"`).replace(/<ellipse cx="100" cy="188" rx="(\d+)" ry="7"/, (m, r) => `<ellipse cx="100" cy="187" rx="${+r + 10}" ry="9"`);
  if (v.stage === 'œuf') {
    svg = svg.replace(`fill="${c}"/>`, `fill="url(#${k}b)" stroke="${line}" stroke-opacity=".55" stroke-width="${W}"/>`).replace('fill="#8ecae6"/>', `fill="#8ecae6" stroke="#4a7d96" stroke-opacity=".7" stroke-width="2" stroke-linejoin="round"/>`);
    return svg.replace(/<\/svg>$/, sparkle(150, 58, 7, '#fff') + sparkle(48, 96, 5, '#fff') + '</svg>');
  }
  const map = [[c, 'b'], [mix(c, -.22), 'd'], [mix(c, .45), 'l'], [mix(c, .72), 'y'], [mix(c, .55), 'm']];
  for (const [col, n] of map) svg = svg.split(`fill="${col}"`).join(`fill="url(#${k}${n})" stroke="${line}" stroke-opacity=".5" stroke-width="${W}" stroke-linejoin="round"`);
  return svg;
}
function viviSvg(v, mood, rx) { if (PREV) v = Object.assign({}, v, PREV); return animePost(partsPost(viviSvgRaw(v, mood, rx)), v); }

let artN = 0;
function viviSvgRaw(v, mood, rx) {
  if (v.stage === 'embryon') v = Object.assign({}, v, { stage: 'bébé' });
  const c = bodyCol(v), st = isOld(v) ? 'vieillard' : v.stage, cl = mix(c, .45), cd = mix(c, -.22), belly = mix(c, .72), id = 'g' + (++artN);
  const A = v.acc || { bow: v.level >= 3 ? 'bow' : null, head: v.level >= 6 ? 'crown' : null }; ACC_NOW = A; CUST_NOW = v.cust || {};
  const acc = (pos) => (A.bow && ACCB[A.bow] ? tint(A.bow, ACCB[A.bow](pos.bow, modOf(A.bow))) : '') + (A.head && ACCH[A.head] ? tint(A.head, ACCH[A.head](pos.crown, modOf(A.head))) : '');
  const head = `<svg viewBox="0 0 200 200" role="img" aria-label="${esc(v.name || 'Animouz')}, ${esc(mood)}">`;
  const sick = mood === 'malade' ? ' style="filter:hue-rotate(55deg) saturate(.75)"' : '';
  const zzz = mood === 'fatigué' ? `<text x="150" y="40" font-size="20" font-weight="700" fill="#6c5b7b" opacity=".8">z</text><text x="162" y="28" font-size="15" font-weight="700" fill="#6c5b7b" opacity=".6">z</text>` : '';
  const shadow = (rx2) => `<ellipse cx="100" cy="188" rx="${rx2}" ry="7" fill="#0001"/>`;

  if (st === 'œuf') {
    const r = v.xpNext ? v.xp / v.xpNext : 0;
    const cracks = (r >= .2 ? `<path d="M96 52l8 14-10 10 12 12" fill="none" stroke="#4a3548" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` : '') +
      (r >= .5 ? `<path d="M138 80l-14 8 6 12-12 8" fill="none" stroke="#4a3548" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` : '') +
      (r >= .8 ? `<path d="M64 96l12 6-6 12 12 4" fill="none" stroke="#4a3548" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M96 52l-12-6" stroke="#4a3548" stroke-width="3" stroke-linecap="round"/>` : '');
    const glow = r >= .5 ? `<ellipse cx="100" cy="112" rx="70" ry="86" fill="#fff6a8" opacity="${(.15 + r * .25).toFixed(2)}"/>` : '';
    return `${head}${shadow(58)}${glow}<g id="viviBody" class="eggb"><ellipse cx="100" cy="112" rx="58" ry="74" fill="${c}"/>
<path d="M44 124Q100 96 156 124Q150 186 100 186Q50 186 44 124Z" fill="${cd}" opacity=".35"/>
<path d="M44 124l14-14 14 14 14-14 14 14 14-14 14 14 14-14 14 14" fill="none" stroke="#fff" stroke-width="4" opacity=".75" stroke-linejoin="round"/>
${star(78, 78, 9, '#fff', .8)}${star(128, 150, 8, GOLD, .9)}<circle cx="70" cy="150" r="7" fill="#fff" opacity=".45"/><circle cx="132" cy="96" r="9" fill="#fff" opacity=".35"/>
<ellipse cx="76" cy="62" rx="12" ry="22" transform="rotate(25 76 62)" fill="#fff" opacity=".4"/>${cracks}
<g class="blanket"><path d="M36 128Q100 62 164 128L174 186L26 186Z" fill="#8ecae6"/><path d="M44 150h112M40 168h120" stroke="#fff" stroke-width="5" opacity=".6"/><path d="M60 112Q100 82 140 112" fill="none" stroke="#fff" stroke-width="3" opacity=".5"/></g></g>${zzz}</svg>`;
  }

  if (st === 'bébé') { // bébé : à quatre pattes, tête ronde, pousse sur la tête
    return `${head}${shadow(62)}<g id="viviBody"><g class="breath"${sick}>
<g class="tail"><path d="M146 166Q192 164 184 120Q180 104 164 112Q172 130 160 144Q152 152 140 152Z" fill="${c}"/>${tint('ball', leaf(178, 112, -70, 20))}</g>
<ellipse cx="56" cy="174" rx="22" ry="15" fill="${c}"/><ellipse cx="144" cy="174" rx="22" ry="15" fill="${c}"/>
<ellipse cx="46" cy="182" rx="9" ry="5" fill="${cd}"/><ellipse cx="154" cy="182" rx="9" ry="5" fill="${cd}"/>
<ellipse cx="100" cy="152" rx="62" ry="36" fill="${c}"/><ellipse cx="100" cy="170" rx="26" ry="14" fill="${belly}"/>${tint('belly', star(100, 172, 7, GOLD))}
<g class="arml"><ellipse cx="68" cy="166" rx="14" ry="22" transform="rotate(10 68 166)" fill="${c}"/><ellipse cx="62" cy="184" rx="15" ry="8" fill="${cd}"/></g><g class="armr"><ellipse cx="132" cy="166" rx="14" ry="22" transform="rotate(-10 132 166)" fill="${c}"/><ellipse cx="138" cy="184" rx="15" ry="8" fill="${cd}"/></g>
<g class="headg" data-py="150"><g class="ewl" data-px="64" data-py="90"><g class="earl"><path d="M52 92Q38 44 76 60Z" fill="${c}"/><path d="M56 86Q50 62 72 67Z" fill="${mix(c, .55)}"/></g></g><g class="ewr" data-px="136" data-py="90"><g class="earr"><path d="M148 92Q162 44 124 60Z" fill="${c}"/><path d="M144 86Q150 62 128 67Z" fill="${mix(c, .55)}"/></g></g>
<ellipse cx="100" cy="112" rx="57" ry="51" fill="${c}"/><ellipse cx="76" cy="84" rx="16" ry="9" transform="rotate(-25 76 84)" fill="#fff" opacity=".3"/>
<g class="spw" data-px="100" data-py="63"><path d="M100 63Q99 50 104 40" fill="none" stroke="${LEAFD}" stroke-width="4" stroke-linecap="round"/>${leaf(103, 42, -35, 24)}${leaf(102, 48, 25, 20, LEAFD)}</g>
${faceSvg(mood, rx, st, 100, 114, .92)}${acc({ bow: [62, 64, -25, 1], crown: [100, 48, .8] })}</g></g>${sparkle(30, 100, 4, GOLD)}</g>${zzz}</svg>`;
  }

  if (st === 'enfant') { // oreilles pointues, queue en spirale, pousse à deux feuilles
    return `${head}${shadow(56)}<g id="viviBody"><g class="breath"${sick}>
<g class="tail"><path d="M132 150Q184 150 176 108Q172 88 154 98Q164 108 160 120Q154 132 132 134Z" fill="${c}"/>${tint('ball', leaf(172, 98, -75, 26))}</g>
<ellipse cx="80" cy="180" rx="16" ry="8" fill="${cd}"/><ellipse cx="120" cy="180" rx="16" ry="8" fill="${cd}"/>
<ellipse cx="100" cy="148" rx="36" ry="36" fill="${c}"/><ellipse cx="100" cy="154" rx="23" ry="22" fill="${belly}"/>${tint('belly', star(100, 154, 12, GOLD))}
<g class="arml"><ellipse cx="62" cy="144" rx="9" ry="16" transform="rotate(18 62 144)" fill="${c}"/></g><g class="armr"><ellipse cx="138" cy="144" rx="9" ry="16" transform="rotate(-18 138 144)" fill="${c}"/></g>
<g class="headg" data-py="135"><g class="ewl" data-px="75" data-py="66"><g class="earl"><path d="M62 70L44 18L88 46Z" fill="${c}"/><path d="M64 62L54 34L78 48Z" fill="${mix(c, .55)}"/></g></g><g class="ewr" data-px="125" data-py="66"><g class="earr"><path d="M138 70L156 18L112 46Z" fill="${c}"/><path d="M136 62L146 34L122 48Z" fill="${mix(c, .55)}"/></g></g>
<ellipse cx="100" cy="94" rx="48" ry="45" fill="${c}"/><ellipse cx="78" cy="68" rx="14" ry="7" transform="rotate(-25 78 68)" fill="#fff" opacity=".3"/>
<g class="spw" data-px="100" data-py="50"><path d="M100 50Q98 36 102 26" fill="none" stroke="${LEAFD}" stroke-width="4" stroke-linecap="round"/>${leaf(101, 28, -40, 26)}${leaf(100, 32, 30, 24, LEAFD)}</g>
${faceSvg(mood, rx, st, 100, 98, .88)}${acc({ bow: [62, 46, -30, 1], crown: [100, 34, .8] })}</g></g>${sparkle(30, 100, 5, GOLD)}${sparkle(172, 60, 4, GOLD)}</g>${zzz}</svg>`;
  }

  if (st === 'adolescent') { // plus élancé, premières ailes, écharpe et fleur qui éclot
    return `${head}${shadow(54)}<g id="viviBody"><g class="breath"${sick}>
${wingsSvg(cl, 0)}
<g class="tail"><path d="M128 150Q190 158 184 100Q182 86 168 92Q176 112 164 128Q152 138 128 134Z" fill="${c}"/>${ballS(`<circle cx="170" cy="92" r="9" fill="${GOLD}" opacity=".9"/><circle cx="170" cy="92" r="15" fill="${GOLD}" opacity=".25"/>`, 170, 92, 9)}</g>
<ellipse cx="82" cy="181" rx="15" ry="7" fill="${cd}"/><ellipse cx="118" cy="181" rx="15" ry="7" fill="${cd}"/>
<ellipse cx="100" cy="144" rx="30" ry="40" fill="${c}"/><ellipse cx="100" cy="152" rx="19" ry="26" fill="${belly}"/>${tint('belly', star(100, 154, 11, GOLD))}
<g class="arml"><ellipse cx="68" cy="142" rx="7" ry="19" transform="rotate(14 68 142)" fill="${c}"/></g><g class="armr"><ellipse cx="132" cy="142" rx="7" ry="19" transform="rotate(-14 132 142)" fill="${c}"/></g>
${scarfS(`<path d="M66 104Q100 126 134 104L130 118Q100 138 70 118Z" fill="#e0577f"/><path d="M122 114l22 38l-16 -4l-10 -16z" fill="#e0577f"/><path d="M122 114l22 38" stroke="#fff" stroke-width="2" opacity=".5"/>`, "M66 104Q100 126 134 104L130 118Q100 138 70 118Z")}
<g class="headg" data-py="125"><g class="ewl" data-px="72" data-py="62"><g class="earl"><path d="M66 66L38 6L92 38Z" fill="${c}"/><path d="M68 58L50 22L84 40Z" fill="${mix(c, .55)}"/></g></g><g class="ewr" data-px="128" data-py="62"><g class="earr"><path d="M134 66L162 6L108 38Z" fill="${c}"/><path d="M132 58L150 22L116 40Z" fill="${mix(c, .55)}"/></g></g>
<ellipse cx="100" cy="82" rx="43" ry="41" fill="${c}"/><ellipse cx="80" cy="58" rx="12" ry="6" transform="rotate(-25 80 58)" fill="#fff" opacity=".3"/>
<g class="spw" data-px="100" data-py="46">${leaf(92, 44, -125, 20)}${leaf(108, 44, -55, 20)}${flower(100, 34, 13, '#ff8fab')}</g>
${faceSvg(mood, rx, st, 100, 86, .78)}${acc({ bow: [64, 44, -30, .9], crown: [100, 24, .75] })}</g></g>${sparkle(24, 130, 5, '#fff')}${sparkle(176, 40, 6, GOLD)}</g>${zzz}</svg>`;
  }

  if (st === 'vieillard') { // vieillard : dos voûté, barbe blanche, lunettes, gilet et canne
    const hair = '#f6f3ec', hairS = '#a9a294', cardi = '#7d9a5c', cardiD = '#566f3d', wood = '#8a5a36';
    return `${head}${shadow(54)}<g id="viviBody"><g class="aura"><circle cx="100" cy="108" r="88" fill="#fff4d0" opacity=".2"/></g><g class="breath"${sick}>
<g class="wl"><path d="M70 126Q34 116 32 84Q58 90 80 114Z" fill="#fff" opacity=".28" stroke="${cl}" stroke-width="2"/></g><g class="wr"><path d="M130 126Q166 116 168 84Q142 90 120 114Z" fill="#fff" opacity=".28" stroke="${cl}" stroke-width="2"/></g>
<g class="tail"><path d="M128 164Q168 168 164 136Q162 126 152 132Q156 144 146 150Q140 154 128 152Z" fill="${c}"/></g>
<ellipse cx="80" cy="183" rx="17" ry="7" fill="#8a6a50"/><ellipse cx="120" cy="183" rx="17" ry="7" fill="#8a6a50"/>
<ellipse cx="100" cy="152" rx="41" ry="36" fill="${c}"/>
<path d="M64 128Q100 142 136 128L144 172Q100 190 56 172Z" fill="${cardi}" stroke="${cardiD}" stroke-width="2.6" stroke-linejoin="round"/><path d="M100 138V182" stroke="${cardiD}" stroke-width="2.6"/>
<circle cx="93" cy="150" r="3.2" fill="#f4e2b8" stroke="${cardiD}" stroke-width="1.2"/><circle cx="93" cy="164" r="3.2" fill="#f4e2b8" stroke="${cardiD}" stroke-width="1.2"/><circle cx="93" cy="178" r="3.2" fill="#f4e2b8" stroke="${cardiD}" stroke-width="1.2"/>
<path d="M150 166V188" stroke="${wood}" stroke-width="5.5" stroke-linecap="round"/><path d="M150 166Q150 154 160 156" fill="none" stroke="${wood}" stroke-width="5.5" stroke-linecap="round"/>
<g class="arml"><ellipse cx="62" cy="152" rx="9" ry="20" transform="rotate(10 62 152)" fill="${cardi}" stroke="${cardiD}" stroke-width="2.4"/><ellipse cx="58" cy="171" rx="8" ry="6" fill="${c}"/></g>
<g class="armr"><ellipse cx="141" cy="150" rx="9" ry="19" transform="rotate(-12 141 150)" fill="${cardi}" stroke="${cardiD}" stroke-width="2.4"/><ellipse cx="148" cy="167" rx="8" ry="6" fill="${c}"/></g>
<g class="headg" data-py="132"><g transform="translate(0 14) rotate(-3 100 130)">
<g class="spw" data-px="100" data-py="42"><path d="M82 42q-8-14 0-24M96 38q-3-16 6-26M112 40q5-12 15-16" fill="none" stroke="${hairS}" stroke-width="7" stroke-linecap="round"/><path d="M82 42q-8-14 0-24M96 38q-3-16 6-26M112 40q5-12 15-16" fill="none" stroke="${hair}" stroke-width="3.6" stroke-linecap="round"/></g>
<g class="ewl" data-px="62" data-py="74"><g class="earl"><path d="M62 74Q30 68 27 112Q26 130 42 126Q58 120 66 98Z" fill="${c}"/><path d="M55 88Q40 88 39 108Q47 110 57 98Z" fill="${mix(c, .55)}"/></g></g>
<g class="ewr" data-px="138" data-py="74"><g class="earr"><path d="M138 74Q170 68 173 112Q174 130 158 126Q142 120 134 98Z" fill="${c}"/><path d="M145 88Q160 88 161 108Q153 110 143 98Z" fill="${mix(c, .55)}"/></g></g>
<ellipse cx="100" cy="76" rx="42" ry="40" fill="${c}"/><ellipse cx="80" cy="52" rx="11" ry="5" transform="rotate(-25 80 52)" fill="#fff" opacity=".22"/>
<path d="M62 56Q46 56 44 72Q52 68 56 74Q58 64 62 56Z" fill="${hair}" stroke="${hairS}" stroke-width="2.2" stroke-linejoin="round"/><path d="M138 56Q154 56 156 72Q148 68 144 74Q142 64 138 56Z" fill="${hair}" stroke="${hairS}" stroke-width="2.2" stroke-linejoin="round"/>
<g class="bdw"><path d="M58 76Q54 118 80 130Q100 144 120 130Q146 118 142 76Q136 100 118 104Q100 110 82 104Q64 100 58 76Z" fill="${hair}" stroke="${hairS}" stroke-width="2.6" stroke-linejoin="round"/><path d="M84 122q4 8 8 0M108 122q4 8 8 0M96 128q4 8 8 0" fill="none" stroke="${hairS}" stroke-width="1.8" stroke-linecap="round" opacity=".7"/></g>
${faceSvg(mood, rx, st, 100, 80, .76)}${acc({ bow: [64, 40, -30, .9], crown: [100, 24, .75] })}</g></g></g>${sparkle(24, 150, 5, '#fff')}${sparkle(178, 56, 4, '#fff')}</g>${zzz}</svg>`;
  }

  // adulte : majestueux, grandes ailes, bois de feuillage fleuri, queue lumineuse, aura
  return `${head}${shadow(56)}<g id="viviBody"><g class="aura"><circle cx="100" cy="100" r="92" fill="${cl}" opacity=".16"/><circle cx="100" cy="100" r="70" fill="${GOLD}" opacity=".12"/></g><g class="breath"${sick}>
${wingsSvg(cl, 1)}
<g class="tail"><path d="M126 156Q196 164 188 100Q184 82 166 88Q176 112 160 130Q146 142 126 138Z" fill="${c}"/>${ballS(`<circle cx="172" cy="88" r="11" fill="${GOLD}"/><circle cx="172" cy="88" r="19" fill="${GOLD}" opacity=".3"/>`, 172, 88, 11)}${leaf(150, 150, 20, 22, LEAFD)}</g>
<ellipse cx="82" cy="182" rx="16" ry="7" fill="${cd}"/><ellipse cx="118" cy="182" rx="16" ry="7" fill="${cd}"/>
<ellipse cx="100" cy="142" rx="34" ry="44" fill="${c}"/><ellipse cx="100" cy="150" rx="22" ry="30" fill="${belly}"/>${tint('belly', `<circle cx="100" cy="146" r="9" fill="#7fe3ff"/><circle cx="100" cy="146" r="5" fill="#fff" opacity=".8"/>${star(100, 168, 7, GOLD)}`)}
<g class="arml"><ellipse cx="64" cy="140" rx="8" ry="21" transform="rotate(14 64 140)" fill="${c}"/></g><g class="armr"><ellipse cx="136" cy="140" rx="8" ry="21" transform="rotate(-14 136 140)" fill="${c}"/></g>
${scarfS(`<path d="M68 108Q100 126 132 108L130 120Q100 136 70 120Z" fill="${GOLD}" opacity=".9"/>`, "M68 108Q100 126 132 108L130 120Q100 136 70 120Z")}
<g class="headg" data-py="120"><g class="spw" data-px="100" data-py="60"><path d="M70 58Q40 40 40 6" fill="none" stroke="${LEAFD}" stroke-width="5" stroke-linecap="round"/>${leaf(52, 40, -150, 18)}${leaf(42, 22, -110, 18, LEAFD)}${flower(40, 8, 9, '#ff8fab')}
<path d="M130 58Q160 40 160 6" fill="none" stroke="${LEAFD}" stroke-width="5" stroke-linecap="round"/>${leaf(148, 40, -30, 18)}${leaf(158, 22, -70, 18, LEAFD)}${flower(160, 8, 9, '#ffd23f')}</g>
<g class="ewl" data-px="76" data-py="62"><g class="earl"><path d="M68 66L46 14L92 44Z" fill="${c}"/></g></g><g class="ewr" data-px="124" data-py="62"><g class="earr"><path d="M132 66L154 14L108 44Z" fill="${c}"/></g></g>
<ellipse cx="100" cy="76" rx="42" ry="40" fill="${c}"/><ellipse cx="80" cy="52" rx="12" ry="6" transform="rotate(-25 80 52)" fill="#fff" opacity=".3"/>
<circle cx="100" cy="47" r="3" fill="#ff6b9d"/>
${faceSvg(mood, rx, st, 100, 83, .64)}${acc({ bow: [64, 40, -30, .9], crown: [100, 14, .7] })}</g></g>${sparkle(18, 150, 6, GOLD)}${sparkle(184, 140, 5, '#fff')}${sparkle(30, 60, 4, '#fff')}${star(176, 54, 5, GOLD, .8)}</g>${zzz}</svg>`;
}

/* ---------- Écrans ---------- */
function showAuth(mode = 'login') {
  const reg = mode === 'register';
  root.innerHTML = `<main class="card auth"><div class="logo">${viviSvg({ color: '#ff8fab', stage: 'bébé', level: 3 }, 'joyeux')}</div>
<h1>Animouz</h1><p class="sub">Un petit compagnon virtuel à adopter.</p>
<div class="tabs"><button type="button" data-m="login" class="${reg ? '' : 'on'}">Connexion</button><button type="button" data-m="register" class="${reg ? 'on' : ''}">Créer un compte</button></div>
<form id="af"><label>E-mail<input type="email" name="email" autocomplete="email" required maxlength="254"></label>
<label>Mot de passe<input type="password" name="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required minlength="8" maxlength="200"></label>
<p class="err" id="aerr" role="alert"></p><button class="btn primary" type="submit">${reg ? 'Créer mon compte' : 'Me connecter'}</button></form>
<p class="tiny">Nous ne gardons que ton e-mail et la progression d’Animouz. Tu peux supprimer ton compte à tout moment.</p></main>`;
  root.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => showAuth(b.dataset.m)));
  $('#af').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), btn = e.submitter; btn.disabled = true; $('#aerr').textContent = '';
    try { await api(reg ? 'register' : 'login', 'POST', { email: f.get('email'), password: f.get('password') }); await start(); }
    catch (er) { $('#aerr').textContent = er.message; btn.disabled = false; }
  };
}

function showCreate() {
  let color = COLORS[0];
  root.innerHTML = `<main class="card auth"><h1>Un œuf t’attend !</h1><div class="logo" id="prev">${viviSvg({ color, stage: 'œuf', level: 1 }, 'content')}</div>
<p class="sub">Choisis sa couleur et donne-lui un nom.</p>
<div class="swatches" role="radiogroup" aria-label="Couleur">${COLORS.map((c, i) => `<button type="button" class="sw" role="radio" aria-checked="${i === 0}" aria-label="Couleur ${i + 1}" data-c="${c}" style="background:${c}"></button>`).join('')}</div>
<form id="cf" style="margin-top:14px"><label>Son nom<input name="name" maxlength="15" required placeholder="Ex. : Pixel"></label><p class="err" id="cerr" role="alert"></p>
<button class="btn primary" type="submit">Faire naître mon Animouz 🥚</button></form></main>`;
  root.querySelectorAll('.sw').forEach((b) => (b.onclick = () => {
    color = b.dataset.c; root.querySelectorAll('.sw').forEach((x) => x.setAttribute('aria-checked', x === b));
    $('#prev').innerHTML = viviSvg({ color, stage: 'œuf', level: 1 }, 'content');
  }));
  $('#cf').onsubmit = async (e) => {
    e.preventDefault(); const btn = e.submitter; btn.disabled = true;
    try { await api('vivi', 'POST', { name: new FormData(e.target).get('name'), color }); beep(SOUNDS.up); await start(); }
    catch (er) { $('#cerr').textContent = er.message; btn.disabled = false; }
  };
}

const BARS = [['satiety', 'Satiété 🍎', '--c-sat'], ['energy', 'Énergie ⚡', '--c-en'], ['happiness', 'Bonheur 💗', '--c-hap'], ['health', 'Santé 🩹', '--c-hp'], ['affection', 'Affection 🤗', '--c-aff']];
let subType = null;
const BLANKET = "<svg viewBox='0 0 36 28' width='1.35em' height='1.05em' aria-hidden='true' style='vertical-align:-.12em'><rect x='3' y='4' width='30' height='19' rx='3' fill='#8ecae6'/><rect x='3' y='8.5' width='30' height='3.5' fill='#fff' opacity='.55'/><rect x='3' y='15' width='30' height='3.5' fill='#fff' opacity='.55'/><rect x='10' y='4' width='3.5' height='19' fill='#fff' opacity='.55'/><rect x='22.5' y='4' width='3.5' height='19' fill='#fff' opacity='.55'/><rect x='3' y='4' width='30' height='19' rx='3' fill='none' stroke='#5aa9cf' stroke-width='1.6'/><path d='M6 24v3M10 24v3M14 24v3M18 24v3M22 24v3M26 24v3M30 24v3' stroke='#5aa9cf' stroke-width='1.6' stroke-linecap='round'/></svg>";
const DUVET = "<svg viewBox='0 0 36 28' width='1.35em' height='1.05em' aria-hidden='true' style='vertical-align:-.12em'><path d='M5 6q3-3 6 0q3-3 6 0q3-3 6 0q3-3 6 0q3 0 3 3v12q0 3-3 3q-3 3-6 0q-3 3-6 0q-3 3-6 0q-3 3-6 0q-3 0-3-3V9q0-3 3-3z' fill='#fff' stroke='#9fb0c3' stroke-width='1.3'/><path d='M13 8v14M23 8v14M5 15h26' stroke='#c9d4e0' stroke-width='1' fill='none' stroke-dasharray='2 2'/></svg>";
const ACTS = [['feed', '🍎', 'Nourrir'], ['play', '🎲', 'Jouer'], ['learn', '📚', 'Apprendre'], ['sleep', '🌙', 'Dormir'], ['pet', '🤚', 'Caresser'], ['heal', '🩹', 'Soigner'], ['cover', DUVET, 'Couvrir'], ['hit', '👊', 'Frapper']];
const EGG_ACTS = ['pet', 'cover', 'hit'];   // dans son œuf, Animouz ne peut être que caressé, couvert ou frappé
const EGG_BARS = ['happiness', 'affection'];
let dashEgg = null;

function showDash(msg) {
  const egg = vivi.stage === 'œuf';
  dashEgg = egg;
  const bars = BARS.filter(([k]) => !egg || EGG_BARS.includes(k));
  const acts = ACTS.filter(([a]) => !egg || EGG_ACTS.includes(a));
  const talkBlock = egg
    ? '<p class="tiny" style="text-align:center">Animouz est encore dans son œuf : caresse-le ou couvre-le pour l’aider à éclore.</p>'
    : `<form id="tf" class="row" style="margin:0 0 8px"><input name="t" maxlength="200" placeholder="Parle à Animouz…" aria-label="Parler à Animouz" autocomplete="off"><button class="btn primary" type="submit" aria-label="Envoyer">💬</button><button class="btn" id="tmic" type="button" aria-label="Parler avec la voix">🎤</button></form>
<div id="learn" class="sub learn" hidden><div class="hd"><span>📚 Apprendre à Animouz</span><button class="btn link" type="button" id="learnx" aria-label="Fermer">✕</button></div>
<form id="lf" class="row" style="margin:0 0 8px"><select id="lsel" aria-label="Choisir un mot ou une phrase à apprendre à Animouz"></select><button class="btn primary" id="lgo" type="submit">Apprendre</button></form>
<form id="cf2" class="row" style="margin:0 0 6px"><input name="t" maxlength="100" placeholder="Ou écris ce qu’il doit répéter…" aria-label="Écrire un mot ou une phrase à faire répéter à Animouz" autocomplete="off"><button class="btn" type="submit">Répéter</button></form>
<details class="memd"><summary>📖 Ce qu’Animouz a appris</summary><ul class="list" id="mem"></ul></details></div>`;
  root.innerHTML = `<main class="card"><div class="top"><div><h2 id="nm"></h2><div class="pills" id="pills"></div></div><button class="coinchip" id="coinb" type="button" aria-label="Boutique"></button><button class="menubtn" id="menubtn" type="button" aria-label="Menu" aria-haspopup="dialog"><span></span><span></span><span></span></button></div>
<div class="xp" aria-label="Expérience"><i id="xpb"></i></div>
<div class="hero"><div class="clock" id="clock" aria-live="off"></div><div class="stage" id="stage"><div class="bubble" id="bubble" aria-live="polite"></div><div id="art"></div></div>
<div class="bars">${bars.map(([k, l, c]) => `<div class="bar"><span>${l}</span><span class="t"><i id="b-${k}" style="background:var(${c})"></i></span><span id="n-${k}"></span></div>`).join('')}</div></div>
<div class="acts">${acts.map(([a, e, l]) => `<button class="btn" data-a="${a}"><span class="e">${e}</span>${l}</button>`).join('')}</div>
<div id="sub" class="sub" hidden></div>
${talkBlock}
</main>
<dialog id="dlg"><form method="dialog" id="df"><h3>Supprimer mon compte ?</h3><p>Ton compte, Animouz et ses souvenirs seront effacés définitivement.</p>
<label>Mot de passe<input type="password" name="pw" autocomplete="current-password" required></label><p class="err" id="derr" role="alert"></p>
<div class="row"><button class="btn" value="cancel" formnovalidate>Annuler</button><button class="btn primary" id="dok" value="ok">Supprimer</button></div></form></dialog>`;
  subType = null; loadItems();
  root.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => openMenu(b.dataset.a)));
  if ($('#tf')) $('#tf').onsubmit = (e) => { e.preventDefault(); const t = e.target.t.value.trim(); if (t) { e.target.t.value = ''; talkText(t); } };
  if ($('#tmic')) { const SR = window.SpeechRecognition || window.webkitSpeechRecognition, mb = $('#tmic'); let rec = null;
    const NAT = window.AndroidSTT; // application Android : reconnaissance vocale native
    if (NAT) {
      window.__stt = (t, err) => { rec = null; mb.textContent = '🎤'; if (t) talkText(String(t).slice(0, 200)); else sttToast(err === 'not-allowed' ? 'Autorise le micro pour parler à Animouz.' : err === 'indispo' ? 'La reconnaissance vocale n’est pas disponible sur ce téléphone.' : 'Je n’ai pas entendu, réessaie.'); };
      mb.onclick = () => { if (rec) { NAT.stop(); return; } rec = true; mb.textContent = '⏹️'; say('Je t’écoute…', 6000); NAT.start(); };
    } else if (!SR) mb.hidden = true;
    else mb.onclick = () => {
      if (rec) { rec.stop(); return; }
      rec = new SR(); rec.lang = 'fr-FR'; rec.interimResults = false; rec.maxAlternatives = 1;
      rec.onresult = (e) => { const t = ((e.results[0] && e.results[0][0] && e.results[0][0].transcript) || '').trim(); if (t) talkText(t.slice(0, 200)); };
      rec.onerror = (e) => sttToast(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Autorise le micro pour parler à Animouz.' : 'Je n’ai pas entendu, réessaie.');
      rec.onend = () => { rec = null; mb.textContent = '🎤'; };
      mb.textContent = '⏹️'; say('Je t’écoute…', 6000);
      try { rec.start(); } catch { rec = null; mb.textContent = '🎤'; } }; }
  if ($('#tmic')) wakeStart();
  if ($('#lsel')) loadLessons();
  if ($('#learn')) { learnEl = $('#learn'); $('#learnx').onclick = actsRender; }
  { const ac = $('.acts'); if (ac && window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty('--barh', ac.offsetHeight + 'px')).observe(ac); }
  { const ac = $('.acts'); if (ac) ac.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { ac.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false }); }
  if ($('#lf')) $('#lf').onsubmit = (e) => { e.preventDefault(); const id = $('#lsel').value; if (id) send('vivi/learn', { id }, 'learn'); };
  if ($('#cf2')) $('#cf2').onsubmit = (e) => { e.preventDefault(); const t = e.target.t.value.trim(); if (t) { e.target.t.value = ''; send('vivi/learn', { text: t }, 'learn'); } };
  $('#menubtn').onclick = showMenu;
  $('#df').onsubmit = async (e) => {
    if (e.submitter && e.submitter.value !== 'ok') return;
    e.preventDefault(); $('#dok').disabled = true;
    try { await api('account', 'DELETE', { password: e.target.pw.value }); try { localStorage.removeItem('vivi-cache'); } catch {} $('#dlg').close(); vivi = null; showAuth(); toast('Ton compte a été supprimé.'); }
    catch (er) { $('#derr').textContent = er.message; $('#dok').disabled = false; }
  };
  paintMute(); paint(); say(msg || IDLE[vivi.mood]); setBtns();
}
async function loadItems() { try { if (!items) items = (await api('items')).items; try { localStorage.setItem('vivi-items', JSON.stringify(items)); } catch {} } catch { if (!items) try { items = JSON.parse(localStorage.getItem('vivi-items') || 'null'); } catch {} } }
let learnEl = null;
function actsRender() { // remet la barre des activités (Nourrir, Jouer…)
  const ac = $('.acts'); if (!ac || !vivi) return;
  if (learnEl && learnEl.parentNode === ac) { learnEl.hidden = true; const m = $('main.card'); if (m) m.append(learnEl); }
  const egg = vivi.stage === 'œuf', acts = ACTS.filter(([a]) => !egg || EGG_ACTS.includes(a));
  ac.innerHTML = acts.map(([a, e, l]) => `<button class="btn" data-a="${a}"><span class="e">${e}</span>${l}</button>`).join('');
  ac.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => openMenu(b.dataset.a)));
  ac.scrollLeft = 0; setBtns();
}
function openMenu(type) { // la liste de l'activité prend la place de la barre
  const ac = $('.acts'); if (!ac) return;
  const act0 = ACTS.find((a) => a[0] === type), egg = vivi.stage === 'œuf';
  if (type === 'learn') return learnMenu();
  if (learnEl) learnEl.hidden = true;
  const list = items && items[type];
  if (!list) return act(type, null); // pas de liste (hors ligne) : action par défaut
  ac.innerHTML = `<button class="btn" id="abk" type="button" aria-label="Retour"><span class="e">⬅️</span>Retour</button>` +
    list.filter((i) => !egg || i.egg).sort((x, y) => (y.game === 'arena') - (x.game === 'arena')).map((i) => `<button class="btn item" type="button" data-i="${i.id}"${i.game ? ` data-g="${i.game}"` : ''}><span class="e">${i.id === 'couverture' ? BLANKET : i.e}</span>${esc(i.n)}</button>`).join('') +
    (type === 'play' ? '<button class="btn" id="arec" type="button"><span class="e">🏆</span>Records</button>' : '');
  ac.scrollLeft = 0;
  $('#abk').onclick = actsRender;
  const rb = $('#arec'); if (rb) rb.onclick = () => { showRecords(); };
  ac.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { const e = b.querySelector('.e').textContent, g = b.dataset.g, id = b.dataset.i; if (g) return startGame(g, id); send('vivi/action', { type, item: id }, type, e); }));
  setBtns();
}
const backBtn = (t) => '<button class="btn" id="abk" type="button" aria-label="Retour"><span class="e">⬅️</span>' + (t || 'Retour') + '</button>';
function learnMenu() { // Apprendre : Mon âge / Boutique / Libre
  const ac = $('.acts'); if (!ac) return;
  ac.innerHTML = backBtn() + '<button class="btn item" id="l-age" type="button"><span class="e">🎓</span>Mon âge</button><button class="btn item" id="l-shop" type="button"><span class="e">🛍️</span>Boutique</button><button class="btn item" id="l-free" type="button"><span class="e">💬</span>Libre</button>';
  ac.scrollLeft = 0; $('#abk').onclick = actsRender;
  $('#l-age').onclick = () => { mpage = 0; mmode = 'core'; modulesBar(); };
  $('#l-shop').onclick = () => { mpage = 0; mmode = 'shop'; modulesBar(); };
  $('#l-free').onclick = freeMenu;
  setBtns();
}
function freeMenu() {
  const ac = $('.acts'); if (!ac) return;
  ac.innerHTML = backBtn() + '<button class="btn item" id="l-les" type="button"><span class="e">✍️</span>Un mot</button><button class="btn item" id="l-rep" type="button"><span class="e">🔁</span>Répéter</button><button class="btn item" id="l-ins" type="button"><span class="e">💡</span>Instinctif</button>';
  ac.scrollLeft = 0; $('#abk').onclick = learnMenu;
  $('#l-les').onclick = learnBar; $('#l-rep').onclick = repeatBar;
  $('#l-ins').onclick = () => send('vivi/instinct', {}, 'learn');
  setBtns();
}
let mmode = 'core';
/* ---------- Modules : Vocabulaire, Maths, Anglais… (leçons + quiz, le carnet est sur le serveur) ---------- */
async function modulesBar() {
  const ac = $('.acts'); if (!ac) return;
  try { const d = await api('modules'); mods = d.modules; } catch { return; }
  if (!$('.acts')) return;
  mpage = Math.max(0, mpage || 0);
  const L = mods.filter((m) => (mmode === 'shop' ? !m.core : m.core)).sort((p, q) => (p.locked ? 1 : 0) - (q.locked ? 1 : 0));
  const pg = pager(ac, L, mpage, (p) => { mpage = p; modulesBar(); }, (m) => { const n = m.lessons.filter((l) => l.done).length, sub = m.locked ? esc(m.locked) : (!m.owned ? m.price + ' 🪙 à acheter' : n + '/' + m.lessons.length + (n === m.lessons.length ? ' ⭐' : ''));
    return `<button class="btn item lsn" type="button" data-md="${esc(m.id)}"><span class="e">${m.locked ? '🔒' : m.e}</span><span class="lt">${esc(m.name)} <small>${sub}</small></span></button>`; });
  mpage = pg.page; ac.innerHTML = backBtn() + pg.html; pg.bind();
  ac.scrollLeft = 0; $('#abk').onclick = learnMenu;
  ac.querySelectorAll('[data-md]').forEach((b) => (b.onclick = () => { const m = mods.find((x) => x.id === b.dataset.md); if (m.locked) { toast('🔒 ' + m.locked); beep(SOUNDS.no); } else if (!m.owned) { askConfirm('Acheter « ' + m.name + ' » pour ' + m.price + ' 🪙 ?', 'Acheter').then(async (ok) => { if (!ok) return; lastRes = null; await send('modules/buy', { id: m.id }, 'learn'); if (lastRes && lastRes.modules) mods = lastRes.modules; modulesBar(); }); } else { lpg = 0; lessonsBar(m.id); } }));
  setBtns();
}
let mpage = 0, lpg = 0;
function lessonsBar(mid) {
  const ac = $('.acts'), m = mods && mods.find((x) => x.id === mid); if (!ac || !m) return;
  const pg = pager(ac, m.lessons, lpg, (p) => { lpg = p; lessonsBar(mid); }, (l) => `<button class="btn item lsn" type="button" data-ls="${esc(l.id)}"><span class="e">${l.done ? '✅' : l.e}</span><span class="lt">${esc(l.name)} <small>${l.done ? 'appris' : '\u00e0 apprendre'}</small></span></button>`);
  lpg = pg.page; ac.innerHTML = backBtn() + pg.html; pg.bind();
  ac.scrollLeft = 0; $('#abk').onclick = () => { mpage = 0; modulesBar(); };
  ac.querySelectorAll('[data-ls]').forEach((b) => (b.onclick = async () => { lastRes = null; await send('vivi/module/learn', { module: mid, lesson: b.dataset.ls }, 'learn'); if (lastRes && lastRes.modules) mods = lastRes.modules; if ($('.acts') && !$('#qz')) lessonsBar(mid); }));
  setBtns();
}
async function quizBar(mid, lid) {
  const ac = $('.acts'); if (!ac) return;
  let q; try { q = await api('vivi/module/ask', 'POST', { module: mid, lesson: lid }); } catch (e) { toast(e.message); return; }
  if (!$('.acts')) return;
  ac.innerHTML = backBtn() + `<span class="qbox" id="qz" aria-label="${esc(q.ask)}">${esc(q.q)}</span>` + q.choices.map((c) => `<button class="btn item lsn ch" type="button" data-c="${esc(c)}"><span class="lt">${esc(c)}</span></button>`).join('');
  ac.scrollLeft = 0; $('#abk').onclick = () => lessonsBar(mid); speak(q.ask, vivi.stage, q.ask + ' ' + q.q);
  ac.querySelectorAll('[data-c]').forEach((b) => (b.onclick = async () => {
    lastRes = null; await send('vivi/module/answer', { module: mid, lesson: lid, qid: q.qid, choice: b.dataset.c }, 'learn');
    if (lastRes && lastRes.modules) mods = lastRes.modules;
    if (!$('#qz')) return; // on a quitté le quiz entre-temps
    if (lastRes && lastRes.lessonDone) lessonsBar(mid); else quizBar(mid, lid);
  }));
  setBtns();
}
function showOff() { // il montre spontanément ce qu'il a appris
  if (!mods) return false;
  const done = []; mods.forEach((m) => m.lessons.forEach((l) => { if (l.done) done.push(l); })); if (!done.length) return false;
  const l = done[Math.floor(Math.random() * done.length)];
  const t = { 'bébé': 'Moi sait ! Moi sait !', enfant: `Tu veux voir ? Je sais « ${l.name} » !`, adolescent: `Au fait, j’ai bossé « ${l.name} », je gère.`, adulte: `Je me suis perfectionné : « ${l.name} ».` }[vivi.stage] || null;
  if (!t) return false; speak(t, vivi.stage, t); animate('jump'); return true;
}
const ABIL = { 'bébé': 2, 'enfant': 3, 'adolescent': 4, 'adulte': 5 };
let themes = [], lthm = null, lpage = 0;
const PER = 4; // boutons par page dans les menus longs
function pager(ac, items, page, setPage, render) { // affiche PER boutons + flèches ◀ ▶ (au lieu d'une très longue liste)
  const n = Math.max(1, Math.ceil(items.length / PER)); page = Math.min(Math.max(0, page), n - 1);
  const arrows = (d, e, lab) => `<button class="btn item lsn pg" type="button" data-pg="${d}" aria-label="${lab}"><span class="e">${e}</span><span class="lt">${page + 1}/${n}</span></button>`;
  return { page, html: items.slice(page * PER, page * PER + PER).map(render).join('') + (n > 1 ? (page > 0 ? arrows(-1, '◀️', 'Page précédente') : '') + (page < n - 1 ? arrows(1, '▶️', 'Page suivante') : '') : ''), bind: () => ac.querySelectorAll('[data-pg]').forEach((b) => (b.onclick = () => setPage(page + Number(b.dataset.pg)))) };
}
function learnBar() { // Apprendre à Animouz : on choisit d'abord un thème, puis un mot adapté à son âge
  const ac = $('.acts'); if (!ac) return;
  const ab = ABIL[vivi.stage] || 1, mine = () => lessons.filter((l) => l.d <= ab);
  const home = () => {
    lthm = null; const ts = themes.map((t) => { const L = mine().filter((l) => l.c === t.id); return { t, n: L.length, k: L.filter((l) => learned.includes(l.id)).length }; }).filter((x) => x.n);
    ac.innerHTML = backBtn() + '<button class="btn item lsn" type="button" id="lrnd"><span class="e">🎲</span><span class="lt">Au hasard <small>un mot nouveau</small></span></button>' +
      ts.map((x) => `<button class="btn item lsn" type="button" data-t="${esc(x.t.id)}"><span class="e">${x.t.e}</span><span class="lt">${esc(x.t.name)} <small>${x.k}/${x.n}</small></span></button>`).join('');
    ac.scrollLeft = 0; $('#abk').onclick = learnMenu;
    $('#lrnd').onclick = () => { const L = mine().filter((l) => !learned.includes(l.id)); if (!L.length) { toast('Il connaît déjà tous les mots de son âge !'); return; } send('vivi/learn', { id: L[Math.floor(Math.random() * L.length)].id }, 'learn'); };
    ac.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { lpage = 0; theme(b.dataset.t); }));
    setBtns();
  };
  const theme = (tid) => {
    lthm = tid; const L = mine().filter((l) => l.c === tid).sort((p, q) => (learned.includes(p.id) ? 1 : 0) - (learned.includes(q.id) ? 1 : 0) || p.d - q.d);
    const pg = pager(ac, L, lpage, (p) => { lpage = p; theme(tid); }, (l) => `<button class="btn item lsn" type="button" data-l="${esc(l.id)}"><span class="e">${learned.includes(l.id) ? '✅' : '📖'}</span><span class="lt">${esc(l.text)} <small>${'★'.repeat(l.d)}</small></span></button>`);
    lpage = pg.page; ac.innerHTML = backBtn() + pg.html; ac.scrollLeft = 0; $('#abk').onclick = home; pg.bind();
    ac.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => send('vivi/learn', { id: b.dataset.l }, 'learn').then(() => { if ($('#abk') && lthm === tid) theme(tid); })));
    setBtns();
  };
  const go = () => { themes.length ? home() : null; };
  if (lessons.length && themes.length) go(); else api('lessons').then((d) => { lessons = d.lessons; learned = d.learned; themes = d.themes || []; go(); }).catch(() => {});
}
function repeatBar() { // Répéter : écrire ce qu'il doit redire, ou lui faire redire ce qu'il a retenu
  const ac = $('.acts'); if (!ac) return;
  ac.innerHTML = backBtn() +
    '<form class="lfree" id="lfree"><input name="t" maxlength="100" placeholder="Écris un mot…" aria-label="Écrire un mot ou une phrase à faire répéter à Animouz" autocomplete="off"><button class="btn" type="submit"><span class="e">✍️</span>Répéter</button></form>' +
    ($('#tmic') && !$('#tmic').hidden ? '<button class="btn item" type="button" id="lmic"><span class="e">🎤</span>Dire à voix haute</button>' : '');
  ac.scrollLeft = 0; $('#abk').onclick = learnMenu;
  const again = (p) => p.then(() => { if ($('#lfree')) repeatBar(); });
  $('#lfree').onsubmit = (e) => { e.preventDefault(); const t = e.target.t.value.trim(); if (t) { e.target.t.value = ''; again(send('vivi/learn', { text: t }, 'learn')); } };
  if ($('#lmic')) $('#lmic').onclick = () => { learnNext = true; clearTimeout(learnNextT); learnNextT = setTimeout(() => { learnNext = false; }, 20000); $('#tmic').click(); };
  setBtns();
}
function throwItem(e) {
  const s = $('#stage'); if (!s) return;
  const el = document.createElement('span'), a = Math.random() * Math.PI * 2;
  el.className = 'itemfly'; el.textContent = e;
  el.style.setProperty('--sx', Math.round(Math.cos(a) * 160) + 'px'); el.style.setProperty('--sy', Math.round(Math.sin(a) * 160) + 'px');
  s.append(el); setTimeout(() => el.remove(), 1100);
}
async function loadLessons() {
  try { if (!lessons.length) { const d = await api('lessons'); lessons = d.lessons; learned = d.learned; } } catch { return; }
  paintLessons();
}
function paintLessons() {
  document.querySelectorAll('.lsn[data-l]').forEach((b) => { b.querySelector('.e').textContent = learned.includes(b.dataset.l) ? '✅' : '📖'; });
  const sel = $('#lsel'); if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="">Choisis un mot ou une phrase…</option>' + lessons.map((l) => `<option value="${esc(l.id)}">${learned.includes(l.id) ? '✅ ' : ''}${esc(l.text)} ${'★'.repeat(l.d)}</option>`).join('');
  sel.value = cur;
  setBtns();
}
const paintMute = () => { const m = $('#mute'); if (m) m.textContent = muted ? '🔇 Son et voix coupés' : '🔊 Son et voix activés'; };
let bubT = null; // la bulle n'apparaît que le temps de la phrase (durée de la voix), puis disparaît
function say(t, ms) { const b = $('#bubble'); if (!b || !t) return; b.textContent = t; b.classList.remove('off'); clearTimeout(bubT); bubT = setTimeout(() => b.classList.add('off'), ms || Math.max(2200, String(t).length * 80)); }
function setBtns() { root.querySelectorAll('[data-a],.item').forEach((b) => (b.disabled = busy)); root.querySelectorAll('#tf button,#cf2 button,#lgo,#lsel,#lfree button,#lfree input').forEach((b) => (b.disabled = busy || offline)); }
function paint() {
  const v = vivi; if (!v || !$('#nm')) return;
  if (v !== lastV) { lastV = v; tAt = Date.now(); } tickClock();
  if (dashEgg !== (v.stage === 'œuf')) return showDash(); // l'œuf a éclos : on réaffiche tout le tableau de bord
  $('#nm').textContent = v.name;
  { const cb = $('#coinb'); if (cb) { cb.innerHTML = '<span>' + (v.coins === undefined ? 0 : v.coins) + '</span><span class="coinico"></span>'; cb.onclick = () => showShop(); } }
  if (lastMood && lastMood !== v.mood && v.mood === 'malade') toast('Animouz ne se sent pas bien… un petit soin ?');
  lastMood = v.mood;
  $('#pills').innerHTML = `<span class="pill">${esc(stageName(v))}</span><span class="pill">Niveau ${v.level}</span><span class="pill">${esc(ageText(v.ageHours))}</span><span class="pill">${esc(MOODS[v.mood] || v.mood)}</span>`;
  $('#xpb').style.width = Math.round(100 * v.xp / v.xpNext) + '%';
  $('#art').innerHTML = viviSvg(v, v.mood, react);
  for (const [k] of BARS) { const b = $('#b-' + k); if (b) { b.style.width = v[k] + '%'; $('#n-' + k).textContent = v[k]; } }
  if ($('#mem')) $('#mem').innerHTML = memories.length ? memories.map((m) => `<li>${esc(m.text)}</li>`).join('') : '<li class="empty">Rien pour l’instant. Apprends-lui quelque chose !</li>';
  if ($('#badges')) $('#badges').innerHTML = v.badges.length ? v.badges.map((b) => `<span class="badge">${esc(b.label)}</span>`).join('') : '<span class="empty">Prends soin d’Animouz pour débloquer des récompenses.</span>';
  if (!offline) try { localStorage.setItem('vivi-cache', JSON.stringify({ vivi, memories })); } catch {}
}
function animate(cls) { const s = $('#stage'); if (!s) return; s.classList.remove('jump', 'shake', 'spin', 'wiggle'); void s.offsetWidth; s.classList.add(cls); }
function fx(emoji) {
  const s = $('#stage'); if (!s) return;
  for (let i = 0; i < 5; i++) { const e = document.createElement('span'); e.className = 'fx'; e.textContent = emoji;
    e.style.left = 20 + Math.random() * 60 + '%'; e.style.top = 40 + Math.random() * 30 + '%'; e.style.animationDelay = i * .08 + 's'; s.append(e); setTimeout(() => e.remove(), 1700); }
}
const ANIM = { feed: ['jump', '🍎'], play: ['spin', '🎉'], sleep: ['wiggle', '💤'], pet: ['wiggle', '💗'], heal: ['jump', '✨'], talk: ['wiggle', '💬'], learn: ['jump', '📖'], hit: ['shake', '💢'], cover: ['wiggle', '✨'] };
const BABYSAY = { feed: 'Miam miam !', play: 'Hi hi !', sleep: 'Dodo… zzz', pet: 'Mmm… câlin !', heal: 'Aïe… bobo', hit: 'Aïe !', cover: 'Dodo…', learn: 'Ba ba !', talk: 'Ba ba !' };
async function send(path, body, type, itemEmoji) {
  lastAct = Date.now();
  if (busy) return;
  if (offline) { if (path === 'vivi/action') return simAction(body, type, itemEmoji); toast('Pas de connexion : ça se fait seulement en ligne.'); return; }
  busy = true; setBtns();
  try {
    const d = await api(path, 'POST', body); lastRes = d;
    const old = new Set(vivi.badges.map((b) => b.id));
    vivi = d.vivi; if (d.memories) memories = d.memories; if (d.learned) { learned = d.learned; paintLessons(); }
    if (d.reaction) { react = d.reaction; clearTimeout(reactT); reactT = setTimeout(() => { react = null; paint(); }, 4000); }
    paint(); if (type === 'pet' && vivi.stage !== 'œuf') faceAnim('pet', 2400);
    { const st = vivi.stage, SAY = { rire: 'Hi hi hi hi !', yeux: 'Hein ?', pleurs: 'Bou hou hou !' };
      const kiss = typeof d.message === 'string' && /^\s*Mouah\s*!?\s*/i.test(d.message), msg = kiss ? d.message.replace(/^\s*Mouah\s*!?\s*/i, '') : d.message; // « Mouah ! » = vrai bruit de bisou, pas un mot
      let kd = 420; if (kiss) { const ms = playSfx('bisou'); if (ms) kd = Math.min(1100, ms * .75); else impact('💋'); } // vrai bisou enregistré, sinon bruit synthétisé
      const go = () => { // règle : le texte de la bulle EST ce qui est dit à voix haute (adapté à l'âge)
        const extra = typeof msg === 'string' ? (msg.match(/\s*\(\+\d+ pièces\).*$/) || [''])[0].trim() : '', clean = typeof msg === 'string' ? msg.replace(/\s*\(\+\d+ pièces\).*$/, '').trim() : '';
        let t;
        if (d.reaction) t = SAY[d.reaction];
        else if (st === 'bébé') t = d.said || (type !== 'talk' && d.ok !== false ? BABYSAY[type] : '') || clean;
        else t = clean || d.said || '';
        if (extra) toast(extra);
        if (st === 'œuf' || !t) say(d.message); else speak(t, st, t); };
      if (kiss) setTimeout(go, kd); else go(); }
    if (d.ok === false) beep(SOUNDS.no); else {
      let anim = null; if (itemEmoji) { if (type === 'feed') anim = eatAnim(itemEmoji); else if (type === 'hit') anim = hitAnim(itemEmoji); else throwItem(itemEmoji); }
      const RA = { rire: ['jump', '😂'], yeux: ['shake', '❓'], pleurs: ['wiggle', '😭'] };
      const [a, e] = (d.reaction && RA[d.reaction]) || ANIM[type] || ['jump', '✨']; if (!anim) { animate(a); fx(e); } if (type !== 'hit') beep(SOUNDS[d.reaction] || SOUNDS[type] || SOUNDS.talk);
      if (type === 'cover') { const s = $('#stage'); if (s) { s.classList.add('covered'); setTimeout(() => s.classList.remove('covered'), 4500); } }
      if (d.gain) toast('+' + d.gain + ' XP');
      if (d.learnedNow) setTimeout(() => toast('💡 ' + vivi.name + ' a retenu quelque chose sur toi'), 1300);
      if (anim) await anim;
      if (d.levelUp) { fx('⭐'); beep(SOUNDS.up); toast('Niveau ' + vivi.level + ' ! 🎉'); }
      const nb = vivi.badges.filter((b) => !old.has(b.id)); if (nb.length) setTimeout(() => toast('Nouvelle récompense : ' + nb[0].label), d.levelUp ? 1800 : 600);
    }
  } catch (e) { if (e.status === 401) { vivi = null; showAuth(); } else toast(e.message); }
  finally { busy = false; setBtns(); }
}
/* ---------- Mode hors ligne : entraînement (rien n'est enregistré) ---------- */
async function simAction(body, type, itemEmoji) {
  busy = true; setBtns();
  try {
    const list = (items && items[type]) || [], it = list.find((i) => i.id === body.item) || list[0] || {}, fxs = it.fx || {};
    if (type === 'sleep' && it.max && vivi.energy >= it.max) { say('Je n’ai pas sommeil…'); beep(SOUNDS.no); return; }
    const nv = Object.assign({}, vivi), dt = (Date.now() - tAt) / 1000;
    nv.ageSec = (nv.ageSec || 0) + dt; if (!document.hidden) { nv.totalSec = (nv.totalSec || 0) + dt; nv.todaySec = (nv.todaySec || 0) + dt; }
    for (const k in fxs) if (typeof nv[k] === 'number') nv[k] = Math.max(0, Math.min(100, Math.round(nv[k] + fxs[k])));
    vivi = nv; paint();
    if (it.m && it.m.length) say(it.m[Math.floor(Math.random() * it.m.length)]);
    let anim = null; if (itemEmoji) { if (type === 'feed') anim = eatAnim(itemEmoji); else if (type === 'hit') anim = hitAnim(itemEmoji); else throwItem(itemEmoji); }
    if (!anim) { const [a, e] = ANIM[type] || ['jump', '✨']; animate(a); fx(e); }
    if (type !== 'hit') beep(SOUNDS[type] || SOUNDS.talk);
    if (anim) await anim;
  } finally { busy = false; setBtns(); }
}
const LS = { get(k, f) { try { return JSON.parse(localStorage.getItem(k)) || f; } catch { return f; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
function noteBest(g, n) { const b = LS.get('vivi-bests', {}); if (n > (b[g] || 0)) { b[g] = n; LS.set('vivi-bests', b); } }
function saveBoard(g, d) { const b = LS.get('vivi-boards', {}); b[g] = { top: d.top || [], me: d.me || null }; LS.set('vivi-boards', b); if (d.me && d.me.best > 0) noteBest(g, d.me.best); }
function bestOf(g) { const c = LS.get('vivi-boards', {})[g]; return Math.max((c && c.me && c.me.best) || 0, LS.get('vivi-bests', {})[g] || 0); }
function offBoard(g) {
  const c = LS.get('vivi-boards', {})[g] || { top: [], me: null }, lb = LS.get('vivi-bests', {})[g] || 0, cb = (c.me && c.me.best) || 0;
  let me = c.me ? Object.assign({}, c.me) : null, top = (c.top || []).map((r) => Object.assign({}, r));
  if (lb > cb) {
    me = Object.assign({}, me || {}, { best: lb, rank: 0 });
    top = top.filter((r) => !r.me); top.push({ name: (vivi && vivi.name) || 'Moi', score: lb, me: true, pending: true });
    top.sort((a, b) => b.score - a.score); top = top.slice(0, 10);
    const k = top.findIndex((r) => r.pending); if (k >= 0) Object.assign(me, { rank: k + 1, pend: true });
  }
  return { top, me };
}
let boardsDone = false;
async function prefetchBoards() { if (boardsDone || offline) return; boardsDone = true; for (const k of Object.keys(GNAME)) { try { saveBoard(k, await api('games/top?game=' + k)); } catch (e) { if (e.offline) { boardsDone = false; return; } } } }
let syncing = false;
async function syncScores() {
  if (syncing) return; let q; try { q = JSON.parse(localStorage.getItem('vivi-offscores') || '[]'); } catch { return; } if (!q.length) return;
  syncing = true; let n = 0, i = 0; const msgs = [], prov = {};
  q.forEach((x) => { if (!(x.game in prov)) prov[x.game] = offBoard(x.game).top.some((r) => r.pending) ? 1 : 0; });
  try { for (; i < q.length; i++) { try { const r = await api('games/score', 'POST', q[i]); n++; saveBoard(q[i].game, r); if (r.gain && vivi) vivi.coins = (vivi.coins || 0) + r.gain; const g = q[i].game; if (prov[g] && r.me && r.me.rank) { msgs.push((GNAME[g] || g) + ' : ' + (r.me.rank <= 10 ? 'classement confirmé, n°' + r.me.rank + ' 🎉' : 'tu es n°' + r.me.rank + ' (hors du top 10)')); prov[g] = 0; } } catch (e) { if (e.offline) break; } } } finally { syncing = false; }
  try { const left = q.slice(i); if (left.length) localStorage.setItem('vivi-offscores', JSON.stringify(left)); else localStorage.removeItem('vivi-offscores'); } catch {}
  if (n) { boardsDone = false; setTimeout(prefetchBoards, 500); }
  if (msgs.length) toast(msgs.slice(0, 2).join(' · ')); else if (n) toast(n + ' score' + (n > 1 ? 's' : '') + ' envoyé' + (n > 1 ? 's' : '') + ' 🏆');
}
/* ---------- IA : téléphone (si activé et prêt) → serveur → textes écrits ---------- */
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
let phoneAI = false, phoneMod = null, phoneReady = false;
try { phoneAI = localStorage.getItem('vivi-ai-phone') === '1'; } catch {}
const aiMod = () => phoneMod || (phoneMod = import('/ai-phone.js'));
async function phoneLoad() {
  const m = await aiMod(); let last = 0;
  await m.load((p) => { if (p && p.status === 'progress' && Date.now() - last > 2500) { last = Date.now(); toast('Cerveau IA : ' + Math.round(p.progress || 0) + ' %'); } });
  phoneReady = true;
}
let learnNext = false, learnNextT = null;
const LEARNCMD = /^\s*(?:animouz[\s,.!]*)?(?:apprends?|retiens|mémorise|memorise)(?:[- ]moi)?(?:\s+(?:que|ça|ceci|le mot|la phrase|ce mot|cette phrase))?[\s,:.!]*(.*)$/i;
let armAt = 0;
const sttToast = (m) => { if (Date.now() - armAt > 4000) toast(m); };
function armLearn() { // « Animouz, apprends » : il se prépare, bulle + bip + micro ouvert pour que l'on sache qu'il est prêt
  learnNext = true; clearTimeout(learnNextT); learnNextT = setTimeout(() => { learnNext = false; }, 20000);
  const mb = $('#tmic'); if (!mb || mb.hidden) { learnNext = false; say('Écris-moi ce que je dois apprendre dans Apprendre → Répéter.', 5000); return; }
  armAt = Date.now(); let n = 0;
  const go = () => { // on attend que le micro précédent soit bien fermé avant d'en rouvrir un
    if (!learnNext) return;
    if (mb.textContent !== '🎤' && n++ < 12) return setTimeout(go, 300);
    setTimeout(() => { if (!learnNext) return; armAt = Date.now(); mb.click(); say('📚 Je suis prêt ! Dis-moi ce que je dois apprendre…', 9000); if (!muted) { try { beep(SOUNDS.learn); } catch {} } animate('jump'); }, 700);
  };
  go();
}
async function talkText(t) {
  if (!learnNext) { const lm = String(t).match(LEARNCMD); if (lm) { const rest = lm[1].trim(); if (rest.length >= 2) return send('vivi/learn', { text: rest.slice(0, 100) }, 'learn'); return armLearn(); } }
  if (learnNext) { learnNext = false; clearTimeout(learnNextT); return send('vivi/learn', { text: String(t).slice(0, 100) }, 'learn'); }
  if (phoneAI && navigator.gpu && vivi && vivi.stage !== 'œuf') {
    if (!phoneReady) phoneLoad().catch(() => {}); // il se charge en arrière-plan, le serveur répond cette fois
    else {
      try {
        say('Il réfléchit…', 9000);
        const ctx = await api('vivi/ai/ctx?q=' + encodeURIComponent(t) + '&tz=' + encodeURIComponent(TZ)), m = await aiMod();
        const reply = await Promise.race([m.reply(ctx, t), new Promise((ok, ko) => setTimeout(() => ko(new Error('lent')), 25000))]);
        if (reply && reply.trim()) return send('vivi/talk', { text: t, reply, tz: TZ }, 'talk');
      } catch {}
    }
  }
  return send('vivi/talk', { text: t, tz: TZ }, 'talk');
}
const act = (type, item) => send('vivi/action', item ? { type, item } : { type }, type);

/* ---------- Menu (trois lignes) ---------- */
function askConfirm(msg, yes) {
  return new Promise((res) => {
    const ov = document.createElement('div'); ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:20px';
    ov.innerHTML = `<div role="alertdialog" style="background:#fff;color:#222;border-radius:16px;padding:20px;max-width:340px;width:100%;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.4)"><p style="font-size:1.05rem;margin:0 0 16px">${esc(msg)}</p><div style="display:flex;gap:10px;justify-content:center"><button class="btn" type="button" id="cfn">Non</button><button class="btn primary" type="button" id="cfy">${esc(yes || 'Oui')}</button></div></div>`;
    document.body.append(ov); const f = (v) => { ov.remove(); res(v); };
    ov.querySelector('#cfn').onclick = () => f(false); ov.querySelector('#cfy').onclick = () => f(true);
  });
}
async function doLogout() { try { await api('logout', 'POST'); } catch {} try { ['vivi-cache', 'vivi-boards', 'vivi-bests', 'vivi-offscores', 'vivi-offsec', 'vivi-items'].forEach((k) => localStorage.removeItem(k)); } catch {} vivi = null; showAuth(); }
let shop = null, shopTab = 'head', resetAsk = false;
const SLOTS = [['head', '👑', 'Tête'], ['bow', '🎀', 'Nœud'], ['face', '👓', 'Visage'], ['neck', '🧣', 'Cou'], ['chest', '⭐', 'Poitrine'], ['eyes', '👁️', 'Yeux'], ['body', '❖', 'Corps']];
const zoomBox = (slot, st) => { const d = ({ 'bébé': 30, enfant: 16, adolescent: 8 })[st] || 0, B = { head: [35, d - 6, 130, 95], bow: [35, d - 6, 130, 95], face: [40, 50 + d, 120, 85], eyes: [40, 50 + d, 120, 85], neck: [35, 95 + d, 130, 90], chest: [35, 125 + d, 130, 90] }[slot] || [0, 0, 200, 200]; return B.join(' '); };
const swatch = (i, eye) => (eye ? EYEC[i][1] : `hsl(${(343 + HUES[i]) % 360} 75% 62%)`);
const zoomSvg = (v, slot) => viviSvg(v, 'joyeux').replace('viewBox="0 0 200 200"', `viewBox="${zoomBox(slot, v.stage)}"`);
const itemSvg = (id, slot, c, m) => { if (id === 'body') return viviSvg(Object.assign({}, vivi, { cust: Object.assign({}, shop.cust || {}, { body: { c, m: 0 } }) }), 'joyeux'); if (PARTID.includes(id)) return partPrev(id, c); CUST_NOW = { [id]: { c, m } }; ACC_NOW = {}; let b = '', vb = '42 12 116 76'; if (slot === 'eyes') { const g = (EYEC[c] || EYEC[0]); b = `<defs><radialGradient id="iranime${c}" cx=".5" cy=".75" r=".8"><stop offset="0" stop-color="${g[0]}"/><stop offset="1" stop-color="${g[1]}"/></radialGradient></defs>` + aEye('idle', 'smile', 70, -1) + aEye('idle', 'smile', 130, 1); vb = '40 70 120 60'; } else if (slot === 'head' && ACCH[id]) b = ACCH[id]([100, 50, 1.6], m); else if (slot === 'bow' && ACCB[id]) { b = ACCB[id]([100, 50, 0, 2.4], m); } else if (slot === 'chest' && ACCT[id]) { b = ACCT[id](m); vb = '60 172 80 60'; } else return zoomSvg(Object.assign({}, vivi, { acc: Object.assign({}, shop.acc || {}, { [slot]: id }), cust: { [id]: { c, m } } }), slot); return `<svg viewBox="${vb}" role="img">${slot === 'eyes' ? b : tint(id, b)}</svg>`; };
// Page « Changer » : l'objet gratuit est montré dans toutes ses couleurs et tous ses modèles, on touche pour choisir.
function showCust(id, name, slot, mods, after) {
  const ov = document.createElement('div'); ov.className = 'menuov custov';
  const eye = id === 'eyes', close = () => { ov.remove(); removeEventListener('keydown', k); after(); }, k = (e) => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', k);
  const draw = () => {
    const A = shop.acc || {}, C = shop.cust || {}, cur = C[id] || { c: 0, m: 0 };
    const pv = (c, m) => itemSvg(id, slot, c, m);
    ov.innerHTML = `<aside class="menup shopp" role="dialog" aria-label="Changer ${esc(name)}"><div class="mhd"><b>🎨 ${esc(name)}</b><button class="btn link" id="cx" type="button" aria-label="Fermer">✕</button></div>
<p class="tiny mnote">Touche celui que tu préfères. C’est gratuit.</p>
${(id === 'eyes' || !NOCOL.includes(id)) ? `<b class="ctt">Couleurs</b><div class="cgrid">${Array.from({ length: shop.cols }, (_, i) => `<button type="button" class="cc${cur.c === i ? ' on' : ''}" data-c="${i}" aria-label="Couleur ${i + 1}"><span class="cp">${pv(i, cur.m)}</span>${PARTID.includes(id) ? '' : `<i class="cs" style="background:${swatch(i, eye)}"></i>`}</button>`).join('')}</div>` : ''}
${mods > 1 ? `<b class="ctt">Modèles</b><div class="cgrid">${Array.from({ length: mods }, (_, i) => `<button type="button" class="cc${cur.m === i ? ' on' : ''}" data-m="${i}" aria-label="Modèle ${i + 1}"><span class="cp">${pv(cur.c, i)}</span><small>Modèle ${i + 1}</small></button>`).join('')}</div>` : ''}
<button class="btn" id="cok" type="button">✔ Terminé</button></aside>`;
    ov.querySelector('#cx').onclick = close; ov.querySelector('#cok').onclick = close;
    const set = async (c, m) => { try { const d = await api('shop/style', 'POST', { id, c, m }); if (d.coins !== undefined) shop = d; if (d.vivi) { vivi = d.vivi; paint(); } beep(SOUNDS.feed); } catch (e) { toast(e.message); } draw(); };
    ov.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => set(+b.dataset.c, cur.m)));
    ov.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => set(cur.c, +b.dataset.m)));
  };
  ov.onclick = (e) => { if (e.target === ov) close(); };
  document.body.append(ov); draw();
}
async function showShop() {
  if (!vivi || document.querySelector('.menuov')) return;
  try { shop = await api('shop'); } catch { toast('La boutique n’est pas disponible.'); return; }
  const ov = document.createElement('div'); ov.className = 'menuov';
  const close = () => { ov.remove(); removeEventListener('keydown', k); }, k = (e) => { if (e.key === 'Escape' && !document.querySelector('.custov')) close(); };
  addEventListener('keydown', k);
  const act = async (path, body) => {
    try { const d = await api(path, 'POST', body); if (d.message) toast(d.message); if (d.coins !== undefined) shop = d; if (d.vivi) { vivi = d.vivi; paint(); } if (d.ok) { if (d.message) beep(SOUNDS.feed); } else beep(SOUNDS.no); }
    catch (e) { toast(e.message); }
    draw();
  };
  const draw = () => {
    const owned = new Set(shop.owned), A = shop.acc || {}, C = shop.cust || {}, eyes = shopTab === 'eyes', body = shopTab === 'body', items = shop.items.filter((i) => (body ? BODYSL.includes(i.slot) : i.slot === shopTab));
    ov.innerHTML = `<aside class="menup shopp" role="dialog" aria-label="Boutique"><div class="mhd"><b>🛍️ Boutique</b><span class="coins">🪙 ${shop.coins}</span><button class="btn link" id="sx" type="button" aria-label="Fermer">✕</button></div>
<div class="shopav">${viviSvg(Object.assign({}, vivi, { acc: A, cust: C }), 'joyeux')}</div>
<button class="btn ghost" id="shreset" type="button">${resetAsk ? 'Sûr ? Touche encore' : 'Animouz de base'}</button>
<div class="shoptabs">${SLOTS.map(([id, e, n]) => `<button class="stab${id === shopTab ? ' on' : ''}" type="button" data-tab="${id}">${e} ${n}</button>`).join('')}</div>
<div class="shopgrid">${eyes ? `<div class="sitem"><span class="se pv">${partPrev('eyes', 0)}</span><b>Yeux</b><small>Gratuit : couleur et forme</small><button class="btn" type="button" data-cu="eyes">🎨 Changer</button></div>` : ''}${body ? PARTS.map(([pid, pn]) => `<div class="sitem"><span class="se pv">${partPrev(pid, (C[pid] || {}).c | 0)}</span><b>${pn}</b><small>Gratuit : couleur</small><button class="btn" type="button" data-cu="${pid}">Changer</button></div>`).join('') : ''}${items.map((i) => { const has = owned.has(i.id), on = A[i.slot] === i.id;
  return `<div class="sitem s-${i.slot}${on ? ' on' : ''}"><span class="se${PVSL.includes(i.slot) ? ' pv' : ''}">${PVSL.includes(i.slot) ? partPrev(i.slot, 0, i.id) : i.e}</span><b>${esc(i.name)}</b>` + (has ? `<button class="btn" type="button" data-eq="${i.id}">${on ? 'Retirer' : 'Mettre'}</button>${i.lv ? `<button class="btn ghost" type="button" data-cu="${i.id}">🎨 Changer</button>` : ''}` : i.lv ? `<small>🔒 niveau ${i.lv}</small>` : `<button class="btn" type="button" data-buy="${i.id}">🪙 ${i.price}</button>`) + '</div>'; }).join('')}</div></aside>`;
    ov.querySelector('#sx').onclick = close;
    ov.querySelector('#shreset').onclick = () => { if (!resetAsk) { resetAsk = true; draw(); setTimeout(() => { if (resetAsk) { resetAsk = false; if (ov.isConnected) draw(); } }, 4000); return; } resetAsk = false; act('shop/reset', {}); };
    ov.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { shopTab = b.dataset.tab; draw(); }));
    ov.querySelectorAll('[data-buy]').forEach((b) => (b.onclick = () => act('shop/buy', { id: b.dataset.buy })));
    ov.querySelectorAll('[data-eq]').forEach((b) => (b.onclick = () => { const it = shop.items.find((x) => x.id === b.dataset.eq); act('shop/equip', { slot: it.slot, id: A[it.slot] === it.id ? null : it.id }); }));
    ov.querySelectorAll('[data-cu]').forEach((b) => (b.onclick = () => {
      const id = b.dataset.cu, it = shop.items.find((x) => x.id === id);
      const pp = PARTS.find((p) => p[0] === id); if (pp) return showCust(id, pp[1], id, 1, draw);
      if (id === 'eyes') return showCust('eyes', 'Yeux', 'eyes', shop.eyemods, draw);
      showCust(id, it.name, it.slot, it.mods || 1, draw);
    }));
  };
  ov.onclick = (e) => { if (e.target === ov) close(); };
  document.body.append(ov); draw();
}
function showMenu() {
  if (!vivi || document.querySelector('.menuov')) return;
  const v = vivi, dt = (Date.now() - tAt) / 1000, live = document.hidden ? 0 : dt, wv = /; wv\)/.test(navigator.userAgent), ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !(window.matchMedia('(display-mode: standalone)').matches || navigator.standalone);
  const ov = document.createElement('div'); ov.className = 'menuov';
  ov.innerHTML = `<aside class="menup" role="dialog" aria-label="Menu"><div class="mhd"><b>Menu</b><button class="btn link" id="mx" type="button" aria-label="Fermer">✕</button></div>
<div class="mprof"><div class="mav" style="background:${esc(v.color)}">${esc(String(v.name || 'V').slice(0, 1).toUpperCase())}</div><div><b>${esc(v.name)}</b><div class="tiny">${esc(stageName(v))} · niveau ${v.level}</div><div class="tiny">${esc(userEmail)}</div></div></div>
<div class="mstats"><span>🎂 Âge <b>${fmtT(v.ageSec + dt)}</b></span><span>⏱️ Ensemble <b>${fmtT((v.totalSec || 0) + live)}</b></span><span>📅 Aujourd’hui <b>${fmtT((v.todaySec || 0) + live)}</b></span><span>🏆 Récompenses <b>${v.badges.length}</b></span></div>
<button class="mi" id="m-fr" type="button">👥 Amis</button>
<button class="mi" id="m-shop" type="button">🛍️ Boutique <small>(🪙 ${v.coins === undefined ? 0 : v.coins})</small></button>
<button class="mi" id="m-bad" type="button">🏆 Récompenses (${v.badges.length}) ▾</button>
<div class="badges mbadl" id="m-badl" hidden>${v.badges.length ? v.badges.map((b) => `<span class="badge">${esc(b.label)}</span>`).join('') : '<span class="empty">Prends soin d’Animouz pour débloquer des récompenses.</span>'}</div>
<button class="mi" id="m-rec" type="button">🏆 Records des jeux</button>
${((window.SpeechRecognition || window.webkitSpeechRecognition) && !window.AndroidSTT) || (window.AndroidSTT && window.AndroidSTT.wakeStart) ? '<button class="mi" id="m-wk" type="button"></button>' : ''}
${navigator.gpu ? '<button class="mi" id="m-ai" type="button"></button>' : ''}
<button class="mi" id="m-snd" type="button"></button>
<button class="mi" id="m-push" type="button" hidden></button>
${installEvt ? '<button class="mi" id="m-inst" type="button">📲 Installer l’application</button>' : ''}
${wv ? '' : '<a class="mi" href="/vivi-app.apk" download>🤖 Application Android (APK)</a>'}
${ios ? '<p class="tiny mnote">Sur iPhone/iPad : touche Partager puis « Sur l’écran d’accueil ».</p>' : ''}
<p class="tiny mnote">Nous ne gardons que ton e-mail et la progression d’Animouz.</p>
<button class="mi" id="m-ref" type="button">🔄 Actualiser l’application</button>
<button class="mi" id="m-cred" type="button">📜 Crédits</button>
<p class="tiny mnote">Version ${APPV}</p>
<button class="mi" id="m-out" type="button">🚪 Se déconnecter</button>
<button class="mi danger" id="m-del" type="button">🗑️ Supprimer mon compte</button></aside>`;
  document.body.append(ov);
  const close = () => { ov.remove(); removeEventListener('keydown', esc2); }, esc2 = (e) => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', esc2);
    const snd = () => { $('#m-snd').textContent = muted ? '🔇 Son et voix : coupés' : '🔊 Son et voix : activés'; }; snd();
  ov.onclick = (e) => { if (e.target === ov) close(); };
  $('#mx').onclick = close;
  { const pb = $('#m-push');
    if (pb && NP.sup()) {
      pb.hidden = false;
      const lab = (on) => { pb.textContent = on ? '🔔 Notifications : activées' : '🔕 Notifications : désactivées'; };
      NP.on().then(lab);
      pb.onclick = async () => {
        try {
          if (await NP.on()) { await NP.disable(); lab(false); return; }
          const ok = await NP.enable(); lab(ok);
          if (ok && !window.AndroidNotif) api('push/test', 'POST', {}).catch(() => {});
          if (!ok) toast('Notifications refusées (réglages du navigateur).');
        } catch { toast('Notifications indisponibles ici.'); }
      };
    } }
  $('#m-snd').onclick = () => { muted = !muted; try { localStorage.setItem('vivi-muted', muted ? '1' : '0'); } catch {} snd(); };
  $('#m-rec').onclick = () => { close(); showRecords(); };
  $('#m-shop').onclick = () => { close(); showShop(); };
  $('#m-fr').onclick = () => { close(); showFriends(); };
  $('#m-bad').onclick = () => { const l = $('#m-badl'); l.hidden = !l.hidden; };
  if ($('#m-wk')) { const lw = () => { $('#m-wk').textContent = wakeOn ? '👂 Appel « Animouz » : activé' : '👂 Appeler Animouz en disant « Animouz »'; }; lw();
    $('#m-wk').onclick = () => { wakeOn = !wakeOn; try { localStorage.setItem('vivi-wake', wakeOn ? '1' : '0'); } catch {} if (!wakeOn) wakeStop(); lw(); toast(wakeOn ? 'Dis « Animouz » quand l’appli est ouverte.' : 'Appel vocal désactivé.'); }; }
  if ($('#m-ai')) { const lab = () => { $('#m-ai').textContent = phoneAI ? '🧠 IA sur ce téléphone : activée' : '🧠 Activer l’IA sur ce téléphone (~400 Mo)'; }; lab();
    $('#m-ai').onclick = () => { phoneAI = !phoneAI; try { localStorage.setItem('vivi-ai-phone', phoneAI ? '1' : '0'); } catch {} lab();
      if (!phoneAI) return toast('IA du téléphone désactivée : le serveur répond à la place.');
      toast('Téléchargement du cerveau IA… garde l’appli ouverte.');
      phoneLoad().then(() => toast('Cerveau IA prêt ✅')).catch(() => { phoneAI = false; try { localStorage.setItem('vivi-ai-phone', '0'); } catch {} lab(); toast('Ce téléphone ne peut pas faire tourner l’IA : le serveur répond à la place.'); }); }; }
  $('#m-ref').onclick = () => { close(); hardReload(); };
  $('#m-cred').onclick = () => { close(); showCredits(); };
  if ($('#m-inst')) $('#m-inst').onclick = async () => { if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; } close(); };
  $('#m-out').onclick = async () => { close(); if (await askConfirm('Te déconnecter ?', 'Se déconnecter')) doLogout(); };
  $('#m-del').onclick = () => { close(); const d = $('#dlg'); if (d) d.showModal(); };
}

/* ---------- Démarrage ---------- */
const u8 = (s) => { s = (s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'); const r = atob(s); return Uint8Array.from(r, (ch) => ch.charCodeAt(0)); };
const NP = {
  sup() { return !!window.AndroidNotif || ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window); },
  async on() {
    try {
      if (window.AndroidNotif) return !!window.AndroidNotif.enabled();
      if (Notification.permission !== 'granted') return false;
      const reg = await navigator.serviceWorker.ready; return !!(await reg.pushManager.getSubscription());
    } catch { return false; }
  },
  async enable() {
    if (window.AndroidNotif) { window.AndroidNotif.enable(); for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 1000)); if (window.AndroidNotif.enabled()) return true; } return false; }
    if ((await Notification.requestPermission()) !== 'granted') return false;
    const reg = await navigator.serviceWorker.ready, { key } = await api('push/key');
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(key) });
    await api('push/subscribe', 'POST', { sub: sub.toJSON() }); return true;
  },
  async disable() {
    if (window.AndroidNotif) { window.AndroidNotif.disable(); return; }
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    if (sub) { const ep = sub.endpoint; await sub.unsubscribe(); await api('push/unsubscribe', 'POST', { endpoint: ep }); }
  },
};
let nqTry = 0;
async function askNotif() {
  if (!NP.sup()) return;
  try { if (localStorage.getItem('anim-nq')) return; } catch { return; }
  if (!vivi || offline || document.querySelector('.menuov,.game,.nqov')) { if (++nqTry < 8) setTimeout(askNotif, 8000); return; }
  if (!window.AndroidNotif && Notification.permission !== 'default') return;
  if (await NP.on()) return;
  const ov = document.createElement('div'); ov.className = 'nqov';
  ov.innerHTML = `<div class="nqbox" role="dialog" aria-label="Notifications"><div class="nqe">🔔</div><b>${esc(vivi.name)} voudrait pouvoir t’écrire !</b><p>Veux-tu recevoir de ses nouvelles une fois par jour quand l’application est fermée, et être prévenu quand un ami te défie ?</p><button class="btn primary" id="nq-y" type="button">Oui, avec plaisir</button><button class="btn" id="nq-n" type="button">Plus tard</button></div>`;
  document.body.append(ov);
  const done = () => { try { localStorage.setItem('anim-nq', '1'); } catch {} ov.remove(); };
  $('#nq-n').onclick = done;
  $('#nq-y').onclick = async () => {
    done();
    try { const ok = await NP.enable(); toast(ok ? 'Notifications activées 🔔' : 'Notifications refusées.'); if (ok && !window.AndroidNotif) api('push/test', 'POST', {}).catch(() => {}); }
    catch { toast('Notifications indisponibles ici.'); }
  };
}
async function showFriends() {
  if (!vivi || document.querySelector('.menuov')) return;
  let d; try { d = await api('friends'); } catch { toast('Les amis ne sont pas disponibles.'); return; }
  const ov = document.createElement('div'); ov.className = 'menuov';
  const close = () => { ov.remove(); removeEventListener('keydown', k); }, k = (e) => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', k);
  const row = (f, b) => `<div class="frow"><span class="mav" style="background:${esc(f.color)}">${esc(String(f.name || 'A').slice(0, 1).toUpperCase())}</span><div class="fnm"><b>${esc(f.name)}</b><small>${f.online ? '🟢 en ligne' : '⚪ hors ligne'} · niv. ${f.level | 0}</small></div>${b}</div>`;
  const act = async (path, body) => { try { const r = await api(path, 'POST', body); if (r.message) toast(r.message); d = await api('friends'); } catch (e) { toast(e.message); } draw(); };
  const draw = () => {
    ov.innerHTML = `<aside class="menup" role="dialog" aria-label="Amis"><div class="mhd"><b>👥 Amis (${d.friends.length})</b><button class="btn link" id="fx" type="button" aria-label="Fermer">✕</button></div>
<div class="arow"><input id="fnm" maxlength="15" placeholder="Nom d’un Animouz" autocomplete="off" aria-label="Nom de l’Animouz de ton ami"><button class="btn" id="fad" type="button">➕ Ajouter</button></div>
${d.incoming.length ? '<p class="tiny">Demandes reçues</p>' + d.incoming.map((f) => row(f, `<button class="btn" data-ac="${f.id}" type="button">✔</button><button class="btn link" data-rm="${f.id}" type="button">✖</button>`)).join('') : ''}
${d.friends.length ? d.friends.map((f) => row(f, `<button class="btn primary" data-du="${f.id}" type="button">⚔️ Duel</button>`)).join('') : '<p class="tiny">Pas encore d’amis. Ajoute-en avec le nom de leur Animouz !</p>'}
${d.outgoing.length ? `<p class="tiny">En attente : ${d.outgoing.map((f) => esc(f.name)).join(', ')}</p>` : ''}</aside>`;
    $('#fx').onclick = close; ov.onclick = (e) => { if (e.target === ov) close(); };
    const add = () => { const n = $('#fnm').value.trim(); if (n) act('friends/add', { name: n }); };
    $('#fad').onclick = add; $('#fnm').onkeydown = (e) => { if (e.key === 'Enter') add(); };
    ov.querySelectorAll('[data-ac]').forEach((b) => (b.onclick = () => act('friends/accept', { id: +b.dataset.ac })));
    ov.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => act('friends/remove', { id: +b.dataset.rm })));
    ov.querySelectorAll('[data-du]').forEach((b) => (b.onclick = () => { close(); if (offline) return toast('Les duels demandent une connexion internet.'); openArena('arene', null, +b.dataset.du); }));
  };
  document.body.append(ov); draw();
}
async function start(quiet) {
  try {
    { const me = await api('me'); userEmail = (me.user && me.user.email) || ''; }
    const d = await api('vivi');
    if (!d.vivi) return showCreate();
    const first = !vivi || !$('#nm');
    vivi = d.vivi; memories = d.memories || [];
    if (first) showDash(d.message); else { paint(); } checkInvite();
    syncScores(); if (Object.keys(offQ()).length) flushPing(true); setTimeout(prefetchBoards, 3000);
  } catch (e) {
    if (e.status === 401) { vivi = null; return showAuth(); }
    if (e.offline && !quiet) {
      try { const c = JSON.parse(localStorage.getItem('vivi-cache') || 'null'); if (c && c.vivi) { vivi = c.vivi; memories = c.memories || []; return showDash('Je suis là, même sans connexion !'); } } catch {}
      root.innerHTML = '<main class="card auth"><h1>Animouz</h1><p>Pas de connexion pour le moment. Réessaie dans un instant.</p><button class="btn primary" onclick="location.reload()">Réessayer</button></main>';
    }
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && vivi && !busy) start(true); });
setInterval(() => { if (!document.hidden && vivi && !busy) start(true); }, 60000);

/* ---------- PWA ---------- */
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; const b = $('#inst'); if (b) b.hidden = false; });
window.addEventListener('appinstalled', () => { installEvt = null; const b = $('#inst'); if (b) b.hidden = true; toast('Animouz est installé !'); });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const n = reg.installing;
      n && n.addEventListener('statechange', () => { if (n.state === 'installed' && navigator.serviceWorker.controller) autoUpd(); });
    });
  }).catch(() => {});
}

/* ---------- Mises a jour automatiques ---------- */
function autoUpd() {
  let t = 0; try { t = +sessionStorage.getItem('updT') || 0; } catch (e) {}
  if (Date.now() - t < 60000) return;
  try { sessionStorage.setItem('updT', String(Date.now())); } catch (e) {}
  toast('Mise à jour…');
  setTimeout(() => location.reload(), 900);
}
let lastUpdChk = 0;
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || Date.now() - lastUpdChk < 300000) return;
  lastUpdChk = Date.now();
  try { const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map((r) => r.update().catch(() => {}))); } catch (e) {}
});
async function apkCheck() {
  try {
    const b = window.AndroidNotif; if (!b) return;
    const cur = b.version ? +b.version() : 8;
    const r = await fetch('/apk-version.json?' + Date.now(), { cache: 'no-store' }).then((x) => x.json());
    if (r.code > cur) toast('Nouvelle version de l’application (' + r.name + '). Télécharge-la avec Chrome : animouz.62-77-157-118.sslip.io/vivi-app.apk', { label: 'Télécharger', fn: () => { location.href = '/vivi-app.apk'; } });
  } catch (e) {}
}
setTimeout(apkCheck, 4000);

/* ---------- Actualiser : bouton du menu + tirer l'écran vers le bas ---------- */
async function hardReload() {
  if (!navigator.onLine || offline) { toast('Pas de connexion : impossible d’actualiser.'); return; }
  toast('Actualisation…');
  try { const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map((r) => r.update().catch(() => {}))); } catch {}
  try { const ks = await caches.keys(); await Promise.all(ks.map((k) => caches.delete(k))); } catch {}
  location.reload();
}
let ptrY = null;
addEventListener('touchstart', (e) => { ptrY = null; if (e.touches.length !== 1 || window.scrollY > 0 || document.querySelector('.game, .menuov, dialog[open]')) return; const y = e.touches[0].clientY; if (y < innerHeight * .4) ptrY = y; }, { passive: true });
addEventListener('touchmove', (e) => { if (ptrY === null) return; if (window.scrollY > 0) { ptrY = null; return; } if (e.touches[0].clientY - ptrY > 130) { ptrY = null; hardReload(); } }, { passive: true });
addEventListener('touchend', () => { ptrY = null; }, { passive: true });

/* ---------- Rig : la tête tourne, le regard suit le doigt, ressorts sur oreilles et pousse ---------- */
const spN = () => ({ x: 0, v: 0 });
const spS = (s, t, k, d, dt) => { const n = Math.ceil(dt / .008), h = dt / n; for (let i = 0; i < n; i++) { s.v += ((t - s.x) * k - s.v * d) * h; s.x += s.v * h; } return s.x; };
const clampR = (x, m = 1) => Math.max(-m, Math.min(m, x));
const RG = { yaw: spN(), pit: spN(), eL: spN(), eR: spN(), lf: spN(), ty: 0, tp: 0, look: 1, t: 0, ptr: -99, py: 0, hand: false };
const RGT = (x, y, r, sx, sy, px, py) => `translate(${x.toFixed(2)} ${y.toFixed(2)}) translate(${px} ${py}) rotate(${r.toFixed(2)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(${-px} ${-py})`;
const RGREDUCE = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
function rigPoint(e) {
  const a = $('#art svg'); if (!a || RGREDUCE) return; const r = a.getBoundingClientRect();
  RG.ty = clampR((e.clientX - (r.left + r.width / 2)) / (r.width * .5)); RG.tp = clampR((e.clientY - (r.top + r.height * .4)) / (r.height * .55)); RG.ptr = RG.t;
}
addEventListener('pointermove', rigPoint, { passive: true }); addEventListener('pointerdown', rigPoint, { passive: true });
let rigLast = performance.now();
function rigFrame(now) {
  const dt = Math.min(.05, (now - rigLast) / 1000); rigLast = now; RG.t += dt;
  const svg = $('#art svg'), hg = svg && svg.querySelector('.headg');
  if (hg && !RGREDUCE) {
    if (RG.t - RG.ptr > 3.5) { RG.look -= dt; if (RG.look <= 0) { RG.ty = (Math.random() * 2 - 1) * (Math.random() < .3 ? .35 : 1); RG.tp = (Math.random() * 2 - 1) * .4; RG.look = 1.5 + Math.random() * 2.5; } }
    const vf = svg.querySelector('.vface'), mood = vf ? vf.getAttribute('data-mood') : '', talking = !!document.querySelector('#stage.talking');
    let ty = RG.ty, tp = RG.tp; if (mood === 'triste' || mood === 'fatigué' || mood === 'malade') { tp = Math.max(tp, .55); ty *= .5; }
    if (talking) tp += Math.sin(RG.t * 13) * .1;
    const py0 = RG.yaw.x, yaw = spS(RG.yaw, ty, 110, 13, dt), pit = spS(RG.pit, tp, 110, 13, dt), vY = (yaw - py0) / dt, ay = Math.abs(yaw);
    const py = +hg.getAttribute('data-py') || 130, fw = svg.querySelector('.facew'), hr = fw ? +fw.getAttribute('data-hr') || 45 : 45;
    hg.setAttribute('transform', RGT(yaw * hr * .16, pit * 4, yaw * 5 + Math.sin(RG.t * .8) * 1.2, 1 - ay * .05, 1, 100, py));
    if (fw) fw.setAttribute('transform', RGT(yaw * hr * .34, pit * 6, -yaw * 2, 1 - ay * .16, 1, +fw.getAttribute('data-fx'), +fw.getAttribute('data-fy')));
    const eL = clampR(spS(RG.eL, -vY * 1.4, 200, 9, dt), 28), eR = clampR(spS(RG.eR, -vY * 1.4, 200, 9, dt), 28), lf = clampR(spS(RG.lf, -vY * 2.2, 160, 6, dt), 35);
    const ear = (cls, e, s, k) => { const g = svg.querySelector(cls); if (g) g.setAttribute('transform', RGT(yaw * hr * .2, 0, e, Math.max(.15, s), 1, +g.getAttribute('data-px'), +g.getAttribute('data-py'))); };
    ear('.ewl', eL, 1 + (yaw > 0 ? .22 : .55) * yaw); ear('.ewr', eR, 1 - (yaw > 0 ? .55 : .22) * yaw);
    const sp = svg.querySelector('.spw'); if (sp) sp.setAttribute('transform', RGT(yaw * hr * .17, 0, lf + Math.sin(RG.t * 2.6) * 2.5, 1 - ay * .08, 1, +sp.getAttribute('data-px'), +sp.getAttribute('data-py')));
    const bd = svg.querySelector('.bdw'); if (bd) bd.setAttribute('transform', RGT(yaw * hr * .24, pit * 2, 0, 1 - ay * .08, 1, 100, 90));
    const eyes = (cls, cx, sx) => { const g = svg.querySelector(cls); if (g) g.setAttribute('transform', `translate(${(yaw * 2.4).toFixed(2)} ${(pit * 2.6).toFixed(2)}) translate(${cx} 100) scale(${sx.toFixed(3)} 1) translate(${-cx} -100)`); };
    eyes('.eyL', 78, yaw > 0 ? 1 + ay * .1 : 1 - ay * .42); eyes('.eyR', 122, yaw > 0 ? 1 - ay * .42 : 1 + ay * .1);
  }
  requestAnimationFrame(rigFrame);
}
requestAnimationFrame(rigFrame);

/* ---------- Interactions animées : manger, frapper ---------- */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const CRUNCH = [[240, .03], [190, .05]];
const MOUTH = { embryon: [94, 111, .6], 'bébé': [100, 139, .95], enfant: [100, 117, .88], adolescent: [100, 103, .78], adulte: [100, 98, .64] };
function artBox() { const a = $('#art svg'), s = $('#stage'); if (!a || !s) return null; const A = a.getBoundingClientRect(), S = s.getBoundingClientRect(); return { x: A.left - S.left, y: A.top - S.top, w: A.width, h: A.height }; }
function mkLayer(txt, cls) { const s = $('#stage'); if (!s) return null; const el = document.createElement('span'); el.className = 'ia ' + cls; el.textContent = txt; s.append(el); return el; }
const at = (el, x, y, sc, rot) => { el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${rot}deg) scale(${sc})`; };
function crumbs(emoji, x, y) {
  for (let i = 0; i < 4; i++) { const el = mkLayer(emoji, 'ia-crumb'); if (!el) return; const dx = (Math.random() - .5) * 90;
    el.animate([{ transform: `translate(${x}px,${y}px) translate(-50%,-50%) scale(.6)`, opacity: 1 }, { transform: `translate(${x + dx}px,${y + 70}px) translate(-50%,-50%) scale(.2) rotate(200deg)`, opacity: 0 }], { duration: 650, easing: 'ease-in' }).onfinish = () => el.remove(); }
}
async function eatAnim(emoji) {
  const b = artBox(), g = $('#viviBody'); if (!b || !g) return;
  const el = mkLayer(emoji, 'ia-food'); if (!el) return;
  const mx = b.x + b.w * .5, my = b.y + b.h * ({ bébé: .66, enfant: .575, adolescent: .5, adulte: .475 }[vivi.stage] || .58);
  at(el, b.x + b.w * .95, b.y + b.h * .05, 1.3, -25); el.style.opacity = 0; void el.offsetWidth;
  el.style.transition = 'transform .6s ease-in-out,opacity .2s'; el.style.opacity = 1; at(el, mx, my, 1.3, 0);
  const m = MOUTH[vivi.stage];
  await wait(650);
  faceAnim('eat', 4 * 430 + 150);
  const sizes = [1, .8, .55, .3];
  for (let i = 0; i < 4; i++) {
    const st = $('#stage'); if (!st) break;
    st.classList.remove('chew'); void st.offsetWidth; st.classList.add('chew');
    el.style.transition = 'transform .2s'; at(el, mx + (i % 2 ? 6 : -6), my + b.h * .02, sizes[i] * 1.3, i % 2 ? 12 : -12);
    crumbs(emoji, mx, my); beep(CRUNCH); await wait(430);
  }
  el.remove(); const mf = document.querySelector('.mouthfx'); if (mf) mf.parentNode.remove();
  const st = $('#stage'); if (st) st.classList.remove('chew'); fx('😋'); faceAnim('idle');
}
const WORDS = ['PAF !', 'BAM !', 'POW !', 'BOUM !', 'CLAC !'];
async function hitAnim(emoji) {
  const b = artBox(); if (!b) return;
  const el = mkLayer(emoji, 'ia-tool'); if (!el) return;
  faceAnim('hit', 2600);
  const n = emoji === '🔨' ? 4 : 3, cy = b.y + b.h * .55, cx = b.x + b.w * .5;
  for (let i = 0; i < n; i++) {
    if (!$('#stage')) break;
    const side = i % 2 ? 1 : -1, ix = cx + side * b.w * .2;
    el.style.transition = 'none'; el.style.opacity = 1; at(el, cx + side * b.w * .78, cy - b.h * .3, 1.2, side * 75); void el.offsetWidth;
    await wait(110);
    el.style.transition = 'transform .15s cubic-bezier(.5,0,1,.6)'; at(el, ix, cy, 1.3, -side * 30);
    await wait(150);
    const st = $('#stage'); if (!st) break;
    st.classList.remove('smack-l', 'smack-r'); void st.offsetWidth; st.classList.add(side < 0 ? 'smack-r' : 'smack-l');
    const bo = mkLayer('💥', 'ia-boom'); at(bo, ix, cy, 1, 0);
    bo.animate([{ opacity: 1, transform: bo.style.transform + ' scale(.3)' }, { opacity: 1, transform: bo.style.transform + ' scale(1.5)' }, { opacity: 0, transform: bo.style.transform + ' scale(1.9)' }], { duration: 450 }).onfinish = () => bo.remove();
    const wd = mkLayer(WORDS[(i + Math.floor(Math.random() * 5)) % 5], 'ia-word'); at(wd, cx + side * b.w * .3, cy - b.h * .3, 1, side * -12);
    wd.animate([{ opacity: 1, transform: wd.style.transform + ' scale(.5)' }, { opacity: 1, transform: wd.style.transform + ' scale(1.2)', offset: .3 }, { opacity: 0, transform: wd.style.transform + ' translateY(-40px) scale(1.2)' }], { duration: 750 }).onfinish = () => wd.remove();
    impact(emoji); try { navigator.vibrate && navigator.vibrate(40); } catch {}
    await wait(300);
  }
  el.style.transition = 'opacity .25s'; el.style.opacity = 0; setTimeout(() => el.remove(), 300);
  const d = mkLayer('💫', 'ia-dizzy'); if (d) { at(d, cx, b.y + b.h * .08, 1.3, 0); setTimeout(() => d.remove(), 1500); }
  await wait(500); faceAnim('idle');
}

/* ---------- Mini-jeux : labyrinthe (vue de haut) et course (défilement horizontal) ---------- */
let gameStop = null;
function viviImg() {
  const mk = (act, m) => new Promise((res) => { const sa = faceAct, sm = faceM; faceAct = act; faceM = m; const svg = viviSvg(vivi, 'joyeux'); faceAct = sa; faceM = sm;
    const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null);
    i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" ')); });
  return Promise.all([mk('idle', 'open'), mk('hit', 'shout')]).then(([a, b]) => { if (a) a.hurt = b; return a; });
}
function mazeGen(n, m = n) {
  const w = [...Array(m)].map(() => Array(n).fill(15)), seen = [...Array(m)].map(() => Array(n).fill(false)), st = [[0, 0]]; seen[0][0] = true;
  const D = [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]];
  while (st.length) {
    const [x, y] = st[st.length - 1], o = D.filter(([dx, dy]) => { const a = x + dx, b = y + dy; return a >= 0 && b >= 0 && a < n && b < m && !seen[b][a]; });
    if (!o.length) { st.pop(); continue; }
    const [dx, dy, f, r] = o[Math.floor(Math.random() * o.length)]; w[y][x] &= ~f; w[y + dy][x + dx] &= ~r; seen[y + dy][x + dx] = true; st.push([x + dx, y + dy]);
  }
  return w;
}
const gpos = (c, e, W, H) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
function drawV(ctx, img, x, y, s, rot, hurt) { ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); if (img) ctx.drawImage(hurt && img.hurt ? img.hurt : img, -s / 2, -s / 2, s, s); else { ctx.fillStyle = vivi.color; ctx.beginPath(); ctx.arc(0, 0, s / 2, 0, 7); ctx.fill(); } ctx.restore(); }
function emo(ctx, e, x, y, s) { ctx.font = Math.round(s) + 'px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000'; ctx.fillText(e, x, y); }
function keysFor(cleanups, map) {
  const kd = (e) => { const f = map[e.key] || map[e.code]; if (f) { e.preventDefault(); f(true); } };
  const ku = (e) => { const f = map[e.key] || map[e.code]; if (f) f(false); };
  addEventListener('keydown', kd); addEventListener('keyup', ku); cleanups.push(() => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); });
}
const hearts = (n) => '❤️'.repeat(Math.max(0, n)) + '🖤'.repeat(Math.max(0, 3 - n));
const STARS = { ball: [8, 20, 40], hide: [3, 7, 12], dance: [20, 50, 100], puzzle: [40, 110, 220], jump: [10, 30, 70], kite: [10, 30, 60], bubble: [15, 40, 80], maze: [10, 30, 60], run: [40, 100, 200] };
const starsOf = (k, s) => { const t = STARS[k] || [1, 2, 3]; return s >= t[2] ? 3 : s >= t[1] ? 2 : s >= t[0] ? 1 : 0; };
const GNAME = { ball: '⚽ Jongle', hide: '🙈 Cache-cache', dance: '💃 Danse', puzzle: '🧩 Puzzle', jump: '🤸 Trampoline', kite: '🪁 Cerf-volant', bubble: '🫧 Bulles', maze: '🧭 Labyrinthe', run: '🏃 Course', tennis: '🎾 Arène (victoires)', amaze: '🧭 Arène : labyrinthe', sumo: '🥋 Arène : sumo', candy: '🍬 Arène : gloutons', tennis2: '🎾 Arène : tennis', quiz: '🧠 Arène : quiz' };
const MEDAL = ['🥇', '🥈', '🥉'];
function boardHtml(d, n) {
  const top = (d.top || []).slice(0, n || 10);
  const rows = top.map((r, i) => `<li class="${r.me ? 'me' : ''}"><span>${MEDAL[i] || (i + 1) + '.'}</span><span class="nm">${esc(r.name)}${r.pending ? ' ⏳' : ''}</span><b>${r.score}</b></li>`).join('');
  const me = d.me && d.me.best > 0 ? `<p class="mine">Ton record : <b>${d.me.best}</b>${d.me.rank ? ` · rang n°${d.me.rank}${d.me.pend ? ' (à confirmer au retour du réseau)' : ` sur ${d.me.total}`}` : ''}</p>` : '';
  return (rows ? `<ol>${rows}</ol>` : '<p>Aucun record pour l’instant : sois le premier !</p>') + me;
}
/* Crédits : ajouter une ligne ici à chaque nouvelle ressource externe */
const CREDITS = [
  { t: 'Voix', items: [['Kokoro TTS (synthèse vocale)', 'Apache 2.0', 'https://github.com/hexgrad/kokoro']] },
  { t: 'Bruitages (BudgetPixel AI, CC BY 4.0)', items: [
    ['« Big Exaggerated Mwah Kiss » (bisou)', 'CC BY 4.0', 'https://budgetpixel.com/sfx'],
    ['« Crisp Hand Slap » (main)', 'CC BY 4.0', 'https://budgetpixel.com/sfx'],
    ['« Fight Punch Smack Impact » (gant)', 'CC BY 4.0', 'https://budgetpixel.com/sfx'],
    ['« Toy Squeaky Hammer Bonk » (marteau)', 'CC BY 4.0', 'https://budgetpixel.com/sfx'],
    ['« Steady Rubber Ball Bounce » (balle)', 'CC BY 4.0', 'https://budgetpixel.com/sfx'],
    ['« Heavy Metal Clang Impact » (poêle)', 'CC BY 4.0', 'https://budgetpixel.com/sfx/heavy-metal-clang-impact-b16a8ae7'],
    ['« Wet Mud Splat Impact » (tarte)', 'CC BY 4.0', 'https://budgetpixel.com/sfx/wet-mud-splat-impact-873397b5'],
    ['« Comedic Cartoon Poof » (coussin)', 'CC BY 4.0', 'https://budgetpixel.com/sfx/comedic-cartoon-poof-20ffd44b'],
    ['« Baby First Delighted Laugh » (rire)', 'CC BY 4.0', 'https://budgetpixel.com/sfx/baby-first-delighted-laugh-7642fcb9']] },
];
function showCredits() {
  const ov = document.createElement('div'); ov.className = 'game rgame'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Crédits');
  ov.innerHTML = `<div class="ghd"><b>📜 Crédits</b><button class="btn link" id="cq" type="button">✕ Fermer</button></div>
<div style="padding:12px 16px;overflow:auto;flex:1">${CREDITS.map((g) => `<h3>${esc(g.t)}</h3>${g.items.map((i) => `<p class="tiny">${esc(i[0])} — ${esc(i[1])}<br><a href="${esc(i[2])}" target="_blank" rel="noopener">${esc(i[2])}</a></p>`).join('')}`).join('')}<p class="tiny mnote">Merci aux créateurs de ces ressources libres.</p></div>`;
  document.body.append(ov);
  $('#cq').onclick = () => ov.remove();
}
function showRecords() {
  if (!vivi) return;
  const keys = Object.keys(GNAME), ov = document.createElement('div'); ov.className = 'game rgame'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Records');
  ov.innerHTML = `<div class="ghd"><b>🏆 Records</b><button class="btn link" id="rq" type="button">✕ Fermer</button></div>
<div class="rtabs" id="rt">${keys.map((k, i) => `<button class="rtab" type="button" data-i="${i}">${GNAME[k]}</button>`).join('')}</div>
<div class="rnav"><button class="rarr" id="rl" type="button" aria-label="Jeu précédent">◀</button><span class="rhint">Glisse de gauche à droite</span><button class="rarr" id="rr" type="button" aria-label="Jeu suivant">▶</button></div>
<div class="rcar" id="rc">${keys.map((k) => `<section class="rpg"><h3>${GNAME[k]}</h3><div class="gboard big" data-k="${k}">Chargement…</div></section>`).join('')}</div>
<div class="rdots" id="rd">${keys.map(() => '<i></i>').join('')}</div>`;
  document.body.append(ov);
  const car = $('#rc'), tabs = [...ov.querySelectorAll('.rtab')], dots = [...ov.querySelectorAll('#rd i')], done = {}; let cur = -1;
  const load = async (i) => { if (done[i]) return; done[i] = 1; const box = car.children[i].querySelector('.gboard'); try { const d = await api('games/top?game=' + keys[i]); saveBoard(keys[i], d); box.innerHTML = boardHtml(d, 10); } catch { done[i] = 0; const ob = offBoard(keys[i]); box.innerHTML = '<p class="tiny">📴 Hors ligne : derniers records connus</p>' + (ob.top.length || ob.me ? boardHtml(ob, 10) : '<p>Aucun record gardé sur ce téléphone pour l’instant.</p>'); } };
  const mark = (i) => { if (i === cur) return; cur = i; tabs.forEach((t, j) => t.classList.toggle('on', j === i)); dots.forEach((d, j) => d.classList.toggle('on', j === i));
    tabs[i].scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); load(i); if (i > 0) load(i - 1); if (i < keys.length - 1) load(i + 1); };
  const go = (i) => { i = Math.max(0, Math.min(keys.length - 1, i)); car.scrollTo({ left: i * car.clientWidth, behavior: 'smooth' }); mark(i); };
  let st; car.addEventListener('scroll', () => { clearTimeout(st); st = setTimeout(() => mark(Math.round(car.scrollLeft / car.clientWidth)), 60); });
  tabs.forEach((t, i) => (t.onclick = () => go(i)));
  $('#rl').onclick = () => go(cur - 1); $('#rr').onclick = () => go(cur + 1);
  const kd = (e) => { if (e.key === 'ArrowLeft') go(cur - 1); else if (e.key === 'ArrowRight') go(cur + 1); else if (e.key === 'Escape') close(); };
  const close = () => { removeEventListener('keydown', kd); ov.remove(); };
  addEventListener('keydown', kd); $('#rq').onclick = close; mark(0);
}
const GAMES = {
  maze: { t: '🧭 Labyrinthe', h: 'Trouve la sortie 🚩 sans te faire attraper par le fantôme 👻. Des passages dorés s’ouvrent dans les murs, et les murs bleus lumineux du bord clignotent puis changent de place : entre dans l’un, tu ressors par un autre dans un rayon de lumière ! 3 vies, les labyrinthes grandissent.', sq: true, pad: 'maze', go: gMaze },
  run: { t: '🏃 Course', h: 'Touche l’écran, la barre d’espace ou le bouton pour sauter. 3 cœurs : plus tu cours loin, plus ton score monte !', pad: 'run', go: (P) => runRun(P.c, P.ctx, P.W, P.H, P.img, P.end, P.isOver, P.loop, P.cleanups) },
  ball: { t: '⚽ Jongle', h: 'Glisse le doigt (ou les flèches) pour placer Animouz sous le ballon : chaque rebond = 1 point. 3 vies !', go: gBall },
  hide: { t: '🙈 Où est Animouz ?', h: 'Animouz se cache sous un buisson, puis ils se mélangent. Touche le bon ! 3 vies, ça se complique à chaque réussite.', go: gHide },
  dance: { t: '💃 Danse', h: 'Touche la bonne colonne (ou les flèches) quand la note arrive sur la ligne. Appuyer trop tôt, trop tard ou à côté coûte aussi une vie. 3 erreurs et c’est fini !', go: gDance },
  puzzle: { t: '🧩 Puzzle', h: 'Fais glisser une case sur une autre pour les échanger (ou touche-en deux). On te montre l’image quelques secondes, puis garde le doigt sur l’œil 👁️ pour la revoir. Reconstitue-la avant la fin du temps ! On commence à 4 cases, puis il y en a de plus en plus. Temps écoulé = une vie en moins.', sq: true, go: gPuzzle },
  jump: { t: '🤸 Trampoline', h: 'Touche l’écran (ou espace) juste au moment où Animouz retombe pour rebondir plus haut. Un rebond raté = une vie en moins.', go: gJump },
  kite: { t: '🪁 Cerf-volant', h: 'Glisse le doigt (ou les flèches) pour guider le cerf-volant : attrape les ⭐ et évite les oiseaux 🐦. 3 vies !', go: gKite },
  bubble: { t: '🫧 Bulles', h: 'Éclate les bulles avant qu’elles s’envolent ! ✨ = 3 points. Une bulle perdue ou un microbe 🦠 touché = une vie en moins.', go: gBubble }
};
async function startGame(kind, itemId) {
  if (!vivi || vivi.stage === 'œuf') return;
  if (vivi.energy < 20) { say('Je suis trop fatigué pour jouer… une petite sieste ?'); beep(SOUNDS.no); return; }
  if (vivi.satiety < 10) { say('J’ai trop faim pour jouer…'); beep(SOUNDS.no); return; }
  if (kind === 'arena') { if (offline) { toast('L’Arène demande une connexion internet.'); return; } return openArena(itemId); }
  const g = GAMES[kind]; if (!g) return;
  const img = await viviImg();
  const ov = document.createElement('div'); ov.className = 'game'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', g.t);
  const pad = g.pad === 'maze' ? '<div class="gpad" id="gpad"><button class="btn" data-d="0,-1" aria-label="Haut">⬆️</button><button class="btn" data-d="-1,0" aria-label="Gauche">⬅️</button><button class="btn" data-d="1,0" aria-label="Droite">➡️</button><button class="btn" data-d="0,1" aria-label="Bas">⬇️</button></div>'
    : g.pad === 'run' ? '<div class="gpad" id="gpad"><button class="btn primary big" id="gj" type="button">⬆️ SAUTER</button></div>' : '';
  ov.innerHTML = `<div class="ghd"><b>${g.t}</b><span id="gt"></span><button class="btn link" id="gab" type="button">🏳️ Abandonner</button><button class="btn link" id="gq" type="button" aria-label="Quitter sans garder le score">✕</button></div>
<canvas id="gc"></canvas>${pad}
<p class="ghint">${g.h}</p>
<div class="gres" id="gres" hidden></div>`;
  document.body.append(ov);
  const c = $('#gc'), dpr = window.devicePixelRatio || 1;
  let W = Math.floor(Math.min(innerWidth - 24, 520)), H;
  if (g.sq && kind !== 'maze') { W = Math.floor(Math.min(W, Math.max(220, innerHeight - 250))); H = W; }
  else H = Math.floor(clampN(innerHeight - (g.pad ? 290 : 190), 240, g.pad && kind !== 'run' && kind !== 'maze' ? 420 : 600));
  c.width = W * dpr; c.height = H * dpr; c.style.width = W + 'px'; c.style.height = H + 'px';
  const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  let over = false, raf = 0, lastScore = 0; const cleanups = [];
  const close = () => { over = true; cancelAnimationFrame(raf); cleanups.forEach((f) => f()); ov.remove(); gameStop = null; };
  gameStop = close;
  const end = (score, text) => {
    if (over) return; over = true; cancelAnimationFrame(raf);
    score = Math.max(0, Math.floor(score)); const stars = starsOf(kind, score);
    const r = $('#gres'); r.hidden = false;
    r.innerHTML = `<h3>Partie terminée</h3><div class="stars">${[1, 2, 3].map((k) => (k <= stars ? '⭐' : '☆')).join(' ')}</div><div class="gscore">${score} <small>points</small></div><p>${esc(text || '')}</p><div class="gboard" id="gboard">Enregistrement du score…</div><div class="grow"><button class="btn primary" id="gre" type="button">↻ Rejouer</button><button class="btn" id="gok" type="button">Quitter</button></div>`;
    beep(stars ? SOUNDS.up : SOUNDS.pleurs);
    const prevBest = bestOf(kind);
    api('games/score', 'POST', { game: kind, score }).then((d) => { saveBoard(kind, d); if (d.gain) { toast('+' + d.gain + ' 🪙 ' + (d.gainWhy || 'bien joué !')); if (vivi) vivi.coins = (vivi.coins || 0) + d.gain; } const b = $('#gboard'); if (b) b.innerHTML = (d.record && score > 0 ? '<p class="rec">🎉 Nouveau record personnel !</p>' : '') + boardHtml(d, 5); }).catch((e) => { const b = $('#gboard'); if (e && e.offline) { try { const q = JSON.parse(localStorage.getItem('vivi-offscores') || '[]'); q.push({ game: kind, score }); localStorage.setItem('vivi-offscores', JSON.stringify(q.slice(-200))); } catch {} noteBest(kind, score); if (b) b.innerHTML = (score > prevBest && score > 0 ? '<p class="rec">🎉 Nouveau record personnel !</p>' : '') + boardHtml(offBoard(kind), 10) + '<p class="tiny">📴 Hors ligne : ton score sera envoyé au retour du réseau.</p>'; } else if (b) b.textContent = 'Score non enregistré.'; });
    const done = async (again) => { $('#gre').disabled = $('#gok').disabled = true; close(); await send('vivi/action', { type: 'play', item: itemId, score: stars }, 'play'); if (again) startGame(kind, itemId); };
    $('#gre').onclick = () => done(true); $('#gok').onclick = () => done(false);
  };
  const abandon = () => { if (over) return; if (lastScore > 0) end(lastScore, 'Tu as abandonné : ton score est gardé !'); else close(); };
  $('#gq').onclick = async () => { if (over) return close(); if ((await askConfirm('Quitter la partie sans garder ton score ?', 'Quitter')) && !over) close(); };
  $('#gab').onclick = async () => { if (over) return; if ((await askConfirm(lastScore > 0 ? 'Abandonner ? Ton score actuel (' + lastScore + ') sera gardé.' : 'Abandonner la partie ?', 'Abandonner')) && !over) abandon(); };
  const key = (e) => { if (e.key === 'Escape') abandon(); };
  addEventListener('keydown', key); cleanups.push(() => removeEventListener('keydown', key));
  g.go({ c, ctx, W, H, img, end, isOver: () => over, loop: (f) => (raf = requestAnimationFrame(f)), cleanups, hud: (t) => { const e = $('#gt'); if (e) e.textContent = t; const m = String(t).match(/·\s*[^\d\s·]+\s*(\d+)/); if (m) lastScore = +m[1]; } });
}
function gMaze(P) {
  const { c, ctx, W, H, img, end, isOver, loop, hud, cleanups } = P;
  let level = 0, score = 0, lives = 3, NX, NY, ox = 0, oy = 0, cs, w, px, py, rx, ry, gx, gy, grx, gry, gt, gStep, grace, prev = 0, hitT = 0, msg = '', msgT = 0;
  const DIRS = [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]]; let gaps = [], fx = [], gapT = 3, tpMsg = 0, ptls = [], ptlX = 6;
  // Murs : raccourcis permanents au départ, puis passages lumineux qui s'ouvrent au hasard et se referment (le chemin d'origine reste toujours libre)
  const pickWall = (closed) => { for (let k = 0; k < 40; k++) { const x = Math.floor(Math.random() * NX), y = Math.floor(Math.random() * NY), d = Math.floor(Math.random() * 4), [dx, dy, f] = DIRS[d], a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= NX || b >= NY) continue; if (!!(w[y][x] & f) === closed) return [x, y, d]; } return null; };
  const setWall = (x, y, d, on) => { const [dx, dy, f, r] = DIRS[d]; if (on) { w[y][x] |= f; w[y + dy][x + dx] |= r; } else { w[y][x] &= ~f; w[y + dy][x + dx] &= ~r; } };
  const wallXY = (x, y, d) => d === 0 ? [x, y, x + 1, y] : d === 1 ? [x + 1, y, x + 1, y + 1] : d === 2 ? [x, y + 1, x + 1, y + 1] : [x, y, x, y + 1];
  // Porte de téléportation : une seule, de la taille d'une case sur le bord, qui change de place à chaque utilisation (et de temps en temps)
  const addPtl = () => { for (let k = 0; k < 40; k++) { const d = Math.floor(Math.random() * 4), tX = Math.floor(Math.random() * NX), tY = Math.floor(Math.random() * NY), x = d === 1 ? NX - 1 : d === 3 ? 0 : tX, y = d === 0 ? 0 : d === 2 ? NY - 1 : tY; if (x === NX - 1 && y === NY - 1) continue; if (ptls.some((q) => q.x === x && q.y === y && q.d === d)) continue; if (x === px && y === py) continue; ptls.push({ x, y, d, t: 0, life: 4 + Math.random() * 3 }); return; } };
  const setup = () => { NX = Math.min(10, 5 + level); cs = W / NX; NY = Math.max(NX, Math.floor(H / cs)); ox = 0; oy = Math.max(0, (H - NY * cs) / 2); w = mazeGen(NX, NY); gaps = []; fx = []; gapT = 2; ptls = []; ptlX = 6; px = py = 0; addPtl(); addPtl(); for (let i = 0, n = Math.round(NX * NY * .2); i < n; i++) { const k = pickWall(true); if (k) setWall(k[0], k[1], k[2], false); } px = py = 0; rx = ry = 0; gx = NX - 1; gy = 0; grx = gx; gry = gy; gt = 0; grace = Math.max(1.2, 3 - level * .25); gStep = Math.max(.42, .95 - level * .05); };
  setup();
  const open = (x, y, dx, dy) => !(w[y][x] & (dx > 0 ? 2 : dx < 0 ? 8 : dy > 0 ? 4 : 1));
  const portal = (dx, dy, p) => { // on entre dans un mur bleu, on ressort d'un autre mur bleu
    const others = ptls.filter((q) => q !== p), far = others.filter((q) => Math.abs(q.x - gx) + Math.abs(q.y - gy) >= 2), pool = far.length ? far : others;
    if (!pool.length) return; const q = pool[Math.floor(Math.random() * pool.length)], [qdx, qdy] = DIRS[q.d];
    fx.push({ k: 'portal', x: px + .5 + dx * .5, y: py + .5 + dy * .5, t: 0, life: .9, col: '120,220,255' }, { k: 'portal', x: q.x + .5 + qdx * .5, y: q.y + .5 + qdy * .5, t: 0, life: 1.3, col: '255,230,120', beam: 1 });
    px = q.x; py = q.y; rx = px; ry = py; tpMsg = 1; msg = '✨ Téléportation !'; msgT = .9; beep([[300, .05], [620, .05], [980, .08], [1300, .1]]);
  };
  const move = (dx, dy) => {
    if (isOver() || hitT > 0) return;
    if (px + dx < 0 || py + dy < 0 || px + dx >= NX || py + dy >= NY) { const p = ptls.find((q) => q.x === px && q.y === py && DIRS[q.d][0] === dx && DIRS[q.d][1] === dy); if (p) return portal(dx, dy, p); beep([[120, .04]]); return; } // seule la porte lumineuse téléporte
    if (!open(px, py, dx, dy)) { beep([[120, .04]]); return; }
    px += dx; py += dy; beep([[480 + (px + py) * 20, .03]]);
    if (px === NX - 1 && py === NY - 1) { score += 10; level++; msg = 'Bravo ! Labyrinthe n°' + (level + 1); msgT = 1.4; beep(SOUNDS.up); setup(); }
  };
  const ghostStep = () => {
    const d = Array.from({ length: NY }, () => Array(NX).fill(-1)), q = [[px, py]]; d[py][px] = 0;
    for (let i = 0; i < q.length; i++) { const [x, y] = q[i]; for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < NX && b < NY && d[b][a] < 0 && open(x, y, dx, dy)) { d[b][a] = d[y][x] + 1; q.push([a, b]); } } }
    let best = null; for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const a = gx + dx, b = gy + dy; if (a >= 0 && b >= 0 && a < NX && b < NY && open(gx, gy, dx, dy) && (!best || d[b][a] < d[best[1]][best[0]])) best = [a, b]; }
    if (best) { gx = best[0]; gy = best[1]; }
  };
  const kd = (e) => { const m = { ArrowUp: [0, -1], w: [0, -1], z: [0, -1], ArrowDown: [0, 1], s: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0], q: [-1, 0], ArrowRight: [1, 0], d: [1, 0] }[e.key]; if (m) { e.preventDefault(); move(...m); } };
  addEventListener('keydown', kd); cleanups.push(() => removeEventListener('keydown', kd));
  let ax = 0, ay = 0, drag = false, swiped = false;
  document.querySelectorAll('#gpad [data-d]').forEach((b) => (b.onclick = () => { if (swiped) { swiped = false; return; } move(...b.dataset.d.split(',').map(Number)); }));
  { const ov = c.closest('.game') || c, ok = (e) => !(e.target.closest && e.target.closest('select,a,#gab,#gq'));
    const dn = (e) => { if (!ok(e)) return; drag = true; swiped = false; ax = e.clientX; ay = e.clientY; };
    const mv = (e) => { if (!drag) return; const dx = e.clientX - ax, dy = e.clientY - ay;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > cs * .55) { swiped = true; if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1, 0); else move(0, dy > 0 ? 1 : -1); ax = e.clientX; ay = e.clientY; } };
    const up = () => { drag = false; setTimeout(() => { swiped = false; }, 60); };
    ov.style.touchAction = 'none';
    ov.addEventListener('pointerdown', dn); ov.addEventListener('pointermove', mv); ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up);
    cleanups.push(() => { ov.removeEventListener('pointerdown', dn); ov.removeEventListener('pointermove', mv); ov.removeEventListener('pointerup', up); ov.removeEventListener('pointercancel', up); }); }
  const draw = (now) => {
    if (isOver()) return;
    const dt = Math.min(.05, prev ? (now - prev) / 1000 : .016); prev = now; hitT = Math.max(0, hitT - dt); msgT = Math.max(0, msgT - dt);
    for (const p of ptls) p.t += dt; // les murs bleus durent peu, clignotent 2 s, puis réapparaissent ailleurs
    for (const p of ptls.filter((p) => p.t >= p.life)) { const [x1, y1, x2, y2] = wallXY(p.x, p.y, p.d); fx.push({ k: 'portal', x: (x1 + x2) / 2, y: (y1 + y2) / 2, t: 0, life: .6, col: '120,220,255', small: 1 }); }
    ptls = ptls.filter((p) => p.t < p.life); while (ptls.length < 2) addPtl();
    ptlX -= dt; if (ptlX <= 0) { ptlX = 4 + Math.random() * 5; if (ptls.length < 4 && Math.random() < .65) addPtl(); if (ptls.length < 4 && Math.random() < .25) addPtl(); }
    gapT -= dt; if (gapT <= 0) { gapT = 2 + Math.random() * 1.6; if (gaps.length < Math.max(3, NX - 2)) { const k = pickWall(true); if (k) { setWall(k[0], k[1], k[2], false); gaps.push({ x: k[0], y: k[1], d: k[2], t: 0, life: 6 + Math.random() * 4 }); const [x1, y1, x2, y2] = wallXY(k[0], k[1], k[2]); fx.push({ k: 'portal', x: (x1 + x2) / 2, y: (y1 + y2) / 2, t: 0, life: .7, col: '255,214,90', small: 1 }); beep([[880, .03], [1180, .04]]); } } }
    for (const g of gaps) g.t += dt; for (const g of gaps.filter((g) => g.t >= g.life)) setWall(g.x, g.y, g.d, true); gaps = gaps.filter((g) => g.t < g.life); for (const f of fx) f.t += dt; fx = fx.filter((f) => f.t < f.life);
    if (grace > 0) grace -= dt; else { gt += dt; if (gt >= gStep) { gt = 0; ghostStep(); } }
    if (gx === px && gy === py && !hitT) {
      lives--; beep(SOUNDS.hit); if (lives <= 0) return end(score, 'Le fantôme t’a attrapé… ' + (level + 1) + ' labyrinthe' + (level ? 's' : '') + ' !');
      hitT = .7; px = py = 0; rx = ry = 0; gx = NX - 1; gy = 0; grx = gx; gry = gy; gt = 0; grace = 2;
    }
    hud(hearts(lives) + ' · 🧭 ' + score);
    rx += (px - rx) * .3; ry += (py - ry) * .3; grx += (gx - grx) * .25; gry += (gy - gry) * .25;
    const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#fff3fa'); g.addColorStop(1, '#e8f6ff'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(ox, oy);
    ctx.fillStyle = 'rgba(149,213,178,.5)'; ctx.fillRect((NX - 1) * cs, (NY - 1) * cs, cs, cs);
    emo(ctx, '🚩', (NX - .5) * cs, (NY - .5) * cs + 2, cs * .6);
    ctx.strokeStyle = '#7a5a8a'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath();
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const f = w[y][x], X = x * cs, Y = y * cs;
      if (f & 1) { ctx.moveTo(X, Y); ctx.lineTo(X + cs, Y); } if (f & 8) { ctx.moveTo(X, Y); ctx.lineTo(X, Y + cs); }
      if (y === NY - 1 && f & 4) { ctx.moveTo(X, Y + cs); ctx.lineTo(X + cs, Y + cs); } if (x === NX - 1 && f & 2) { ctx.moveTo(X + cs, Y); ctx.lineTo(X + cs, Y + cs); } }
    ctx.stroke();
    // bord magique (porte de téléportation) et passages lumineux
    for (const p of ptls) { const [x1, y1, x2, y2] = wallXY(p.x, p.y, p.d), left = p.life - p.t, a = left < 2 ? (Math.floor(now / 110) % 2 ? 1 : .12) : Math.min(1, p.t * 4) * (.75 + .25 * Math.sin(now / 170));
      ctx.save(); ctx.globalAlpha = a; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgb(120,225,255)'; ctx.shadowColor = '#7fe0ff'; ctx.shadowBlur = 18; ctx.lineWidth = 7; const kx3 = (v) => Math.max(4, Math.min(NX * cs - 4, v)), ky3 = (v) => Math.max(4, Math.min(NY * cs - 4, v)); ctx.beginPath(); ctx.moveTo(kx3(x1 * cs), ky3(y1 * cs)); ctx.lineTo(kx3(x2 * cs), ky3(y2 * cs)); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.restore(); }
    for (const g of gaps) { const [x1, y1, x2, y2] = wallXY(g.x, g.y, g.d), left = g.life - g.t, a = left < 1.5 ? (Math.floor(now / 90) % 2 ? .9 : .15) : .6 + .35 * Math.sin(now / 140);
      ctx.save(); ctx.strokeStyle = 'rgba(255,214,90,' + a + ')'; ctx.shadowColor = '#ffd25a'; ctx.shadowBlur = 14; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.setLineDash([3, 8]); ctx.beginPath(); ctx.moveTo(x1 * cs, y1 * cs); ctx.lineTo(x2 * cs, y2 * cs); ctx.stroke(); ctx.restore(); }
    for (const f of fx) { const u = f.t / f.life, X = f.x * cs, Y = f.y * cs, r = cs * (f.small ? .15 + u * .5 : .2 + u * 1.1);
      ctx.save(); ctx.globalAlpha = 1 - u; ctx.strokeStyle = 'rgba(' + f.col + ',1)'; ctx.fillStyle = 'rgba(' + f.col + ',.45)'; ctx.shadowColor = 'rgb(' + f.col + ')'; ctx.shadowBlur = 16; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(X, Y, r, 0, 7); ctx.stroke();
      if (f.beam) { const gr = ctx.createLinearGradient(0, Y - cs * 2.2, 0, Y + cs * .4); gr.addColorStop(0, 'rgba(255,240,170,0)'); gr.addColorStop(.7, 'rgba(255,240,170,.85)'); gr.addColorStop(1, 'rgba(255,255,255,.9)'); ctx.fillStyle = gr; ctx.fillRect(X - cs * .22 * (1 - u * .6), Y - cs * 2.2, cs * .44 * (1 - u * .6), cs * 2.6); }
      if (!f.small) for (let i = 0; i < 7; i++) { const an = i * 0.9 + u * 3, rr = r * (.5 + .5 * ((i * 37) % 10) / 10); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(X + Math.cos(an) * rr, Y + Math.sin(an) * rr - u * cs * .6, 2.2, 0, 7); ctx.fill(); }
      ctx.restore(); }
    const sz = cs * .8, bob = Math.sin(now / 160) * 1.5;
    if (!hitT || Math.floor(now / 80) % 2) drawV(ctx, img, (rx + .5) * cs, (ry + .5) * cs + bob, sz, 0, hitT > 0);
    ctx.globalAlpha = grace > 0 ? .45 : 1; emo(ctx, '👻', (grx + .5) * cs, (gry + .5) * cs + Math.sin(now / 200) * 2, cs * .7); ctx.globalAlpha = 1;
    ctx.restore();
    if (msgT > 0) { ctx.fillStyle = '#4a3548'; ctx.font = '700 18px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillText(msg, W / 2, H / 2); }
    loop(draw);
  };
  loop(draw);
}
function gBall(P) {
  const { c, ctx, W, H, img, end, isOver, loop, hud, cleanups } = P, VS = Math.round(W * .2), k = H / 420, GR = 1100 * k;
  let vx = W / 2, tx = W / 2, bx = W / 2, by = H * .15, bvx = 40, bvy = 0, hits = 0, lives = 3, t = 0, prev = 0, dir = 0, pop = 0, grace = 1;
  { const ov = c.closest('.game'), mv = (e) => { if (e.target.closest && e.target.closest('button,select')) return; tx = gpos(c, e, W, H)[0]; }; if (ov) { ov.style.touchAction = 'none'; ov.addEventListener('pointerdown', mv); ov.addEventListener('pointermove', mv); cleanups.push(() => { ov.removeEventListener('pointerdown', mv); ov.removeEventListener('pointermove', mv); }); } }
  keysFor(cleanups, { ArrowLeft: (d) => (dir = d ? -1 : 0), ArrowRight: (d) => (dir = d ? 1 : 0), q: (d) => (dir = d ? -1 : 0), d: (d) => (dir = d ? 1 : 0) });
  const draw = (now) => {
    if (isOver()) return;
    const dt = Math.min(.04, prev ? (now - prev) / 1000 : .016); prev = now; t += dt; pop = Math.max(0, pop - dt * 4);
    if (dir) tx = clampN(tx + dir * W * 1.1 * dt, VS / 2, W - VS / 2);
    vx += (tx - vx) * Math.min(1, dt * 14); vx = clampN(vx, VS / 2, W - VS / 2);
    if (grace > 0) { grace -= dt; by = H * .15; bvy = 0; } else { bvy += GR * dt; bx += bvx * dt; by += bvy * dt; }
    if (bx < 16 || bx > W - 16) { bvx = -bvx; bx = clampN(bx, 16, W - 16); }
    const head = H - 14 - VS * .92, reach = VS * (.62 - Math.min(hits, 40) * .004);
    if (bvy > 0 && by > head - 16 && by < head + 26 && Math.abs(bx - vx) < reach) {
      hits++; pop = 1; bvy = -Math.sqrt(2 * GR * H * (.62 + Math.min(hits, 20) * .006)); bvx = clampN((bx - vx) / reach, -1, 1) * 230 * (W / 400) * (1 + Math.min(hits, 40) * .02) + (Math.random() - .5) * 40; by = head - 16; beep([[420 + Math.min(hits, 20) * 25, .05]]);
    }
    if (by > H + 10) { lives--; beep(SOUNDS.hit); if (lives <= 0) return end(hits, hits + ' jongles, plus de ballon !'); by = H * .15; bvy = 0; bx = W * (.2 + Math.random() * .6); bvx = (Math.random() - .5) * 80; grace = .8; }
    hud(hearts(lives) + ' · ⚽ ' + hits);
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#bfe6ff'); sky.addColorStop(1, '#fff3fa'); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#95d5b2'; ctx.fillRect(0, H - 14, W, 14);
    drawV(ctx, img, vx, H - 14 - VS / 2, VS * (1 + pop * .08), 0);
    ctx.save(); ctx.translate(bx, by); ctx.rotate(bx / 30 + t * 2); emo(ctx, '⚽', 0, 0, 34); ctx.restore();
    loop(draw);
  };
  loop(draw);
}
function gHide(P) {
  const { c, ctx, W, H, img, end, isOver, loop, hud } = P;
  let r = 0, lives = 3, ph = 'show', ps = 0, prev = 0, bushes = [], hid = null, swaps = 0, pick = null, sw = null, msg = '', n = 3, d = .55;
  const setup = () => { n = Math.min(7, 3 + Math.floor(r / 2)); d = Math.max(.17, .55 - r * .03); bushes = Array.from({ length: n }, (_, i) => ({ x: W * (i + .5) / n, i })); hid = bushes[Math.floor(Math.random() * n)]; swaps = Math.min(16, 4 + r); ph = 'show'; ps = 0; pick = null; sw = null; msg = 'Regarde bien…'; };
  setup();
  c.onpointerdown = (e) => {
    if (ph !== 'guess') return; const [x, y] = gpos(c, e, W, H), s = Math.min(90, W / n * .9);
    if (y < H * .55 - s * .7 || y > H * .55 + s * .7) return;
    const b = bushes.find((q) => Math.abs(q.x - x) < s * .55); if (!b) return;
    pick = b; if (b === hid) { r++; msg = 'Trouvé !'; beep(SOUNDS.up); } else { lives--; msg = 'Raté… il était là !'; beep(SOUNDS.no); } ph = 'reveal'; ps = 0;
  };
  const draw = (now) => {
    if (isOver()) return;
    const dt = Math.min(.05, prev ? (now - prev) / 1000 : .016); prev = now; ps += dt;
    const s = Math.min(90, W / n * .9), y0 = H * .55;
    if (ph === 'show' && ps > Math.max(.8, 1.4 - r * .05)) { ph = 'shuffle'; ps = 0; msg = 'Ça mélange !'; }
    if (ph === 'shuffle') {
      if (!sw) { if (swaps <= 0) { ph = 'guess'; ps = 0; msg = 'Où est Animouz ?'; } else { swaps--; let a = Math.floor(Math.random() * n), b2; do { b2 = Math.floor(Math.random() * n); } while (b2 === a); sw = { a: bushes[a], b: bushes[b2], fa: bushes[a].x, fb: bushes[b2].x, st: ps }; } }
      if (sw) { const p = clampN((ps - sw.st) / d, 0, 1), e = p * p * (3 - 2 * p); sw.a.x = sw.fa + (sw.fb - sw.fa) * e; sw.b.x = sw.fb + (sw.fa - sw.fb) * e; if (p >= 1) { sw = null; beep([[300 + Math.random() * 200, .03]]); } }
    }
    if (ph === 'reveal' && ps > 1.3) { if (lives <= 0) return end(r, r + ' fois trouvé, bravo !'); setup(); }
    hud(hearts(lives) + ' · ✅ ' + r);
    const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#dff3ff'); bg.addColorStop(1, '#c9f0d6'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#95d5b2'; ctx.fillRect(0, y0 + s * .45, W, H);
    const show = ph === 'show' || ph === 'reveal';
    if (show) drawV(ctx, img, hid.x, y0 + s * .1, s * .8, Math.sin(now / 150) * .08);
    bushes.forEach((b) => { const lift = (show && b === hid) ? s * .8 : (ph === 'reveal' && b === pick ? s * .5 : 0); emo(ctx, '🌳', b.x, y0 - lift, s); });
    ctx.fillStyle = '#4a3548'; ctx.font = '600 18px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillText(msg, W / 2, H * .15);
    loop(draw);
  };
  loop(draw);
}
function gDance(P) {
  const { c, ctx, W, H, img, end, isOver, loop, hud, cleanups } = P, L = 4, ARW = ['⬅️', '⬇️', '⬆️', '➡️'], COL = ['#ff8fab', '#ffb703', '#8ecae6', '#95d5b2'], HY = H - 70, TR = 1.7;
  const lastHit = [-9, -9, -9, -9]; let NOTES = [], nextTi = 1.8, idx = 0, prevL = -1, t = 0, prev = 0, score = 0, lives = 3, combo = 0, flash = [0, 0, 0, 0], fb = '', fbT = 0, pulse = 0;
  const gen = () => { while (nextTi < t + TR + 1) { let l; do { l = Math.floor(Math.random() * L); } while (l === prevL && Math.random() < .7); prevL = l; NOTES.push({ l, ti: nextTi, hit: false, miss: false }); idx++; nextTi += Math.max(.36, .78 - idx * .01); } };
  const press = (l) => {
    if (isOver()) return; flash[l] = .18;
    const n = NOTES.find((q) => q.l === l && !q.hit && !q.miss && Math.abs(t - q.ti) < .28);
    if (!n) { if (t - lastHit[l] < .2) return; combo = 0; lives--; fb = t < 1.5 || !NOTES.some((q) => !q.hit && !q.miss && q.l === l && q.ti > t) ? 'Pas maintenant !' : 'Trop tôt !'; fbT = .6; beep(SOUNDS.hit); return; }
    lastHit[l] = t; n.hit = true; score += 1 + Math.floor(combo / 10); combo++; pulse = 1; fb = Math.abs(t - n.ti) < .1 ? 'Parfait !' : 'Bien !'; fbT = .6; beep([[360 + l * 120, .06]]);
  };
  c.onpointerdown = (e) => press(clampN(Math.floor(gpos(c, e, W, H)[0] / (W / L)), 0, L - 1));
  keysFor(cleanups, { ArrowLeft: (d) => d && press(0), ArrowDown: (d) => d && press(1), ArrowUp: (d) => d && press(2), ArrowRight: (d) => d && press(3), q: (d) => d && press(0), s: (d) => d && press(1), z: (d) => d && press(2), d: (d) => d && press(3) });
  const draw = (now) => {
    if (isOver()) return;
    const dt = Math.min(.04, prev ? (now - prev) / 1000 : .016); prev = now; t += dt; pulse = Math.max(0, pulse - dt * 3); fbT = Math.max(0, fbT - dt); flash = flash.map((f) => Math.max(0, f - dt));
    gen();
    for (const n of NOTES) if (!n.hit && !n.miss && t > n.ti + .3) { n.miss = true; combo = 0; lives--; fb = 'Raté'; fbT = .5; beep(SOUNDS.hit); }
    if (lives <= 0) return end(score, 'Trop de notes ratées…');
    NOTES = NOTES.filter((n) => t - n.ti < 1.2);
    hud(hearts(lives) + ' · 💃 ' + score + (combo > 2 ? ' · 🔥' + combo : ''));
    const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#3b2457'); bg.addColorStop(1, '#6b3d82'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const lw = W / L; for (let i = 0; i < L; i++) { ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.09)'; ctx.fillRect(i * lw, 0, lw, H); }
    for (let i = 0; i < 6; i++) { ctx.fillStyle = 'hsla(' + ((now / 20 + i * 60) % 360) + ',90%,70%,.18)'; ctx.beginPath(); ctx.arc(W * (.1 + i * .16), H * .12 + Math.sin(now / 400 + i) * 10, 16, 0, 7); ctx.fill(); }
    drawV(ctx, img, W / 2, H * .22, W * .24 * (1 + pulse * .1), Math.sin(now / 200) * .15 * (1 + pulse));
    for (let i = 0; i < L; i++) { const cx = i * lw + lw / 2; ctx.strokeStyle = COL[i]; ctx.lineWidth = flash[i] ? 6 : 3; ctx.beginPath(); ctx.arc(cx, HY, lw * .34, 0, 7); ctx.stroke(); emo(ctx, ARW[i], cx, HY, lw * .3); }
    NOTES.forEach((n) => { if (n.hit) return; const y = HY + (t - n.ti) * (HY / TR); if (y < -30 || y > H + 30) return; const cx = n.l * lw + lw / 2; ctx.globalAlpha = n.miss ? .3 : 1; ctx.fillStyle = COL[n.l]; ctx.beginPath(); ctx.arc(cx, y, lw * .3, 0, 7); ctx.fill(); emo(ctx, ARW[n.l], cx, y, lw * .3); ctx.globalAlpha = 1; });
    if (fbT > 0) { ctx.fillStyle = '#fff'; ctx.font = '700 22px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, fbT * 3); ctx.fillText(fb, W / 2, H * .42); ctx.globalAlpha = 1; }
    loop(draw);
  };
  loop(draw);
}
function gPuzzle(P) {
  const { c, ctx, W, end, isOver, loop, hud } = P;
  const hex = () => { const h = Math.random() * 360, s = .5 + Math.random() * .35, l = .5 + Math.random() * .18, a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };
  const STG = ['bébé', 'enfant', 'adolescent', 'adulte'];
  const mkImg = (v) => new Promise((res) => {
    try { const sa = faceAct, sm = faceM; faceAct = 'idle'; faceM = Math.random() < .5 ? 'open' : 'smile'; const svg = viviSvg(v, 'joyeux'); faceAct = sa; faceM = sm;
      const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null);
      i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" ')); } catch { res(null); }
  });
  const POS = [null, [[.5, .52, .72]], [[.3, .55, .5], [.7, .5, .5]], [[.5, .3, .46], [.27, .72, .46], [.73, .72, .46]], [[.27, .27, .44], [.73, .27, .44], [.27, .73, .44], [.73, .73, .44]]];
  const scene = async (cnt) => {
    const S = 480, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
    const h1 = Math.random() * 360, sky = g.createLinearGradient(0, 0, 0, S); sky.addColorStop(0, 'hsl(' + h1 + ',80%,88%)'); sky.addColorStop(.62, 'hsl(' + ((h1 + 40) % 360) + ',75%,80%)'); sky.addColorStop(.63, 'hsl(' + ((h1 + 130) % 360) + ',55%,52%)'); sky.addColorStop(1, 'hsl(' + ((h1 + 150) % 360) + ',60%,32%)'); g.fillStyle = sky; g.fillRect(0, 0, S, S);
    const hz = g.createLinearGradient(0, 0, S, 0); hz.addColorStop(0, 'hsla(' + ((h1 + 200) % 360) + ',90%,60%,.5)'); hz.addColorStop(.5, 'hsla(' + ((h1 + 280) % 360) + ',90%,65%,0)'); hz.addColorStop(1, 'hsla(' + ((h1 + 20) % 360) + ',95%,55%,.55)'); g.fillStyle = hz; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 6; g.beginPath(); for (let x = 0; x <= S; x += 20) { const y = S * .63 + Math.sin(x / 38 + h1) * 14; if (x) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke();
    g.fillStyle = '#ffe066'; g.beginPath(); g.arc((.12 + Math.random() * .76) * S, S * (.1 + Math.random() * .12), 34, 0, 7); g.fill();
    for (let i = 0; i < 4; i++) { const cx = Math.random() * S, cy = S * (.08 + Math.random() * .4); g.fillStyle = 'rgba(255,255,255,.8)'; [[0, 0, 36, 20], [28, 6, 28, 16], [-28, 8, 26, 15]].forEach(([dx, dy, rx, ry]) => { g.beginPath(); g.ellipse(cx + dx, cy + dy, rx, ry, 0, 0, 7); g.fill(); }); }
    const EM = ['🌸', '🍄', '⭐', '🎈', '🍭', '🌈', '🦋', '🍓', '🌻', '🐞', '🎀', '🍩', '🌙', '🍀', '🐚', '💎'].sort(() => Math.random() - .5); g.textAlign = 'center'; g.textBaseline = 'middle';
    EM.forEach((e, i) => { g.font = (30 + Math.random() * 30) + 'px serif'; g.fillText(e, ((i % 4) + .2 + Math.random() * .6) / 4 * S, ((Math.floor(i / 4)) + .2 + Math.random() * .6) / 4 * S); });
    const imgs = await Promise.all(POS[cnt].map(() => mkImg(Object.assign({}, vivi, { color: hex(), stage: STG[Math.floor(Math.random() * STG.length)] }))));
    imgs.forEach((im, i) => { if (!im) return; const [x, y, s] = POS[cnt][i], z = S * s; g.drawImage(im, x * S - z / 2, y * S - z / 2, z, z); });
    return cv;
  };
  let lvl = 0, score = 0, lives = 3, N = 2, ts = W / 2, tiles = [], pic = null, t = 0, limit = 40, prev = 0, done = false, msg = '', msgT = 0, gen = 0, drag = null, tapSel = -1, revealT = 0, peek = false;
  const setup = () => {
    N = Math.min(5, 2 + lvl); ts = W / N; limit = 8 + N * N * 3; t = 0; prev = 0; done = false; pic = null; drag = null; tapSel = -1; revealT = 0; peek = false;
    tiles = Array.from({ length: N * N }, (_, i) => i);
    do { for (let i = tiles.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; } } while (tiles.filter((v, i) => v === i).length > N * N / 3);
    const id = ++gen; scene(Math.min(4, 1 + Math.floor(lvl / 2))).then((cv) => { if (id === gen) { pic = cv; revealT = N > 3 ? 3 : 2; } });
  };
  const check = () => {
    if (!tiles.every((v, i) => v === i)) return;
    done = true; const gain = N * N * 2 + Math.max(0, Math.floor(limit - t)); score += gain; lvl++; msg = 'Bravo ! +' + gain; msgT = 1.3; beep(SOUNDS.up); setTimeout(() => { if (!isOver()) setup(); }, 1500);
  };
  const swap = (a, b) => { const x = tiles[a]; tiles[a] = tiles[b]; tiles[b] = x; beep([[500, .03]]); check(); };
  const cell = (e) => { const [x, y] = gpos(c, e, W, W); return [clampN(Math.floor(x / ts), 0, N - 1) + clampN(Math.floor(y / ts), 0, N - 1) * N, x, y]; };
  setup();
  c.onpointerdown = (e) => { if (isOver() || done || !pic || revealT > 0) return; const [px, py] = gpos(c, e, W, W); if (px < 46 && py < 46) { peek = true; try { c.setPointerCapture(e.pointerId); } catch {} return; } const [i, x, y] = cell(e); try { c.setPointerCapture(e.pointerId); } catch {} drag = { i, x, y, sx: x, sy: y, moved: false }; };
  c.onpointermove = (e) => { if (!drag) return; const [, x, y] = cell(e); drag.x = x; drag.y = y; if (Math.hypot(x - drag.sx, y - drag.sy) > 8) drag.moved = true; };
  c.onpointerup = (e) => {
    if (peek) { peek = false; return; }
    if (!drag) return; const d = drag; drag = null; if (isOver() || done) return; const [j] = cell(e);
    if (d.moved) { if (j !== d.i) { tapSel = -1; swap(d.i, j); } }
    else if (tapSel < 0) tapSel = d.i; else if (tapSel === d.i) tapSel = -1; else { const a = tapSel; tapSel = -1; swap(a, d.i); }
  };
  c.onpointercancel = () => { drag = null; peek = false; };
  const draw = (now) => {
    if (isOver()) return;
    const dt = Math.min(.05, prev ? (now - prev) / 1000 : .016); prev = now; msgT = Math.max(0, msgT - dt);
    if (pic && !done) { if (revealT > 0) revealT -= dt; else t += dt; if (t > limit) { done = true; lives--; msg = 'Temps écoulé !'; msgT = 1.2; beep(SOUNDS.hit); if (lives <= 0) setTimeout(() => end(score, lvl ? lvl + ' puzzle' + (lvl > 1 ? 's' : '') + ' résolu' + (lvl > 1 ? 's' : '') + ' !' : 'Presque… réessaie !'), 900); else setTimeout(() => { if (!isOver()) setup(); }, 1300); } }
    hud(hearts(lives) + ' · 🧩 ' + score + ' · ⏱️ ' + Math.max(0, Math.ceil(limit - t)) + ' s · ' + N * N + ' cases');
    ctx.fillStyle = '#fff3fa'; ctx.fillRect(0, 0, W, W);
    if (!pic) { ctx.fillStyle = '#7a5a8a'; ctx.font = '700 18px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Un nouvel Animouz arrive…', W / 2, W / 2); loop(draw); return; }
    const pw = pic.width / N, full = (done && msg.startsWith('Bravo')) || revealT > 0 || peek;
    if (full) ctx.drawImage(pic, 0, 0, W, W);
    else {
      const piece = (v, x, y, s) => ctx.drawImage(pic, (v % N) * pw, Math.floor(v / N) * pw, pw, pw, x, y, s, s);
      tiles.forEach((v, i) => {
        if (drag && drag.moved && drag.i === i) { ctx.fillStyle = 'rgba(122,90,138,.18)'; ctx.fillRect((i % N) * ts + 2, Math.floor(i / N) * ts + 2, ts - 4, ts - 4); return; }
        const x = (i % N) * ts, y = Math.floor(i / N) * ts; piece(v, x + 1, y + 1, ts - 2);
        ctx.lineWidth = v === i ? 3 : 2; ctx.strokeStyle = v === i ? '#52b788' : 'rgba(122,90,138,.75)'; ctx.strokeRect(x + 2, y + 2, ts - 4, ts - 4);
        if (tapSel === i) { ctx.lineWidth = 5; ctx.strokeStyle = '#ffb703'; ctx.strokeRect(x + 3, y + 3, ts - 6, ts - 6); }
      });
      if (drag && drag.moved) { const s = ts * 1.08; ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 14; piece(tiles[drag.i], drag.x - s / 2, drag.y - s / 2, s); ctx.restore(); ctx.lineWidth = 3; ctx.strokeStyle = '#ffb703'; ctx.strokeRect(drag.x - s / 2, drag.y - s / 2, s, s); }
    }
    if (revealT > 0 || peek) { ctx.fillStyle = 'rgba(74,53,72,.8)'; ctx.fillRect(0, 0, W, 36); ctx.fillStyle = '#fff'; ctx.font = '700 17px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(revealT > 0 ? 'Mémorise l’image ! ' + Math.ceil(revealT) : 'Aperçu', W / 2, 18); }
    else if (!full) { ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(23, 23, 19, 0, 7); ctx.fill(); ctx.strokeStyle = '#7a5a8a'; ctx.lineWidth = 2; ctx.stroke(); ctx.font = '20px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000'; ctx.fillText('👁️', 23, 24); }
    if (msgT > 0) { ctx.fillStyle = 'rgba(74,53,72,.85)'; ctx.fillRect(0, W / 2 - 24, W, 48); ctx.fillStyle = '#fff'; ctx.font = '700 20px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(msg, W / 2, W / 2); }
    loop(draw);
  };
  loop(draw);
}
function gJump(P) {
  const { c, ctx, W, H, img, end, isOver, loop, hud, cleanups } = P, k = H / 520, GR = 1500 * k, VS = Math.round(W * .2);
  let y = 0, vy = 700 * k, t = 0, prev = 0, buf = -9, combo = 0, score = 0, lives = 3, perfect = 0, fb = '', fbT = 0, vx = W / 2, tx = W / 2;
  const tap = () => { if (!isOver()) buf = t; };
  { const ov = c.closest('.game'), dn = (e) => { if (e.target.closest && e.target.closest('button,select')) return; tap(); tx = clampN(gpos(c, e, W, H)[0], 0, W); }, mv = (e) => { if (e.target.closest && e.target.closest('button,select')) return; if (e.buttons || e.pointerType === 'touch') tx = clampN(gpos(c, e, W, H)[0], 0, W); }; if (ov) { ov.style.touchAction = 'none'; ov.addEventListener('pointerdown', dn); ov.addEventListener('pointermove', mv); cleanups.push(() => { ov.removeEventListener('pointerdown', dn); ov.removeEventListener('pointermove', mv); }); } else { c.onpointerdown = dn; c.onpointermove = mv; } }
  keysFor(cleanups, { ' ': (d) => d && tap(), Space: (d) => d && tap(), ArrowUp: (d) => d && tap() });
  const draw = (now) => {
    if (isOver()) return;
    const dt = Math.min(.04, prev ? (now - prev) / 1000 : .016); prev = now; t += dt; fbT = Math.max(0, fbT - dt);
    vy -= GR * dt; y += vy * dt; vx += (tx - vx) * Math.min(1, dt * 8);
    if (y <= 0) {
      y = 0; const win = Math.max(.14, .26 - perfect * .004);
      if (t - buf < win) { combo++; perfect++; score += 1 + Math.floor(combo / 5); vy = Math.min(1150, 700 + combo * 55) * k; fb = combo > 1 ? 'Parfait ×' + combo : 'Parfait !'; fbT = .7; beep([[400 + Math.min(combo, 12) * 40, .07], [620 + Math.min(combo, 12) * 40, .07]]); }
      else { combo = 0; lives--; vy = 560 * k; fb = 'Raté !'; fbT = .8; beep(SOUNDS.hit); if (lives <= 0) return end(score, perfect + ' rebonds parfaits !'); }
      buf = -9;
    }
    hud(hearts(lives) + ' · 🤸 ' + score + (combo > 1 ? ' · 🔥' + combo : ''));
    const cam = Math.max(0, y - H * .45), gY = H - 54 + cam, alt = clampN(y / (H * 2), 0, 1);
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, 'hsl(' + (215 - alt * 20) + ',' + (70 - alt * 20) + '%,' + (70 - alt * 38) + '%)'); sky.addColorStop(1, '#fff3fa'); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    for (let i = 1; i < 30; i++) { const ay = gY - i * H * .42, x = (i * 97) % (W - 40) + 20; if (ay > -40 && ay < H + 40) emo(ctx, i % 3 ? '☁️' : '✨', x, ay, 36); }
    ctx.fillStyle = '#95d5b2'; ctx.fillRect(0, gY, W, H); ctx.fillStyle = '#ff8fab'; ctx.fillRect(vx - VS * .7, gY - 4, VS * 1.4, 10);
    const near = clampN(1 - y / (H * .35), 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,' + (.1 + near * .2) + ')'; ctx.beginPath(); ctx.ellipse(vx, gY + 8, VS * (.3 + near * .3), 5, 0, 0, 7); ctx.fill();
    if (vy < 0 && y < H * .22) { ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(vx, gY - 3, VS * .8 * (0.5 + y / (H * .22) * .5), 0, 7); ctx.stroke(); }
    drawV(ctx, img, vx, gY - y - VS / 2 - 4, VS, Math.sin(t * 5) * .1 * (y > 0 ? 1 : 0));
    if (fbT > 0) { ctx.fillStyle = '#4a3548'; ctx.font = '700 20px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, fbT * 3); ctx.fillText(fb, W / 2, H * .18); ctx.globalAlpha = 1; }
    loop(draw);
  };
  loop(draw);
}
function gKite(P) {
  const { c, ctx, W, H, img, end, isOver, loop, hud, cleanups } = P, kk = H / 500;
  let kx = W / 2, tx = W / 2, t = 0, prev = 0, items = [], nx = .6, lives = 3, got = 0, inv = 0, dir = 0;
  { const ov = c.closest('.game'), mv = (e) => { if (e.target.closest && e.target.closest('button,select')) return; tx = clampN(gpos(c, e, W, H)[0], 0, W); }; if (ov) { ov.style.touchAction = 'none'; ov.addEventListener('pointerdown', mv); ov.addEventListener('pointermove', mv); cleanups.push(() => { ov.removeEventListener('pointerdown', mv); ov.removeEventListener('pointermove', mv); }); } else c.onpointerdown = c.onpointermove = mv; }
  keysFor(cleanups, { ArrowLeft: (d) => (dir = d ? -1 : 0), ArrowRight: (d) => (dir = d ? 1 : 0), q: (d) => (dir = d ? -1 : 0), d: (d) => (dir = d ? 1 : 0) });
  const KY = H * .66;
  const draw = (now) => {
    if (isOver()) return;
    const dt = Math.min(.04, prev ? (now - prev) / 1000 : .016); prev = now; t += dt; inv = Math.max(0, inv - dt);
    if (dir) tx = clampN(tx + dir * W * 1.1 * dt, 20, W - 20);
    kx += (tx - kx) * Math.min(1, dt * 7);
    nx -= dt; if (nx <= 0) { const bird = Math.random() < Math.min(.55, .35 + t * .002); items.push({ x: 24 + Math.random() * (W - 48), y: -30, bird, ph: Math.random() * 6 }); nx = Math.max(.26, .7 - t * .006) * (.7 + Math.random() * .6); }
    const sp = (150 + Math.min(t, 120) * 2.5) * kk * 1.6;
    items.forEach((o) => { o.y += sp * dt; if (o.bird) o.x += Math.sin(t * 2 + o.ph) * 60 * dt; });
    for (const o of items) {
      if (Math.hypot(o.x - kx, o.y - KY) < 34) {
        if (o.bird) { if (!inv) { lives--; inv = 1.2; beep(SOUNDS.hit); o.y = H + 99; } } else { got++; beep([[600 + (got % 6) * 60, .05]]); o.y = H + 99; }
      }
    }
    items = items.filter((o) => o.y < H + 40);
    if (lives <= 0) return end(got, got + ' étoiles attrapées !');
    hud(hearts(lives) + ' · ⭐ ' + got);
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#8fd3ff'); sky.addColorStop(1, '#fff3fa'); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 5; i++) { const cy = ((i * H / 5 + t * 40 * kk) % (H + 60)) - 30; emo(ctx, '☁️', (i * 131 + 40) % W, cy, 44); }
    ctx.fillStyle = '#95d5b2'; ctx.fillRect(0, H - 22, W, 22);
    const vx0 = W / 2 + (kx - W / 2) * .35;
    ctx.strokeStyle = 'rgba(122,90,138,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(vx0, H - 40); ctx.quadraticCurveTo((vx0 + kx) / 2 + Math.sin(t * 3) * 14, (H - 40 + KY) / 2, kx, KY + 16); ctx.stroke();
    drawV(ctx, img, vx0, H - 40, W * .15, 0);
    items.forEach((o) => emo(ctx, o.bird ? '🐦' : '⭐', o.x, o.y, o.bird ? 34 : 32));
    if (!inv || Math.floor(now / 90) % 2) { ctx.save(); ctx.translate(kx, KY); ctx.rotate((tx - kx) / W * .8 + Math.sin(t * 4) * .06); emo(ctx, '🪁', 0, 0, 50); ctx.restore(); }
    loop(draw);
  };
  loop(draw);
}
function gBubble(P) {
  const { c, ctx, W, H, img, end, isOver, loop, hud } = P, k = H / 500, COL = [[255, 143, 171], [142, 202, 230], [149, 213, 178], [205, 180, 219], [255, 183, 3]];
  let bs = [], fx = [], t = 0, prev = 0, nx = .3, score = 0, lives = 3, shake = 0;
  c.onpointerdown = (e) => {
    if (isOver()) return; const [x, y] = gpos(c, e, W, H);
    for (let i = bs.length - 1; i >= 0; i--) {
      const b = bs[i]; if (Math.hypot(x - b.x, y - b.y) < b.r + 8) {
        bs.splice(i, 1); fx.push({ x: b.x, y: b.y, r: b.r, t: 0, col: b.col, bad: b.type === 'bad' });
        if (b.type === 'bad') { lives--; shake = .35; beep(SOUNDS.hit); if (lives <= 0) end(score, score + ' points, aïe un microbe !'); } else { score += b.type === 'gold' ? 3 : 1; beep([[500 + Math.random() * 500, .04]]); } return;
      }
    }
  };
  const draw = (now) => {
    if (isOver()) return;
    const dt = Math.min(.04, prev ? (now - prev) / 1000 : .016); prev = now; t += dt; shake = Math.max(0, shake - dt);
    nx -= dt; if (nx <= 0) { const rr = (20 + Math.random() * 24) * Math.max(.8, W / 400), q = Math.random(); bs.push({ x: rr + Math.random() * (W - rr * 2), y: H + rr, r: rr, vy: (70 + Math.random() * 70 + Math.min(t, 100) * 1.2) * k * 1.3, ph: Math.random() * 6, type: q < .1 ? 'gold' : q < .24 ? 'bad' : 'n', col: COL[Math.floor(Math.random() * COL.length)] }); nx = Math.max(.2, .55 - t * .005); }
    bs.forEach((b) => { b.y -= b.vy * dt; b.x += Math.sin(t * 2 + b.ph) * 22 * dt; });
    for (const b of bs) if (b.y < -b.r * 2 && b.type !== 'bad') { lives--; shake = .3; beep(SOUNDS.hit); }
    bs = bs.filter((b) => b.y > -b.r * 2);
    if (lives <= 0) return end(score, score + ' points, bravo !');
    fx.forEach((f) => (f.t += dt)); fx = fx.filter((f) => f.t < .35);
    hud(hearts(lives) + ' · 🫧 ' + score);
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#e6f6ff'); sky.addColorStop(1, '#d6f0ff'); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.save(); if (shake) ctx.translate((Math.random() - .5) * 8, 0);
    drawV(ctx, img, W / 2, H - W * .13, W * .22, Math.sin(now / 300) * .05);
    bs.forEach((b) => {
      if (b.type === 'bad') { emo(ctx, '🦠', b.x, b.y, b.r * 1.9); return; }
      const [r, g, bl] = b.type === 'gold' ? [255, 200, 40] : b.col, gr = ctx.createRadialGradient(b.x - b.r * .3, b.y - b.r * .3, b.r * .1, b.x, b.y, b.r);
      gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(.5, `rgba(${r},${g},${bl},.35)`); gr.addColorStop(1, `rgba(${r},${g},${bl},.75)`);
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill(); ctx.strokeStyle = `rgba(${r},${g},${bl},.9)`; ctx.lineWidth = 2; ctx.stroke();
      if (b.type === 'gold') emo(ctx, '✨', b.x, b.y, b.r);
    });
    fx.forEach((f) => { const p = f.t / .35; ctx.strokeStyle = f.bad ? 'rgba(200,60,60,' + (1 - p) + ')' : 'rgba(' + f.col.join(',') + ',' + (1 - p) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 + p * .8), 0, 7); ctx.stroke(); for (let i = 0; i < 6; i++) { const a = i * 1.047; ctx.beginPath(); ctx.arc(f.x + Math.cos(a) * f.r * (1 + p * 1.2), f.y + Math.sin(a) * f.r * (1 + p * 1.2), 3 * (1 - p), 0, 7); ctx.fillStyle = ctx.strokeStyle; ctx.fill(); } });
    ctx.restore();
    loop(draw);
  };
  loop(draw);
}
function runRun(c, ctx, W, H, img, finish, isOver, loop, cleanups) {
  const u = 1, G = Math.round(H * .72), DUR = 28, VX = 34, VS = 46;
  let y = 0, vy = 0, lives = 3, inv = 0, t = 0, dist = 0, obs = [], nextO = 1.1, prev = 0, started = false;
  const jump = () => { if (isOver()) return; if (y === 0) { vy = 560 * u; beep([[520, .05], [700, .07]]); } };
  const kd = (e) => { if (e.code === 'Space' || e.key === 'ArrowUp') { e.preventDefault(); jump(); } };
  addEventListener('keydown', kd); cleanups.push(() => removeEventListener('keydown', kd));
  c.onpointerdown = jump; const gj = $('#gj'); if (gj) gj.onpointerdown = (e) => { e.preventDefault(); jump(); };
  const E = ['🌵', '🪨', '🍄', '🐌', '🧱'];
  const draw = (now) => {
    if (isOver()) return;
    const dt = Math.min(.04, prev ? (now - prev) / 1000 : .016); prev = now; t += dt;
    const speed = (230 + Math.min(t, 80) * 7) * u * .8; dist += speed * dt;
    vy -= 1500 * u * dt; y += vy * dt; if (y <= 0) { y = 0; vy = 0; }
    inv = Math.max(0, inv - dt);
    nextO -= dt; if (nextO <= 0) { const h = (24 + Math.random() * 26) * u; obs.push({ x: W + 30, h, e: E[Math.floor(Math.random() * E.length)] }); nextO = 1.0 + Math.random() * .9 - Math.min(t * .008, .25); }
    obs.forEach((o) => (o.x -= speed * dt)); obs = obs.filter((o) => o.x > -60);
    if (!inv) for (const o of obs) { if (VX + VS * .2 < o.x + o.h * .45 && VX + VS * .75 > o.x - o.h * .45 && y < o.h * .85) { lives--; inv = 1.3; beep(SOUNDS.hit); o.x = -99; break; } }
    $('#gt').textContent = hearts(lives) + ' · 🏃 ' + Math.floor(dist / (80 * u));
    if (lives <= 0) return finish(Math.floor(dist / (80 * u)), 'Plus de cœurs, mais quelle course !');
    const sky = ctx.createLinearGradient(0, 0, 0, G); sky.addColorStop(0, '#bfe6ff'); sky.addColorStop(1, '#fff3fa'); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.85)'; for (let i = 0; i < 4; i++) { const x = ((i * 190 - dist * .08) % (W + 120) + W + 120) % (W + 120) - 60; ctx.beginPath(); ctx.arc(x, 36 + i * 9, 16, 0, 7); ctx.arc(x + 18, 40 + i * 9, 12, 0, 7); ctx.arc(x - 18, 42 + i * 9, 11, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#b8e6c8'; ctx.beginPath(); ctx.moveTo(0, G); for (let x = 0; x <= W; x += 10) ctx.lineTo(x, G - 24 - 16 * Math.sin((x + dist * .25) / 55)); ctx.lineTo(W, G); ctx.fill();
    ctx.fillStyle = '#95d5b2'; ctx.fillRect(0, G, W, H - G); ctx.fillStyle = '#6fbf8f'; for (let x = -((dist) % 40); x < W; x += 40) ctx.fillRect(x, G + 12, 18, 4);
    ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; obs.forEach((o) => { ctx.font = Math.round(o.h * 1.15) + 'px serif'; ctx.fillText(o.e, o.x, G + 4); });
    if (!inv || Math.floor(now / 90) % 2) { ctx.save(); ctx.translate(VX + VS / 2, G - y - VS / 2 + 6); ctx.rotate(y > 0 ? -vy / (2400 * u) : 0); const sq = y > 0 ? 1 : 1 + Math.sin(now / 70) * .04;
      if (img) ctx.drawImage(img, -VS / 2, -VS / 2 / sq, VS, VS * sq); else { ctx.fillStyle = vivi.color; ctx.beginPath(); ctx.arc(0, 0, VS / 2, 0, 7); ctx.fill(); } ctx.restore(); }
    ctx.fillStyle = 'rgba(0,0,0,.08)'; ctx.beginPath(); ctx.ellipse(VX + VS / 2, G + 8, VS * .35 * (1 - y / (260 * u)), 5, 0, 0, 7); ctx.fill();
    loop(draw);
  };
  loop(draw);
}
/* ---------- Arène : tennis en ligne ---------- */
let inviteCode = null;
try { const q = new URLSearchParams(location.search).get('arene'); if (q && /^[A-Za-z]{4}$/.test(q)) { inviteCode = q.toUpperCase(); history.replaceState(null, '', location.pathname); } } catch {}
function checkInvite() {
  if (!inviteCode || !vivi) return; const c = inviteCode; inviteCode = null;
  if (vivi.stage === 'œuf') { say('Un ami m’invite à l’Arène… mais je dois d’abord éclore !'); return; }
  openArena('arene', c);
}
/* ---------- Arène : parties à 2-4 joueurs ---------- */
const HUB = [
  { id: 'maze', e: '🧭', n: 'Course de labyrinthe', p: '2 à 4 joueurs', d: 'Tous dans le même labyrinthe : le premier au drapeau 🚩 du centre gagne la manche. Murs bleus qui téléportent, passages dorés, fantôme 👻 : comme en solo ! 3 manches.' },
  { id: 'tennis2', e: '🎾', n: 'Tennis', p: '2 ou 4 joueurs', d: 'À 2 (1 contre 1) ou à 4 (2 contre 2, barres plus petites) ! Glisse le doigt pour bouger, et appuie sur ⚡ Turbo juste avant l’impact pour un renvoi ultra rapide. Premier à 5 points.' },
  { id: 'sumo', e: '🥋', n: 'Sumo des Animouz', p: '2 à 4 joueurs', d: 'Pousse tes rivaux hors de la plateforme, qui rétrécit ! Plus un Animouz est touché, plus il s’envoie loin (% au-dessus de lui). Ramasse les objets : 🍄 géant, 🛡️ bouclier, 🧊 glace, 💣 explosion. Glisse pour te diriger, 💥 pour charger. 3 manches.' },
  { id: 'candy', e: '🍬', n: 'Gloutons', p: '2 à 4 joueurs', d: 'Ramasse un maximum de 🍬 (+1) et 🌟 (+3). Évite les ☠️ (−2) ! ⚡ = turbo. 45 secondes.' },
  { id: 'quiz', e: '🧠', n: 'Quiz vérité', p: '2 à 4 joueurs', d: 'Ton Animouz répond tout seul avec ce qu’il a appris ! Plus il est grand et plus il a appris de leçons, plus il trouve la bonne réponse. Bonne réponse = 1 point, la plus rapide = 1 point en plus. 8 questions.' }
];
function partyUI(X) {
  const { ov, tx, bindQ, head, lobby, getImg } = X;
  const NAMES = { maze: '🧭 Course de labyrinthe', sumo: '🥋 Sumo des Animouz', candy: '🍬 Gloutons', tennis2: '🎾 Tennis', quiz: '🧠 Quiz vérité' };
  const HELP = { maze: 'Glisse le doigt pour avancer. Premier au drapeau 🚩 ! Murs bleus ✨ = téléportation, passages dorés, et fuis le fantôme 👻 !', tennis2: 'Glisse ton pouce dans la zone du bas pour bouger ta barre. Tape dans cette zone pour ⚡ Turbo, juste avant que la balle arrive !', sumo: 'Glisse le doigt n’importe où pour te diriger (comme un joystick), appuie sur 💥 ou tape vite pour charger. Plus le % monte, plus tu voles loin : évite les chocs ! Ramasse les objets : 🍄 géant (tu pousses plus fort), 🛡️ bouclier, 🧊 glace (les autres glissent), 💣 explosion.', candy: 'Touche l’écran pour te déplacer : 🍬 +1, 🌟 +3, ☠️ −2, ⚡ turbo.' };
  const MED = ['🥇', '🥈', '🥉', '4️⃣'];
  let raf = 0, clean = [], gm = '', me = 0, info = [], st = null, stT = 0, mz = null, disp = [], fl = [], fx = [], endM = null, prevAl = [], mfx = [], gd = null, mmsg = '', mmsgT = 0, hitFx = 0;
  const MD = [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]], myTm = () => (info[me] && info[me].tm) || 0;
  const stop = () => { cancelAnimationFrame(raf); raf = 0; clean.forEach((f) => f()); clean = []; st = null; mz = null; endM = null; };
  const score = () => { const e = $('#asc'); if (e && st && gm === 'tennis2') { const sc = [0, 0]; st.sc.forEach((v, i) => { sc[info[i].tm] = Math.max(sc[info[i].tm], v); }); const nm = (t) => info.filter((p) => p.tm === t).map((p) => esc(p.name.replace(' 🤖', ''))).join(' + '), t = myTm(); e.innerHTML = `<span class="me">${nm(t)} <b>${sc[t]}</b></span><span>${nm(1 - t)} <b>${sc[1 - t]}</b></span>`; return; } if (e && st) e.innerHTML = '<span>Manche ' + Math.min(st.rnd + 1, gm === 'candy' ? 1 : 3) + (gm === 'candy' ? '' : '/3') + '</span>' + info.map((p, i) => `<span class="${i === me ? 'me' : ''}"><i style="background:${p.color}"></i>${esc(p.name.replace(' 🤖', ''))} <b>${st.sc[i]}</b></span>`).join(''); };
  async function share(code) {
    const text = `Viens jouer avec mon Animouz dans l’Arène ! Code : ${code}\n${location.origin}/?arene=${code}`;
    try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('Invitation copiée ! Colle-la dans un message.'); } catch { toast('Code : ' + code); }
  }
  function lobbyView(m) {
    stop(); const host = m.me === m.host;
    ov.innerHTML = head(NAMES[m.game]) + `<div class="alob"><h2>${m.pub ? '⚡ Match rapide' : '💌 Salon privé'}</h2>` +
      (m.pub ? '' : `<p class="amsg">Envoie ce code ou ce lien à tes amis (jusqu’à 4 joueurs) :</p><div class="acode">${m.code}</div><button class="btn primary" id="ash" type="button">📤 Partager l’invitation</button>`) +
      `<ul class="apl">${(() => { const row = (p, i) => `<li class="${i === m.me ? 'me' : ''}"><i style="background:${p.color}"></i>${esc(p.name)}${i === m.me ? ' (toi)' : ''}${i === m.host ? ' 👑' : ''}</li>`; return m.game === 'tennis2' ? [0, 1].map((t) => `<li class="atm">Équipe ${t + 1}${m.players[m.me] && m.players[m.me].tm === t ? ' (la tienne)' : ''}</li>` + m.players.map((p, i) => [p, i]).filter(([p]) => p.tm === t).map(([p, i]) => row(p, i)).join('')).join('') : m.players.map(row).join(''); })()}</ul>` + (m.game === 'tennis2' ? '<button class="btn" id="atm" type="button">🔄 Changer d’équipe</button>' : '') +
      `<p class="amsg">${m.auto ? 'Départ dans ' + m.auto + ' s…' : 'Joueurs : ' + m.players.length + '/4'}</p>` +
      (host ? `<div class="arow2"><button class="btn" id="abt" type="button"${m.players.length >= 4 ? ' disabled' : ''}>🤖 Ajouter un bot</button><button class="btn primary" id="ago" type="button">▶ Lancer</button></div>` : '<p class="ghint">Le chef du salon 👑 lance la partie.</p>') +
      '<button class="btn" id="acn" type="button">Quitter le salon</button></div>';
    bindQ(); $('#acn').onclick = () => { tx({ t: 'leave' }); lobby(); };
    const sh = $('#ash'); if (sh) sh.onclick = () => share(m.code); const tb = $('#atm'); if (tb) tb.onclick = () => tx({ t: 'team' });
    if (host) { $('#abt').onclick = () => tx({ t: 'addbot' }); $('#ago').onclick = () => tx({ t: 'go' }); }
  }
  const QL = ['A', 'B', 'C', 'D'];
  function quizBegin(m) {
    stop(); gm = 'quiz'; me = m.me; info = m.players; endM = null;
    ov.innerHTML = head(NAMES.quiz) + '<div class="qz" id="qz"><p class="amsg">Prépare-toi…</p></div><div class="gres" id="ares" hidden></div>'; bindQ(); qzKey = '';
  }
  let qzKey = '';
  function quizGot(m) {
    const box = $('#qz'); if (!box || endM) return;
    const key = m.sub + '|' + m.rnd + '|' + (m.p || []).map((p) => p[0] + ',' + p[1]).join(';'); if (key === qzKey) return; const rev = m.sub === 'rd', first = qzKey.split('|')[0] !== m.sub || qzKey.split('|')[1] !== String(m.rnd); qzKey = key;
    const sc = '<div class="asc">' + info.map((p, i) => `<span class="${i === me ? 'me' : ''}"><i style="background:${p.color}"></i>${esc(p.name.replace(' 🤖', ''))} <b>${m.sc[i]}</b></span>`).join('') + '</div>';
    if (!m.q || m.sub === 'cd' || !m.sub) { box.innerHTML = sc + `<div class="qbig">Question ${m.n || 1}/${m.N || 8}</div><p class="amsg">${m.sub === 'cd' ? 'Ton Animouz réfléchit… ' + Math.max(1, Math.ceil(m.cd)) : 'Prépare-toi…'}</p>`; return; }
    box.innerHTML = sc + `<div class="qn">Question ${m.n}/${m.N}</div><h2 class="qq">${esc(m.q)}</h2><div class="qch">${m.c.map((c, i) => `<div class="qc${rev && i === m.k ? ' ok' : ''}${rev && m.p[me] && m.p[me][1] === i && i !== m.k ? ' ko' : ''}${rev && m.p[me] && m.p[me][1] === i ? ' mine' : ''}"><b>${QL[i]}</b> ${esc(c)}</div>`).join('')}</div>` +
      '<ul class="qpl">' + info.map((p, i) => { const a = m.p[i] || [0, -1, 0]; return `<li class="${i === me ? 'me' : ''}"><i style="background:${p.color}"></i>${esc(p.name.replace(' 🤖', ''))} <span>${rev ? (a[1] === m.k ? '✅ ' + QL[a[1]] + (a[2] > 1 ? ' ⚡ +' + a[2] : ' +' + a[2]) : a[1] >= 0 ? '❌ ' + QL[a[1]] : '…') : a[0] ? '✋ a répondu' : '🤔 réfléchit…'}</span></li>`; }).join('') + '</ul>' + (rev && m.f ? (m.p[me] && m.p[me][3] ? `<p class="qlearn">📚 Ton Animouz a appris : « ${esc(m.f)} »</p>` : '<p class="qlearn">✔️ Il le savait déjà !</p>') : '');
    if (rev && first) { const a = m.p[me]; if (a) beep(a[1] === m.k ? SOUNDS.up.slice(0, 2) : SOUNDS.no); }
  }
  function quizEnd(m) {
    endM = m; const r = $('#ares'); if (!r) return; r.hidden = false; const k = m.rank.indexOf(me); beep(k === 0 ? SOUNDS.up : k === 1 ? SOUNDS.play : SOUNDS.pleurs);
    r.innerHTML = `<h3>${k === 0 ? '🏆 Victoire !' : 'Fin du quiz'}</h3><ol class="arank">${m.rank.map((i, j) => `<li class="${i === me ? 'me' : ''}">${MED[j]} <i style="background:${info[i].color}"></i>${esc(info[i].name)} <b>${m.sc[i]} pts</b></li>`).join('')}</ol>` +
      `<p>${k === 0 ? (m.pvp ? 'Tu gagnes 1 victoire au classement de l’Arène !' : 'Ton Animouz est le plus savant !') : 'Chaque réponse lui apprend un nouveau fait : il sera meilleur à la prochaine partie !'}</p><div class="arow2"><button class="btn primary" id="ar" type="button">🔁 Revanche</button><button class="btn" id="al" type="button">🏟️ Arène</button></div><p id="aagain" class="ghint"></p>`;
    $('#ar').onclick = () => { tx({ t: 'again' }); $('#ar').disabled = true; $('#aagain').textContent = 'En attente des autres joueurs…'; };
    $('#al').onclick = () => { tx({ t: 'leave' }); lobby(); };
    send('vivi/action', { type: 'play', item: 'arene', score: k === 0 ? 3 : k === 1 ? 2 : 1 }, 'play');
  }
  function begin(m) {
    stop(); gm = m.game; me = m.me; info = m.players; disp = []; fl = []; fx = []; prevAl = [];
    const cd = gm === 'candy', t2 = gm === 'tennis2', KK = t2 ? 1.5 : 1.4, W = Math.floor(Math.min(innerWidth - 24, t2 ? 400 : cd ? 380 : 440, cd || t2 ? (innerHeight - (t2 ? 250 : 190)) / KK : innerHeight - (gm === 'sumo' ? 280 : 210)));
    const Hc = cd || t2 ? Math.round(W * KK) : W, dpr = window.devicePixelRatio || 1; mfx = []; gd = null; mmsgT = 0;
    ov.innerHTML = head(NAMES[gm]) + '<div class="asc" id="asc"></div><canvas id="ac"></canvas>' + (gm === 'sumo' ? '<button class="btn primary sdash" id="adash" type="button" aria-label="Charge">💥<small>Charge</small></button>' : t2 ? '<div class="ajz" id="ajoy"><span>👆 Tape = ⚡ Turbo &nbsp;·&nbsp; ↔ Glisse = bouger</span></div>' : '') + `<p class="ghint">${HELP[gm]}</p><div class="gres" id="ares" hidden></div>`;
    bindQ();
    const c = $('#ac'); c.width = W * dpr; c.height = Hc * dpr; c.style.width = W + 'px'; c.style.height = Hc + 'px';
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let drag = false, ax = 0, ay = 0, tgt = null, sentK = '', lastTx = 0, tp0 = 0, tpm = 0, jv = [0, 0], jpid = null, jb = null; const dirs = {};
    const nCell = () => (mz ? mz.n : 9);
    const own = () => disp[me] || [0, 0];
    const toWorld = (e) => { const r = c.getBoundingClientRect(), nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height; return gm === 'sumo' ? [(nx - .5) / .43, (ny - .5) / .43] : t2 ? [myTm() ? 1 - nx : nx, 0] : [nx, ny * 1.4]; };
    const dn = (e) => { if (t2 || (e.target.closest && e.target.closest('button'))) return; if (drag && gm === 'sumo') return; drag = true; ax = e.clientX; ay = e.clientY; if (gm === 'sumo') { jpid = e.pointerId; tp0 = performance.now(); tpm = 0; jv = [0, 0]; const rc = c.getBoundingClientRect(); jb = [e.clientX - rc.left, e.clientY - rc.top]; } else if (gm !== 'maze') tgt = toWorld(e); };
    const mv = (e) => {
      if (!drag) return;
      if (gm === 'sumo') { if (e.pointerId !== jpid) return; const dx = e.clientX - ax, dy = e.clientY - ay, L = Math.hypot(dx, dy), sc = W * .22, k = L > sc ? sc / L : 1; tpm = Math.max(tpm, L); jv = [dx * k / sc, dy * k / sc]; return; }
      if (gm !== 'maze') { tgt = toWorld(e); return; }
      const dx = e.clientX - ax, dy = e.clientY - ay;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > W / nCell() * .55) { tx({ t: 'mv', d: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0) }); ax = e.clientX; ay = e.clientY; }
    };
    const up = (e) => { if (gm === 'sumo' && e && e.pointerId !== jpid) return; const was = drag; drag = false; if (gm === 'sumo') { jv = [0, 0]; jb = null; tgt = own().slice(); if (was && tpm < 14 && performance.now() - tp0 < 240) tx({ t: 'dash' }); } };
    const kmap = { ArrowUp: [0, -1, 0], w: [0, -1, 0], z: [0, -1, 0], ArrowRight: [1, 0, 1], d: [1, 0, 1], ArrowDown: [0, 1, 2], s: [0, 1, 2], ArrowLeft: [-1, 0, 3], a: [-1, 0, 3], q: [-1, 0, 3] };
    const kd = (e) => {
      const k = kmap[e.key]; if (e.key === ' ' && (gm === 'sumo' || t2)) { e.preventDefault(); tx({ t: 'dash' }); return; } if (!k) return; e.preventDefault();
      if (gm === 'maze') tx({ t: 'mv', d: k[2] }); else dirs[e.key] = k;
    };
    const ku = (e) => { if (dirs[e.key]) { delete dirs[e.key]; if (!Object.keys(dirs).length && (gm === 'sumo' || t2)) tgt = own().slice(); } };
    ov.style.touchAction = 'none'; ov.addEventListener('pointerdown', dn); ov.addEventListener('pointermove', mv); ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up);
    addEventListener('keydown', kd); addEventListener('keyup', ku);
    clean.push(() => { ov.removeEventListener('pointerdown', dn); ov.removeEventListener('pointermove', mv); ov.removeEventListener('pointerup', up); ov.removeEventListener('pointercancel', up); removeEventListener('keydown', kd); removeEventListener('keyup', ku); });
    const bd = $('#adash'); if (bd) { bd.onpointerdown = (e) => { e.preventDefault(); tx({ t: 'dash' }); }; bd.onclick = (e) => { if (e.detail === 0) tx({ t: 'dash' }); }; }
    let jx = .5, jdrag = false, jlast = 0; const jy = $('#ajoy');
    if (jy) { let pid = null, sx = 0, jx0 = 0, t0 = 0, mvd = 0;
      jy.onpointerdown = (e) => { if (pid !== null) return; pid = e.pointerId; try { jy.setPointerCapture(pid); } catch {} sx = e.clientX; jx0 = jx = own()[0]; t0 = performance.now(); mvd = 0; jdrag = true; jy.classList.add('on'); e.preventDefault(); };
      jy.onpointermove = (e) => { if (e.pointerId !== pid) return; const dx = e.clientX - sx; mvd = Math.max(mvd, Math.abs(dx)); jx = Math.min(1, Math.max(0, jx0 + (myTm() ? -1 : 1) * dx / W * 1.4)); tgt = [jx, 0]; const nw = performance.now(); if (nw - jlast > 16) { jlast = nw; tx({ t: 'x', x: Math.round(jx * 1000) / 1000, y: 0 }); } };
      const rel = (e) => { if (e.pointerId !== pid) return; pid = null; jdrag = false; jy.classList.remove('on'); if (e.type === 'pointerup' && mvd < 14 && performance.now() - t0 < 260) tx({ t: 'dash' }); };
      jy.onpointerup = rel; jy.onpointercancel = rel; }
    const pet = (i, x, y, r, a) => {
      const im = getImg(); ctx.globalAlpha = a == null ? 1 : a;
      if (i === me) { ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(x, y, r * 1.2, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
      if (i === me && im) ctx.drawImage(im, x - r * 1.15, y - r * 1.15, r * 2.3, r * 2.3);
      else { ctx.fillStyle = info[i].color; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x - r * .35, y - r * .15, r * .24, 0, 7); ctx.arc(x + r * .35, y - r * .15, r * .24, 0, 7); ctx.fill(); ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x - r * .32, y - r * .12, r * .11, 0, 7); ctx.arc(x + r * .32, y - r * .12, r * .11, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
    };
    const label = (i, x, y) => { ctx.font = '700 10px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.fillStyle = '#fff'; const t = (i + 1) + ' ' + info[i].name.replace(' 🤖', ''); ctx.strokeText(t, x, y); ctx.fillText(t, x, y); };
    const banner = (t, sub) => { ctx.fillStyle = 'rgba(40,24,50,.55)'; ctx.fillRect(0, Hc * .36, W, Hc * .2); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 ' + (sub ? 26 : 44) + 'px system-ui'; ctx.fillText(t, W / 2, Hc * .46); if (sub) { ctx.font = '600 14px system-ui'; ctx.fillText(sub, W / 2, Hc * .52); } };
    const over = () => { const s = st; if (!s) return; if (t2) { if (s.sub === 'cd') banner(s.rnd === 0 ? (Math.ceil(s.cd) > 0 ? String(Math.ceil(s.cd)) : 'Go !') : s.sv === myTm() ? 'Service !' : 'Prêt ?', s.rnd === 0 ? 'Bouge ta barre et ⚡ au bon moment !' : ''); else if (s.sub === 'rd') banner(s.win === myTm() ? '🎾 Point !' : '😬 Perdu', s.win === myTm() ? 'pour ton équipe' : 'pour l’équipe adverse'); return; } if (s.sub === 'cd') banner(Math.ceil(s.cd) > 0 ? String(Math.ceil(s.cd)) : 'Go !', s.rnd === 0 && gm === 'maze' ? 'Rejoins le drapeau 🚩 !' : ''); else if (s.sub === 'rd') banner(s.win >= 0 && gm !== 'candy' ? '🏁 ' + info[s.win].name.replace(' 🤖', '') + ' gagne !' : '⏱ Terminé !'); };
    const lerp = (i, x, y, k) => { const d = disp[i]; if (!d) disp[i] = [x, y]; else { d[0] += (x - d[0]) * k; d[1] += (y - d[1]) * k; } return disp[i]; };
    let prev = 0;
    const draw = (now) => {
      if (!raf) return; hitFx = Math.max(0, hitFx - .016); const dt = Math.min(.05, prev ? (now - prev) / 1000 : .016); prev = now; const s = st;
      if (gm !== 'maze' && now - lastTx > 40) {
        let t = tgt; const k = Object.values(dirs);
        if (k.length) { const o = own(), sg = t2 && myTm() ? -1 : 1; t = [o[0] + sg * k.reduce((a, d) => a + d[0], 0) * .5, t2 ? 0 : o[1] + k.reduce((a, d) => a + d[1], 0) * .5]; }
        if (!k.length && gm === 'sumo' && drag) { const o = own(); t = [o[0] + jv[0] * .45, o[1] + jv[1] * .45]; }
        if (t) { const key = t[0].toFixed(2) + ',' + t[1].toFixed(2); if (key !== sentK) { sentK = key; lastTx = now; tx({ t: 'x', x: Math.round(t[0] * 1000) / 1000, y: Math.round(t[1] * 1000) / 1000 }); } }
      }
      fx.forEach((f) => (f.t += dt)); fx = fx.filter((f) => f.t < 1); fl.forEach((f) => (f.t += dt / .9)); fl = fl.filter((f) => f.t < 1);
      ctx.clearRect(0, 0, W, Hc);
      if (gm === 'maze') {
        const n = nCell(), cs = W / n, gg = ctx.createLinearGradient(0, 0, W, W); gg.addColorStop(0, '#fff3fa'); gg.addColorStop(1, '#e8f6ff'); ctx.fillStyle = gg; ctx.fillRect(0, 0, W, Hc);
        const el = s ? Math.min(.25, (now - stT) / 1000) : 0, wxy = (x, y, d) => (d === 0 ? [x, y, x + 1, y] : d === 1 ? [x + 1, y, x + 1, y + 1] : d === 2 ? [x, y + 1, x + 1, y + 1] : [x, y, x, y + 1]), k3 = (v) => Math.max(4, Math.min(W - 4, v));
        mfx.forEach((f) => (f.t += dt)); mfx = mfx.filter((f) => f.t < f.life); mmsgT = Math.max(0, mmsgT - dt);
        if (mz) {
          const w = mz.w.slice(); if (s && s.gp) for (const [x, y, d] of s.gp) { w[y * n + x] &= ~MD[d][2]; w[(y + MD[d][1]) * n + x + MD[d][0]] &= ~MD[d][3]; }
          const C = [[0, 0], [n - 1, n - 1], [n - 1, 0], [0, n - 1]]; info.forEach((p, i) => { ctx.fillStyle = p.color + '55'; ctx.fillRect(C[i][0] * cs, C[i][1] * cs, cs, cs); });
          ctx.fillStyle = 'rgba(149,213,178,.5)'; ctx.fillRect(mz.g[0] * cs, mz.g[1] * cs, cs, cs); emo(ctx, '🚩', (mz.g[0] + .5) * cs, (mz.g[1] + .5) * cs + 2, cs * .6);
          ctx.strokeStyle = '#7a5a8a'; ctx.lineWidth = Math.max(3, cs * .09); ctx.lineCap = 'round'; ctx.beginPath();
          for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const b = w[y * n + x], X0 = x * cs, Y0 = y * cs; if (b & 1) { ctx.moveTo(X0, Y0); ctx.lineTo(X0 + cs, Y0); } if (b & 2) { ctx.moveTo(X0 + cs, Y0); ctx.lineTo(X0 + cs, Y0 + cs); } if (b & 4) { ctx.moveTo(X0, Y0 + cs); ctx.lineTo(X0 + cs, Y0 + cs); } if (b & 8) { ctx.moveTo(X0, Y0); ctx.lineTo(X0, Y0 + cs); } }
          ctx.stroke();
          if (s && s.ptl) for (const [px, py, pd, pl] of s.ptl) { const [x1, y1, x2, y2] = wxy(px, py, pd), left = pl - el, a = left < 2 ? (Math.floor(now / 110) % 2 ? 1 : .12) : .75 + .25 * Math.sin(now / 170);
            ctx.save(); ctx.globalAlpha = a; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgb(120,225,255)'; ctx.shadowColor = '#7fe0ff'; ctx.shadowBlur = 18; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(k3(x1 * cs), k3(y1 * cs)); ctx.lineTo(k3(x2 * cs), k3(y2 * cs)); ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.restore(); }
          if (s && s.gp) for (const [gx, gy, gdd, gl] of s.gp) { const [x1, y1, x2, y2] = wxy(gx, gy, gdd), left = gl - el, a = left < 1.5 ? (Math.floor(now / 90) % 2 ? .9 : .15) : .6 + .35 * Math.sin(now / 140);
            ctx.save(); ctx.strokeStyle = 'rgba(255,214,90,' + a + ')'; ctx.shadowColor = '#ffd25a'; ctx.shadowBlur = 14; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.setLineDash([3, 8]); ctx.beginPath(); ctx.moveTo(x1 * cs, y1 * cs); ctx.lineTo(x2 * cs, y2 * cs); ctx.stroke(); ctx.restore(); }
          for (const f of mfx) { const u = f.t / f.life, X = f.x * cs, Y = f.y * cs, r = cs * (f.small ? .15 + u * .5 : .2 + u * 1.1);
            ctx.save(); ctx.globalAlpha = 1 - u; ctx.strokeStyle = 'rgba(' + f.col + ',1)'; ctx.shadowColor = 'rgb(' + f.col + ')'; ctx.shadowBlur = 16; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(X, Y, r, 0, 7); ctx.stroke();
            if (f.beam) { const gr = ctx.createLinearGradient(0, Y - cs * 2.2, 0, Y + cs * .4); gr.addColorStop(0, 'rgba(255,240,170,0)'); gr.addColorStop(.7, 'rgba(255,240,170,.85)'); gr.addColorStop(1, 'rgba(255,255,255,.9)'); ctx.fillStyle = gr; ctx.fillRect(X - cs * .22 * (1 - u * .6), Y - cs * 2.2, cs * .44 * (1 - u * .6), cs * 2.6); }
            ctx.restore(); }
        }
        if (s && mz) {
          const order = info.map((p, i) => i).sort((a) => (a === me ? 1 : -1)); order.forEach((i) => { const p = s.p[i]; if (!p) return; const d = lerp(i, p[0], p[1], .35); if (p[2] && Math.floor(now / 80) % 2) return; pet(i, (d[0] + .5) * cs, (d[1] + .5) * cs, cs * .34); });
          if (s.gh) { const gh = s.gh; if (!gd) gd = [gh[0], gh[1]]; gd[0] += (gh[0] - gd[0]) * .25; gd[1] += (gh[1] - gd[1]) * .25; ctx.globalAlpha = gh[2] ? .45 : 1; emo(ctx, '👻', (gd[0] + .5) * cs, (gd[1] + .5) * cs + Math.sin(now / 200) * 2, cs * .7); ctx.globalAlpha = 1; }
        }
        if (mmsgT > 0) { ctx.fillStyle = '#4a3548'; ctx.font = '700 18px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(mmsg, W / 2, W / 2); }
      } else if (gm === 'sumo') {
        const u = W * .43, cx = W / 2, cy = W / 2, g = ctx.createLinearGradient(0, 0, 0, W); g.addColorStop(0, '#5ab4e8'); g.addColorStop(1, '#2d70ad'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, W);
        ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(cx, cy, u * (1.05 + i * .12) + Math.sin(now / 500 + i) * 3, 0, 7); ctx.stroke(); }
        const R = s ? s.R : 1; ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(cx + 4, cy + 8, R * u, 0, 7); ctx.fill();
        ctx.fillStyle = '#e3c394'; ctx.beginPath(); ctx.arc(cx, cy, R * u, 0, 7); ctx.fill(); ctx.strokeStyle = '#b48a55'; ctx.lineWidth = 3; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.arc(cx, cy, R * u * i / 4, 0, 7); ctx.stroke(); }
        ctx.strokeStyle = R < .7 || (s && s.w > 0 && s.w < 1.5 && Math.floor(now / 150) % 2) ? '#ff5a5a' : '#8a6b3f'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(cx, cy, R * u, 0, 7); ctx.stroke();
        if (s) {
          if (s.ic > 0) { ctx.fillStyle = 'rgba(190,235,255,.5)'; ctx.beginPath(); ctx.arc(cx, cy, R * u, 0, 7); ctx.fill(); ctx.font = '700 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText('❄️ Sol glissant !', cx, 14); }
          (s.it || []).forEach((o) => { const bob = Math.sin(now / 220 + o[0] * 9) * 3; ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.arc(cx + o[0] * u, cy + o[1] * u, u * .13, 0, 7); ctx.fill(); emo(ctx, ['🍄', '🛡️', '🧊', '💣'][o[2]], cx + o[0] * u, cy + o[1] * u + bob, u * .2); });
          s.p.forEach((p, i) => { if (!p[2]) return; const d = lerp(i, p[0], p[1], .4), x = cx + d[0] * u, y = cy + d[1] * u; { const fl6 = p[5] | 0; if (fl6 & 2) { ctx.strokeStyle = 'rgba(127,227,255,.95)'; ctx.fillStyle = 'rgba(127,227,255,.25)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, u * .19, 0, 7); ctx.fill(); ctx.stroke(); } if (fl6 & 1) { ctx.strokeStyle = 'rgba(255,209,102,.95)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, u * .2, 0, 7); ctx.stroke(); } pet(i, x, y, u * .11 * (fl6 & 1 ? 1.35 : 1)); label(i, x, y + u * .17 * (fl6 & 1 ? 1.35 : 1)); } { const dm = p[4] | 0; if (dm > 0) { ctx.font = '800 13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.fillStyle = dm < 40 ? '#fff' : dm < 90 ? '#ffd166' : '#ff6b6b'; ctx.strokeText(dm + '%', x, y - u * .2); ctx.fillText(dm + '%', x, y - u * .2); } } if (i === me && p[3] > 0) { ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, u * .15, -1.57, -1.57 + 6.28 * (1 - p[3] / 1.6)); ctx.stroke(); } });
          const mp = s.p[me]; if (bd) bd.classList.toggle('cd', !mp || !mp[2] || mp[3] > 0 || s.sub !== 'play');
        }
        fl.forEach((f) => { pet(f.i, cx + f.x * u, cy + f.y * u + f.t * u * .3, u * .11 * (1 - f.t), 1 - f.t); });
        if (drag && jb) { const jr = W * .22; ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(jb[0], jb[1], jr, 0, 7); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(jb[0] + jv[0] * jr, jb[1] + jv[1] * jr, 14, 0, 7); ctx.fill(); }
        fx.forEach((f) => { if (f.k === 'ring') { ctx.strokeStyle = `rgba(255,255,255,${1 - f.t})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx + f.x * u, cy + f.y * u, u * (.1 + f.t * (f.big ? .9 : .25)), 0, 7); ctx.stroke(); } });
      } else if (t2) {
        const fp = myTm() === 1, FX = (x) => (fp ? 1 - x : x) * W, FY = (y) => (fp ? 1.5 - y : y) * W, g = ctx.createLinearGradient(0, 0, 0, Hc); g.addColorStop(0, '#7bc67e'); g.addColorStop(1, '#5fb36a'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, Hc);
        ctx.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 0; i < 8; i += 2) ctx.fillRect(0, i * Hc / 8, W, Hc / 8);
        ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2.5; const mg = W * .05; ctx.strokeRect(mg, mg, W - 2 * mg, Hc - 2 * mg);
        ctx.beginPath(); ctx.moveTo(mg, Hc * .3); ctx.lineTo(W - mg, Hc * .3); ctx.moveTo(mg, Hc * .7); ctx.lineTo(W - mg, Hc * .7); ctx.moveTo(W / 2, Hc * .3); ctx.lineTo(W / 2, Hc * .7); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(0, Hc / 2 - 3, W, 6); ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let x = 0; x < W; x += 8) ctx.fillRect(x, Hc / 2 - 3, 2, 6);
        if (s) {
          s.p.forEach((p, i) => { const tm = info[i].tm, d = i === me && jdrag ? (disp[me] = [jx, 0]) : lerp(i, p[0], 0, .5), bw = s.hw[tm] * 2 * W, bx = FX(d[0]), by = FY(tm === 0 ? 1.38 : .12), dy = by > Hc / 2 ? 1 : -1, pr = W * (s.hw[tm] < .1 ? .04 : .05);
            ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(bx, by + 5, bw / 2, 5, 0, 0, 7); ctx.fill();
            pet(i, bx, by + dy * W * .055, pr);
            if (p[1]) { ctx.save(); ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 16; ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 5; ctx.beginPath(); ctx.roundRect(bx - bw / 2 - 3, by - 8, bw + 6, 16, 8); ctx.stroke(); ctx.restore(); }
            ctx.fillStyle = '#fff'; ctx.strokeStyle = info[i].color; ctx.lineWidth = i === me ? 4 : 3; ctx.beginPath(); ctx.roundRect(bx - bw / 2, by - 5, bw, 10, 5); ctx.fill(); ctx.stroke(); });
          const e = Math.min(.1, (now - stT) / 1000); let bx = s.b[0] + s.b[2] * e, by = s.b[1] + s.b[3] * e; bx = Math.min(1 - .028, Math.max(.028, bx)); const r = .028 * W, X = FX(bx), Y = FY(by);
          if (s.b[4]) { const vx = (fp ? -1 : 1) * s.b[2], vy = (fp ? -1 : 1) * s.b[3], L = Math.hypot(vx, vy) || 1; for (let k = 1; k <= 5; k++) { ctx.fillStyle = `rgba(255,${150 - k * 15},40,${.5 - k * .08})`; ctx.beginPath(); ctx.arc(X - vx / L * k * r * 1.2, Y - vy / L * k * r * 1.2, r * (1.3 - k * .1), 0, 7); ctx.fill(); } }
          ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(X + 3, Y + 6, r, r * .6, 0, 0, 7); ctx.fill(); ctx.fillStyle = s.b[4] ? '#ff9f1c' : '#e8f542'; ctx.beginPath(); ctx.arc(X, Y, r * (1 + hitFx), 0, 7); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X, Y, r * .75, .4, 2.4); ctx.stroke();
          const sc = [0, 0], t = myTm(); s.sc.forEach((v, i) => { sc[info[i].tm] = Math.max(sc[info[i].tm], v); });
          ctx.fillStyle = 'rgba(40,24,50,.72)'; ctx.beginPath(); ctx.roundRect(W - 78, Hc / 2 - 38, 70, 76, 12); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = '700 13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('Nous ' + (s.sv === t ? '🎾' : ''), W - 43, Hc / 2 - 26); ctx.font = '800 22px system-ui'; ctx.fillText(String(sc[t]), W - 43, Hc / 2 - 8); ctx.font = '700 13px system-ui'; ctx.fillText('Eux ' + (s.sv === t ? '' : '🎾'), W - 43, Hc / 2 + 12); ctx.font = '800 22px system-ui'; ctx.fillText(String(sc[1 - t]), W - 43, Hc / 2 + 30);
          const mp = s.p[me], zj = $('#ajoy'); if (zj) zj.classList.toggle('cd', !mp || mp[2] > 0 || s.sub === 'rd');
        }
      } else {
        ctx.fillStyle = '#bfe8a6'; ctx.fillRect(0, 0, W, Hc); ctx.fillStyle = 'rgba(255,255,255,.18)'; for (let y = 0; y < 14; y++) for (let x = 0; x < 10; x++) if ((x + y) % 2) ctx.fillRect(x * W / 10, y * Hc / 14, W / 10, Hc / 14);
        if (s) {
          ctx.font = Math.round(W * .075) + 'px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000';
          s.it.forEach((o) => { ctx.fillText(['🍬', '🌟', '☠️', '⚡'][o[2]], o[0] * W, o[1] / 1.4 * Hc); });
          s.p.forEach((p, i) => { const d = lerp(i, p[0], p[1], .4), x = d[0] * W, y = d[1] / 1.4 * Hc; if (p[2]) { ctx.fillStyle = 'rgba(255,230,80,.45)'; ctx.beginPath(); ctx.arc(x, y, W * .07, 0, 7); ctx.fill(); } pet(i, x, y, W * .045); label(i, x, y + W * .075); });
          fx.forEach((f) => { if (f.k === 'txt') { const d = disp[f.i]; if (!d) return; ctx.globalAlpha = 1 - f.t; ctx.fillStyle = f.s[0] === '−' ? '#d62828' : '#2a7a2a'; ctx.font = '800 18px system-ui'; ctx.fillText(f.s, d[0] * W, d[1] / 1.4 * Hc - W * .06 - f.t * 30); ctx.globalAlpha = 1; } });
          ctx.fillStyle = 'rgba(40,24,50,.7)'; ctx.beginPath(); ctx.roundRect(W / 2 - 40, 6, 80, 26, 13); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = '800 15px system-ui'; ctx.fillText('⏱ ' + Math.ceil(s.tl) + ' s', W / 2, 20);
        }
      }
      over(); raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    clean.push(() => { cancelAnimationFrame(raf); raf = 0; });
  }
  function got(m) {
    st = m; stT = performance.now(); score();
    if (gm === 'sumo') m.p.forEach((p, i) => { if (prevAl[i] && !p[2] && disp[i]) fl.push({ i, x: disp[i][0], y: disp[i][1], t: 0 }); prevAl[i] = p[2]; });
    for (const [k, a, b, c2, d2, e2] of m.ev) {
      if (gm === 'tennis2') {
        if (k === 'hit') { hitFx = .35; beep(b ? [[200, .05], [700, .09]] : [[a === me ? 520 : 400, .05]]); } else if (k === 'wall') beep([[300, .03]]); else if (k === 'pt') beep(a === myTm() ? SOUNDS.up.slice(0, 2) : SOUNDS.no); else if (k === 'sw' && a === me) beep([[880, .03]]);
        continue;
      }
      if (k === 'tp') { mfx.push({ x: d2 + .5, y: e2 + .5, t: 0, life: .9, col: '120,220,255' }, { x: b + .5, y: c2 + .5, t: 0, life: 1.3, col: '255,230,120', beam: 1 }); disp[a] = [b, c2]; if (a === me) { mmsg = '✨ Téléportation !'; mmsgT = .9; beep([[300, .05], [620, .05], [980, .08], [1300, .1]]); } else beep([[980, .04]]); }
      else if (k === 'gh') { if (mz) { const C = [[0, 0], [mz.n - 1, mz.n - 1], [mz.n - 1, 0], [0, mz.n - 1]]; disp[a] = C[a].slice(); } gd = null; if (a === me) { mmsg = '👻 Le fantôme t’a eu !'; mmsgT = 1.1; beep(SOUNDS.hit); } else beep([[200, .05]]); }
      else if (k === 'hit') { const p = m.p[a], o = m.p[b]; fx.push({ k: 'ring', x: (p[0] + o[0]) / 2, y: (p[1] + o[1]) / 2, t: 0 }); beep([[170, .06]]); }
      else if (k === 'dash') beep([[420, .05], [640, .06]]);
      else if (k === 'pick') { if (a === me) { toast(['🍄 Géant : tu pousses plus fort !', '🛡️ Bouclier : rien ne te bouge !', '🧊 Glace : les autres glissent !', '💣 Boum !'][b]); beep(SOUNDS.up.slice(0, 3)); } else beep([[520, .05]]); }
      else if (k === 'boom') { fx.push({ k: 'ring', x: a, y: b, t: 0, big: 1 }); beep([[120, .15], [90, .2]]); }
      else if (k === 'fall') beep(a === me ? SOUNDS.pleurs.slice(0, 2) : [[330, .08], [220, .12]]);
      else if (k === 'eat') { fx.push({ k: 'txt', i: a, s: ['+1', '+3', '−2', '⚡'][b], t: 0 }); if (a === me) beep(b === 2 ? SOUNDS.no : [[660, .05], [880, .06]]); }
    }
  }
  function end(m) {
    cancelAnimationFrame(raf); raf = 0; endM = m; const r = $('#ares'); if (!r) return; r.hidden = false; const k = gm === 'tennis2' ? (info[me].tm === m.wt ? 0 : 1) : m.rank.indexOf(me);
    beep(k === 0 ? SOUNDS.up : k === 1 ? SOUNDS.play : SOUNDS.pleurs);
    r.innerHTML = `<h3>${k === 0 ? '🏆 Victoire !' : 'Fin de la partie'}</h3><ol class="arank">${gm === 'tennis2' ? [m.wt, 1 - m.wt].map((t, j) => `<li class="${t === myTm() ? 'me' : ''}">${MED[j]} ${info.map((p, i) => [p, i]).filter(([p]) => p.tm === t).map(([p]) => esc(p.name)).join(' + ')} <b>${Math.max(...m.sc.filter((v, i) => info[i].tm === t))} pts</b></li>`).join('') : m.rank.map((i, j) => `<li class="${i === me ? 'me' : ''}">${MED[j]} <i style="background:${info[i].color}"></i>${esc(info[i].name)} <b>${m.sc[i]} pts</b></li>`).join('')}</ol><p>${k === 0 && m.pvp ? 'Tu gagnes 1 victoire au classement de l’Arène !' : k === 0 ? 'Bravo, tu as battu les bots !' : 'Bien joué, la revanche, c’est maintenant !'}</p><div class="arow2"><button class="btn primary" id="ar" type="button">🔁 Revanche</button><button class="btn" id="al" type="button">🏟️ Arène</button></div><p id="aagain" class="ghint"></p>`;
    $('#ar').onclick = () => { tx({ t: 'again' }); $('#ar').disabled = true; $('#aagain').textContent = 'En attente des autres joueurs…'; };
    $('#al').onclick = () => { tx({ t: 'leave' }); lobby(); };
    send('vivi/action', { type: 'play', item: 'arene', score: k === 0 ? 3 : k === 1 ? 2 : 1 }, 'play');
  }
  function msg(m) {
    if (m.t === 'lobby') { lobbyView(m); return true; }
    if (m.t === 'perr') { toast(m.m); return true; }
    if (m.t === 'pstart') { if (m.game === 'quiz') quizBegin(m); else begin(m); return true; }
    if (m.t === 'pm') { mz = m; disp = []; mfx = []; gd = null; return true; }
    if (m.t === 'ps') { if (gm === 'quiz') quizGot(m); else if (!endM) got(m); return true; }
    if (m.t === 'pcoin') { toast(m.n > 0 ? '+' + m.n + ' pièce pour ta victoire !' : '-1 pièce (défaite)'); if (vivi) vivi.coins = (vivi.coins || 0) + m.n; return true; }
    if (m.t === 'pend') { if (m.game === 'quiz') quizEnd(m); else end(m); return true; }
    if (m.t === 'again' && endM) { const a = $('#aagain'); if (a) a.textContent = 'Un joueur veut une revanche !'; return true; }
    return false;
  }
  return { msg, stop };
}
function openArena(itemId, joinCode, friendId) {
  if (gameStop) gameStop();
  const ov = document.createElement('div'); ov.className = 'game arena'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Arène'); document.body.append(ov);
  const AH = 1.5, HW = .12, BR = .028, cleanups = [];
  let invSent = false, ws = null, over = false, raf = 0, st = null, stT = 0, you = null, opp = null, side = 0, myX = .5, sentX = -1, sentT = 0, dispOp = .5, dispMe = .5, pimg = null, code = '', oppAgain = false, res = null, hitFx = 0;
  const keys = {};
  viviImg().then((i) => (pimg = i));
  const close = () => { over = true; cancelAnimationFrame(raf); try { if (ws) ws.close(); } catch {} cleanups.forEach((f) => f()); ov.remove(); gameStop = null; };
  gameStop = close;
  const tx = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const conn = (first) => {
    if (ws && ws.readyState === 1) return first();
    if (ws && ws.readyState === 0) return ws.addEventListener('open', first, { once: true });
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws/arene');
    ws.onopen = first;
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } onm(m); };
    ws.onclose = () => { ws = null; if (!over) lobby('Connexion perdue. Réessaie !'); };
  };
  const lab = (a, b) => (a >= 3 && b >= 3 ? (a > b ? 'Av' : '40') : ['0', '15', '30', '40'][Math.min(a, 3)]);
  const head = (t) => `<div class="ghd"><b>${t}</b><button class="btn link" id="aq" type="button">✕ Quitter</button></div>`;
  const bindQ = () => { $('#aq').onclick = () => { tx({ t: 'leave' }); close(); }; };
  function lobby(msg) {
    cancelAnimationFrame(raf); st = null; res = null; P.stop();
    ov.innerHTML = head('🏟️ Arène') + `<div class="alob"><p class="amsg">${esc(msg || (friendId ? 'Choisis ton jeu, puis « Inviter des amis » : ton ami sera prévenu !' : 'Choisis ton jeu !'))}</p><div class="agrid">${HUB.map((g) => `<button class="atile" data-g="${g.id}" type="button"><span>${g.e}</span><b>${g.n}</b><small>${g.p}</small></button>`).join('')}</div>
<div class="arow"><input id="acd" maxlength="4" placeholder="CODE" autocapitalize="characters" autocomplete="off" aria-label="Code d’invitation"><button class="btn" id="ajn" type="button">Rejoindre</button></div></div>`;
    bindQ();
    ov.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => modes(b.dataset.g)));
    const jn = () => { const c = $('#acd').value.trim().toUpperCase(); if (c.length !== 4) return toast('Entre le code à 4 lettres de ton ami.'); conn(() => tx({ t: 'join', code: c })); };
    $('#ajn').onclick = jn; $('#acd').onkeydown = (e) => { if (e.key === 'Enter') jn(); };
  }
  function modes(g) {
    const H = HUB.find((x) => x.id === g), t = g === 'tennis';
    ov.innerHTML = head(H.e + ' ' + H.n) + `<div class="alob"><p class="amsg">${esc(H.d)}</p>` +
      (t ? '<div class="arow"><span>🤖 Contre un bot</span><div><button class="btn" data-b="0" type="button">Débutant</button><button class="btn" data-b="1" type="button">Malin</button><button class="btn" data-b="2" type="button">Champion</button></div></div>' : g === 'tennis2' ? '<button class="btn primary" id="abo" type="button">🤖 1 contre 1 bot</button><button class="btn primary" id="abo2" type="button">🤖 2 contre 2 (avec un bot équipier)</button>' : '<button class="btn primary" id="abo" type="button">🤖 Contre des bots</button>') +
      '<button class="btn primary" id="aqk" type="button">⚡ Match rapide (joueurs en ligne)</button><button class="btn primary" id="ain" type="button">💌 Inviter des amis</button><button class="btn" id="abk" type="button">⬅️ Retour</button></div>';
    bindQ(); $('#abk').onclick = () => lobby();
    const go = (mode) => conn(() => tx(t ? { t: mode } : { t: 'party', game: g, mode }));
    ov.querySelectorAll('[data-b]').forEach((b) => (b.onclick = () => conn(() => tx({ t: 'bot', lvl: +b.dataset.b }))));
    if (!t) $('#abo').onclick = () => go(g === 'tennis2' ? 'bots1' : 'bots'); const b2 = $('#abo2'); if (b2) b2.onclick = () => go('bots');
    $('#aqk').onclick = () => go('quick'); $('#ain').onclick = () => go('invite');
  }
  function waiting(c) {
    code = c || ''; const link = location.origin + '/?arene=' + code;
    ov.innerHTML = head('🏟️ Arène') + `<div class="alob"><h2>${code ? '💌 Invite ton ami' : '⚡ Match rapide'}</h2>` +
      (code ? `<p class="amsg">Envoie-lui ce code ou ce lien. Dès qu’il clique, le match commence !</p><div class="acode">${code}</div><button class="btn primary" id="ash" type="button">📤 Partager l’invitation</button>`
        : '<p class="amsg">Recherche d’un adversaire en ligne… Tu peux aussi défier un bot pendant ce temps : annule et choisis-en un.</p><div class="aspin">🎾</div>') +
      (code ? '<button class="btn" id="afr" type="button">👥 Prévenir un ami</button><div id="afl" class="afl"></div>' : '') + '<button class="btn" id="acn" type="button">Annuler</button></div>';
    const inv = (id) => api('friends/invite', 'POST', { id, code }).then((r) => toast(r.message || 'Invitation envoyée !')).catch((e) => toast(e.message));
    if (code && friendId && !invSent) { invSent = true; inv(friendId); }
    const afr = $('#afr'); if (afr) afr.onclick = async () => {
      try { const f = (await api('friends')).friends; $('#afl').innerHTML = f.length ? f.slice(0, 60).map((x) => `<button class="btn" data-fi="${x.id}" type="button">${x.online ? '🟢' : '⚪'} ${esc(x.name)}</button>`).join('') : '<p class="tiny">Tu n’as pas encore d’amis (menu → Amis).</p>';
        $('#afl').querySelectorAll('[data-fi]').forEach((b) => (b.onclick = () => { inv(+b.dataset.fi); b.disabled = true; })); } catch (e) { toast(e.message); }
    };
    bindQ(); $('#acn').onclick = () => { tx({ t: 'leave' }); lobby(); };
    const sh = $('#ash'); if (sh) sh.onclick = async () => {
      const text = `Viens jouer au tennis contre mon Animouz ! Code : ${code}\n${link}`;
      try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
      try { await navigator.clipboard.writeText(text); toast('Invitation copiée ! Colle-la dans un message.'); } catch { toast('Code : ' + code + ' — ' + link); }
    };
  }
  function game() {
    cancelAnimationFrame(raf); res = null; oppAgain = false;
    const W = Math.floor(Math.min(innerWidth - 24, 400, (innerHeight - 150) / AH)), Hc = Math.round(W * AH), dpr = window.devicePixelRatio || 1;
    ov.innerHTML = head('🎾 ' + esc(you.name) + ' <small>contre</small> ' + esc(opp.name)) + `<canvas id="ac"></canvas><p class="ghint">Glisse ton doigt n’importe où sur l’écran</p><div class="gres" id="ares" hidden></div>`;
    bindQ();
    const c = $('#ac'); c.width = W * dpr; c.height = Hc * dpr; c.style.width = W + 'px'; c.style.height = Hc + 'px';
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const mv = (e) => { if (e.target.closest && e.target.closest('button')) return; const r = c.getBoundingClientRect(); myX = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
    ov.style.touchAction = 'none'; ov.addEventListener('pointerdown', mv); ov.addEventListener('pointermove', mv);
    const kd = (e) => { if (e.key === 'ArrowLeft' || e.key === 'q' || e.key === 'a') keys.l = 1; if (e.key === 'ArrowRight' || e.key === 'd') keys.r = 1; };
    const ku = (e) => { if (e.key === 'ArrowLeft' || e.key === 'q' || e.key === 'a') keys.l = 0; if (e.key === 'ArrowRight' || e.key === 'd') keys.r = 0; };
    addEventListener('keydown', kd); addEventListener('keyup', ku);
    cleanups.push(() => { ov.removeEventListener('pointerdown', mv); ov.removeEventListener('pointermove', mv); removeEventListener('keydown', kd); removeEventListener('keyup', ku); });
    let prev = 0;
    const racket = (x, y, col, mine) => {
      const rx = x * W, ry = y * W, w = HW * 2 * W;
      ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(rx, ry + 5, w / 2, 5, 0, 0, 7); ctx.fill();
      const dy = mine ? 1 : -1, px = rx, py = ry + dy * W * .06, pr = W * .05;
      if (mine && pimg) ctx.drawImage(pimg, px - pr * 1.1, py - pr * 1.1, pr * 2.2, pr * 2.2);
      else { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(px, py, pr, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px - pr * .35, py - pr * .15, pr * .22, 0, 7); ctx.arc(px + pr * .35, py - pr * .15, pr * .22, 0, 7); ctx.fill(); ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(px - pr * .32, py - pr * .15, pr * .1, 0, 7); ctx.arc(px + pr * .32, py - pr * .15, pr * .1, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#fff'; ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(rx - w / 2, ry - 5, w, 10, 5); ctx.fill(); ctx.stroke();
    };
    const draw = (now) => {
      if (over || res) return;
      const dt = Math.min(.05, prev ? (now - prev) / 1000 : .016); prev = now; hitFx = Math.max(0, hitFx - dt);
      if (keys.l) myX = Math.max(0, myX - 1.4 * dt); if (keys.r) myX = Math.min(1, myX + 1.4 * dt);
      if (now - sentT > 33 && Math.abs(myX - sentX) > .002) { tx({ t: 'x', x: Math.round(myX * 1000) / 1000 }); sentX = myX; sentT = now; }
      const s = st; let bx = .5, by = AH / 2;
      if (s) { const e = Math.min(.1, (now - stT) / 1000); bx = s.b[0] + s.b[2] * e; by = s.b[1] + s.b[3] * e; if (bx < BR || bx > 1 - BR) bx = Math.min(1 - BR, Math.max(BR, bx)); dispOp += (s.op - dispOp) * .45; dispMe += (s.me - dispMe) * .6; }
      const g = ctx.createLinearGradient(0, 0, 0, Hc); g.addColorStop(0, '#7bc67e'); g.addColorStop(1, '#5fb36a'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, Hc);
      ctx.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 0; i < 8; i += 2) ctx.fillRect(0, i * Hc / 8, W, Hc / 8);
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2.5; const m = W * .05; ctx.strokeRect(m, m, W - 2 * m, Hc - 2 * m);
      ctx.beginPath(); ctx.moveTo(m, Hc * .3); ctx.lineTo(W - m, Hc * .3); ctx.moveTo(m, Hc * .7); ctx.lineTo(W - m, Hc * .7); ctx.moveTo(W / 2, Hc * .3); ctx.lineTo(W / 2, Hc * .7); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(0, Hc / 2 - 3, W, 6); ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let x = 0; x < W; x += 8) ctx.fillRect(x, Hc / 2 - 3, 2, 6);
      racket(dispOp, .12, opp.color || '#8ecae6', false);
      racket(s ? dispMe : myX, AH - .12, you.color || '#ff8fab', true);
      if (s && s.ph !== 'dead') { const r = BR * W; ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(bx * W + 3, by * W + 6, r, r * .6, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#e8f542'; ctx.beginPath(); ctx.arc(bx * W, by * W, r * (1 + hitFx), 0, 7); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(bx * W, by * W, r * .75, .4, 2.4); ctx.stroke(); }
      if (s) {
        ctx.fillStyle = 'rgba(40,24,50,.72)'; ctx.beginPath(); ctx.roundRect(W - 92, Hc / 2 - 38, 84, 76, 12); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = '700 13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('Toi ' + (s.srv ? '🎾' : ''), W - 50, Hc / 2 - 26); ctx.font = '800 20px system-ui'; ctx.fillText(lab(s.pts[0], s.pts[1]) + ' · ' + s.g[0], W - 50, Hc / 2 - 8);
        ctx.font = '700 13px system-ui'; ctx.fillText('Adv. ' + (s.srv ? '' : '🎾'), W - 50, Hc / 2 + 12); ctx.font = '800 20px system-ui'; ctx.fillText(lab(s.pts[1], s.pts[0]) + ' · ' + s.g[1], W - 50, Hc / 2 + 30);
        if (s.ph === 'serve' && s.cd > 0) { ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.font = '800 54px system-ui'; ctx.fillText(Math.ceil(s.cd) > 1 ? '…' : s.srv ? 'Service !' : 'Prêt ?', W / 2, Hc * .42); }
      } else { ctx.fillStyle = '#fff'; ctx.font = '700 18px system-ui'; ctx.textAlign = 'center'; ctx.fillText('Prépare-toi…', W / 2, Hc * .42); }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
  }
  function finish(m) {
    res = m; cancelAnimationFrame(raf); const r = $('#ares'); if (!r) return; r.hidden = false;
    beep(m.win ? SOUNDS.up : SOUNDS.pleurs);
    r.innerHTML = `<h3>${m.win ? '🏆 Victoire !' : '😢 Défaite…'}</h3><div class="gscore">${m.games[0]} – ${m.games[1]} <small>jeux</small></div><p>${m.win ? (m.pvp ? 'Tu gagnes 1 victoire au classement de l’Arène !' : 'Bien joué, tu as battu ' + esc(opp.name) + ' !') : 'Pas grave, la revanche, c’est maintenant !'}</p>
<div class="arow2"><button class="btn primary" id="ar" type="button">🔁 Revanche</button><button class="btn" id="al" type="button">🏟️ Arène</button></div><p id="aagain" class="ghint"></p>`;
    $('#ar').onclick = () => { tx({ t: 'again' }); $('#ar').disabled = true; $('#aagain').textContent = 'En attente de ' + opp.name + '…'; };
    $('#al').onclick = () => { tx({ t: 'leave' }); lobby(); };
    if (oppAgain) $('#aagain').textContent = opp.name + ' veut une revanche !';
    send('vivi/action', { type: 'play', item: itemId || 'arene', score: m.win ? 3 : 1 }, 'play');
  }
  function onm(m) {
    if (over) return;
    if (P.msg(m)) return;
    if (m.t === 'wait') return waiting(m.code);
    if (m.t === 'err') return lobby(m.m);
    if (m.t === 'start') { you = m.you; opp = m.opp; side = m.side; st = null; dispOp = .5; dispMe = .5; myX = .5; sentX = -1; game(); return; }
    if (m.t === 'again') { oppAgain = true; const a = $('#aagain'); if (a) a.textContent = opp.name + ' veut une revanche !'; return; }
    if (m.t === 'gone') return lobby('Ton adversaire a quitté la partie.');
    if (m.t === 'end') return finish(m);
    if (m.t === 's') {
      if (res) return; st = m; stT = performance.now();
      for (const [k, w] of m.ev) { if (k === 'hit') { hitFx = .35; beep([[w ? 520 : 400, .05]]); } else if (k === 'wall') beep([[300, .03]]); else if (k === 'pt') beep(w ? SOUNDS.up.slice(0, 2) : SOUNDS.no); }
    }
  }
  const P = partyUI({ ov, tx, head, bindQ, lobby: (m) => lobby(m), getImg: () => pimg }); cleanups.push(P.stop);
  lobby();
  if (joinCode) conn(() => tx({ t: 'join', code: joinCode }));
}
start();
setTimeout(askNotif, 5000);
})();
