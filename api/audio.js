import { gate, needSession, ipKey, limit, fail, Fail } from '../lib/guard.js'
import { open } from '../lib/sec.js'
import { upAudio } from '../lib/up.js'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  try {
    gate(req, 'GET')
    const sid = needSession(req)
    const o = open(String((req.query && req.query.t) || ''))
    if (!o || o.k !== 'au' || o.s !== sid) throw new Fail(403, 'audio', 'This audio is not yours.')
    await limit('a10', sid, 600, 40, 'Too many downloads. Please wait a moment.')
    await limit('ai10', ipKey(req), 600, 80, 'Too many downloads. Please wait a moment.')
    const buf = await upAudio(o.id)
    if (!buf) throw new Fail(404, 'missing', 'The audio is gone. Generate again.')
    res.setHeader('Content-Type', 'audio/mpeg')
    res.setHeader('Content-Length', String(buf.length))
    return res.status(200).send(buf)
  } catch (e) {
    return fail(res, e)
  }
}
