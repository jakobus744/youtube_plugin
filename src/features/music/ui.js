import { h } from '../../core/dom.js'
import { setCss } from '../../core/css.js'
import { formatDuration } from '../../core/format.js'
import { listen, onDispose } from '../../core/lifecycle.js'
import { dataOf } from '../../core/bridge.js'
import { icon as svgIcon, hasIcon } from '../../core/icons.js'

// bausteine fuer music, farben ueber music tokens damit themes greifen

const PAGE_CSS = `
.ytx-m-iconbtn { all: initial; visibility: inherit; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; min-width: 36px; height: 36px; padding: 0 8px; border-radius: 18px; cursor: pointer; user-select: none;
  font: 500 18px/1 Roboto, Arial, sans-serif; color: var(--ytmusic-text-primary, #fff); background: transparent; flex: none; }
.ytx-m-iconbtn:hover { color: var(--ytmusic-text-primary, #fff); background: rgba(255,255,255,.1); }
.ytx-m-iconbtn[aria-pressed="true"] { color: #ffc83d; }
.ytx-m-iconbtn .ytx-m-ico { display: inline-flex; }
.ytx-m-iconbtn .ytx-m-lbl { font-size: 13px; margin-left: 6px; }
.ytx-m-pill { all: initial; visibility: inherit; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px; border-radius: 18px; cursor: pointer; user-select: none; white-space: nowrap;
  font: 500 14px/36px Roboto, Arial, sans-serif; color: var(--ytmusic-text-primary, #fff); background: rgba(255,255,255,.1); }
.ytx-m-pill:hover { background: rgba(255,255,255,.2); }
.ytx-m-pill[data-badge]:after { content: attr(data-badge); margin-left: 2px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; box-sizing: border-box; font-size: 11px; line-height: 18px; text-align: center; color: #fff; background: #e53935; }
/* eigene regale stehen auf derselben inhaltsbreite wie youtubes regale */
.ytx-m-shelf { box-sizing: border-box; width: 100%; max-width: var(--ytmusic-content-width, 100%); margin-left: auto !important; margin-right: auto !important; }
.ytx-m-chips { display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 0 14px; scrollbar-width: none; }
.ytx-m-chips::-webkit-scrollbar { display: none; }
.ytx-m-chip { all: initial; visibility: inherit; box-sizing: border-box; flex: none; height: 32px; padding: 0 12px; border-radius: 8px; cursor: pointer; user-select: none; white-space: nowrap;
  font: 500 14px/32px Roboto, Arial, sans-serif; color: var(--ytmusic-text-primary, #fff); background: rgba(255,255,255,.1); }
.ytx-m-chip:hover { background: rgba(255,255,255,.2); }
.ytx-m-chip[aria-pressed="true"] { color: #000; background: var(--ytmusic-text-primary, #fff); }
.ytx-m-chip.ghost { background: transparent; box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); }
/* mediathek reiter scrollen mit der seite weg statt oben ueber dem inhalt zu kleben */
html[data-ytx-page="library"] ytmusic-tabs { position: relative !important; top: auto !important; }
.ytx-m-pick { margin: -6px 0 8px; padding: 12px 12px 0; border-radius: 12px; background: rgba(255,255,255,.05); }
.ytx-m-pick .ytx-m-chips { align-items: center; padding-bottom: 12px; }
.ytx-m-pick-label { all: initial; visibility: inherit; flex: none; min-width: 96px; font: 400 13px/32px Roboto, Arial, sans-serif; color: var(--ytmusic-text-secondary, #aaa); }
.ytx-m-input { all: initial; visibility: inherit; box-sizing: border-box; flex: none; width: 200px; height: 32px; padding: 0 12px; border-radius: 8px; font: 400 14px/32px Roboto, Arial, sans-serif;
  color: var(--ytmusic-text-primary, #fff); background: rgba(255,255,255,.1); }
.ytx-m-input:focus { box-shadow: inset 0 0 0 1px var(--ytmusic-text-primary, #fff); }
.ytx-m-spin > span:first-child { display: inline-block; animation: ytx-m-spin 1s linear infinite; }
@keyframes ytx-m-spin { to { transform: rotate(360deg); } }
html[data-ytx-mchips-off][data-ytx-page="home"] ytmusic-browse-response:not([hidden]) ytmusic-section-list-renderer > #header ytmusic-chip-cloud-renderer { display: none !important; }
.ytx-m-info { all: initial; visibility: inherit; display: block; padding: 6px 16px; font: 400 12px/1.4 Roboto, Arial, sans-serif; color: var(--ytmusic-text-secondary, #aaa); }
.ytx-m-info b { font-weight: 500; color: var(--ytmusic-text-primary, #fff); }
/* markierung in der warteschlange: eine farbe fuer alle gruende, nur so breit wie der text, auch wenn youtube die zeile als raster baut */
.ytx-m-mark { all: initial; display: inline-block; width: max-content; max-width: 100%; justify-self: start; align-self: flex-start; flex: none; margin: 0 6px 0 0; padding: 0 5px; border-radius: 4px; visibility: inherit;
  font: 500 10px/13px Roboto, Arial, sans-serif; color: var(--ytmusic-text-secondary, #aaa); border: 1px solid currentColor; opacity: .8; vertical-align: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
ytmusic-player-queue-item[data-ytx-skip] { opacity: .55; }
ytmusic-player-queue-item[data-ytx-skip]:hover { opacity: 1; }
.ytx-m-bar-btns { display: inline-flex; align-items: center; gap: 2px; margin: 0 4px; }
/* handy player ansicht: knoepfe rechts neben titel und kuenstler */
ytmusic-player-controls .content-info-wrapper { position: relative; padding-right: 120px; box-sizing: border-box; }
ytmusic-player-controls .content-info-wrapper > [data-ytx-mount] { position: absolute; right: 0; top: 50%; transform: translateY(-50%); }
ytmusic-player-controls .content-info-wrapper > [data-ytx-mount="m.sleep.bar"] { right: 40px; }
/* der farbverlauf ist hoeher als sein bild, die wiederholung zeigte als dunklen balken den anfang nochmal */
.background-gradient { background-size: 100% 100% !important; background-repeat: no-repeat !important; }
/* mit dem ytx favorit knopf ist die knopfzeile breiter als die spalte, umbrechen statt links abschneiden */
ytmusic-responsive-header-renderer .action-buttons { flex-wrap: wrap !important; justify-content: center !important; row-gap: 8px; }
/* album und playlist kopf: youtube klebt ihn mit hoehe 0 fest, dadurch rutscht er am listenende mit nach unten */
/* erst ab 1150px stehen kopf und liste nebeneinander, darunter wuerde er die titel verdecken */
@media (min-width: 1150px) {
  ytmusic-two-column-browse-results-renderer > #primary { position: sticky !important; top: calc(var(--ytmusic-nav-bar-height, 64px) + 16px) !important; align-self: flex-start !important; height: auto !important; }
  ytmusic-two-column-browse-results-renderer > #primary ytmusic-responsive-header-renderer > :first-child { margin-top: 0 !important; }
}
/* quer ist das handy breiter als 600px, dort zaehlt die geringe hoehe */
@media (max-width: 600px), (pointer: coarse) and (max-height: 500px) {
  /* handy: das bunte titelbild oben laeuft sanft aus statt mit harter kante zu enden */
  ytmusic-fullbleed-thumbnail-renderer { display: none !important; }
  /* diese ebene deckt auf dem handy die titelbilder der karten komplett ab */
  .image-wrapper ytmusic-background-overlay-renderer { display: none !important; }
  /* playerleiste nimmt wie in der music app die farbe des titels an */
  ytmusic-app-layout #player-bar-background { background: transparent !important; }
  ytmusic-player-bar { background: color-mix(in srgb, var(--ytx-tint, #212121) 78%, #000) !important; }
  ytmusic-nav-bar a.app-install-link { display: none !important; }
  /* stern, mond und warteschlangen info gehoeren zum player, bei geschlossenem player nicht in die seite ragen lassen */
  ytmusic-app-layout:is([player-ui-state="PLAYER_BAR_ONLY"], [player-ui-state="INACTIVE"]) ytmusic-player-page [data-ytx-mount] { display: none !important; }
  ytmusic-nav-bar [data-ytx-mount="m.hub.button"] { display: none !important; }
  ytmusic-nav-bar [data-ytx-mount="top.ytx"] { margin: 0 2px !important; padding: 0 7px !important; }
  .ytx-m-shelf { max-width: none; padding-inline: 16px; }
  .ytx-m-chips { flex-wrap: nowrap; overflow-x: auto; }
}
`

// titelbilder: music laedt sie erst beim einblenden und laesst sie bei fehlern leer
// leere bilder bekommen die adresse aus den daten, fehlgeschlagene werden bis zu dreimal neu geladen
const imgTries = new WeakMap()

function thumbUrl(img) {
  let el = img.closest('ytmusic-thumbnail-renderer, yt-img-shadow')
  for (let i = 0; el && i < 3; i++, el = el.parentElement) {
    const d = dataOf(el)
    const list = d?.thumbnail?.thumbnails || d?.thumbnails || d?.musicThumbnailRenderer?.thumbnail?.thumbnails
    if (list?.length) return list[list.length - 1].url
  }
  // die playerleiste hat kein eigenes datenobjekt, das cover steht in den mediensteuerungsdaten
  if (img.closest('ytmusic-player-bar')) {
    const art = navigator.mediaSession?.metadata?.artwork
    if (art?.length) return art[art.length - 1].src
  }
  return ''
}

function fixImages() {
  for (const img of document.querySelectorAll('ytmusic-app img')) {
    if (img.closest('[data-ytx-own]')) continue
    const tries = imgTries.get(img) || 0
    if (tries >= 3) continue
    const src = img.getAttribute('src') || ''
    if (!src || src.startsWith('data:')) {
      const r = img.getBoundingClientRect()
      const inBar = !!img.closest('ytmusic-player-bar')
      if (!inBar && (r.width < 8 || r.bottom < -200 || r.top > innerHeight + 400)) continue
      const url = thumbUrl(img)
      if (!url) continue
      imgTries.set(img, tries + 1)
      img.src = url
    } else if (img.complete && img.naturalWidth === 0) {
      imgTries.set(img, tries + 1)
      img.removeAttribute('src')
      setTimeout(() => (img.src = src), 50)
    }
  }
}

// farbton der seite, ihn nimmt auf dem handy auch die playerleiste an
function syncTint() {
  const g = document.querySelector('.background-gradient')
  if (!g) return
  const all = getComputedStyle(g).backgroundImage.match(/rgba?\([^)]*\)/g)
  const c = all?.[all.length - 1]
  if (c && document.documentElement.style.getPropertyValue('--ytx-tint') !== c) document.documentElement.style.setProperty('--ytx-tint', c)
}

export function initMusicUiCss() {
  setCss('music.ui', PAGE_CSS)
  const t = setInterval(syncTint, 1500)
  const ti = setInterval(fixImages, 2000)
  onDispose(() => clearInterval(ti))
  onDispose(() => clearInterval(t))
}

export function iconButton({ icon, label, title, pressed, onClick }) {
  const b = h('button', { type: 'button', class: 'ytx-m-iconbtn', title: title || label || '', 'aria-pressed': pressed == null ? undefined : String(!!pressed) }, h('span', { class: 'ytx-m-ico' }, hasIcon(icon) ? svgIcon(icon, 22) : icon), label && h('span', { class: 'ytx-m-lbl', text: label }))
  b.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    onClick?.(e, b)
  })
  return b
}

export function pill({ label, title, onClick }) {
  const b = h('button', { type: 'button', class: 'ytx-m-pill', title: title || label, text: label })
  b.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    onClick?.(e, b)
  })
  return b
}

// ---------- schublade im shadow dom ----------

const DRAWER_CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.wrap { position: fixed; z-index: 2200; top: 64px; right: 0; bottom: 72px; width: min(520px, 100vw); display: flex; flex-direction: column;
  font: 400 14px/1.4 Roboto, Arial, sans-serif; color: var(--ytmusic-text-primary, #fff); background: var(--ytx-m-bg, #121212); border-left: 1px solid rgba(255,255,255,.1); box-shadow: -8px 0 32px rgba(0,0,0,.45); }
.wrap[hidden] { display: none; }
header { display: flex; align-items: center; gap: 8px; padding: 14px 8px 8px 16px; }
header h2 { flex: 1; margin: 0; font-size: 20px; font-weight: 700; }
.tabs { flex: none; display: flex; gap: 8px; padding: 0 16px 10px; overflow-x: auto; scrollbar-width: none; }
.tab { flex: none; white-space: nowrap; }
.tab, .chip { border: 0; cursor: pointer; padding: 7px 12px; border-radius: 8px; font: 500 13px/1.3 inherit; font-family: inherit; color: var(--ytmusic-text-primary, #fff); background: rgba(255,255,255,.08); }
.tab:hover, .chip:hover { background: rgba(255,255,255,.16); }
.tab[aria-selected="true"], .chip[aria-pressed="true"] { color: #000; background: #fff; }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 4px 14px 8px; border-bottom: 1px solid rgba(255,255,255,.08); }
.tools label { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--ytmusic-text-secondary, #aaa); }
.tools input[type=range] { width: 130px; accent-color: #fff; }
.tools button.select { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; cursor: pointer; }
.tools button.select > span { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.tools button.select, .tools input[type=search] { font: inherit; font-size: 12px; padding: 4px 8px; border-radius: 8px; border: 1px solid rgba(255,255,255,.15); color: inherit; background: rgba(255,255,255,.06); }
main { flex: 1; overflow: auto; padding: 6px 6px 16px; }
.status { padding: 8px 10px; font-size: 12px; color: var(--ytmusic-text-secondary, #aaa); }
.status.err { color: #ff8a80; }
.row { display: grid; grid-template-columns: 44px 1fr auto; gap: 10px; align-items: center; padding: 6px 8px; border-radius: 8px; }
.row:hover { background: rgba(255,255,255,.06); }
.row img, .row .ph { width: 44px; height: 44px; border-radius: 4px; object-fit: cover; background: rgba(255,255,255,.08); }
.row .t { min-width: 0; }
.row .title { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 500; }
.row .sub { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 12px; color: var(--ytmusic-text-secondary, #aaa); }
.reasons { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px; }
.reason { font-size: 11px; padding: 2px 7px; border-radius: 4px; color: var(--ytmusic-text-secondary, #bbb); background: rgba(255,255,255,.07); }
.acts { display: flex; gap: 2px; opacity: .55; }
.row:hover .acts { opacity: 1; }
@media (hover: none) { .acts { opacity: 1; } .ib { width: 38px; height: 38px; } .tab, .chip { padding: 8px 12px; font-size: 13px; } }
.ib { display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; cursor: pointer; width: 30px; height: 30px; border-radius: 15px; font-size: 15px; color: inherit; background: transparent; }
.ib:hover { background: rgba(255,255,255,.12); }
.btn { border: 0; cursor: pointer; padding: 6px 12px; border-radius: 16px; font: 500 12px/1.3 inherit; font-family: inherit; color: #000; background: #fff; }
.btn.sec { color: inherit; background: rgba(255,255,255,.1); }
.btn:disabled { opacity: .5; cursor: default; }
.menu { position: fixed; z-index: 10; min-width: 200px; padding: 6px 0; border-radius: 10px; background: #282828; box-shadow: 0 6px 24px rgba(0,0,0,.5); }
.menu button { display: block; width: 100%; padding: 7px 14px; border: 0; text-align: left; font: inherit; color: inherit; background: none; cursor: pointer; }
.menu button:hover { background: rgba(255,255,255,.08); }
.section-title { padding: 16px 10px 6px; font-size: 16px; font-weight: 700; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 10px; padding: 4px 8px; }
.card { cursor: pointer; min-width: 0; }
.card img { width: 100%; aspect-ratio: 1; border-radius: 6px; object-fit: cover; background: rgba(255,255,255,.08); }
.card .title { font-size: 12px; font-weight: 500; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.card .sub { font-size: 11px; color: var(--ytmusic-text-secondary, #aaa); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.new { color: #ffc83d; }
@media (max-width: 600px) {
  .wrap { z-index: 2350; left: 0; right: 0; top: 6vh; bottom: 0; width: auto; border: 0; border-radius: 24px 24px 0 0; box-shadow: 0 0 0 100vmax rgba(0,0,0,.6); }
  .ib { width: 44px !important; height: 44px !important; border-radius: 22px; }
  .row img, .row .ph { width: 48px; height: 48px; border-radius: 6px; }
}
`

export function createDrawer({ title, onClose }) {
  const host = h('ytx-music-drawer', { 'data-ytx-own': '' })
  const shadow = host.attachShadow({ mode: 'closed' })
  const style = document.createElement('style')
  style.textContent = DRAWER_CSS
  const heading = h('h2', { text: title })
  const close = h('button', { class: 'ib', title: 'Schließen', 'aria-label': 'Schließen' }, svgIcon('close', 20))
  const tabs = h('div', { class: 'tabs' })
  const tools = h('div', { class: 'tools' })
  const main = h('main')
  const wrap = h('div', { class: 'wrap', hidden: true }, h('header', null, heading, close), tabs, tools, main)
  shadow.append(style, wrap)
  close.addEventListener('click', () => api.close())
  for (const type of ['keydown', 'keyup', 'keypress']) listen(shadow, type, (e) => {
    if (e.key === 'Escape' && type === 'keydown') api.close()
    e.stopPropagation()
  })
  let menu = null
  const closeMenu = () => {
    menu?.remove()
    menu = null
  }
  listen(shadow, 'click', (e) => {
    if (menu && !menu.contains(e.composedPath()[0])) closeMenu()
  })
  const api = {
    host,
    shadow,
    tabs,
    tools,
    main,
    setTitle: (t) => (heading.textContent = t),
    get isOpen() {
      return !wrap.hidden
    },
    open() {
      if (!host.isConnected) document.documentElement.append(host)
      wrap.hidden = false
    },
    close() {
      wrap.hidden = true
      closeMenu()
      onClose?.()
    },
    toggle() {
      wrap.hidden ? api.open() : api.close()
    },
    menu(anchor, items) {
      closeMenu()
      const r = anchor.getBoundingClientRect()
      menu = h('div', { class: 'menu' })
      for (const [label, fn] of items) {
        const b = h('button', { type: 'button', text: label })
        b.addEventListener('click', (e) => {
          e.stopPropagation()
          closeMenu()
          fn()
        })
        menu.append(b)
      }
      wrap.append(menu)
      const w = 220
      menu.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`
      menu.style.top = `${Math.min(window.innerHeight - 260, r.bottom + 4)}px`
    }
  }
  onDispose(() => host.remove())
  return api
}

export function artistNames(t) {
  return (t.artists || []).map((a) => a.name).join(', ')
}

export function trackRow(item, { explain = true, onPlay, onMenu, extra } = {}) {
  const img = item.thumbnail ? h('img', { src: item.thumbnail, loading: 'lazy', alt: '' }) : h('div', { class: 'ph' })
  const sub = [artistNames(item), item.album?.name, item.durationSec ? formatDuration(item.durationSec) : null].filter(Boolean).join(' · ')
  const reasons = explain && item.reasons?.length ? h('div', { class: 'reasons' }, ...item.reasons.slice(0, 4).map((r) => h('span', { class: 'reason', text: r }))) : null
  const play = h('button', { class: 'ib', title: 'Abspielen' }, svgIcon('play', 22))
  const more = h('button', { class: 'ib', title: 'Feedback und mehr' }, svgIcon('more', 22))
  play.addEventListener('click', (e) => {
    e.stopPropagation()
    onPlay?.(item)
  })
  more.addEventListener('click', (e) => {
    e.stopPropagation()
    onMenu?.(item, more)
  })
  const row = h('div', { class: 'row' }, img, h('div', { class: 't' }, h('div', { class: 'title', text: item.title || item.videoId }), h('div', { class: 'sub', text: sub }), reasons, extra), h('div', { class: 'acts' }, play, more))
  row.addEventListener('dblclick', () => onPlay?.(item))
  return row
}
