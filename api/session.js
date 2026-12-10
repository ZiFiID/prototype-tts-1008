import { gate, ipKey, limit, startSession, issue, sweep, fail } from '../lib/guard.js'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  try {
    gate(req, 'GET')
    const n = await limit('ses', ipKey(req), 600, 40, 'Too many sessions. Please wait a few minutes.')
    const sid = startSession(req, res)
    if (Math.random() < 0.1) await sweep()
    const d = n > 24 ? 18 : n > 12 ? 16 : 14
    return res.status(200).json({ ok: true, ch: issue(sid, d), d })
  } catch (e) {
    return fail(res, e)
  }
}
