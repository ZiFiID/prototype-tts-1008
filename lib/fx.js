export const VOICES = {
  p: { id: 1497577, name: 'Prototype' },
  o: { id: 721295, name: 'Ollie' }
}

const EASES = ['smooth', 'smooth', 'smooth', 'linear', 'ease_out', 'step']
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const rd = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n

function prng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pitchCurve(f, count, base, step, lo, hi, spike, chance) {
  const span = 96 / count
  const keys = []
  let v = base
  for (let i = 0; i < count; i++) {
    const t = i === 0 ? 0 : clamp(i * span + (f() - 0.5) * span * 0.8, 2, 96)
    v = clamp(v + (f() * 2 - 1) * step, lo, hi)
    if (i > 0 && f() < chance) {
      const jump = (f() < 0.5 ? -1 : 1) * (spike[0] + f() * (spike[1] - spike[0]))
      keys.push([`${rd(t, 1)}%`, rd(clamp(v + jump, lo, hi)), 'step'])
      keys.push([`${rd(Math.min(t + 1.5 + f() * 3, 98), 1)}%`, rd(v), 'step'])
    } else {
      keys.push([`${rd(t, 1)}%`, rd(v), i === 0 ? 'linear' : EASES[Math.floor(f() * EASES.length)]])
    }
  }
  keys.push(['end', rd(clamp(v + (f() * 2 - 1) * step, lo, hi)), 'smooth'])
  return keys
}

export function makeFx(voice, level, seed) {
  const f = prng(seed)
  const L = clamp(level, 1, 3) - 1
  const proto = voice === 'p'
  const base = proto ? -2.6 + f() * 3.8 : -4.4 + f() * 3.8
  const fx = {
    pitch_curve: pitchCurve(f, [4, 6, 9][L], base, [1.2, 2.2, 3.4][L], proto ? -9 : -11, proto ? 5 : 3, [3, 5, 8], [0.04, 0.13, 0.26][L]),
    tempo_curve: [['0%', rd(0.95 + f() * 0.09, 3), 'linear'], ['50%', rd(0.9 + f() * 0.12, 3), 'smooth'], ['end', rd(0.9 + f() * 0.1, 3), 'smooth']],
    volume_curve: [['0%', rd(0.95 + f() * 0.2), 'linear'], ['35%', rd(0.85 + f() * 0.4), 'smooth'], ['70%', rd(0.8 + f() * 0.5), 'smooth'], ['end', rd(0.8 + f() * 0.3), 'smooth']],
    highpass: Math.round(70 + f() * 40),
    lowpass: Math.round(7500 + f() * 4000),
    bass: rd(f() * 3, 1),
    mid: rd(1.5 + f() * 3.5, 1),
    treble: rd(1 + f() * 4, 1),
    distortion: rd((0.6 + f() * 0.4) * [0.05, 0.12, 0.24][L]),
    chorus: rd((0.7 + f() * 0.3) * [0.25, 0.42, 0.6][L]),
    reverb: rd(0.12 + f() * 0.2),
    gain_db: rd(2 + f() * 2, 1),
    normalize: true
  }
  if (f() < 0.6) fx.formant = true
  if (f() < [0.12, 0.3, 0.5][L]) {
    fx.echo = rd(0.1 + f() * 0.15)
    fx.echo_delay = Math.round(70 + f() * 100)
  }
  if (L > 0 && f() < 0.35) {
    const a = rd(15 + f() * 70, 1)
    fx.cut = [[`${a}%`, `${rd(a + 0.9 + f() * 0.8, 1)}%`]]
  }
  return fx
}
