import { h } from '../core/dom.js'
import { icon } from '../core/icons.js'
import { row, toggle, btn } from './controls.js'
import { featureCard } from './tabs.js'
import { groupsData, updateGroups, addGroup, knownChannels } from '../features/youtube/subGroups/index.js'
import { groupsOf, toggleChannel } from '../features/youtube/subGroups/logic.js'
import { downloadList, removeDownload, openInYoutubeApp } from '../features/youtube/downloads.js'

// panel tabs nur fuer youtube

// ---------- abo gruppen ----------

export function subGroupsTab(app) {
  const root = h('div')
  const data = groupsData()
  const enabled = app.store.config.features['subs.groups']?.enabled

  root.append(featureCard(app, 'subs.groups', null, { title: 'Abo-Gruppen benutzen' }))
  if (!enabled) return root

  root.append(h('h3', { text: 'Gruppen' }))
  for (const g of data.groups) {
    const name = h('input', { type: 'text', value: g.name })
    name.addEventListener('change', () => updateGroups((d) => {
      const x = d.groups.find((y) => y.id === g.id)
      if (x && name.value.trim()) x.name = name.value.trim()
    }))
    const up = btn('↑', () => {
      updateGroups((d) => {
        const i = d.groups.findIndex((y) => y.id === g.id)
        if (i > 0) [d.groups[i - 1], d.groups[i]] = [d.groups[i], d.groups[i - 1]]
      })
      app.rerender()
    }, 'tiny')
    const del = btn('Löschen', () => {
      const box = h('div', { class: 'btns' }, h('span', { class: 'muted', text: `„${g.name}“ löschen? Die Kanäle bleiben abonniert.` }), btn('Ja', () => {
        updateGroups((d) => (d.groups = d.groups.filter((y) => y.id !== g.id)))
        app.rerender()
      }, 'tiny danger'), btn('Nein', () => box.remove(), 'tiny'))
      rowEl.after(box)
    }, 'tiny danger')
    const rowEl = h('div', { class: 'row' }, name, h('span', { class: 'muted', text: `${g.channels.length} Kanäle` }), up, del)
    root.append(rowEl)
  }
  const newName = h('input', { type: 'text', placeholder: 'Neue Gruppe, z. B. Tech' })
  const add = () => {
    if (addGroup(newName.value)) app.rerender()
  }
  newName.addEventListener('keydown', (e) => e.key === 'Enter' && add())
  root.append(h('div', { class: 'row' }, newName, btn('Anlegen', add, 'primary')))

  if (!data.groups.length) {
    root.append(h('p', { class: 'hint', text: 'Lege zuerst eine Gruppe an.' }))
    return root
  }

  root.append(h('h3', { text: 'Kanäle zuordnen' }))
  const search = h('input', { type: 'search', placeholder: 'Kanal suchen …', value: app.ui.sgSearch || '' })
  const onlyFree = toggle(app.ui.sgFree ?? false, (v) => {
    app.ui.sgFree = v
    draw()
  })
  const list = h('div')
  root.append(search, row('Nur Kanäle ohne Gruppe', onlyFree), list)
  search.addEventListener('input', () => {
    app.ui.sgSearch = search.value
    draw()
  })

  function draw() {
    const d = groupsData()
    const q = search.value.trim().toLowerCase()
    const chans = knownChannels().filter((c) => !q || `${c.name} ${c.handle || ''}`.toLowerCase().includes(q)).filter((c) => !app.ui.sgFree || !groupsOf(c, d).length)
    list.replaceChildren()
    if (!chans.length) {
      list.append(h('p', { class: 'hint', text: 'Keine Kanäle gefunden. Öffne einmal deinen Abo-Feed.' }))
      return
    }
    for (const c of chans.slice(0, 300)) {
      const mine = new Set(groupsOf(c, d).map((g) => g.id))
      const chips = h('div', { class: 'chips' }, ...d.groups.map((g) => {
        const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(mine.has(g.id)), text: g.name })
        b.addEventListener('click', () => {
          updateGroups((x) => toggleChannel(x, g.id, c))
          b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'))
        })
        return b
      }))
      list.append(h('div', { class: 'row stack' }, h('div', { class: 'label' }, c.name || c.handle || c.id, c.handle && h('small', { text: c.handle })), chips))
    }
    if (chans.length > 300) list.append(h('p', { class: 'hint', text: `${chans.length - 300} weitere, Suche nutzen` }))
  }
  draw()
  return root
}

// videos die in der offiziellen youtube app heruntergeladen werden, antippen oeffnet sie dort
export function downloadsTab(app) {
  const root = h('div')
  const list = downloadList()
  if (!list.length) {
    root.append(h('p', { class: 'hint', text: 'Noch leer. Beim Video unter „ytx“ auf „Herunterladen (YouTube-App)“ tippen.' }))
    return root
  }
  for (const it of list) {
    const open = h('button', { type: 'button', class: 'btn', text: 'Öffnen' })
    open.addEventListener('click', () => openInYoutubeApp(it.id))
    const del = h('button', { type: 'button', class: 'iconbtn', title: 'Aus der Liste entfernen', 'aria-label': 'Aus der Liste entfernen' }, icon('close', 20))
    del.addEventListener('click', () => {
      removeDownload(it.id)
      app.rerender()
    })
    root.append(h('div', { class: 'row' },
      h('img', { src: `https://i.ytimg.com/vi/${it.id}/mqdefault.jpg`, alt: '', loading: 'lazy', style: { width: '96px', height: '54px', objectFit: 'cover', borderRadius: '6px', flex: 'none' } }),
      h('div', { class: 'label', text: it.title }), open, del))
  }
  return root
}
