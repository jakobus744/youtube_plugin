import { icon } from '../core/icons.js'
import { h } from '../core/dom.js'
import { onDispose, listen } from '../core/lifecycle.js'
import { PANEL_CSS } from './styles.js'
import { displayTab, lookTab, currentDesign, layoutTab, behaviorTab, filterTab, featuresTab, profilesTab, diagnoseTab } from './tabs.js'
import { segmented } from './controls.js'
import { lookColors } from '../appliers/vars.js'
import { button, closeMenu } from '../features/ui.js'
import { downloadList } from '../features/youtube/downloads.js'
import { summarize, runChecks } from '../core/diagnose.js'
import { musicTab, musicDataTab } from './musicTabs.js'
import { subGroupsTab, downloadsTab } from './youtubeTabs.js'
import { statsTab, watchStatsTab, musicStatsTab } from './statsTab.js'
import { site } from '../sites/index.js'
import { makeMovable } from './geometry.js'

// name, symbol, teile der seite (id: name, inhalt), wann sie auftaucht
const PAGES = [
  ['look', 'Design', 'color', { look: ['Design', lookTab] }],
  ['hide', 'Ausblenden', 'eye', { display: ['Elemente', displayTab], filters: ['Videos', filterTab] }],
  ['use', 'Funktionen', 'grid', { features: ['Extras', featuresTab], behavior: ['Bedienung', behaviorTab], layout: ['Anordnung', layoutTab] }],
  ['mix', 'Empfehlungen', 'note', { music: ['Für dich', musicTab], musicData: ['Hörverlauf', musicDataTab] }],
  ['time', 'Medienzeit', 'chart', { stats: ['Alles', statsTab], watchStats: ['YouTube', watchStatsTab], musicStats: ['Music', musicStatsTab] }],
  ['groups', 'Abo-Gruppen', 'group', { subGroups: ['Abo-Gruppen', subGroupsTab] }, (app) => app.store.config.features['subs.groups']?.enabled],
  ['saved', 'Downloads', 'download', { downloads: ['Downloads', downloadsTab] }, () => downloadList().length],
  ['more', 'Einstellungen', 'sliders', { profiles: ['Profile', profilesTab], diagnose: ['Diagnose', diagnoseTab] }]
]
  .map(([id, label, ico, parts, when]) => ({ id, label, ico, when, parts: Object.entries(parts).filter(([p]) => site.panelTabs.includes(p)) }))
  .filter((p) => p.parts.length)
// lange seiten: jeder abschnitt klappt auf, der genannte ist gleich offen
const FOLD = { look: '', filters: 'Typen', profiles: 'Profile', music: 'Entdecken', musicData: 'Hörverlauf' }
const pageOf = (tab) => PAGES.find((p) => p.parts.some(([id]) => id === tab))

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
  backBtn.addEventListener('click', () => content?.goBack?.() || select(null))

  function select(id) {
    tab = pageOf(id) ? id : null
    render()
    main.scrollTop = 0
  }

  function homePage() {
    const root = h('div', { class: 'home' })
    const sum = summarize(runChecks())
    const extra = { look: currentDesign(app).label, more: sum.fail ? `${sum.fail} Fehler` : app.store.profiles().find((p) => p.active)?.name }
    for (const p of PAGES) {
      if (p.when && !p.when(app)) continue
      const b = h('button', { type: 'button', class: 'nav' }, icon(p.ico, 22), h('span', { class: 'name', text: p.label }), extra[p.id] && h('span', { class: 'extra', text: extra[p.id] }), icon('next', 20))
      b.addEventListener('click', () => select((app.ui.parts ||= {})[p.id] || p.parts[0][0]))
      root.append(b)
    }
    return root
  }

  // seiten aus mehreren teilen: umschalter oben, der zuletzt offene teil bleibt gemerkt
  function partBar(page) {
    ;(app.ui.parts ||= {})[page.id] = tab
    return page.parts.length > 1 ? h('div', { class: 'parts' }, segmented(page.parts.map(([id, d]) => [id, d[0]]), tab, select)) : null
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

  // farben direkt aus dem design, die tokens der seiten kommen nicht ueberall an
  function paint() {
    const c = lookColors(app.store.config.vars)
    const set = { '--bg': c.menu || c.raised || c.bg, '--bg2': c.raised, '--fg': c.text, '--fg2': c.textSecondary || (c.text && `color-mix(in srgb, ${c.text} 65%, transparent)`), '--line': c.outline || (c.text && `color-mix(in srgb, ${c.text} 14%, transparent)`), '--accent': c.accent || c.text }
    for (const [k, v] of Object.entries(set)) v ? panel.style.setProperty(k, v) : panel.style.removeProperty(k)
  }

  function render() {
    if (panel.hidden) return
    paint()
    const scroll = main.scrollTop
    const page = pageOf(tab)
    backBtn.hidden = !page
    heading.textContent = page ? page.label : 'ytx'
    let bar = null
    try {
      bar = page && partBar(page)
      content = page ? page.parts.find(([id]) => id === tab)[1][1](app) : homePage()
      if (tab in FOLD) fold(content, tab)
    } catch (e) {
      app.log.error(`panel ${tab}`, e)
      content = h('p', { class: 'err', text: `Seite konnte nicht gezeichnet werden: ${e.message}` })
    }
    main.replaceChildren(...[bar, content].filter(Boolean))
    main.scrollTop = scroll
  }

  app.rerender = render
  app.openTab = select
  app.flash = (text) => {
    status.textContent = text
    status.hidden = false
    clearTimeout(flashTimer)
    flashTimer = setTimeout(() => (status.hidden = true), 3500)
  }

  // die zurueck geste der app schickt escape, solange das panel offen ist
  const tellApp = () => window.__ytxNative?.({ a: `panel:${panel.hidden ? 0 : 1}` })
  if (window.__ytxNative)
    listen(window, 'keydown', (e) => {
      if (e.key !== 'Escape' || panel.hidden) return
      e.stopImmediatePropagation()
      e.preventDefault()
      if (closeMenu()) return
      if (tab && content?.goBack?.()) return
      tab ? select(null) : close()
    }, true)

  function open() {
    if (!host.isConnected) document.documentElement.append(host)
    panel.hidden = false
    tellApp()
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
    closeMenu()
    panel.hidden = true
    tab = null
    tellApp()
    clearInterval(countTimer)
  }
  function toggle() {
    panel.hidden ? open() : close()
  }

  app.store.subscribe((cfg, reason) => {
    if (panel.hidden) return
    paint()
    if (reason === 'panel') return
    if (reason !== 'settings' && !reason.startsWith('bucket:')) render()
  })

  listen(shadow, 'keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      if (!closeMenu()) close()
    }
    // youtube tastenkuerzel nicht ausloesen waehrend im panel getippt wird
    if (!e.altKey && !e.ctrlKey && !e.metaKey && e.key !== 'Escape') e.stopPropagation()
  })
  for (const type of ['keyup', 'keypress']) listen(shadow, type, (e) => e.stopPropagation())

  document.documentElement.append(host)
  tellApp()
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
