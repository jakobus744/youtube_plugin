import { h } from '../core/dom.js'
import { setCss } from '../core/css.js'
import { icon } from '../core/icons.js'
import { IS_MUSIC } from '../core/site.js'
import { onDispose } from '../core/lifecycle.js'

// gemeinsame flaeche fuer alles was ytx ueber die seite legt
// am handy ein blatt von unten, am rechner eine karte unten links

const T = IS_MUSIC
  ? { bg: '--ytmusic-brand-background-solid, #212121', fg: '--ytmusic-text-primary, #fff', fg2: '--ytmusic-text-secondary, #aaa' }
  : { bg: '--yt-sys-color-baseline--menu-background, #282828', fg: '--yt-sys-color-baseline--text-primary, #f1f1f1', fg2: '--yt-sys-color-baseline--text-secondary, #aaa' }

// tonwerte aus der schriftfarbe, damit jedes theme passt
export const SURFACE_VARS = `--yx-bg: var(${T.bg}); --yx-fg: var(${T.fg}); --yx-fg2: var(${T.fg2});
  --yx-tone: color-mix(in srgb, var(--yx-fg) 10%, transparent); --yx-tone2: color-mix(in srgb, var(--yx-fg) 18%, transparent);`

export const PHONE = '(max-width: 600px), (pointer: coarse) and (max-height: 500px)'

const CSS = `
.ytx-sheet { ${SURFACE_VARS} position: fixed; z-index: 2350; inset: 0; display: flex; align-items: flex-end; pointer-events: none; }
.ytx-sheet * { box-sizing: border-box; }
.ytx-sheet-box { pointer-events: auto; display: flex; flex-direction: column; width: 380px; max-height: min(720px, calc(100vh - 170px)); margin: 0 0 88px 16px; border-radius: 16px; overflow: hidden;
  font: 400 14px/1.45 Roboto, Arial, sans-serif; color: var(--yx-fg); background: var(--yx-bg); box-shadow: 0 12px 40px rgba(0,0,0,.5); }
.ytx-sheet-head { flex: none; display: flex; align-items: flex-start; gap: 4px; padding: 16px 8px 8px 20px; }
.ytx-sheet-head > div { flex: 1; min-width: 0; }
.ytx-sheet-title { font-size: 20px; line-height: 1.25; font-weight: 700; }
.ytx-sheet-sub { margin-top: 2px; color: var(--yx-fg2); }
.ytx-sheet-ib { all: unset; box-sizing: border-box; flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin-top: -8px; border-radius: 22px; color: var(--yx-fg); cursor: pointer; -webkit-tap-highlight-color: transparent; }
.ytx-sheet-ib:active, .ytx-sheet-ib:hover { background: var(--yx-tone); }
.ytx-sheet-ib:focus-visible { outline: 2px solid var(--yx-fg); outline-offset: -2px; }
.ytx-sheet-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--yx-tone2) transparent; overscroll-behavior: contain; padding: 8px 20px 20px; }
.ytx-sheet-grip { display: none; }
@media ${PHONE} {
  .ytx-sheet { pointer-events: auto; background: rgba(0,0,0,.6); animation: ytx-sheet-fade .18s ease-out; }
  .ytx-sheet-box { width: 100%; max-width: 640px; max-height: 88vh; margin: 0 auto; border-radius: 24px 24px 0 0; box-shadow: none; animation: ytx-sheet-up .24s cubic-bezier(.2,.8,.2,1); }
  .ytx-sheet-grip { display: block; flex: none; width: 36px; height: 4px; margin: 10px auto 0; border-radius: 2px; background: var(--yx-tone2); }
  .ytx-sheet-head { touch-action: none; }
}
@keyframes ytx-sheet-up { from { transform: translateY(100%); } }
@keyframes ytx-sheet-fade { from { background: transparent; } }
@media (prefers-reduced-motion: reduce) { .ytx-sheet, .ytx-sheet-box { animation: none; } }
`

let open = null

export function closeSheet() {
  open?.()
}

// actions: [{ icon, label, run }] stehen als symbole neben schliessen
export function openSheet({ title, sub, body, actions = [], css = '', onClose }) {
  closeSheet()
  setCss('sheet', CSS + css)
  const ib = (name, label, run) => h('button', { type: 'button', class: 'ytx-sheet-ib', title: label, 'aria-label': label, onclick: run }, icon(name))
  const head = h('div', { class: 'ytx-sheet-head' },
    h('div', null, h('div', { class: 'ytx-sheet-title', text: title }), sub && h('div', { class: 'ytx-sheet-sub', text: sub })),
    ...actions.map((a) => ib(a.icon, a.label, a.run)),
    ib('close', 'Schließen', () => close()))
  const box = h('div', { class: 'ytx-sheet-box', role: 'dialog', 'aria-label': title }, h('div', { class: 'ytx-sheet-grip' }), head, h('div', { class: 'ytx-sheet-body' }, body))
  const root = h('div', { class: 'ytx-sheet', 'data-ytx-own': '' }, box)

  const onKey = (e) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    close()
  }
  const close = () => {
    if (open !== close) return
    open = null
    document.removeEventListener('keydown', onKey, true)
    root.remove()
    onClose?.()
  }
  root.addEventListener('click', (e) => e.target === root && close())
  document.addEventListener('keydown', onKey, true)

  // am kopf nach unten ziehen schliesst
  let y0 = null
  let dy = 0
  head.addEventListener('pointerdown', (e) => {
    if (!matchMedia(PHONE).matches || e.target.closest('button')) return
    y0 = e.clientY
    head.setPointerCapture(e.pointerId)
  })
  head.addEventListener('pointermove', (e) => {
    if (y0 == null) return
    dy = Math.max(0, e.clientY - y0)
    box.style.transform = `translateY(${dy}px)`
  })
  const end = (e) => {
    if (y0 == null) return
    y0 = null
    if (e.type === 'pointerup' && dy > 90) return close()
    dy = 0
    box.style.transform = ''
  }
  head.addEventListener('pointerup', end)
  head.addEventListener('pointercancel', end)

  open = close
  document.body.append(root)
  return close
}

onDispose(closeSheet)
