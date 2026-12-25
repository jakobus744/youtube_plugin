// gm funktionen fuer den versuch, werte liegen nur im speicher der seite
if (window !== top) return
const KEY = '__ytxProbe'
let values = {}
try {
  values = JSON.parse(localStorage.getItem(KEY)) || {}
} catch {}
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(values))
  } catch {}
}
const send = (t, text) => window.ytxNative?.postMessage(JSON.stringify({ t, text }))
const def = (name, value) => Object.defineProperty(window, name, { value, configurable: true, writable: true })
def('unsafeWindow', window)
def('GM_info', { script: { name: 'ytx', version: 'test' }, scriptHandler: 'ytx-app', version: 'test' })
def('GM_getValue', (k, d) => (Object.hasOwn(values, k) ? copy(values[k]) : d))
def('GM_setValue', (k, v) => ((values[k] = copy(v)), save()))
def('GM_deleteValue', (k) => (delete values[k], save()))
def('GM_listValues', () => Object.keys(values))
def('GM_addValueChangeListener', () => 0)
def('GM_removeValueChangeListener', () => {})
def('GM_setClipboard', (text) => send('clip', String(text)))
def('GM_xmlhttpRequest', (d) => (setTimeout(() => d.onerror?.({ status: 0, error: 'im versuch aus' })), { abort() {} }))
def('GM_registerMenuCommand', () => {})
def('GM_addStyle', (css) => {
  const s = document.createElement('style')
  s.textContent = css
  ;(document.head || document.documentElement).append(s)
  return s
})
// medien melden, damit die app im hintergrund am leben bleibt
for (const ev of ['play', 'playing', 'pause', 'ended']) {
  document.addEventListener(ev, (e) => {
    if (!(e.target instanceof HTMLMediaElement) || e.target.muted) return
    send('media', ev === 'play' || ev === 'playing' ? '1' : '0')
  }, true)
}
