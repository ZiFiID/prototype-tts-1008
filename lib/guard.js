import { createHash, randomBytes } from 'node:crypto'
import { open, seal, sha, hash } from './sec.js'

export class Fail extends Error {
  constructor(status, code, message, retry) {
    super(message)
    this.status = status
    this.code = code
    this.retry = retry
  }
}

const COOKIE = '__Host-ci_session'
const BOT = /(curl|wget|python|requests|httpx|aiohttp|axios|node-fetch|undici|go-http|okhttp|postman|insomnia|scrapy|libwww|httpclient|headless|phantom|selenium|puppeteer|playwright|spider|crawl)/i
const mem = new Map()
const used = new Set()

const base = () => (process.env.FIREBASE_DB_URL || 'https://bot-database-8e9a2-default-rtdb.firebaseio.com').replace(/\/+$/, '')
const fb = (path) => `${base()}/${path}.json${process.env.FIREBASE_AUTH ? `?auth=${encodeURIComponent(process.env.FIREBASE_AUTH)}` : ''}`

async function bump(path) {
  for (let i = 0; i < 5; i++) {
    const g = await fetch(fb(path), { headers: { 'X-Firebase-ETag': 'true' }, signal: AbortSignal.timeout(3500) })
    if (!g.ok) throw new Error('fb')
    const etag = g.headers.get('etag')
    const cur = Number(await g.json()) || 0
    const p = await fetch(fb(path), { method: 'PUT', headers: { 'if-match': etag, 'Content-Type': 'application/json' }, body: String(cur + 1), signal: AbortSignal.timeout(3500) })
    if (p.ok) return cur + 1
    if (p.status !== 412) throw new Error('fb')
  }
  throw new Error('fb')
}

export async function limit(scope, key, sec, max, message) {
  const bucket = Math.floor(Date.now() / 1000 / sec)
  let n
  try {
    n = await bump(`p1008/rl/${scope}/${key}/${bucket}`)
  } catch {
    const id = `${scope}:${key}:${bucket}`
    n = (mem.get(id) || 0) + 1
    mem.set(id, n)
    if (mem.size > 4000) mem.clear()
  }
  if (n > max) throw new Fail(429, 'rate_limited', message || 'Too many requests. Please wait a moment.', sec - (Math.floor(Date.now() / 1000) % sec))
  return n
}

async function claim(id) {
  const bucket = Math.floor(Date.now() / 600000)
  try {
    const r = await fetch(fb(`p1008/u/${bucket}/${id}`), { method: 'PUT', headers: { 'if-match': 'null_etag', 'Content-Type': 'application/json' }, body: '1', signal: AbortSignal.timeout(3500) })
    if (r.status === 412) return false
    if (r.ok) return true
    throw new Error('fb')
  } catch {
    if (used.has(id)) return false
    used.add(id)
    if (used.size > 4000) used.clear()
    return true
  }
}

export async function sweep() {
  const bucket = Math.floor(Date.now() / 600000) - 3
  await fetch(fb(`p1008/u/${bucket}`), { method: 'DELETE', signal: AbortSignal.timeout(3000) }).catch(() => {})
}

export function ipKey(req) {
  const raw = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim()
  const ip = raw.includes(':') ? raw.split(':').slice(0, 4).join(':') : raw
  return hash(`ip:${ip}`).slice(0, 20)
}

function hostOf(value) {
  try {
    return new URL(value).host
  } catch {
    return ''
  }
}

export function gate(req, method) {
  if (req.method !== method) throw new Fail(405, 'method', 'Method not allowed')
  if (req.headers['x-p1008'] !== '1') throw new Fail(403, 'forbidden', 'Forbidden')
  const ua = String(req.headers['user-agent'] || '')
  if (ua.length < 12 || BOT.test(ua)) throw new Fail(403, 'forbidden', 'Forbidden')
  if (!req.headers['accept-language']) throw new Fail(403, 'forbidden', 'Forbidden')
  const host = String(req.headers.host || '')
  const same = req.headers['sec-fetch-site'] === 'same-origin' || (req.headers.origin && hostOf(req.headers.origin) === host) || (req.headers.referer && hostOf(req.headers.referer) === host)
  if (!same) throw new Fail(403, 'forbidden', 'Forbidden')
  if (method === 'POST' && !String(req.headers['content-type'] || '').includes('application/json')) throw new Fail(415, 'forbidden', 'Forbidden')
}

const uaHash = (req) => sha(String(req.headers['user-agent'] || '')).slice(0, 12)

function cookies(req) {
  const out = {}
  String(req.headers.cookie || '').split(/;\s*/).forEach((part) => {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i)] = part.slice(i + 1)
  })
  return out
}

function readSession(req) {
  const data = open(cookies(req)[COOKIE])
  return data && data.k === 'ss' && data.u === uaHash(req) ? data.s : null
}

export function needSession(req) {
  const sid = readSession(req)
  if (!sid) throw new Fail(401, 'session', 'Session expired. Reconnecting...')
  return sid
}

export function startSession(req, res) {
  const sid = readSession(req) || randomBytes(12).toString('hex')
  const token = seal({ k: 'ss', s: sid, u: uaHash(req) }, 6 * 3600e3)
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=21600`)
  return sid
}

export function issue(sid, difficulty) {
  return seal({ k: 'ch', s: sid, d: difficulty, t: Date.now(), r: randomBytes(6).toString('hex') }, 300e3)
}

export async function redeem(sid, challenge, nonce) {
  const data = open(challenge)
  if (!data || data.k !== 'ch' || data.s !== sid) throw new Fail(403, 'pow', 'Verification failed. Retrying...')
  if (Date.now() - data.t < 700) throw new Fail(429, 'fast', 'Slow down a little.', 1)
  if (!/^\d{1,12}$/.test(String(nonce))) throw new Fail(403, 'pow', 'Verification failed. Retrying...')
  const digest = createHash('sha256').update(`${challenge}:${nonce}`).digest()
  let zeros = 0
  for (const byte of digest) {
    if (byte === 0) {
      zeros += 8
      continue
    }
    zeros += Math.clz32(byte) - 24
    break
  }
  if (zeros < data.d) throw new Fail(403, 'pow', 'Verification failed. Retrying...')
  if (!(await claim(sha(challenge).slice(0, 24)))) throw new Fail(403, 'pow', 'Verification expired. Retrying...')
}

export function fail(res, e) {
  if (e instanceof Fail) {
    if (e.retry) res.setHeader('Retry-After', String(e.retry))
    return res.status(e.status).json({ ok: false, error: e.code, message: e.message, retry_after: e.retry })
  }
  return res.status(500).json({ ok: false, error: 'internal', message: 'Something broke inside the factory.' })
}
