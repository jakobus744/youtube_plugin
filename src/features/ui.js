import { h, clear } from '../core/dom.js'
import { setCss } from '../core/css.js'
import { listen, onDispose } from '../core/lifecycle.js'
import { icon as svgIcon, hasIcon } from '../core/icons.js'
import { SURFACE_VARS, PHONE } from './sheet.js'

// gemeinsame bausteine fuer eingefuegte elemente in der youtube seite
// farben ueber youtube tokens damit themes greifen

const CSS = `
.ytx-btn { all: initial; visibility: inherit; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px; border-radius: 18px; cursor: pointer; white-space: nowrap; user-select: none;
  font: 500 14px/36px Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-primary, #f1f1f1); background: var(--yt-sys-color-baseline--tonal-background, rgba(255,255,255,.1)); }
.ytx-btn:hover { background: var(--yt-sys-color-baseline--mono-tonal-hover, rgba(255,255,255,.2)); }
.ytx-btn:focus-visible { outline: 2px solid var(--yt-sys-color-baseline--call-to-action, #3ea6ff); }
.ytx-btn[disabled] { opacity: .5; cursor: default; }
.ytx-btn .ytx-ico { display: inline-flex; font-size: 16px; line-height: 1; }
.ytx-btn, .ytx-split { flex: none !important; }
.ytx-split { all: initial; visibility: inherit; display: inline-flex; align-items: stretch; margin-left: 8px; vertical-align: middle; }
.ytx-modal { position: fixed; z-index: 2500; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.5); }
.ytx-modal > div { width: min(720px, 92vw); max-height: 80vh; display: flex; flex-direction: column; gap: 10px; padding: 16px; border-radius: 12px;
  font: 400 14px/1.4 Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-primary, #f1f1f1); background: var(--yt-sys-color-baseline--menu-background, #282828); }
.ytx-modal textarea { flex: 1; min-height: 300px; resize: vertical; padding: 8px; border-radius: 8px; font: 12px/1.4 ui-monospace, Consolas, monospace;
  color: inherit; background: var(--yt-sys-color-baseline--raised-background, #1f1f1f); border: 1px solid var(--yt-sys-color-baseline--outline, #444); }
.ytx-modal .ytx-row { display: flex; gap: 8px; justify-content: flex-end; align-items: center; }
.ytx-split > .ytx-btn:first-child { border-radius: 18px 0 0 18px; padding-right: 10px; }
.ytx-split > .ytx-btn:last-child { border-radius: 0 18px 18px 0; padding: 0 10px; border-left: 1px solid var(--yt-sys-color-baseline--outline, rgba(255,255,255,.2)); }
.ytx-small { height: 28px; line-height: 28px; font-size: 12px; padding: 0 10px; border-radius: 14px; }
.ytx-inline { all: initial; font: inherit; color: inherit; visibility: inherit; }
.ytx-note { all: initial; visibility: inherit; display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; font: 400 12px/1.4 Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-secondary, #aaa); }
.ytx-note b { font-weight: 500; color: var(--yt-sys-color-baseline--text-primary, #f1f1f1); }
.ytx-link { all: initial; visibility: inherit; cursor: pointer; font: 500 12px/1.4 Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--call-to-action, #3ea6ff); }
.ytx-link:hover { text-decoration: underline; }
.ytx-menu { ${SURFACE_VARS} position: fixed; z-index: 2300; min-width: 240px; max-width: 340px; max-height: 70vh; overflow: auto; padding: 8px 0; border-radius: 12px; box-sizing: border-box;
  font: 400 14px/1.35 Roboto, Arial, sans-serif; color: var(--yx-fg); background: var(--yx-bg);
  box-shadow: 0 4px 32px rgba(0,0,0,.4); }
.ytx-menu-title { padding: 8px 16px 6px; font-size: 13px; font-weight: 500; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--yx-fg2); }
.ytx-menu-item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 16px; box-sizing: border-box; cursor: pointer; border: 0; background: none; text-align: left; font: inherit; color: inherit; }
.ytx-menu-item:focus { outline: none; box-shadow: none; }
.ytx-menu-item:hover, .ytx-menu-item:focus-visible { outline: none; background: var(--yx-tone); }
.ytx-menu-item[disabled] { opacity: .45; cursor: default; background: none; }
.ytx-menu-item .ytx-check { flex: none; width: 20px; height: 20px; color: var(--yx-fg); }
.ytx-menu-item .ytx-sub { margin-left: auto; padding-left: 12px; font-size: 12px; color: var(--yx-fg2); }
.ytx-menu-sep { height: 1px; margin: 8px 16px; background: var(--yx-tone); }
.ytx-menu-foot { padding: 6px 16px 2px; font-size: 12px; color: var(--yx-fg2); }
.ytx-menu-scrim { display: none; }
/* am handy kommt das menue von unten, mit zeilen in daumengroesse */
@media ${PHONE} {
  .ytx-menu-scrim { display: block; position: fixed; z-index: 2299; inset: 0; background: rgba(0,0,0,.6); }
  .ytx-menu { left: 0 !important; right: 0; top: auto !important; bottom: 0; width: 100%; max-width: 640px; margin: 0 auto; padding: 12px 0 16px; border-radius: 24px 24px 0 0; font-size: 16px; box-shadow: none; animation: ytx-menu-up .2s cubic-bezier(.2,.8,.2,1); }
  .ytx-menu-title { padding: 8px 20px 10px; font-size: 14px; }
  .ytx-menu-item { min-height: 48px; padding: 10px 20px; gap: 16px; }
  .ytx-menu-sep { margin: 8px 20px; }
  .ytx-menu-foot { padding: 8px 20px 0; font-size: 13px; }
}
@keyframes ytx-menu-up { from { transform: translateY(100%); } }
@media (prefers-reduced-motion: reduce) { .ytx-menu { animation: none; } }
.ytx-toast { position: fixed; z-index: 2400; left: 50%; bottom: 32px; transform: translateX(-50%); box-sizing: border-box; width: max-content; max-width: min(480px, calc(100vw - 32px)); padding: 12px 18px; border-radius: 12px;
  font: 400 14px/1.3 Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-primary-inverse, #0f0f0f); background: var(--yt-sys-color-baseline--inverted-background, var(--yt-sys-color-baseline--text-primary, #f1f1f1)); box-shadow: 0 4px 16px rgba(0,0,0,.3); }
.ytx-toast:has(button) { display: flex; align-items: center; gap: 8px; padding: 4px 6px 4px 18px; }
.ytx-toast button { all: initial; cursor: pointer; padding: 12px; font: 500 14px/1.3 Roboto, Arial, sans-serif; color: inherit; text-decoration: underline; text-underline-offset: 3px; }
.ytx-toast[data-kind="error"] { background: #c62828; color: #fff; }
.ytx-badge { position: absolute; right: 4px; top: 4px; padding: 1px 5px; border-radius: 4px; pointer-events: none; font: 500 11px/16px Roboto, Arial, sans-serif; color: #fff; background: rgba(0,0,0,.75); }
`

export function initUiCss() {
  setCss('ui', CSS)
}

export function button({ label, icon, title, small, onClick }) {
  const b = h('button', { class: ['ytx-btn', small && 'ytx-small'], type: 'button', title, 'data-ytx-own': '' }, icon && h('span', { class: 'ytx-ico' }, hasIcon(icon) ? svgIcon(icon, 18) : icon), label && h('span', { class: 'ytx-label', text: label }))
  if (onClick)
    b.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      onClick(e)
    })
  return b
}

export function splitButton({ label, icon, title, onMain, onMenu }) {
  const main = button({ label, icon, title, onClick: onMain })
  const more = button({ icon: 'down', title: 'Optionen', onClick: (e) => onMenu(more, e) })
  const wrap = h('div', { class: 'ytx-split', 'data-ytx-own': '' }, main, more)
  wrap.main = main
  wrap.more = more
  return wrap
}

let openMenu = null

// true, wenn ein menue offen war
export function closeMenu() {
  const was = !!openMenu
  openMenu?.__scrim.remove()
  openMenu?.remove()
  openMenu = null
  return was
}

// items: {title} | {sep} | {label, sub, checked, disabled, run} | {foot}
export function showMenu(anchorEl, items) {
  const wasOpenForThis = openMenu && openMenu.__anchor === anchorEl
  closeMenu()
  if (wasOpenForThis) return
  const menu = h('div', { class: 'ytx-menu', role: 'menu', 'data-ytx-own': '' })
  menu.__anchor = anchorEl
  for (const it of items) {
    if (!it) continue
    if (it.sep) menu.append(h('div', { class: 'ytx-menu-sep' }))
    else if (it.title) menu.append(h('div', { class: 'ytx-menu-title', text: it.title }))
    else if (it.foot) menu.append(h('div', { class: 'ytx-menu-foot', text: it.foot }))
    else {
      const b = h(
        'button',
        { class: 'ytx-menu-item', role: 'menuitem', type: 'button', disabled: it.disabled },
        it.checked !== undefined && h('span', { class: 'ytx-check' }, it.checked && svgIcon('check', 20)),
        h('span', { text: it.label }),
        it.sub && h('span', { class: 'ytx-sub', text: it.sub })
      )
      b.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        if (!it.keepOpen) closeMenu()
        it.run?.()
      })
      menu.append(b)
    }
  }
  menu.__scrim = h('div', { class: 'ytx-menu-scrim', 'data-ytx-own': '' })
  menu.__scrim.addEventListener('click', closeMenu)
  document.body.append(menu.__scrim, menu)
  const r = anchorEl.getBoundingClientRect()
  const mw = menu.offsetWidth
  const mh = menu.offsetHeight
  let left = Math.min(r.left, window.innerWidth - mw - 8)
  let top = r.bottom + 6
  if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6)
  menu.style.left = `${Math.max(8, left)}px`
  menu.style.top = `${top}px`
  openMenu = menu
  // nur mit maus und tastatur, auf dem handy wirkt der erste eintrag sonst angetippt
  if (matchMedia('(pointer: fine)').matches) menu.querySelector('.ytx-menu-item:not([disabled])')?.focus({ preventScroll: true })
}

// auswahl im eigenen design, das fenster von android dafuer ist grau und eckig
export function menuSelect(options, value, onChange, { title, hint } = {}) {
  let cur = options.some(([v]) => v === value) ? value : options[0]?.[0]
  const text = h('span')
  const b = h('button', { type: 'button', class: 'select', title: hint, 'aria-haspopup': 'menu' }, text, svgIcon('down', 20))
  const show = () => (text.textContent = options.find(([v]) => v === cur)?.[1] ?? '')
  show()
  b.addEventListener('click', () => {
    const head = typeof title === 'function' ? title(b) : title
    showMenu(b, [head && { title: head }, ...options.map(([v, l]) => ({ label: l, checked: v === cur, run: () => {
      if (v === cur) return
      cur = v
      show()
      onChange(v)
    } }))])
  })
  return b
}

let toastEl = null
let toastTimer = null

// action: { label, run } haengt einen knopf an. gibt eine funktion zum schliessen zurueck
export function toast(text, kind = 'info', ms = 2600, action = null) {
  toastEl?.remove()
  clearTimeout(toastTimer)
  toastEl = h('div', { class: 'ytx-toast', 'data-kind': kind, 'data-ytx-own': '', role: 'status', text })
  const el = toastEl
  const close = () => {
    el.remove()
    if (toastEl === el) toastEl = null
  }
  if (action) {
    const b = h('button', { type: 'button', text: action.label })
    b.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      close()
      action.run()
    })
    el.append(b)
  }
  document.body.append(toastEl)
  toastTimer = setTimeout(close, ms)
  return close
}

// fallback wenn die zwischenablage blockiert ist
export function textDialog(title, text) {
  document.querySelector('.ytx-modal')?.remove()
  const ta = h('textarea', { readonly: true, spellcheck: 'false' })
  ta.value = text
  const close = () => modal.remove()
  const closeBtn = button({ label: 'Schließen', onClick: close })
  const modal = h('div', { class: 'ytx-modal', 'data-ytx-own': '' }, h('div', null, h('b', { text: title }), h('span', { class: 'ytx-note', text: 'Die Zwischenablage war blockiert. Der Text ist markiert, kopiere ihn mit Strg+C.' }), ta, h('div', { class: 'ytx-row' }, closeBtn)))
  modal.addEventListener('click', (e) => e.target === modal && close())
  modal.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Escape') close()
  })
  document.body.append(modal)
  ta.focus()
  ta.select()
}

export function setButtonBusy(btn, busy, label) {
  const l = btn.querySelector('.ytx-label')
  if (busy) {
    btn.__label ??= l?.textContent
    btn.disabled = true
    if (l && label) l.textContent = label
  } else {
    btn.disabled = false
    if (l && btn.__label != null) l.textContent = btn.__label
    btn.__label = null
  }
}

export function initMenuDismiss() {
  listen(document, 'pointerdown', (e) => {
    if (openMenu && !e.composedPath().includes(openMenu) && !e.composedPath().includes(openMenu.__scrim) && !e.composedPath().includes(openMenu.__anchor)) closeMenu()
  }, true)
  listen(document, 'keydown', (e) => e.key === 'Escape' && closeMenu(), true)
  listen(window, 'resize', closeMenu)
  listen(document, 'yt-navigate-start', closeMenu)
  onDispose(() => {
    closeMenu()
    toastEl?.remove()
  })
}

export { h, clear }
