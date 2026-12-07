import { mediaEl } from '../registry/music/player.js'
import { setCss, removeCss } from '../core/css.js'

// music zeigt nach dem tipp auf einen titel bis zu 3 s lang nichts (es baut erst die warteschlange auf), der ton laeuft da schon
// deshalb sofort: ladekreis auf dem bild und der neue titel in der leiste unten, bis music selbst so weit ist
const CARDS = '[data-ytx-card], ytmusic-responsive-list-item-renderer, ytmusic-two-row-item-renderer'
// knoepfe in der zeile, die nichts abspielen
const SKIP = 'ytmusic-menu-renderer, ytmusic-like-button-renderer, ytmusic-toggle-button-renderer, tp-yt-paper-checkbox, input'
const TEXT_LINK = 'yt-formatted-string a'
const MAX_MS = 8000

const CSS = `
.ytx-tap-load { position: fixed; z-index: 2; pointer-events: none; border-radius: 4px; background: rgba(0,0,0,.5); display: flex; align-items: center; justify-content: center; }
.ytx-tap-load::after { content: ''; width: 40%; max-width: 36px; aspect-ratio: 1; border-radius: 50%; box-sizing: border-box; border: 3px solid rgba(255,255,255,.3); border-top-color: #fff; animation: ytx-tap-spin .7s linear infinite; will-change: transform; }
@keyframes ytx-tap-spin { to { transform: rotate(360deg); } }
.ytx-tap-bar { position: fixed; z-index: 1000; pointer-events: none; display: flex; align-items: center; overflow: hidden; }
.ytx-tap-bar img { flex: none; object-fit: cover; border-radius: 4px; }
.ytx-tap-bar div { min-width: 0; font: 400 14px/1.4 Roboto, Arial, sans-serif; }
.ytx-tap-bar p { margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--ytmusic-text-primary, #fff); }
.ytx-tap-bar p + p { color: var(--ytmusic-text-secondary, #aaa); }
`

const make = (cls, r) => {
  const el = document.createElement('div')
  el.className = cls
  el.setAttribute('data-ytx-own', '')
  el.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`
  return el
}

// was music fuer die zeile abspielen wuerde, null bei alben und kuenstlern
const isSong = (row) => {
  if (row.dataset.ytxCard) return row.dataset.ytxCard === 'song'
  const d = row.data || row.__data?.data
  if (d?.navigationEndpoint) return !!d.navigationEndpoint.watchEndpoint
  return !!d?.playlistItemData?.videoId
}

const textOf = (row) => {
  const els = row.dataset.ytxCard ? row.querySelectorAll(':scope > div') : row.querySelectorAll('.title-column .title, .secondary-flex-columns, .details .title, .details .subtitle')
  return [...els].map((x) => x.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 2)
}

// in alben stehen bild und kuenstler nur im kopf der seite
const pageHeader = () => [...document.querySelectorAll('ytmusic-responsive-header-renderer')].find((x) => x.getBoundingClientRect().width)

const barTitle = () => document.querySelector('ytmusic-player-bar .title')?.textContent.trim() || ''

function barPreview(row, src) {
  const bar = document.querySelector('ytmusic-player-bar')
  const pic = [...(bar?.querySelectorAll('.mweb-thumbnail-image-wrapper, .thumbnail-image-wrapper, img.image') || [])].find((x) => x.getBoundingClientRect().width)
  const info = bar?.querySelector('.content-info-wrapper')
  const p = pic?.getBoundingClientRect()
  const t = info?.getBoundingClientRect()
  if (!p?.width || !t?.left) return null
  const b = bar.getBoundingClientRect()
  if (b.top >= innerHeight) return null
  const [title, all = ''] = textOf(row)
  // nur der kuenstler, ohne begruendung, album und laenge
  let sub = all.replace(/^(Mix|Titel|Song|Video) [·•] /, '').split(/[·•]/)[0].trim()
  // manche zeilen nennen statt des kuenstlers nur die wiedergaben oder die laenge, in alben steht er im kopf
  if (/^\d+:\d\d|Wiedergaben|Aufrufe/.test(sub)) sub = ''
  if (!src) sub = pageHeader()?.querySelector('.strapline-text')?.textContent.trim() || ''
  if (!title) return null
  // bis zum ersten knopf rechts vom text
  const btns = [...bar.querySelectorAll('button')].map((x) => x.getBoundingClientRect()).filter((r) => r.width && r.left > t.left)
  const right = Math.min(b.right, ...btns.map((r) => r.left))
  const el = make('ytx-tap-bar', { left: p.left, top: b.top + 3, width: right - p.left, height: b.height - 4 })
  const bg = getComputedStyle(bar).backgroundColor
  el.style.background = /rgba\(.*, 0\)|transparent/.test(bg) ? '#111' : bg
  const im = document.createElement('img')
  im.style.cssText = `width:${p.width}px;height:${p.height}px;margin-right:${Math.max(8, t.left - p.right)}px`
  // das groesste ist das cover, das kleine der kuenstler
  src ||= [...(pageHeader()?.querySelectorAll('img') || [])].sort((x, y) => y.getBoundingClientRect().width - x.getBoundingClientRect().width)[0]?.src
  if (src) im.src = src
  else im.style.visibility = 'hidden'
  const box = document.createElement('div')
  for (const x of [title, sub]) {
    const line = document.createElement('p')
    line.textContent = x
    box.append(line)
  }
  el.append(im, box)
  return el
}

export const musicTap = {
  id: 'm.tapFeedback',
  label: 'Sofort-Anzeige beim Antippen (App)',
  description: 'Ein Tipp auf einen Titel zeigt sofort einen Ladekreis auf dem Bild und den neuen Titel in der Leiste unten, statt erst nach ein paar Sekunden',
  type: 'toggle',
  default: true,
  start() {
    if (!window.__ytxNative) return () => {}
    setCss('music.tap', CSS)
    let stop = () => {}
    const show = (row) => {
      stop()
      const im = [...row.querySelectorAll('img')].find((x) => x.getBoundingClientRect().width > 30)
      // albumzeilen haben statt des bilds nur die nummer
      const r = (im || row.querySelector('.left-items') || row).getBoundingClientRect()
      const song = isSong(row)
      const spin = im || row.querySelector('.left-items') ? make('ytx-tap-load', r) : null
      const bar = song ? barPreview(row, im?.currentSrc || im?.src) : null
      // der kreis haengt an der zeile, so verschwindet er zusammen mit der alten seite
      if (spin) {
        row.append(spin)
        // verschobene eltern verschieben auch feste elemente, das ausgleichen
        const s = spin.getBoundingClientRect()
        spin.style.left = `${2 * r.left - s.left}px`
        spin.style.top = `${2 * r.top - s.top}px`
      }
      if (bar) document.body.append(bar)
      const started = Date.now()
      const href = location.href
      const before = barTitle()
      let blank = false
      const offSpin = () => {
        spin?.remove()
        document.removeEventListener('scroll', offSpin, true)
      }
      const onPlaying = (e) => e.target === mediaEl() && offSpin()
      const timer = setInterval(() => {
        const now = barTitle()
        if (!now) blank = true
        const ready = song ? now && (blank || now !== before) : location.href !== href
        if (ready || Date.now() - started > MAX_MS) stop()
      }, 100)
      document.addEventListener('playing', onPlaying, true)
      // der kreis steht fest auf dem bildschirm, beim wischen passt er nicht mehr
      document.addEventListener('scroll', offSpin, true)
      stop = () => {
        clearInterval(timer)
        document.removeEventListener('playing', onPlaying, true)
        offSpin()
        bar?.remove()
        stop = () => {}
      }
    }
    let lastRow = null
    let lastAt = 0
    // in musics eigenen zeilen kommt auf dem handy kein click an, nur das tap ereignis von polymer (nie isTrusted)
    const onTap = (e) => {
      if ((e.type === 'click' && !e.isTrusted) || !e.target?.closest || e.target.closest(SKIP)) return
      const row = e.target.closest(CARDS)
      if (!row) return
      // links im text (kuenstler, album) fuehren woanders hin als die zeile
      const link = e.target.closest(TEXT_LINK)
      if (link && !link.href.includes('watch')) return
      // tap und click zum selben tipp
      if (row === lastRow && Date.now() - lastAt < 800) return
      lastRow = row
      lastAt = Date.now()
      show(row)
    }
    // vor allen anderen klick-handlern, window kommt vor document
    window.addEventListener('click', onTap, true)
    window.addEventListener('tap', onTap, true)
    return () => {
      window.removeEventListener('click', onTap, true)
      window.removeEventListener('tap', onTap, true)
      stop()
      removeCss('music.tap')
    }
  }
}
