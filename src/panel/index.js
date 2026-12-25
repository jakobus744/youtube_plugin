import { icon } from '../core/icons.js'
import { h } from '../core/dom.js'
import { onDispose, listen } from '../core/lifecycle.js'
import { PANEL_CSS } from './styles.js'
import { displayTab, lookTab, layoutTab, behaviorTab, filterTab, featuresTab, profilesTab, diagnoseTab } from './tabs.js'
import { button } from '../features/ui.js'
import { summarize, runChecks } from '../core/diagnose.js'
import { musicTab, musicDataTab, musicStatsTab } from './musicTabs.js'
import { subGroupsTab, watchStatsTab, downloadsTab } from './youtubeTabs.js'
import { statsTab } from './statsTab.js'
import { site } from '../sites/index.js'
import { makeMovable } from './geometry.js'

// name, inhalt, symbol, gruppe auf der startseite
const ALL_TABS = {
  look: ['Farben & Schrift', lookTab, 'color', 0],
  display: ['Ausblenden', displayTab, 'eye', 0],
  layout: ['Anordnung', layoutTab, 'layout', 0],
  behavior: ['Verhalten', behaviorTab, 'sliders', 0],
  filters: ['Filter', filterTab, 'filter', 0],
  features: ['Funktionen', featuresTab, 'grid', 0],
  music: ['Empfehlungen', musicTab, 'note', 1],
  musicData: ['Hörverlauf', musicDataTab, 'clock', 1],
  subGroups: ['Abo-Gruppen', subGroupsTab, 'group', 1],
  downloads: ['Downloads', downloadsTab, 'download', 1],
  stats: ['Medienzeit', statsTab, 'chart', 1],
  musicStats: ['Hörstatistik', musicStatsTab, 'chart', 1],
  watchStats: ['Schauzeit', watchStatsTab, 'clock', 1],
  profiles: ['Profile & Abgleich', profilesTab, 'user', 2],
  diagnose: ['Diagnose', diagnoseTab, 'pulse', 2]
}
// lange seiten: jeder abschnitt klappt auf, der genannte ist gleich offen
const FOLD = { look: 'Theme', filters: 'Typen', profiles: 'Profile', music: 'Entdecken', musicData: 'Hörverlauf' }

const TABS = Object.keys(ALL_TABS).filter((id) => site.panelTabs.includes(id)).map((id) => [id, ...ALL_TABS[id]])

export function createPanel(app) {
  const host = h('ytx-panel', { 'data-ytx-own': '' })
  const shadow = host.attachShadow({ mode: 'closed' })
  const style = document.createElement('style')
  style.textContent = PANEL_CSS
  shadow.append(style)

  const closeBtn = h('button', { class: 'iconbtn', title: 'Schließen (Alt+Y)', 'aria-label': 'Schließen' }, icon('close', 22))
  const backBtn = h('button', { class: 'iconbtn back', title: 'Zurück', 'aria-label': 'Zurück', hidden: true }, icon('back', 22))
  const heading = h('span', { class: 'logo' })
  const main = h('main')
  const status = h('div', { class: 'flash', role: 'status', hidden: true })
  const head = h('header', null, backBtn, heading, closeBtn)
  const panel = h('div', { class: 'panel', hidden: true }, head, main, status)
  shadow.append(panel)
  const rectKey = `panelRect.${site.id}`
  const geo = makeMovable(panel, head, {
    load: () => app.store.settings[rectKey] || null,
    save: (r) => app.store.updateSettings((s) => (r ? (s[rectKey] = r) : delete s[rectKey]))
  })

  // null ist die startseite
  let tab = null
  let content = null
  let flashTimer = null
  let countTimer = null

  closeBtn.addEventListener('click', () => close())
  backBtn.addEventListener('click', () => select(null))

  function select(id) {
    tab = TABS.some(([x]) => x === id) ? id : null
    render()
    main.scrollTop = 0
  }

  function homePage() {
    const root = h('div', { class: 'home' })
    const sum = summarize(runChecks())
    const extra = { profiles: app.store.profiles().find((p) => p.active)?.name, diagnose: sum.fail ? `${sum.fail} Fehler` : `v${app.version}` }
    let box = null
    let last = null
    for (const [id, label, , ico, group] of TABS) {
      if (group !== last) root.append((box = h('div', { class: 'block' })))
      last = group
      const b = h('button', { type: 'button', class: 'nav' }, icon(ico, 22), h('span', { class: 'name', text: label }), extra[id] && h('span', { class: 'extra', text: extra[id] }), icon('next', 20))
      b.addEventListener('click', () => select(id))
      box.append(b)
    }
    return root
  }

  // ueberschrift und alles bis zur naechsten wird ein aufklappbarer abschnitt
  function fold(root, id) {
    const opened = ((app.ui.folds ||= {})[id] ||= new Set([FOLD[id]]))
    let body = null
    for (const el of [...root.children]) {
      if (el.tagName === 'H3') {
        const name = el.textContent
        body = h('div', { class: 'body' })
        const det = h('details', { open: opened.has(name) }, h('summary', null, name), body)
        det.addEventListener('toggle', () => (det.open ? opened.add(name) : opened.delete(name)))
        el.replaceWith(det)
      } else if (body) body.append(el)
    }
  }

  function render() {
    if (panel.hidden) return
    const scroll = main.scrollTop
    const def = TABS.find(([id]) => id === tab)
    backBtn.hidden = !def
    heading.textContent = def ? def[1] : 'ytx'
    try {
      content = def ? def[2](app) : homePage()
      if (def && FOLD[tab]) fold(content, tab)
    } catch (e) {
      app.log.error(`panel ${tab}`, e)
      content = h('p', { class: 'err', text: `Seite konnte nicht gezeichnet werden: ${e.message}` })
    }
    main.replaceChildren(content)
    main.scrollTop = scroll
  }

  app.rerender = render
  app.flash = (text) => {
    status.textContent = text
    status.hidden = false
    clearTimeout(flashTimer)
    flashTimer = setTimeout(() => (status.hidden = true), 3500)
  }

  function open() {
    if (!host.isConnected) document.documentElement.append(host)
    panel.hidden = false
    geo.place()
    render()
    clearInterval(countTimer)
    // treffer zahlen ab und zu auffrischen solange offen
    countTimer = setInterval(() => {
      if (panel.hidden) return
      if ((tab === 'display' || tab === 'diagnose') && !shadow.activeElement) content?.refreshCounts?.()
    }, 3000)
  }
  function close() {
    panel.hidden = true
    tab = null
    clearInterval(countTimer)
  }
  function toggle() {
    panel.hidden ? open() : close()
  }

  app.store.subscribe((cfg, reason) => {
    if (panel.hidden) return
    if (reason === 'panel') return
    if (reason !== 'settings' && !reason.startsWith('bucket:')) render()
  })

  listen(shadow, 'keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      close()
    }
    // youtube tastenkuerzel nicht ausloesen waehrend im panel getippt wird
    if (!e.altKey && !e.ctrlKey && !e.metaKey && e.key !== 'Escape') e.stopPropagation()
  })
  for (const type of ['keyup', 'keypress']) listen(shadow, type, (e) => e.stopPropagation())

  document.documentElement.append(host)
  onDispose(() => {
    clearInterval(countTimer)
    geo.stop()
    host.remove()
  })

  return { open, close, toggle, render, select, shadow, get isOpen() { return !panel.hidden } }
}

export function mastheadButton(app, panel) {
  return app.mount({
    id: 'top.ytx',
    anchor: 'top.buttons',
    position: 'prepend',
    when: () => app.store.settings.panelButton !== false,
    create: () => {
      const b = button({ label: 'ytx', title: 'ytx Einstellungen (Alt+Y)', small: true, onClick: () => panel.toggle() })
      b.style.margin = '0 8px'
      return b
    }
  })
}
