import { innertubePost, innertubePrepare } from '../core/innertube.js'
import { LIKED_LIST } from '../core/ids.js'
import { onSweep } from '../core/observer.js'
import { toast } from '../features/ui.js'

// die liste im panel unter dem video hat auf m.youtube.com kein drei punkte menue und kein wischen zum entfernen
// ein eintrag nach links wischen oder das menue antippen entfernt das video aus der playlist, mit dem gleichen aufruf, den auch youtube dafuer nutzt
const PANEL_ITEM = 'ytm-playlist-panel-video-renderer'
// auf der Playlist Seite selbst hat YouTube das Menue schon, dort kommt nur das Wischen dazu
// stand dezember 2026 besteht die seite aus yt-lockup-view-model, der alte baustein bleibt als rueckfall
const PAGE_ITEM = ':is(ytm-playlist-video-renderer, ytm-browse yt-lockup-view-model)'
const ITEM = `${PANEL_ITEM}, ${PAGE_ITEM}`
const GONE = 'data-ytx-plgone'

const post = innertubePost

// „Videos, die ich mag“ laesst sich nicht bearbeiten, dort verschwindet ein video nur, wenn das „mag ich“ zurueckgenommen wird
export function removalRequest(list, videoId) {
  if (list === LIKED_LIST) return ['like/removelike', { target: { videoId } }]
  return ['browse/edit_playlist', { playlistId: list, actions: [{ action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: videoId }] }]
}

// null heisst entfernt, sonst der grund fuer die meldung
export function failReason(list, r) {
  if (!r) return 'nicht angemeldet'
  if (!r.ok) return `YouTube-Fehler ${r.code}`
  if (list === LIKED_LIST || r.json?.status === 'STATUS_SUCCEEDED') return null
  return r.json?.status === 'STATUS_FAILED' ? 'von YouTube abgelehnt' : 'unklare Antwort von YouTube'
}

const listId = () => new URL(location.href).searchParams.get('list')

// nur eintraege der offenen playlist: vorschlaege darunter nutzen denselben baustein, aber ohne passendes list=
export function entryVideo(href, list) {
  if (!href || !list) return null
  const q = new URL(href, 'https://m.youtube.com').searchParams
  return q.get('list') === list ? q.get('v') : null
}
const videoOf = (el) => entryVideo(el.querySelector('a[href*="/watch?"]')?.getAttribute('href'), listId())

// der eintrag verschwindet sofort, youtube erfaehrt es erst nach der bedenkzeit
// so bleibt beim rueckgaengig auch der platz in der playlist erhalten
const UNDO_MS = 5000
let pending = null

const reshow = (id) => document.querySelectorAll(`[${GONE}="${id}"]`).forEach((el) => el.removeAttribute(GONE))

// leaving: die seite geht gerade zu, keepalive laesst die anfrage trotzdem durch
export async function commitRemoval(leaving = false) {
  const p = pending
  if (!p) return
  pending = null
  clearTimeout(p.timer)
  p.closeToast()
  let why = 'keine Verbindung'
  try {
    // ohne await, wenn die anfrage schon bereit ist, beim schliessen bleibt keine zeit
    const send = p.send === undefined ? await p.ready : p.send
    why = failReason(p.list, send ? await send({ keepalive: leaving }) : null)
  } catch {}
  if (!why) return
  reshow(p.id)
  toast(`Entfernen nicht möglich: ${why}`, 'warn', 6000)
}

function remove(el) {
  const id = videoOf(el)
  const list = listId()
  if (!id || !list) return
  // nur das letzte laesst sich zurueckholen, ein vorheriges geht jetzt raus
  commitRemoval()
  const p = { id, list, send: undefined }
  p.ready = innertubePrepare(...removalRequest(list, id)).catch(() => null).then((send) => (p.send = send))
  el.setAttribute(GONE, id)
  p.closeToast = toast('Aus Playlist entfernt', 'info', UNDO_MS + 500, {
    label: 'Rückgängig',
    run() {
      if (pending !== p) return
      pending = null
      clearTimeout(p.timer)
      reshow(id)
    }
  })
  p.timer = setTimeout(() => pending === p && commitRemoval(), UNDO_MS)
  pending = p
}

// kleines menue mit dem einen eintrag, den youtube in seinem menue bei eigenen playlists hat
function openMenu(btn, el) {
  document.querySelector('.ytx-plmenu')?.remove()
  const m = document.createElement('div')
  m.className = 'ytx-plmenu'
  m.setAttribute('data-ytx-own', '')
  const add = (label, fn) => {
    const b = document.createElement('button')
    b.textContent = label
    b.addEventListener('click', () => {
      gone()
      fn()
    })
    m.append(b)
  }
  const id = videoOf(el)
  add('Gefällt mir', async () => {
    const j = await post('like/like', { target: { videoId: id } }).catch(() => false)
    toast(j ? 'Gefällt mir gesetzt' : 'Gefällt mir nicht möglich', j ? 'info' : 'warn')
  })
  add('Link kopieren', async () => {
    try {
      await navigator.clipboard.writeText(`https://youtu.be/${id}`)
      toast('Link kopiert')
    } catch {
      toast('Kopieren nicht möglich', 'warn')
    }
  })
  add('Aus Playlist entfernen', () => remove(el))
  const r = btn.getBoundingClientRect()
  m.style.top = `${Math.min(r.bottom, innerHeight - 190)}px`
  document.body.append(m)
  const close = (e) => {
    if (m.contains(e.target)) return
    gone()
  }
  const gone = () => {
    m.remove()
    document.removeEventListener('click', close, true)
    document.removeEventListener('scroll', gone, true)
    document.removeEventListener('touchmove', gone, true)
  }
  setTimeout(() => {
    document.addEventListener('click', close, true)
    document.addEventListener('scroll', gone, { capture: true, passive: true })
    document.addEventListener('touchmove', gone, { capture: true, passive: true })
  }, 0)
}

const CSS = `
${PANEL_ITEM} { position: relative; }
${PANEL_ITEM} .ytx-plmore { position: absolute; right: 2px; top: 50%; transform: translateY(-50%); width: 40px; height: 40px; border: 0; background: none; color: inherit; font-size: 22px; line-height: 1; z-index: 2; }
${PANEL_ITEM} .YtmCompactMediaItemMetadata { padding-right: 36px; box-sizing: border-box; }
.ytx-plmenu { position: fixed; right: 14px; z-index: 2147483000; background: var(--ytx-menu, #2a2a2a); border-radius: 12px; box-shadow: 0 4px 18px #0008; }
.ytx-plmenu { display: flex; flex-direction: column; }
.ytx-plmenu button { text-align: left; border: 0; background: none; color: var(--ytx-accent, #fff); font-size: 16px; padding: 14px 18px; }
[${GONE}] { display: none !important; }
${PANEL_ITEM}[data-ytx-swipe], ${PAGE_ITEM}[data-ytx-swipe] { will-change: transform; }`

export const playlistRemove = {
  id: 'playlistRemove',
  label: 'Playlist: Eintrag wischen oder Menü zum Entfernen',
  description: 'Auf der Playlist-Seite und in der Liste unter dem Video: Eintrag nach links wischen entfernt das Video aus der Playlist, unter dem Video auch über ⋮. 5 Sekunden lang geht „Rückgängig“ (eigene Playlists)',
  type: 'toggle',
  default: true,
  start(ctx) {
    const style = document.createElement('style')
    style.setAttribute('data-ytx-own', '')
    style.textContent = CSS
    ;(document.head || document.documentElement).append(style)

    // blockierender touchmove nur an den eintraegen, auf der ganzen seite wuerde jedes scrollen auf die seite warten
    const bound = new WeakSet()
    const off = onSweep('playlistRemove', () => {
      // youtube verwendet bausteine fuer andere videos wieder, dann wieder zeigen
      for (const el of document.querySelectorAll(`[${GONE}]`)) if (videoOf(el) !== el.getAttribute(GONE)) el.removeAttribute(GONE)
      if (!listId()) return
      for (const el of document.querySelectorAll(ITEM)) {
        if (bound.has(el)) continue
        bound.add(el)
        el.addEventListener('touchmove', onMove, { passive: false })
      }
      for (const el of document.querySelectorAll(PANEL_ITEM)) {
        if (el.querySelector('.ytx-plmore')) continue
        const b = document.createElement('button')
        b.className = 'ytx-plmore'
        b.setAttribute('data-ytx-own', '')
        b.setAttribute('aria-label', 'Menü')
        b.textContent = '⋮'
        b.addEventListener('click', (e) => {
          e.preventDefault()
          e.stopPropagation()
          openMenu(b, el)
        })
        el.append(b)
      }
    })

    // wischen: nur waagerecht nach links, ab der haelfte der breite wird entfernt
    let t = null
    const onStart = (e) => {
      const el = e.target?.closest?.(ITEM)
      if (!el || e.target.closest('.ytx-plmore') || e.touches.length !== 1 || !videoOf(el)) return
      t = { el, x: e.touches[0].clientX, y: e.touches[0].clientY, mode: null, w: el.getBoundingClientRect().width }
    }
    const onMove = (e) => {
      if (!t) return
      const dx = e.touches[0].clientX - t.x
      const dy = e.touches[0].clientY - t.y
      if (!t.mode) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return
        t.mode = Math.abs(dx) > Math.abs(dy) * 1.5 && dx < 0 ? 'swipe' : 'scroll'
        if (t.mode === 'swipe') t.el.setAttribute('data-ytx-swipe', '')
      }
      if (t.mode !== 'swipe') return
      e.preventDefault()
      const d = Math.min(0, dx)
      t.el.style.transform = `translateX(${d}px)`
      t.el.style.opacity = String(Math.max(0.3, 1 + d / t.w))
    }
    const onEnd = () => {
      if (!t) return
      const { el, mode, w } = t
      t = null
      if (mode !== 'swipe') return
      const moved = Number((el.style.transform.match(/-?[\d.]+/) || [0])[0])
      el.removeAttribute('data-ytx-swipe')
      el.style.transform = ''
      el.style.opacity = ''
      if (-moved > w * 0.45) remove(el)
    }
    document.addEventListener('touchstart', onStart, { capture: true, passive: true })
    document.addEventListener('touchend', onEnd, { capture: true, passive: true })
    document.addEventListener('touchcancel', onEnd, { capture: true, passive: true })

    // seitenwechsel, app in den hintergrund oder schliessen: nicht mehr warten
    const onHide = () => document.visibilityState === 'hidden' && commitRemoval(true)
    const onLeave = () => commitRemoval(true)
    const offPage = ctx.nav.on('page', () => commitRemoval())
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onLeave)

    return () => {
      commitRemoval()
      offPage()
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onLeave)
      off()
      style.remove()
      document.removeEventListener('touchstart', onStart, true)
      for (const el of document.querySelectorAll(ITEM)) el.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd, true)
      document.removeEventListener('touchcancel', onEnd, true)
      document.querySelectorAll('.ytx-plmore, .ytx-plmenu').forEach((e) => e.remove())
    }
  }
}
