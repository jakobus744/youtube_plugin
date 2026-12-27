import { h } from '../core/dom.js'
import { site } from '../sites/index.js'
import { renderStats } from '../features/stats/view.js'
import { showRecap } from '../features/music/weekly.js'
import { ytDb } from '../features/youtube/watchtime/db.js'
import { watchTime } from '../features/youtube/watchtime/index.js'
import { featureCard } from './tabs.js'
import { btn } from './controls.js'

// medienzeit: dieselbe ansicht fuer alles, youtube und music, dazu was nur auf der jeweiligen seite geht

function page(opts) {
  const root = h('div')
  const view = h('div')
  root.append(view)
  root.goBack = renderStats(view, opts).goBack
  return root
}

export const statsTab = (app) => page({ onSrc: (k) => app.openTab(k === 'yt' ? 'watchStats' : 'musicStats') })

export const musicStatsTab = (app) => page({
  src: 'music',
  actions: site.id === 'music' ? [['Wochenrückblick', async () => (await showRecap()) || app.flash('Letzte Woche wurde nichts gehört')]] : []
})

export function watchStatsTab(app) {
  const root = page({ src: 'yt' })
  if (site.id === 'music') return root
  root.append(h('h3', { text: 'Einstellungen' }), featureCard(app, 'watch.time', null, { title: 'Schauzeit messen' }))
  root.append(h('div', { class: 'btns' }, btn('Schauzeit löschen', (e) => {
    const box = h('div', { class: 'btns' }, h('span', { class: 'muted', text: 'Die gesamte Schauzeit auf diesem Gerät löschen?' }), btn('Löschen', async () => {
      await ytDb().clear('views')
      if (watchTime.instance) watchTime.instance.state.todayBase = 0
      app.flash('Schauzeit gelöscht')
      app.rerender()
    }, 'tiny danger'), btn('Abbrechen', () => box.remove(), 'tiny'))
    e.currentTarget.parentElement.after(box)
  }, 'danger')))
  return root
}
