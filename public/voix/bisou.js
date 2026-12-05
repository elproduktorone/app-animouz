let A = null, NB = null;
function kiss(v) {
  A = A || new (window.AudioContext || window.webkitAudioContext)(); A.resume();
  const t0 = A.currentTime + .05;
  if (!NB) { NB = A.createBuffer(1, A.sampleRate, A.sampleRate); const d = NB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const env = (g, at, dur, peak) => { g.gain.setValueAtTime(.0001, t0 + at); g.gain.exponentialRampToValueAtTime(peak, t0 + at + .006); g.gain.exponentialRampToValueAtTime(.0001, t0 + at + dur); };
  const tone = (type, f0, f1, dur, peak, at = 0) => { const o = A.createOscillator(), g = A.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t0 + at); o.frequency.exponentialRampToValueAtTime(f1, t0 + at + dur); env(g, at, dur, peak); o.connect(g); g.connect(A.destination); o.start(t0 + at); o.stop(t0 + at + dur + .02); };
  const noise = (ft, f0, f1, q, dur, peak, at = 0) => { const n = A.createBufferSource(), f = A.createBiquadFilter(), g = A.createGain(); n.buffer = NB; f.type = ft; f.Q.value = q; f.frequency.setValueAtTime(f0, t0 + at); f.frequency.exponentialRampToValueAtTime(f1, t0 + at + dur); env(g, at, dur, peak); n.connect(f); f.connect(g); g.connect(A.destination); n.start(t0 + at, Math.random() * .5); n.stop(t0 + at + dur + .02); };
  if (v === 'A') { noise('bandpass', 800, 2600, 4, .1, .25); tone('sine', 1100, 400, .06, .9, .1); noise('bandpass', 3000, 2500, 1.2, .02, .7, .1); noise('lowpass', 400, 250, 1, .04, .4, .1); }
  else if (v === 'B') { tone('sine', 190, 165, .15, .22); noise('bandpass', 600, 2400, 5, .17, .3, .02); tone('sine', 820, 230, .085, 1, .18); tone('triangle', 1500, 520, .05, .45, .18); noise('bandpass', 2600, 2200, 1.2, .03, .9, .18); noise('lowpass', 350, 200, 1, .07, .7, .18); noise('bandpass', 1700, 800, 7, .06, .3, .235); tone('sine', 380, 260, .05, .25, .25); }
  else if (v === 'C') { noise('bandpass', 900, 2000, 3, .06, .2); tone('sine', 620, 150, .1, 1, .07); tone('triangle', 1200, 380, .06, .5, .07); noise('bandpass', 2200, 1800, 1, .035, 1, .07); noise('lowpass', 300, 150, 1, .09, .9, .07); }
}
