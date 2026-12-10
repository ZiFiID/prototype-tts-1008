const origin = () => (process.env.UPSTREAM_URL || 'https://your-tts-api.vercel.app').replace(/\/+$/, '')

function headers() {
  const h = { 'Content-Type': 'application/json' }
  if (process.env.UPSTREAM_KEY) h.Authorization = `Bearer ${process.env.UPSTREAM_KEY}`
  return h
}

export async function up(body, ms = 50000) {
  const r = await fetch(`${origin()}/tts?json=1`, { method: 'POST', headers: headers(), body: JSON.stringify(body), signal: AbortSignal.timeout(ms) })
  let j = null
  try {
    j = await r.json()
  } catch {}
  return { s: r.status, j }
}

export async function upAudio(id) {
  const h = headers()
  delete h['Content-Type']
  const r = await fetch(`${origin()}/f?id=${id}`, { headers: h, signal: AbortSignal.timeout(30000) })
  if (!r.ok) return null
  return Buffer.from(await r.arrayBuffer())
}
