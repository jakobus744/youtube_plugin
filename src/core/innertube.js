import { ytcfg } from './bridge.js'

// aufrufe an youtubes eigene schnittstelle mit der anmeldung der seite, so wie youtube selbst sie stellt

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

async function authHeader() {
  const sid = document.cookie.match(/(?:^|;\s*)(?:SAPISID|__Secure-3PAPISID)=([^;]+)/)?.[1]
  if (!sid) return null
  const ts = Math.floor(Date.now() / 1000)
  const h = hex(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${ts} ${sid} ${location.origin}`)))
  return `SAPISIDHASH ${ts}_${h}`
}

// das gewaehlte konto und der gewaehlte kanal, sonst landet der aufruf beim ersten konto und fremde playlists werden abgelehnt
export function accountHeaders(cfg = ytcfg) {
  const page = cfg('DELEGATED_SESSION_ID')
  return { 'x-goog-authuser': String(Number(cfg('SESSION_INDEX')) || 0), ...(page ? { 'x-goog-pageid': String(page) } : {}) }
}

// fertige anfrage zum spaeteren abschicken, geht damit auch noch beim verlassen der seite
export async function innertubePrepare(path, body) {
  const auth = await authHeader()
  const key = ytcfg('INNERTUBE_API_KEY')
  const context = ytcfg('INNERTUBE_CONTEXT')
  if (!auth || !key || !context) return null
  const url = `/youtubei/v1/${path}?key=${key}&prettyPrint=false`
  const init = {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', authorization: auth, 'x-origin': location.origin, ...accountHeaders() },
    body: JSON.stringify({ context, ...body })
  }
  return async (opts) => {
    const r = await fetch(url, { ...init, ...opts })
    return { ok: r.ok, code: r.status, json: r.ok ? await r.json().catch(() => null) : null }
  }
}

export async function innertubePost(path, body) {
  const send = await innertubePrepare(path, body)
  const r = await send?.()
  return r?.ok ? r.json : false
}
