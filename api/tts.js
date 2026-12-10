import { randomBytes } from 'node:crypto'
import { gate, needSession, redeem, limit, ipKey, fail, Fail } from '../lib/guard.js'
import { seal, open } from '../lib/sec.js'
import { up } from '../lib/up.js'
import { makeFx, VOICES } from '../lib/fx.js'

const daily = () => Number(process.env.DAILY_CAP) || 400

function cleanText(value) {
  const text = String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!text) throw new Fail(400, 'text', 'Type something first.')
  if (text.length > 220) throw new Fail(400, 'text', 'Maximum 220 characters.')
  if (/(https?:|www\.|\.com\b|\.gg\b)/i.test(text)) throw new Fail(400, 'text', 'Links are not allowed.')
  return text
}

function mapOut(sid, s, j, ctx, token) {
  if (s === 200 && j && j.ok && /^[a-f0-9]{32}$/.test(String(j.id))) {
    return { ok: true, status: 'done', audio: seal({ k: 'au', s: sid, id: j.id }, 1800e3), ms: j.duration_ms || 0, voice: ctx.n }
  }
  if (s === 202 && j && j.status === 'processing') {
    let job = token
    if (!job) {
      const u = new URL(j.poll_url)
      job = seal({ k: 'jb', s: sid, j: String(j.job), px: u.searchParams.get('px'), ck: u.searchParams.get('ck'), v: ctx.v, n: ctx.n, fx: ctx.fx }, 900e3)
    }
    return { ok: true, status: 'processing', stage: String(j.stage || 'queued'), job, voice: ctx.n }
  }
  if (token && (s >= 500 || s === 429)) return { ok: true, status: 'processing', stage: 'retry', job: token, voice: ctx.n }
  if (s === 429) throw new Fail(429, 'busy', 'The lab is busy right now. Try again shortly.', 10)
  if (s === 400 && j) throw new Fail(400, 'rejected', 'The experiment rejected that phrase.')
  throw new Fail(502, 'upstream', 'The voice machine did not answer. Try again.')
}

async function poll(sid, ip, token) {
  const o = open(token)
  if (!o || o.k !== 'jb' || o.s !== sid) throw new Fail(403, 'job', 'This job is not yours.')
  await limit('p10', sid, 600, 260, 'Polling too fast.')
  await limit('pi10', ip, 600, 520, 'Polling too fast.')
  const r = await up({ job: o.j, px: o.px, ck: o.ck, voice: o.v, wait: 20, ...o.fx }).catch(() => ({ s: 599, j: null }))
  return mapOut(sid, r.s, r.j, { n: o.n }, token)
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  try {
    gate(req, 'POST')
    const sid = needSession(req)
    const ip = ipKey(req)
    const b = req.body && typeof req.body === 'object' ? req.body : {}
    if (b.job) return res.status(200).json(await poll(sid, ip, b.job))
    if (b.website) throw new Fail(400, 'bad_request', 'Request rejected.')
    await redeem(sid, b.ch, b.n)
    await limit('i10', ip, 600, 8, 'Easy there. Too many experiments. Try again in a few minutes.')
    await limit('i1d', ip, 86400, 40, 'Daily limit reached for your connection.')
    await limit('s10', sid, 600, 6, 'Easy there. Too many experiments. Try again in a few minutes.')
    await limit('gh', 'all', 3600, 90, 'The lab is crowded. Try again in a few minutes.')
    await limit('gd', 'all', 86400, daily(), 'The lab reached its daily limit. Come back tomorrow.')
    const text = cleanText(b.text)
    const level = Math.min(3, Math.max(1, Math.floor(Number(b.level)) || 2))
    const seed = Number.isFinite(Number(b.seed)) && Number(b.seed) > 0 ? Number(b.seed) >>> 0 : randomBytes(4).readUInt32BE()
    const key = b.voice === 'p' || b.voice === 'o' ? b.voice : seed % 100 < 62 ? 'p' : 'o'
    const voice = VOICES[key]
    const fx = makeFx(key, level, seed)
    const ctx = { v: voice.id, n: voice.name, fx }
    const r = await up({ text, language: 'en', voice: voice.id, speed: 1, wait: 28, retries: 2, ...fx })
    return res.status(200).json(mapOut(sid, r.s, r.j, ctx, null))
  } catch (e) {
    return fail(res, e)
  }
}
