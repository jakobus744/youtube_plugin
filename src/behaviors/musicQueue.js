// nach dem start eines titels baut music alle zeilen der warteschlange am stueck auf, obwohl sie noch gar nicht zu sehen ist
// das blockiert die seite 1 bis 2 s, erst danach erscheinen titel und bild in der leiste
// bei zugeklapptem player entstehen die zeilen deshalb nacheinander in kleinen gruppen
const FN = 'rendererStamperApplyChangeRecord_'
const LISTS = ['contents', 'automix-contents']
const FIRST_MS = 300
const STEP_MS = 60
const STEP = 2

const closed = () => !document.querySelector('ytmusic-app-layout')?.hasAttribute('player-page-open')

const dataOf = (el) => el?.polymerController?.data ?? el?.data
const idOf = (d) => d?.videoId || d?.primaryRenderer?.playlistPanelVideoRenderer?.videoId
const itemId = (it) => idOf(it?.playlistPanelVideoRenderer || it?.playlistPanelVideoWrapperRenderer)

// wie viele zeilen vom anfang an schon stehen
export function sameStart(have, want) {
  let n = 0
  while (n < have.length && n < want.length && want[n] && have[n] === want[n]) n++
  return n
}

function hook(el) {
  const c = el.polymerController
  const host = [c?.ytRendererstamperBehavior, c, el].find((x) => typeof x?.[FN] === 'function')
  if (!host) return null
  const orig = host[FN]
  const own = Object.prototype.hasOwnProperty.call(host, FN)
  const jobs = new Map()
  const finish = (id) => {
    const j = jobs.get(id)
    if (!j) return
    clearTimeout(j.timer)
    jobs.delete(id)
    orig.apply(host, j.args)
  }
  const patched = function (prop, id, change) {
    const list = change?.value
    const whole = change?.path === prop && Array.isArray(list)
    if (!LISTS.includes(id)) return orig.apply(this, arguments)
    if (!whole) {
      // aenderungen an einzelnen zeilen brauchen die fertige liste, eine leere ersetzt sie
      if (change?.path === prop) clearTimeout(jobs.get(id)?.timer), jobs.delete(id)
      else finish(id)
      return orig.apply(this, arguments)
    }
    const was = jobs.get(id)
    clearTimeout(was?.timer)
    jobs.delete(id)
    const box = el.querySelector(`#${id}`)
    const done = sameStart([...(box?.children || [])].map((x) => idOf(dataOf(x))), list.map(itemId))
    if (!box || list.length - done <= STEP || (!closed() && !was)) return orig.apply(this, arguments)
    const job = { args: [prop, id, change], n: done, timer: 0 }
    const step = () => {
      job.n += STEP
      if (job.n >= list.length) return finish(id)
      job.timer = setTimeout(step, STEP_MS)
      orig.call(host, prop, id, { ...change, value: list.slice(0, job.n) })
    }
    job.timer = setTimeout(step, FIRST_MS)
    jobs.set(id, job)
  }
  host[FN] = patched
  return () => {
    for (const id of [...jobs.keys()]) finish(id)
    if (host[FN] !== patched) return
    if (own) host[FN] = orig
    else delete host[FN]
  }
}

export const musicQueue = {
  id: 'm.lazyQueue',
  label: 'Titel schneller anzeigen (App)',
  description: 'Beim Start eines Titels baut Music die Warteschlange in kleinen Schritten auf statt am Stück. Titel und Bild erscheinen früher, die Seite bleibt bedienbar',
  type: 'toggle',
  default: true,
  start() {
    if (!window.__ytxNative) return () => {}
    const hooked = new Map()
    const look = () => {
      for (const el of hooked.keys()) if (!el.isConnected) hooked.get(el)(), hooked.delete(el)
      for (const el of document.querySelectorAll('ytmusic-player-queue')) {
        if (hooked.has(el)) continue
        const off = hook(el)
        if (off) hooked.set(el, off)
      }
    }
    look()
    const timer = setInterval(look, 1500)
    return () => {
      clearInterval(timer)
      for (const off of hooked.values()) off()
    }
  }
}
