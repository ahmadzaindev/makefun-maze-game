// Procedural WebAudio: footsteps, keys, the wall-shift alarm and the gate
// chime are all synthesised, so the game ships with zero audio files.
let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

function tone(freq, dur, type, gain, slideTo, delay = 0) {
  if (muted) return;
  const ac = ensure(); if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  step() { tone(190 + Math.random() * 40, 0.05, 'triangle', 0.05, 120); },
  bump() { tone(90, 0.09, 'square', 0.06, 60); },
  key() { tone(880, 0.12, 'sine', 0.14); tone(1318, 0.18, 'sine', 0.12, null, 0.08); },
  warn() { tone(660, 0.1, 'square', 0.07); tone(660, 0.1, 'square', 0.07, null, 0.16); },
  shift() { tone(140, 0.5, 'sawtooth', 0.12, 520); tone(70, 0.5, 'triangle', 0.16, 180); },
  flare() { tone(1200, 0.35, 'sine', 0.12, 2400); },
  caught() { tone(320, 0.35, 'sawtooth', 0.14, 80); },
  gate() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'sine', 0.13, null, i * 0.1)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.28, 'triangle', 0.13, null, i * 0.16)); },
  click() { tone(740, 0.06, 'sine', 0.08); },
};
