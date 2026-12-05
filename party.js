'use strict';
// Parties de l'Arène à 2-4 joueurs : course de labyrinthe, sumo, gloutons. Le serveur arbitre tout.
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIRS = [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]]; // dx, dy, mur de cette case, mur de la voisine
const BOTN = ['Pixel', 'Bulle', 'Choco', 'Nono'], BOTC = ['#8ecae6', '#95d5b2', '#cdb4db', '#ffb703'];
const rnd = Math.random, q = (v) => Math.round(v * 1000) / 1000, cl = (v, a, b) => Math.min(b, Math.max(a, v));
const REC = { maze: 'amaze', sumo: 'sumo', candy: 'candy', tennis2: 'tennis2', quiz: 'quiz' };

function mazeGen(n) {
  const w = new Array(n * n).fill(15), seen = new Array(n * n).fill(false), st = [0]; seen[0] = true;
  const nb = (x, y) => DIRS.map((d, i) => [i, x + d[0], y + d[1]]).filter(([, a, b]) => a >= 0 && b >= 0 && a < n && b < n);
  while (st.length) {
    const c = st[st.length - 1], o = nb(c % n, (c / n) | 0).filter(([, a, b]) => !seen[b * n + a]);
    if (!o.length) { st.pop(); continue; }
    const [i, a, b] = o[(rnd() * o.length) | 0]; w[c] &= ~DIRS[i][2]; w[b * n + a] &= ~DIRS[i][3]; seen[b * n + a] = true; st.push(b * n + a);
  }
  for (let k = 0; k < n * n * .35; k++) { const x = (rnd() * n) | 0, y = (rnd() * n) | 0, o = nb(x, y), [i, a, b] = o[(rnd() * o.length) | 0]; w[y * n + x] &= ~DIRS[i][2]; w[b * n + a] &= ~DIRS[i][3]; }
  return w;
}
function distMap(w, n, g) {
  const d = new Array(n * n).fill(-1), qu = [g]; d[g] = 0;
  for (let h = 0; h < qu.length; h++) { const c = qu[h]; for (let i = 0; i < 4; i++) { if (w[c] & DIRS[i][2]) continue; const k = ((c / n | 0) + DIRS[i][1]) * n + (c % n) + DIRS[i][0]; if (d[k] < 0) { d[k] = d[c] + 1; qu.push(k); } } }
  return d;
}
function mzSet(r, x, y, d, on) { const [dx, dy, f, rv] = DIRS[d], a = x + dx, b = y + dy; if (on) { r.w[y * r.n + x] |= f; r.w[b * r.n + a] |= rv; } else { r.w[y * r.n + x] &= ~f; r.w[b * r.n + a] &= ~rv; } }
function mzPick(r, closed) { const n = r.n; for (let k = 0; k < 40; k++) { const x = (rnd() * n) | 0, y = (rnd() * n) | 0, d = (rnd() * 4) | 0, [dx, dy, f] = DIRS[d], a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= n || b >= n) continue; if (!!(r.w[y * n + x] & f) === closed) return [x, y, d]; } return null; }
function mzPtl(r) { const n = r.n; for (let k = 0; k < 40; k++) { const d = (rnd() * 4) | 0, t = (rnd() * n) | 0, x = d === 1 ? n - 1 : d === 3 ? 0 : t, y = d === 0 ? 0 : d === 2 ? n - 1 : t; if (r.ptl.some((q) => q.x === x && q.y === y && q.d === d) || r.s.some((s) => s.x === x && s.y === y)) continue; r.ptl.push({ x, y, d, t: 0, life: 4 + rnd() * 3 }); return; } }
function mzTele(r, s, p) { // on entre dans un mur bleu, on ressort d'un autre mur bleu
  const o = r.ptl.filter((q) => q !== p), gx = r.g % r.n, gy = (r.g / r.n) | 0, far = o.filter((q) => Math.abs(q.x - gx) + Math.abs(q.y - gy) >= 2), pool = far.length ? far : o; if (!pool.length) return;
  const q = pool[(rnd() * pool.length) | 0]; r.ev.push(['tp', r.s.indexOf(s), q.x, q.y, s.x, s.y]); s.x = q.x; s.y = q.y; s.mt = .2;
}
function mvStep(r, s, d) {
  if (s.mt > 0 || s.fz > 0) return; const D = DIRS[d]; if (!D) return; const nx = s.x + D[0], ny = s.y + D[1];
  if (nx < 0 || ny < 0 || nx >= r.n || ny >= r.n) { const p = r.ptl.find((q) => q.x === s.x && q.y === s.y && q.d === d); if (p) mzTele(r, s, p); return; }
  if (r.w[s.y * r.n + s.x] & D[2]) return;
  s.x = nx; s.y = ny; s.mt = .09;
}
function ghostStep(r) { // le fantôme poursuit le joueur le plus proche
  const n = r.n, g = r.gh, st = g.y * n + g.x, d = new Array(n * n).fill(-1), pv = new Array(n * n).fill(-1), qu = [st]; d[st] = 0;
  for (let h = 0; h < qu.length; h++) { const c = qu[h]; for (let i = 0; i < 4; i++) { if (r.w[c] & DIRS[i][2]) continue; const k = (((c / n) | 0) + DIRS[i][1]) * n + (c % n) + DIRS[i][0]; if (d[k] < 0) { d[k] = d[c] + 1; pv[k] = c; qu.push(k); } } }
  let t = -1, bd = 1e9; r.s.forEach((s) => { const k = s.y * n + s.x; if (s.fz > 0 || d[k] < 0) return; if (d[k] < bd) { bd = d[k]; t = k; } });
  if (t < 0 || t === st) return; while (pv[t] !== st) t = pv[t]; g.x = t % n; g.y = (t / n) | 0;
}
function botStep(r, s) {
  const c = s.y * r.n + s.x, o = []; for (let i = 0; i < 4; i++) if (!(r.w[c] & DIRS[i][2])) o.push(i);
  const dd = (i) => r.dm[(s.y + DIRS[i][1]) * r.n + s.x + DIRS[i][0]]; let b = o[0]; for (const i of o) if (dd(i) < dd(b)) b = i;
  s.mt = 0; mvStep(r, s, rnd() < .12 ? o[(rnd() * o.length) | 0] : b);
}
function botSumo(r, s, i) {
  const m = Math.hypot(s.x, s.y); let tg = null, bd = 9;
  r.s.forEach((o, j) => { if (j !== i && o.al) { const d = Math.hypot(o.x - s.x, o.y - s.y); if (d < bd) { bd = d; tg = o; } } });
  let it = null, id = .55; (r.it || []).forEach((o) => { const dd = Math.hypot(o.x - s.x, o.y - s.y); if (dd < id && Math.hypot(o.x, o.y) < r.R * .7) { id = dd; it = o; } });
  if (it) { s.tx = it.x; s.ty = it.y; } else if (m > r.R * .62 || !tg) { s.tx = 0; s.ty = 0; } else { s.tx = tg.x + (tg.x - s.x) * .3; s.ty = tg.y + (tg.y - s.y) * .3; }
  if (tg && bd < .42 && m < r.R * .6 && s.dc <= 0 && rnd() < s.lv * .02) s.dash = true;
}
const T2H = 1.5, T2R = .028, T2PY = .12;
function t2predict(b, y0) { if (!b.vy) return .5; const t = (y0 - b.y) / b.vy; if (t < 0) return .5; let x = (b.x + b.vx * t) % 2; if (x < 0) x += 2; return x > 1 ? 2 - x : x; }
function t2bot(r, s, i, dt) {
  const t = s.tm, b = r.b, y0 = t === 0 ? T2H - T2PY : T2PY, toward = t === 0 ? b.vy > 0 : b.vy < 0, team = r.tmm[t], home = team.length > 1 ? (s.k ? .7 : .3) : .5;
  let tg = home;
  if (toward) {
    const pr = t2predict(b, y0); let ch = team[0]; team.forEach((j) => { if (Math.abs(r.s[j].x - pr) < Math.abs(r.s[ch].x - pr)) ch = j; });
    if (ch === i) {
      if (!s.err) s.err = (rnd() * 2 - 1) * (.1 - .08 * s.lv); tg = pr + s.err;
      if (!s.pl) s.pl = rnd() < .5 * s.lv ? 1 : -1;
      if (s.pl === 1 && s.tc <= 0 && Math.abs(b.y - y0) < Math.abs(b.vy) * .14) { s.tb = .26; s.tc = 1.1; s.pl = -1; r.ev.push(['sw', i]); }
    }
  } else { s.err = 0; s.pl = 0; }
  const d = tg - s.x, m = (.9 + s.lv * 1.2) * dt; s.x += Math.abs(d) < m ? d : Math.sign(d) * m;
}
function t2point(r, w) { r.ev.push(['pt', w]); endRound(r, w, r.s.map((s) => (s.tm === w ? 1 : 0))); r.t = 1.6; }
function endRound(r, win, pts) { r.s.forEach((s, i) => { s.sc += pts[i] || 0; }); r.win = win; r.sub = 'rd'; r.t = 2.8; }
const ptsOf = (rank, n) => { const p = new Array(n).fill(0); rank.forEach((i, k) => { p[i] = n - 1 - k; }); return p; };

const QZ = [["De quelle couleur est le ciel par beau temps ?","bleu","vert","rouge","jaune","Le ciel est bleu"],["De quelle couleur est l’herbe ?","verte","bleue","rose","noire","L’herbe est verte"],["Que fait le chat ?","Il miaule","Il aboie","Il meugle","Il chante comme un coq","Chat miaule"],["Que fait le chien ?","Il aboie","Il miaule","Il vole","Il pond des œufs","Chien aboie"],["Quel animal fait « meuh » ?","La vache","Le chat","Le cheval","Le mouton","Vache fait meuh"],["Combien de pattes a une araignée ?","8","6","4","10","Une araignée a huit pattes"],["Combien de pattes a un chat ?","4","2","6","8","Un chat a quatre pattes"],["Combien de jours y a-t-il dans une semaine ?","7","5","6","8","Une semaine a sept jours"],["Combien de mois y a-t-il dans une année ?","12","10","11","13","Un an a douze mois"],["Combien de côtés a un triangle ?","3","4","5","6","Un triangle a trois côtés"],["Combien de côtés a un carré ?","4","3","5","6","Un carré a quatre côtés"],["Quelle est la capitale de la France ?","Paris","Lyon","Marseille","Bordeaux","Paris est la capitale de la France"],["Qui fabrique le miel ?","Les abeilles","Les fourmis","Les coccinelles","Les papillons","Les abeilles font du miel"],["Que donne la vache ?","Du lait","Du miel","Des œufs","De la laine","La vache donne du lait"],["Que pond la poule ?","Des œufs","Du lait","Des pommes","Des cailloux","La poule pond des œufs"],["Le soleil est…","une étoile","une planète","un nuage","une lune","Le soleil est une étoile"],["Autour de quoi tourne la Terre ?","Du soleil","De la lune","De Mars","De rien du tout","La Terre tourne autour du soleil"],["Autour de quoi tourne la lune ?","De la Terre","Du soleil","De Jupiter","De rien du tout","La lune tourne autour de la Terre"],["À quelle température l’eau gèle-t-elle ?","0 degré","50 degrés","100 degrés","20 degrés","L’eau gèle à zéro degré"],["À quelle température l’eau bout-elle ?","100 degrés","0 degré","30 degrés","10 degrés","L’eau bout à cent degrés"],["Combien d’heures y a-t-il dans un jour ?","24","12","10","48","Un jour dure vingt-quatre heures"],["Combien de minutes y a-t-il dans une heure ?","60","100","30","24","Une heure dure soixante minutes"],["Combien de couleurs y a-t-il dans l’arc-en-ciel ?","7","3","5","10","Il y a sept couleurs dans l’arc-en-ciel"],["Que devient une chenille ?","Un papillon","Une abeille","Une grenouille","Une fourmi","Les chenilles deviennent des papillons"],["Quel animal a un très long cou ?","La girafe","Le lion","Le chat","Le lapin","Les girafes ont un très long cou"],["Les baleines sont…","des mammifères","des poissons","des oiseaux","des insectes","Les baleines sont des mammifères"],["De quoi les plantes ont-elles besoin pour grandir ?","De lumière","De bonbons","De musique","De télévision","Les plantes ont besoin de lumière"],["Quelle est la couleur du citron ?","Jaune","Bleu","Violet","Noir","Le citron est jaune"],["Quelle est la couleur de la neige ?","Blanche","Rouge","Verte","Orange","La neige est blanche"],["Où vivent les poissons ?","Dans l’eau","Dans les arbres","Sous la terre","Dans le feu","Les poissons vivent dans l’eau"],["Quel fleuve traverse Paris ?","La Seine","La Loire","Le Rhône","La Garonne","La Seine traverse Paris"],["La France est un pays…","d’Europe","d’Asie","d’Afrique","d’Amérique","La France est un pays d’Europe"],["Qui a des plumes ?","Un oiseau","Un chat","Un poisson","Un chien","Un oiseau a des plumes"],["Que fait le cœur ?","Il fait circuler le sang","Il digère","Il respire","Il pense","Le cœur fait circuler le sang"],["Où vivent les manchots ?","Dans le froid","Dans le désert","Dans la jungle","Dans les volcans","Les manchots vivent dans le froid"],["Combien font 2 + 2 ?","4","3","5","22"],["Combien font 5 + 5 ?","10","55","25","15"],["Quel est le plus grand océan ?","Le Pacifique","L’Atlantique","L’océan Indien","L’Arctique"],["Quelle planète est la plus proche du soleil ?","Mercure","Vénus","Mars","Saturne"],["Quel animal est surnommé le roi des animaux ?","Le lion","Le pingouin","Le requin","Le lapin"],["Combien de doigts a une main ?","5","4","6","10"],["Quel gaz respirons-nous pour vivre ?","L’oxygène","Le fer","Le sucre","L’or"],["Quel est le plus grand animal terrestre ?","L’éléphant","La souris","Le chat","Le mouton"],["Quelle saison vient après l’hiver ?","Le printemps","L’été","L’automne","Encore l’hiver"],["Quelle couleur obtient-on en mélangeant du bleu et du jaune ?","Vert","Rouge","Noir","Orange"],["Combien de roues a une voiture ?","4","2","3","6"],["Quel animal donne la laine ?","Le mouton","Le chien","Le poisson","La grenouille"],["Sur quelle planète habitons-nous ?","La Terre","Mars","Jupiter","Neptune"],["Dans quelle langue dit-on « hello » ?","En anglais","En italien","En japonais","En russe"],["Combien de jours a le mois de février, une année normale ?","28","30","31","25"]];
const shuf = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

const QG = QZ.map((z) => () => z).concat(require('./quizbank').gens);
const G = {
  maze: {
    rounds: 3,
    round(r, all) {
      const n = [9, 11, 13][r.rnd]; r.n = n; r.w = mazeGen(n); r.g = (n >> 1) * n + (n >> 1); r.dm = distMap(r.w, n, r.g); r.el = 0;
      const cs = [[0, 0], [n - 1, n - 1], [n - 1, 0], [0, n - 1]];
      r.s.forEach((s, i) => { s.x = s.hx = cs[i][0]; s.y = s.hy = cs[i][1]; s.mt = 0; s.fz = 0; s.bt = 1 + rnd(); });
      r.ptl = []; r.gp = []; r.gt = 2; r.px = 6; mzPtl(r); mzPtl(r);
      r.gh = { x: n >> 1, y: n >> 1, t: 0, grace: 5, st: [.85, .75, .65][r.rnd] };
      all(r, { t: 'pm', n, w: r.w, g: [n >> 1, n >> 1] });
    },
    sim(r, dt) {
      r.el += dt; let win = -1;
      // murs bleus (téléportation) : ils durent peu puis réapparaissent ailleurs ; passages dorés : s'ouvrent au hasard puis se referment
      for (const p of r.ptl) p.t += dt; r.ptl = r.ptl.filter((p) => p.t < p.life); while (r.ptl.length < 2) mzPtl(r);
      r.px -= dt; if (r.px <= 0) { r.px = 4 + rnd() * 5; if (r.ptl.length < 4 && rnd() < .65) mzPtl(r); if (r.ptl.length < 4 && rnd() < .25) mzPtl(r); }
      r.gt -= dt; if (r.gt <= 0) { r.gt = 2 + rnd() * 1.6; if (r.gp.length < Math.max(3, r.n - 2)) { const k = mzPick(r, true); if (k) { mzSet(r, k[0], k[1], k[2], false); r.gp.push({ x: k[0], y: k[1], d: k[2], t: 0, life: 6 + rnd() * 4 }); } } }
      for (const g of r.gp) g.t += dt; for (const g of r.gp.filter((g) => g.t >= g.life)) mzSet(r, g.x, g.y, g.d, true); r.gp = r.gp.filter((g) => g.t < g.life);
      r.s.forEach((s, i) => { s.mt -= dt; s.fz = Math.max(0, s.fz - dt); if (s.bot) { s.bt -= dt; if (s.bt <= 0) { s.bt = .55 - .15 * s.lv + rnd() * .15; botStep(r, s); } } if (win < 0 && s.y * r.n + s.x === r.g) win = i; });
      if (win >= 0) return endRound(r, win, r.s.map((s, i) => (i === win ? 3 : 0)));
      const g = r.gh; if (g.grace > 0) g.grace -= dt; else { g.t += dt; if (g.t >= g.st) { g.t = 0; ghostStep(r); } }
      r.s.forEach((s, i) => { if (s.x === g.x && s.y === g.y && !s.fz) { s.x = s.hx; s.y = s.hy; s.fz = .7; s.mt = 0; r.ev.push(['gh', i]); g.x = r.g % r.n; g.y = (r.g / r.n) | 0; g.t = 0; g.grace = 2; } });
      if (r.el > 75) { let b = 0; r.s.forEach((s, i) => { if (r.dm[s.y * r.n + s.x] < r.dm[r.s[b].y * r.n + r.s[b].x]) b = i; }); endRound(r, b, r.s.map((s, i) => (i === b ? 1 : 0))); }
    },
    input(r, s, m) { if (m.t === 'mv' && r.sub === 'play') mvStep(r, s, m.d | 0); },
    view: (r) => ({ p: r.s.map((s) => [s.x, s.y, s.fz > 0 ? 1 : 0]), gh: [r.gh.x, r.gh.y, r.gh.grace > 0 ? 1 : 0], ptl: r.ptl.map((p) => [p.x, p.y, p.d, q(p.life - p.t)]), gp: r.gp.map((g) => [g.x, g.y, g.d, q(g.life - g.t)]) })
  },
  tennis2: {
    rounds: 99,
    done: (r) => r.s.some((s) => s.sc >= 5),
    round(r) {
      const t = [[], []]; r.s.forEach((s, i) => t[s.tm].push(i)); r.hw = t.map((a) => (a.length > 1 ? .075 : .12));
      t.forEach((a) => a.forEach((i, k) => { const s = r.s[i]; s.x = s.tx = a.length > 1 ? (k ? .7 : .3) : .5; s.k = k; s.tb = 0; s.tc = 0; s.err = 0; s.pl = 0; }));
      if (r.sv === undefined) r.sv = (rnd() * 2) | 0; else r.sv = 1 - r.sv;
      r.tmm = t; r.b = { x: .5, y: T2H / 2, vx: 0, vy: 0, tu: 0 }; r.t = r.rnd === 0 ? 3 : 1.6;
    },
    sim(r, dt) {
      const b = r.b;
      if (!b.vy) { b.vx = (rnd() - .5) * .5; b.vy = (r.sv === 0 ? -1 : 1) * .85; }
      r.s.forEach((s, i) => {
        s.tb = Math.max(0, s.tb - dt); s.tc = Math.max(0, s.tc - dt);
        if (s.bot) t2bot(r, s, i, dt); else { const d = s.tx - s.x, m = 6 * dt; s.x += Math.abs(d) < m ? d : Math.sign(d) * m; }
        s.x = cl(s.x, 0, 1);
      });
      const py = b.y; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < T2R) { b.x = T2R; b.vx = Math.abs(b.vx); r.ev.push(['wall']); } else if (b.x > 1 - T2R) { b.x = 1 - T2R; b.vx = -Math.abs(b.vx); r.ev.push(['wall']); }
      for (const t of [0, 1]) {
        const y0 = t === 0 ? T2H - T2PY : T2PY, dir = t === 0 ? 1 : -1, hw = r.hw[t];
        if (b.vy * dir > 0 && (py - y0) * dir < 0 && (b.y - y0) * dir >= 0) {
          let m = null, bd = 9; r.tmm[t].forEach((i) => { const d = Math.abs(b.x - r.s[i].x); if (d <= hw + T2R && d < bd) { bd = d; m = r.s[i]; } });
          if (!m) continue;
          const tu = m.tb > 0; if (tu) m.tb = 0;
          b.vy = -dir * (tu ? 2.5 : Math.min(1.7, Math.abs(b.vy) * 1.06 + .02)); b.vx = cl(((b.x - m.x) / hw) * .6 + b.vx * .3, -.95, .95); b.y = y0 - dir * .001; b.tu = tu ? 1 : 0;
          r.ev.push(['hit', r.s.indexOf(m), tu ? 1 : 0]); return;
        }
      }
      if (b.y > T2H + .08) return t2point(r, 1); if (b.y < -.08) return t2point(r, 0);
    },
    input(r, s, m) {
      if (m.t === 'x') s.tx = cl(m.x, 0, 1);
      else if (m.t === 'dash' && s.tc <= 0) { s.tb = .26; s.tc = 1.1; r.ev.push(['sw', r.s.indexOf(s)]); }
    },
    view: (r) => ({ b: [q(r.b.x), q(r.b.y), q(r.b.vx), q(r.b.vy), r.b.tu], p: r.s.map((s) => [q(s.x), s.tb > 0 ? 1 : 0, q(s.tc)]), hw: r.hw, sv: r.sv })
  },
  sumo: {
    rounds: 3,
    round(r) {
      r.R = 1; r.out = []; r.el = 0; r.it = []; r.sp = 3; r.ic = 0; r.io = -1; const n = r.s.length;
      r.s.forEach((s, i) => { const a = i * 2 * Math.PI / n + Math.PI / 2; s.x = Math.cos(a) * .5; s.y = Math.sin(a) * .5; s.vx = s.vy = 0; s.tx = s.x; s.ty = s.y; s.al = true; s.dc = 0; s.dash = false; s.dm = 0; s.ds = 0; s.big = 0; s.sh = 0; });
    },
    sim(r, dt) {
      r.el += dt; r.R = r.el < 4 ? 1 : Math.max(.4, 1 - (r.el - 4) * .0125); const A = r.s;
      A.forEach((s, i) => {
        if (!s.al) return; if (s.bot) botSumo(r, s, i); s.dc = Math.max(0, s.dc - dt); s.ds = Math.max(0, (s.ds || 0) - dt); s.big = Math.max(0, (s.big || 0) - dt); s.sh = Math.max(0, (s.sh || 0) - dt);
        { const tm = Math.hypot(s.tx, s.ty), lim = r.R * .66; if (tm > lim) { s.tx *= lim / tm; s.ty *= lim / tm; } } // on ne se jette jamais tout seul dans le vide
        const dx = s.tx - s.x, dy = s.ty - s.y, d = Math.hypot(dx, dy);
        if (d > .02) { const k = Math.min(1, d / .3) * 3.4 / d * (r.ic > 0 && r.io !== i ? .5 : 1); s.vx += dx * k * dt; s.vy += dy * k * dt; }
        if (s.dash && s.dc <= 0) {
          let ux = dx, uy = dy, m = d; if (m < .05) { ux = s.vx; uy = s.vy; m = Math.hypot(ux, uy); }
          if (m < .15) { let bo = null, bd = 9; A.forEach((o, j) => { if (j !== i && o.al) { const dd = Math.hypot(o.x - s.x, o.y - s.y); if (dd < bd) { bd = dd; bo = o; } } }); if (bo) { ux = bo.x - s.x; uy = bo.y - s.y; m = bd; } } // sans direction : vise le rival le plus proche
          if (m > .001) { s.vx += ux / m * 1.9; s.vy += uy / m * 1.9; s.dc = 1.4; s.ds = .4; r.ev.push(['dash', i]); }
        }
        s.dash = false; const f = Math.max(0, 1 - (r.ic > 0 && r.io !== i ? .35 : d <= .06 && !s.bot ? 3.5 : 1.5) * dt); s.vx *= f; s.vy *= f;
        const sp = Math.hypot(s.vx, s.vy), cap = Math.min(3, 1.9 + (s.dm || 0) / 110); if (sp > cap) { s.vx *= cap / sp; s.vy *= cap / sp; }
        s.x += s.vx * dt; s.y += s.vy * dt;
      });
      for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
        const a = A[i], b = A[j]; if (!a.al || !b.al) continue;
        let dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy); if (d >= .22 || d === 0) continue;
        dx /= d; dy /= d; const ov = (.22 - d) / 2; a.x -= dx * ov; a.y -= dy * ov; b.x += dx * ov; b.y += dy * ov;
        const rv = (a.vx - b.vx) * dx + (a.vy - b.vy) * dy;
        if (rv > 0) {
          const fa = a.sh > 0 ? 0 : a.big > 0 ? .5 : 1, fb = b.sh > 0 ? 0 : b.big > 0 ? .5 : 1, k = (rv + .25) * .9;
          const ma = Math.min(3, 1 + (a.dm || 0) / 120) * (b.ds > 0 ? 1.25 : 1) * (b.big > 0 ? 1.5 : 1) * (a.bot ? 1 : .9) * fa, mb = Math.min(3, 1 + (b.dm || 0) / 120) * (a.ds > 0 ? 1.25 : 1) * (a.big > 0 ? 1.5 : 1) * (b.bot ? 1 : .9) * fb;
          a.dm = Math.min(300, (a.dm || 0) + (3 + rv * 5 + (b.ds > 0 ? 8 : 0)) * (a.bot ? 1 : .85) * fa); b.dm = Math.min(300, (b.dm || 0) + (3 + rv * 5 + (a.ds > 0 ? 8 : 0)) * (b.bot ? 1 : .85) * fb);
          a.vx -= dx * k * ma; a.vy -= dy * k * ma; b.vx += dx * k * mb; b.vy += dy * k * mb; r.ev.push(['hit', i, j]);
        }
      }
      r.ic = Math.max(0, (r.ic || 0) - dt); r.sp -= dt; // objets bonus
      if (r.sp <= 0 && r.it.length < 2 && r.el > 2) { r.sp = 5 + rnd() * 2; const an = rnd() * 6.283, dd = rnd() * r.R * .55; r.it.push({ x: Math.cos(an) * dd, y: Math.sin(an) * dd, k: (rnd() * 4) | 0, l: 12 }); }
      r.it.forEach((o) => { o.l -= dt; }); r.it = r.it.filter((o) => o.l > 0 && Math.hypot(o.x, o.y) < r.R * .95);
      r.it = r.it.filter((o) => {
        const w = A.findIndex((s) => s.al && Math.hypot(s.x - o.x, s.y - o.y) < .17); if (w < 0) return true;
        const s = A[w]; r.ev.push(['pick', w, o.k]);
        if (o.k === 0) s.big = 7; else if (o.k === 1) s.sh = 4.5; else if (o.k === 2) { r.ic = 4; r.io = w; }
        else { r.ev.push(['boom', q(s.x), q(s.y)]); A.forEach((e, j) => { if (j === w || !e.al || e.sh > 0) return; const ex = e.x - s.x, ey = e.y - s.y, ed = Math.hypot(ex, ey); if (ed > .85 || ed === 0) return; const pw = 2.3 * (1 + (e.dm || 0) / 200); e.vx += ex / ed * pw; e.vy += ey / ed * pw; e.dm = Math.min(300, (e.dm || 0) + 15); }); }
        return false;
      });
      A.forEach((s, i) => { if (s.al && Math.hypot(s.x, s.y) > r.R) { s.al = false; r.out.push(i); r.ev.push(['fall', i]); } });
      if (A.filter((s) => s.al).length <= 1) { const last = A.findIndex((s) => s.al), rank = (last >= 0 ? [last] : []).concat(r.out.slice().reverse()); endRound(r, rank[0], ptsOf(rank, A.length)); }
    },
    input(r, s, m) {
      if (r.sub !== 'play' || !s.al) return;
      if (m.t === 'x') { s.tx = cl(m.x, -1.4, 1.4); s.ty = cl(m.y, -1.4, 1.4); } else if (m.t === 'dash') s.dash = true;
    },
    view: (r) => ({ R: q(r.R), w: r.el < 4 ? q(4 - r.el) : 0, ic: q(r.ic || 0), it: (r.it || []).map((o) => [q(o.x), q(o.y), o.k]), p: r.s.map((s) => [q(s.x), q(s.y), s.al ? 1 : 0, q(s.dc), Math.round(s.dm || 0), (s.big > 0 ? 1 : 0) + (s.sh > 0 ? 2 : 0)]) })
  },
  quiz: {
    rounds: 8,
    round(r) {
      if (!r.order || r.rnd === 0) r.order = shuf(QG.map((_, i) => i));
      const z = QG[r.order[r.rnd % r.order.length]](), cs = shuf(z.slice(1, 5).map((t, i) => [t, i === 0]));
      r.q = { t: z[0], c: cs.map((x) => x[0]), a: cs.findIndex((x) => x[1]), f: z[5] || '' }; r.el = 0;
      r.s.forEach((s) => {
        s.ans = -1; s.at = 1.6 + rnd() * 4.6; s.pts = 0; s.nl = 0;
        const known = !!(s.kn && r.q.f && s.kn.has(r.q.f)), pc = s.bot ? .35 + .4 * (s.lv || .5) : known ? .95 : .3 + Math.min(.4, (s.vl || 1) * .025);
        const wr = [0, 1, 2, 3].filter((i) => i !== r.q.a); s.pick = rnd() < pc ? r.q.a : wr[(rnd() * 3) | 0];
      });
    },
    sim(r, dt) {
      r.el += dt; r.s.forEach((s) => { if (s.ans < 0 && r.el >= s.at) { s.ans = s.pick; s.ta = r.el; } });
      if (!r.s.every((s) => s.ans >= 0)) return;
      let fi = -1; r.s.forEach((s, i) => { if (s.ans === r.q.a && (fi < 0 || s.ta < r.s[fi].ta)) fi = i; });
      const pts = r.s.map((s, i) => (s.ans === r.q.a ? 1 + (i === fi ? 1 : 0) : 0)); r.s.forEach((s, i) => { s.pts = pts[i]; });
      r.s.forEach((s) => { if (s.p && r.q.f && s.kn && !s.kn.has(r.q.f)) { s.kn.add(r.q.f); s.nl = 1; if (r.learn) r.learn(s, r.q.f); } });
      endRound(r, fi, pts); r.t = 3.6;
    },
    input() {},
    view: (r) => (r.q ? { q: r.q.t, c: r.q.c, n: r.rnd + 1, N: 8, k: r.sub === 'rd' ? r.q.a : -1, p: r.s.map((s) => [s.ans >= 0 ? 1 : 0, r.sub === 'rd' ? s.ans : -1, r.sub === 'rd' ? s.pts : 0, r.sub === 'rd' ? (s.nl || 0) : 0]), f: r.sub === 'rd' ? r.q.f : '' } : { n: 1, N: 8, p: [] })
  },
  candy: {
    rounds: 1,
    round(r) {
      r.tl = 45; r.it = []; r.sp = 0;
      r.s.forEach((s, i) => { s.x = [.25, .75, .25, .75][i]; s.y = [.35, 1.05, 1.05, .35][i]; s.tx = s.x; s.ty = s.y; s.bo = 0; s.bt = 0; s.sc = 0; });
    },
    sim(r, dt) {
      r.tl -= dt; r.sp -= dt;
      if (r.sp <= 0 && r.it.length < 12) { r.sp = .4; const u = rnd(); r.it.push({ x: .08 + rnd() * .84, y: .08 + rnd() * 1.24, k: u < .6 ? 0 : u < .72 ? 1 : u < .9 ? 2 : 3, l: 9 }); }
      r.it.forEach((o) => { o.l -= dt; }); r.it = r.it.filter((o) => o.l > 0);
      r.s.forEach((s, i) => {
        s.bo = Math.max(0, s.bo - dt);
        if (s.bot) { s.bt -= dt; if (s.bt <= 0) { s.bt = .3; let bo = null, bs = 1e9; r.it.forEach((o) => { if (o.k === 2) return; const d = Math.hypot(o.x - s.x, o.y - s.y) / (o.k === 1 ? 2.5 : 1); if (d < bs) { bs = d; bo = o; } }); if (bo) { s.tx = bo.x; s.ty = bo.y; } } }
        const dx = s.tx - s.x, dy = s.ty - s.y, d = Math.hypot(dx, dy), sp = (s.bo > 0 ? .95 : .62) * (s.bot ? s.lv + .15 : 1);
        if (d > .01) { const m = Math.min(d, sp * dt); s.x += dx / d * m; s.y += dy / d * m; }
        r.it = r.it.filter((o) => {
          if (Math.hypot(o.x - s.x, o.y - s.y) > .09) return true;
          if (o.k === 0) s.sc += 1; else if (o.k === 1) s.sc += 3; else if (o.k === 2) s.sc = Math.max(0, s.sc - 2); else s.bo = 4;
          r.ev.push(['eat', i, o.k]); return false;
        });
      });
      if (r.tl <= 0) { let b = 0; r.s.forEach((s, i) => { if (s.sc > r.s[b].sc) b = i; }); endRound(r, b, []); }
    },
    input(r, s, m) { if (m.t === 'x' && r.sub === 'play') { s.tx = cl(m.x, 0, 1); s.ty = cl(m.y, 0, 1.4); } },
    view: (r) => ({ tl: q(Math.max(0, r.tl)), p: r.s.map((s) => [q(s.x), q(s.y), s.bo > 0 ? 1 : 0]), it: r.it.map((o) => [q(o.x), q(o.y), o.k]) })
  }
};

module.exports = function party({ pool, send, leave }) {
  const rooms = new Map();
  const newCode = () => { for (;;) { let c = ''; for (let i = 0; i < 4; i++) c += ALPHA[(rnd() * 24) | 0]; if (!rooms.has(c)) return c; } };
  const humans = (r) => r.s.filter((s) => s.p);
  const all = (r, o) => humans(r).forEach((s) => send(s.p, o));
  const err = (p, m) => send(p, { t: 'perr', m });
  function lobbyMsg(r) {
    const base = { t: 'lobby', code: r.code, game: r.game, max: 4, pub: r.pub, auto: r.auto === null ? 0 : Math.ceil(r.auto), players: r.s.map((s) => ({ name: s.name, color: s.color, bot: !!s.bot, tm: s.tm })), host: r.s.indexOf(r.host) };
    humans(r).forEach((s) => send(s.p, Object.assign({ me: r.s.indexOf(s) }, base)));
  }
  const nextTm = (r) => { const c = [0, 0]; r.s.forEach((s) => { c[s.tm || 0]++; }); return c[0] <= c[1] ? 0 : 1; };
  function addHuman(r, p) { const s = { p, name: p.name, color: p.color, bot: false, sc: 0, tm: r.game === 'tennis2' ? nextTm(r) : 0 }; r.s.push(s); p.pr = r; p.slot = s; return s; }
  function addBot(r) { const i = r.s.length; r.s.push({ p: null, bot: true, name: BOTN[i % 4] + ' 🤖', color: BOTC[i % 4], sc: 0, lv: .5 + rnd() * .35, tm: r.game === 'tennis2' ? nextTm(r) : 0 }); }
  const learn = (s, f) => { // le quiz apprend à l'Animouz : le fait est ajouté à sa mémoire
    pool.query("INSERT INTO memories(user_id,text) SELECT $1::int, $2::text WHERE NOT EXISTS (SELECT 1 FROM memories WHERE user_id=$1::int AND text=$2::text) AND (SELECT count(*) FROM memories WHERE user_id=$1::int)<1000", [s.p.uid, 'Il connaît : ' + f]).catch((e) => console.error('quiz learn', e.message));
  };
  function create(p, game, pub) {
    const r = { code: newCode(), game, pub, s: [], learn, ph: 'lobby', sub: '', auto: null, tk: 0, lt: 1, rnd: 0, t: 0, ev: [], win: -1, h0: 0 };
    rooms.set(r.code, r); r.host = addHuman(r, p); return r;
  }
  function startRound(r) { r.sub = 'cd'; r.t = 3; r.win = -1; r.ev = []; G[r.game].round(r, all); }
  function t2balance(r) { for (const t of [0, 1]) if (!r.s.some((s) => s.tm === t)) { const big = r.s.filter((s) => s.tm === 1 - t); (big.filter((s) => s.bot)[0] || big[big.length - 1]).tm = t; } r.sv = undefined; }
  async function loadKnow(r) {
    for (const s of humans(r)) {
      if (!s.p) continue; s.vl = 1; s.kn = new Set();
      try {
        const a = await pool.query('SELECT level FROM vivis WHERE user_id=$1', [s.p.uid]); s.vl = a.rows[0] ? a.rows[0].level : 1;
        const m = await pool.query("SELECT text FROM memories WHERE user_id=$1 AND text LIKE 'Il connaît : %'", [s.p.uid]); s.kn = new Set(m.rows.map((x) => x.text.slice(13)));
      } catch (e) { console.error('quiz know', e.message); }
    }
  }
  function start(r) {
    r.ph = 'play'; r.rnd = 0; r.auto = null; r.h0 = humans(r).length; r.s.forEach((s) => { s.sc = 0; s.again = false; });
    if (r.game === 'tennis2') t2balance(r);
    const players = r.s.map((s) => ({ name: s.name, color: s.color, bot: !!s.bot, tm: s.tm }));
    humans(r).forEach((s) => send(s.p, { t: 'pstart', game: r.game, me: r.s.indexOf(s), players }));
    if (r.game === 'quiz') loadKnow(r).then(() => { if (r.ph === 'play' && r.sub === '' && humans(r).length) startRound(r); }); else startRound(r);
  }
  async function finish(r) {
    r.ph = 'over'; const rank = r.s.map((s, i) => i).sort((a, b) => r.s[b].sc - r.s[a].sc || a - b); r.s.forEach((s) => { s.again = false; });
    const t2 = r.game === 'tennis2', wt = r.s[rank[0]].tm, pvp = t2 ? r.s.some((s) => s.p && s.tm === 0) && r.s.some((s) => s.p && s.tm === 1) : r.h0 >= 2; all(r, { t: 'pend', game: r.game, rank, sc: r.s.map((s) => s.sc), pvp, wt });
    for (const w of t2 ? r.s.filter((s) => s.p && s.tm === wt) : [r.s[rank[0]]]) if (pvp && w.p) { try { await pool.query('INSERT INTO game_scores(user_id,game,best,plays) VALUES($1,$2,1,1) ON CONFLICT (user_id,game) DO UPDATE SET best=game_scores.best+1, plays=game_scores.plays+1, updated_at=now()', [w.p.uid, REC[r.game]]); } catch (e) { console.error('party score', e.message); } }
    try { // pieces : duel = 1 piece prise au perdant ; contre le robot = 1 piece offerte au gagnant
      const CO = require('./coins'), wins = (t2 ? r.s.filter((s) => s.p && s.tm === wt) : [r.s[rank[0]]]).filter((s) => s.p);
      if (pvp) {
        const los = r.s.filter((s) => s.p && !wins.includes(s)), got = new Map();
        for (let i = 0; i < los.length && wins.length; i++) { const w = wins[i % wins.length]; if (await CO.transfer(pool, los[i].p.uid, w.p.uid)) { got.set(w, (got.get(w) || 0) + 1); send(los[i].p, { t: 'pcoin', n: -1 }); } }
        got.forEach((n, w) => send(w.p, { t: 'pcoin', n }));
      } else for (const w of wins) { const cg = await CO.award(pool, w.p.uid, 1, 'bot:' + r.game, { cool: 0 }); if (cg.gained) send(w.p, { t: 'pcoin', n: cg.gained }); }
    } catch (e) { console.error('pieces duel', e.message); }
  }
  function leaveP(p) {
    const r = p.pr; if (!r) return; const s = p.slot; p.pr = null; p.slot = null;
    if (r.ph === 'lobby') r.s.splice(r.s.indexOf(s), 1); else { s.p = null; s.bot = true; s.lv = .6; s.name += ' 🤖'; }
    if (r.ph === 'play' && r.h0 >= 2) { const o = humans(r).find((x) => x.tm !== s.tm) || (r.game === 'tennis2' ? null : humans(r)[0]); if (o) require('./coins').transfer(pool, p.uid, o.p.uid).then((ok) => { if (ok) { send(p, { t: 'pcoin', n: -1 }); send(o.p, { t: 'pcoin', n: 1 }); } }).catch(() => {}); }
    if (!humans(r).length) { rooms.delete(r.code); return; }
    if (r.host === s) r.host = humans(r)[0];
    if (r.ph === 'lobby') lobbyMsg(r);
  }
  function onMsg(p, m) {
    if (m.t === 'party') {
      const g = G[m.game]; if (!g) return true; leave(p);
      if (m.mode === 'quick') {
        let r = [...rooms.values()].find((x) => x.pub && x.game === m.game && x.ph === 'lobby' && x.s.length < 4);
        if (r) addHuman(r, p); else r = create(p, m.game, true);
        lobbyMsg(r); return true;
      }
      const r = create(p, m.game, false);
      if (m.mode === 'bots1') { addBot(r); start(r); } else if (m.mode === 'bots') { while (r.s.length < (m.game === 'tennis2' ? 4 : 3)) addBot(r); start(r); } else lobbyMsg(r);
      return true;
    }
    if (m.t === 'join') {
      const r = rooms.get(String(m.code || '').toUpperCase().slice(0, 4)); if (!r) return false;
      if (r.ph !== 'lobby') { err(p, 'La partie a déjà commencé.'); return true; }
      if (r.s.length >= 4) { err(p, 'Ce salon est complet.'); return true; }
      if (r.s.some((s) => s.p && s.p.uid === p.uid)) { err(p, 'C’est ton propre code ! Envoie-le à un ami.'); return true; }
      leave(p); addHuman(r, p); lobbyMsg(r); return true;
    }
    const r = p.pr, s = p.slot; if (!r) return false;
    if (m.t === 'addbot') { if (r.ph === 'lobby' && r.host === s && r.s.length < 4) { addBot(r); lobbyMsg(r); } return true; }
    if (m.t === 'go') { if (r.ph === 'lobby' && r.host === s) { if (r.s.length < 2) err(p, 'Il faut au moins 2 joueurs : ajoute un bot !'); else start(r); } return true; }
    if (m.t === 'team') { if (r.ph === 'lobby' && r.game === 'tennis2' && r.s.filter((o) => o.tm === 1 - s.tm).length < 2) { s.tm = 1 - s.tm; lobbyMsg(r); } return true; }
    if (m.t === 'again') { if (r.ph !== 'over') return true; s.again = true; if (humans(r).every((h) => h.again)) start(r); else all(r, { t: 'again' }); return true; }
    if (r.ph === 'play') { if (m.t === 'x') { m.x = Number(m.x); m.y = Number(m.y); if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) return true; } G[r.game].input(r, s, m); return true; }
    return false;
  }
  function tick(dt) {
    for (const r of rooms.values()) {
      if (r.ph === 'lobby') {
        const hn = humans(r).length;
        if (r.pub && hn >= 2 && r.auto === null) r.auto = 8; if (hn < 2) r.auto = null;
        if (r.auto !== null) { r.auto -= dt; if (r.auto <= 0 || r.s.length >= 4) { start(r); continue; } if ((r.lt -= dt) <= 0) { r.lt = 1; lobbyMsg(r); } }
      } else if (r.ph === 'play') {
        if (r.sub === 'cd') { r.t -= dt; if (r.t <= 0) { r.sub = 'play'; r.t = 0; } } else if (r.sub === 'play') G[r.game].sim(r, dt);
        else if (r.sub === 'rd') { r.t -= dt; if (r.t <= 0) { r.rnd++; if (G[r.game].done ? G[r.game].done(r) : r.rnd >= G[r.game].rounds) { finish(r); continue; } startRound(r); } }
        if (++r.tk % 2 === 0) { all(r, Object.assign({ t: 'ps', sub: r.sub, cd: q(Math.max(0, r.t)), rnd: r.rnd, win: r.win, sc: r.s.map((s) => s.sc), ev: r.ev }, G[r.game].view(r))); r.ev = []; }
      }
    }
  }
  return { onMsg, leave: leaveP, tick };
};
module.exports.FACTS = QG.map((g) => g()[5]).filter(Boolean);
module.exports.TIER = require('./quizbank').TIER;
