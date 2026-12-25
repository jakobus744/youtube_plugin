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

const ALL_TABS = {
  display: ['Anzeige', displayTab],
  look: ['Look', lookTab],
  layout: ['Layout', layoutTab],
  behavior: ['Verhalten', behaviorTab],
  filters: ['Filter', filterTab],
  features: ['Features', featuresTab],
  subGroups: ['Abo-Gruppen', subGroupsTab],
  watchStats: ['Schauzeit', watchStatsTab],
  downloads: ['Downloads', downloadsTab],
  music: ['Musik', musicTab],
  musicData: ['Verlauf & Daten', musicDataTab],
  musicStats: ['Hörstatistik', musicStatsTab],
  stats: ['Medienzeit', statsTab],
  profiles: ['Profile', profilesTab],
  diagnose: ['Diagnose', diagnoseTab]
}

const TABS = site.panelTabs.map((id) => [id, ...ALL_TABS[id]])

export function createPanel(app) {
  const host = h('ytx-panel', { 'data-ytx-own': '' })
  const shadow = host.attachShadow({ mode: 'closed' })
  const style = document.createElement('style')
  style.textContent = PANEL_CSS
  shadow.append(style)

  const profileSelect = h('select', { title: 'Aktives Profil' })
  const closeBtn = h('button', { class: 'iconbtn', title: 'Schließen (Alt+Y)', 'aria-label': 'Schließen' }, icon('close', 22))
  const nav = h('nav', { role: 'tablist' })
  const main = h('main')
  const status = h('span')
  const footInfo = h('span')
  const head = h('header', { title: 'Ziehen zum Verschieben · Doppelklick setzt Position zurück' }, h('span', { class: 'logo', text: 'ytx' }), profileSelect, closeBtn)
  const panel = h('div', { class: 'panel', hidden: true }, head, nav, main, h('footer', null, status, footInfo))
  shadow.append(panel)
  const rectKey = `panelRect.${site.id}`
  const geo = makeMovable(panel, head, {
    load: () => app.store.settings[rectKey] || null,
    save: (r) => app.store.updateSettings((s) => (r ? (s[rectKey] = r) : delete s[rectKey]))
  })

  let tab = app.store.settings[`panelTab.${site.id}`] || app.store.settings.panelTab || 'display'
  if (!TABS.some(([id]) => id === tab)) tab = 'display'
  let content = null
  let flashTimer = null
  let countTimer = null

  const tabButtons = new Map()
  for (const [id, label] of TABS) {
    const b = h('button', { type: 'button', role: 'tab', 'aria-selected': String(id === tab), text: label })
    b.addEventListener('click', () => select(id))
    tabButtons.set(id, b)
    nav.append(b)
  }

  function fillProfiles() {
    profileSelect.replaceChildren(
      ...app.store.profiles().map((p) => h('option', { value: p.id, text: p.name, selected: p.active })),
      h('option', { value: '__new', text: '+ Neues Profil …' }),
      h('option', { value: '__manage', text: '⚙ Profile verwalten …' })
    )
  }
  profileSelect.addEventListener('change', () => {
    const v = profileSelect.value
    if (v === '__new') {
      // kopie des aktiven profils unter neuem namen, danach direkt aktiv
      const name = window.prompt('Name des neuen Profils (Kopie des aktuellen)', `${app.store.data.profiles[app.store.activeId].name} 2`)
      if (name && name.trim()) app.store.createProfile(name.trim())
      fillProfiles()
      return
    }
    if (v === '__manage') {
      fillProfiles()
      select('profiles')
      return
    }
    app.store.setActive(v)
  })
  closeBtn.addEventListener('click', () => close())

  function select(id) {
    tab = id
    for (const [k, b] of tabButtons) b.setAttribute('aria-selected', String(k === id))
    app.store.updateSettings((s) => (s[`panelTab.${site.id}`] = id))
    render()
  }

  function render() {
    if (panel.hidden) return
    const scroll = main.scrollTop
    const def = TABS.find(([id]) => id === tab) || TABS[0]
    try {
      content = def[2](app)
    } catch (e) {
      app.log.error(`panel ${tab}`, e)
      content = h('p', { class: 'err', text: `Tab konnte nicht gezeichnet werden: ${e.message}` })
    }
    main.replaceChildren(content)
    // der gewaehlte reiter kann rechts ausserhalb der leiste liegen
    const b = tabButtons.get(def[0])
    if (b.offsetLeft < nav.scrollLeft || b.offsetLeft + b.offsetWidth > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = b.offsetLeft - 40
    main.scrollTop = scroll
    fillProfiles()
    updateFooter()
  }

  function updateFooter() {
    const s = summarize(runChecks())
    footInfo.textContent = `v${app.version} · ${s.fail ? `${s.fail} Fehler` : 'Diagnose'}`
  }

  app.rerender = render
  app.flash = (text) => {
    status.textContent = text
    clearTimeout(flashTimer)
    flashTimer = setTimeout(() => (status.textContent = ''), 3500)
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
      updateFooter()
    }, 3000)
  }
  function close() {
    panel.hidden = true
    clearInterval(countTimer)
  }
  function toggle() {
    panel.hidden ? open() : close()
  }

  app.store.subscribe((cfg, reason) => {
    if (panel.hidden) return
    if (reason === 'panel') {
      fillProfiles()
      return
    }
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
