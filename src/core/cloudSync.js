import { store } from './store.js'

// profile ueber nextcloud abgleichen, webdav datei ytx/profiles.json im eigenen konto
// das app passwort bleibt auf dem geraet und steht nie im export

export const CLOUD_DEFAULT_URL = 'http://pi.tail5f332e.ts.net:8181'

export function cloudConfig() {
  const c = store.settings.cloud || {}
  return { url: c.url || CLOUD_DEFAULT_URL, user: c.user || '', pass: c.pass || '' }
}

export function cloudReady() {
  const c = cloudConfig()
  return !!(c.url && c.user && c.pass)
}

function davBase(c) {
  return `${c.url.replace(/\/+$/, '')}/remote.php/dav/files/${encodeURIComponent(c.user)}/ytx`
}

function request(method, url, c, body, extra = {}) {
  return new Promise((resolve, reject) => {
    if (typeof GM_xmlhttpRequest !== 'function') return reject(new Error('GM_xmlhttpRequest nicht verfügbar'))
    const headers = { Authorization: `Basic ${btoa(unescape(encodeURIComponent(`${c.user}:${c.pass}`)))}` }
    if (body != null) headers['Content-Type'] = 'application/json'
    Object.assign(headers, extra)
    GM_xmlhttpRequest({
      url,
      method,
      headers,
      // ohne inhalt gar kein data, sonst schickt der manager "null" und nextcloud meldet 415
      ...(body != null ? { data: body } : {}),
      timeout: 20000,
      // ohne browser cookies, sonst lehnt nextcloud bei angemeldeter websitzung mit 401 ab
      anonymous: true,
      onload: (r) => resolve({ status: r.status, text: r.responseText }),
      onerror: () => reject(new Error('Server nicht erreichbar (VPN/Tailscale an?)')),
      ontimeout: () => reject(new Error('Zeitüberschreitung'))
    })
  })
}

// app passwoerter aus nextcloud: fuenf gruppen zu fuenf zeichen
const APP_PASS = /^[a-z0-9]{5}(-[a-z0-9]{5}){4}$/i

export function cloudError(status, pass = cloudConfig().pass) {
  if (status === 401) {
    const odd = pass && !APP_PASS.test(pass) ? `. Gespeichert sind ${pass.length} Zeichen, ein App-Passwort hat 29` : ''
    return `Nextcloud lehnt Benutzer oder App-Passwort ab${odd}`
  }
  if (status === 429) return 'Nextcloud sperrt die Anmeldung nach zu vielen Fehlversuchen für etwa 30 Minuten'
  return `HTTP ${status}`
}

const fail = (r) => new Error(cloudError(r.status))

// nach einer ablehnung pausiert der automatische abgleich, sonst sperrt nextcloud das geraet
function noteLogin(status) {
  const bad = status === 401
  if (!bad && (status < 200 || status >= 300) && status !== 405) return
  if (!!store.settings.cloud?.rejected !== bad) store.updateSettings((s) => ((s.cloud ||= {}).rejected = bad))
}

// webdav aufruf relativ zum ytx ordner im nextcloud konto, fuer den verlaufsabgleich
export async function cloudRequest(method, path, body = null, headers = {}) {
  if (store.settings.cloud?.rejected) return { status: 401, text: '' }
  const c = cloudConfig()
  const r = await request(method, `${davBase(c)}/${path}`.replace(/\/+$/, ''), c, body, headers)
  noteLogin(r.status)
  return r
}

export async function cloudPush() {
  const c = cloudConfig()
  const base = davBase(c)
  const mk = await request('MKCOL', base, c)
  noteLogin(mk.status)
  // 405 heisst der ordner ist schon da
  if (![201, 405].includes(mk.status)) throw fail(mk)
  const put = await request('PUT', `${base}/profiles.json`, c, store.exportJson(true))
  if (put.status < 200 || put.status >= 300) throw fail(put)
  return 'Profile hochgeladen'
}

export async function cloudPull() {
  const c = cloudConfig()
  const r = await request('GET', `${davBase(c)}/profiles.json`, c)
  noteLogin(r.status)
  if (r.status === 404) throw new Error('Noch nichts hochgeladen')
  if (r.status < 200 || r.status >= 300) throw fail(r)
  return store.importJson(r.text)
}
