import { createHmac, createHash, timingSafeEqual } from 'node:crypto'

function secret() {
  return process.env.P1008_SECRET || `fallback-${process.env.VERCEL_PROJECT_ID || 'local'}`
}

export function sign(text) {
  return createHmac('sha256', secret()).update(text).digest('base64url').slice(0, 32)
}

export function hash(text) {
  return createHmac('sha256', secret()).update(`h:${text}`).digest('hex')
}

export function sha(text) {
  return createHash('sha256').update(text).digest('hex')
}

export function seal(data, ttlMs) {
  const body = Buffer.from(JSON.stringify({ ...data, e: Date.now() + ttlMs })).toString('base64url')
  return `${body}.${sign(body)}`
}

export function open(token) {
  if (typeof token !== 'string' || token.length > 4000) return null
  const [body, mac] = token.split('.')
  if (!body || !mac) return null
  const a = Buffer.from(sign(body))
  const b = Buffer.from(mac)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString())
    return data && data.e > Date.now() ? data : null
  } catch {
    return null
  }
}
