// laeuft vor ytx in der seite: gm funktionen, mediensteuerung und verbindung zur app
// TOKEN und VERSION setzt die app davor
if (window !== top) return
const post = (m) => window.ytxNative?.postMessage(JSON.stringify(m))
const def = (name, value, on = window) => Object.defineProperty(on, name, { value, configurable: true, writable: true })
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
let values = {}
try {
  values = JSON.parse(window.ytxSync.values(TOKEN)) || {}
} catch (e) {
  console.error('[ytx app] werte', e)
}
const listeners = new Map()
const xhrs = new Map()
let nextId = 1

// ---------- verlauf aus der firefox app, einmal je seite ----------

// die auftraege stehen vor denen von ytx in der reihe, ytx oeffnet danach die gefuellte datenbank
try {
  const dump = window.ytxSync.history(TOKEN, location.host)
  if (dump) {
    const all = JSON.parse(dump)
    let left = all.length
    for (const d of all) {
      indexedDB.deleteDatabase(d.name)
      const r = indexedDB.open(d.name, d.version)
      r.onupgradeneeded = () => {
        for (const s of d.stores) {
          const st = r.result.createObjectStore(s.name, { keyPath: s.keyPath, autoIncrement: s.autoIncrement })
          for (const i of s.indexes) st.createIndex(i.name, i.keyPath, { unique: i.unique, multiEntry: i.multiEntry })
          for (const row of s.rows) st.put(row)
        }
      }
      r.onsuccess = () => {
        r.result.close()
        if (!--left) post({ t: 'historyDone', host: location.host })
      }
      r.onerror = () => console.error('[ytx app] verlauf', d.name, r.error?.message)
    }
  }
} catch (e) {
  console.error('[ytx app] verlauf', e)
}

// ---------- gm funktionen ----------

def('unsafeWindow', window)
def('GM_info', { script: { name: 'ytx', version: VERSION }, scriptHandler: 'ytx-app', version: VERSION })
def('GM_getValue', (k, d) => (Object.hasOwn(values, k) ? copy(values[k]) : d))
def('GM_setValue', (k, v) => {
  values[k] = copy(v)
  post({ t: 'set', k, v: JSON.stringify(v) })
})
def('GM_deleteValue', (k) => {
  delete values[k]
  post({ t: 'set', k })
})
def('GM_listValues', () => Object.keys(values))
def('GM_addValueChangeListener', (k, fn) => (listeners.set(nextId, { k, fn }), nextId++))
def('GM_removeValueChangeListener', (id) => listeners.delete(id))
def('GM_setClipboard', (text) => post({ t: 'clip', text: String(text) }))
def('GM_xmlhttpRequest', (d) => {
  const id = nextId++
  xhrs.set(id, d)
  const data = d.data == null ? null : typeof d.data === 'string' ? d.data : JSON.stringify(d.data)
  post({ t: 'xhr', id, url: d.url, method: d.method || 'GET', headers: d.headers || {}, data, timeout: d.timeout || 0 })
  return { abort: () => xhrs.delete(id) }
})
def('__ytxEngine', 'chrome')
def('__ytxNative', (o) => post({ t: 'app', a: String(o?.a).slice(0, 600) }))
def('__ytxAppLog', (...a) => post({ t: 'log', text: a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ').slice(0, 3000) }))

// ---------- mediensteuerung ----------

// android webview hat keine media session, die seite bekommt diese und die app zeigt sie in der benachrichtigung
const handlers = new Map()
let meta = null
let cur = null
let state = 'stop'
let clearTimer = 0
if (!window.MediaMetadata) {
  def('MediaMetadata', class MediaMetadata {
    constructor(i = {}) {
      Object.assign(this, { title: i.title || '', artist: i.artist || '', album: i.album || '', artwork: i.artwork || [] })
    }
  })
}
const sendMeta = () => {
  const art = [...(meta?.artwork || [])].sort((a, b) => parseInt(b.sizes) - parseInt(a.sizes))[0]?.src || ''
  post({ t: 'meta', title: String(meta?.title || document.title), artist: String(meta?.artist || ''), art: art && new URL(art, location.href).href })
}
const setState = (s) => {
  if (s === state) return
  state = s
  if (s === 'play') sendMeta()
  post({ t: 'media', s })
}
if (!('mediaSession' in navigator)) {
  def('mediaSession', {
    get metadata() {
      return meta
    },
    set metadata(m) {
      meta = m
      if (state !== 'stop') sendMeta()
    },
    playbackState: 'none',
    setActionHandler: (a, fn) => void (fn ? handlers.set(a, fn) : handlers.delete(a)),
    setPositionState() {}
  }, navigator)
}
const onMedia = (e) => {
  const el = e.target
  if (!(el instanceof HTMLMediaElement)) return
  if (!el.paused && !el.ended) {
    // stumme vorschauen zaehlen nicht
    if (el.muted || !el.volume) return
    clearTimeout(clearTimer)
    cur = el
    setState('play')
  } else if (el === cur && state === 'play') {
    // beim titelwechsel haelt der player nur kurz an
    clearTimeout(clearTimer)
    clearTimer = setTimeout(() => {
      if (cur !== el || (!el.paused && !el.ended)) return
      setState('pause')
      // seite verlassen: der player ist leer, dann verschwindet auch die benachrichtigung
      clearTimer = setTimeout(() => cur === el && el.paused && (!el.readyState || !el.isConnected) && setState('stop'), 4000)
    }, 300)
  }
}
for (const ev of ['play', 'playing', 'pause', 'ended', 'emptied', 'volumechange']) document.addEventListener(ev, onMedia, true)
addEventListener('pagehide', () => setState('stop'))
const mediaKey = (what) => {
  if (what === 'toggle') what = cur && !cur.paused ? 'pause' : 'play'
  const action = { next: 'nexttrack', prev: 'previoustrack' }[what] || what
  const fn = handlers.get(action)
  if (fn) return fn({ action })
  if (what === 'play') cur?.play()
  else if (what === 'pause') cur?.pause()
  else document.getElementById('movie_player')?.[what === 'next' ? 'nextVideo' : 'previousVideo']?.()
}

// ---------- was webview fehlt ----------

if (!navigator.share) {
  def('canShare', () => true, navigator)
  def('share', async (d = {}) => post({ t: 'share', title: d.title || '', text: [d.text, d.url && new URL(d.url, location.href).href].filter(Boolean).join('\n') }), navigator)
}
if (window.ScreenOrientation) {
  def('lock', async (o) => post({ t: 'orient', o: String(o) }), ScreenOrientation.prototype)
  def('unlock', () => post({ t: 'orient', o: '' }), ScreenOrientation.prototype)
}

// ---------- nachrichten der app ----------

if (window.ytxNative) {
  window.ytxNative.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.t === 'media') return mediaKey(m.a)
    if (m.t === 'changed') {
      const old = values[m.k]
      const v = m.v === undefined ? undefined : JSON.parse(m.v)
      if (v === undefined) delete values[m.k]
      else values[m.k] = v
      for (const l of listeners.values()) {
        if (l.k !== m.k) continue
        try {
          l.fn(m.k, copy(old), copy(v), true)
        } catch (err) {
          console.error('[ytx app]', err)
        }
      }
    } else if (m.t === 'xhr') {
      const d = xhrs.get(m.id)
      if (!d) return
      xhrs.delete(m.id)
      if (m.timeout) return d.ontimeout?.({})
      if (m.error) return d.onerror?.({ error: m.error, status: 0 })
      const r = { ...m, readyState: 4, response: m.responseText }
      if (d.responseType === 'json') {
        try {
          r.response = JSON.parse(m.responseText)
        } catch {
          r.response = null
        }
      }
      d.onload?.(r)
      d.onloadend?.(r)
    }
  }
  post({ t: 'hello' })
}

// hintergrundfarbe der seite fuer status- und navigationsleiste
let lastBg = ''
const reportBg = () => {
  if (document.hidden) return
  let bg = ''
  for (const el of [document.body, document.documentElement]) {
    const c = el && getComputedStyle(el).backgroundColor
    if (c && c !== 'rgba(0, 0, 0, 0)') {
      bg = c
      break
    }
  }
  if (!bg || bg === lastBg) return
  lastBg = bg
  post({ t: 'theme', bg, host: location.host })
}
setInterval(reportBg, 1500)
document.addEventListener('visibilitychange', () => (lastBg = ''))
