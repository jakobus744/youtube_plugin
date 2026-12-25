import { h } from '../../core/dom.js'
import { copyText } from '../../core/clipboard.js'
import { formatDuration } from '../../core/format.js'
import { navigateEndpoint, endpoints } from '../../registry/music/player.js'
import { music } from './runtime.js'
import { weeklyRecap, lastWeekStart, recapText } from './logic/recap.js'
import { toast } from '../ui.js'
import { openSheet, closeSheet } from '../sheet.js'

// wochenrueckblick: ab montag einmal pro woche als karte, jederzeit ueber den statistik tab

const SEEN = 'weeklySeen'
const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

const CSS = `
.ytx-rc-sum { font-size: 16px; }
.ytx-rc-sum b { font-weight: 700; }
.ytx-rc-days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; margin: 16px 0 0; }
.ytx-rc-day { display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 12px; line-height: 16px; color: var(--yx-fg2); }
.ytx-rc-day i { display: flex; align-items: flex-end; width: 100%; height: 56px; border-radius: 6px; overflow: hidden; background: var(--yx-tone); }
.ytx-rc-day i::after { content: ''; width: 100%; height: var(--v); background: color-mix(in srgb, var(--yx-fg) 45%, transparent); }
.ytx-rc-day[data-top] { color: var(--yx-fg); font-weight: 500; }
.ytx-rc-day[data-top] i::after { background: var(--yx-fg); }
.ytx-rc h4 { margin: 28px 0 8px; font: 700 16px/1.3 Roboto, Arial, sans-serif; color: var(--yx-fg); }
.ytx-rc-artist { padding: 7px 0; }
.ytx-rc-artist > div { display: flex; gap: 12px; }
.ytx-rc-name { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ytx-rc-num { flex: none; color: var(--yx-fg2); font-variant-numeric: tabular-nums; }
.ytx-rc-artist > i { display: block; height: 4px; margin-top: 6px; border-radius: 2px; background: linear-gradient(var(--yx-fg), var(--yx-fg)) 0 0 / var(--v) 100% no-repeat var(--yx-tone); }
.ytx-rc-song { display: flex; align-items: center; gap: 12px; padding: 6px 0; }
.ytx-rc-song img { flex: none; width: 48px; height: 48px; border-radius: 6px; object-fit: cover; background: var(--yx-tone); }
.ytx-rc-song > div:not(.ytx-rc-num) { flex: 1; min-width: 0; }
.ytx-rc-song .ytx-rc-name + .ytx-rc-name { font-size: 13px; color: var(--yx-fg2); }
.ytx-rc-new { display: flex; flex-wrap: wrap; gap: 8px; }
.ytx-rc-new > * { all: unset; box-sizing: border-box; max-width: 100%; height: 36px; padding: 0 14px; border-radius: 18px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font: 500 14px/36px Roboto, Arial, sans-serif; color: var(--yx-fg); background: var(--yx-tone); }
.ytx-rc-new > button { cursor: pointer; }
.ytx-rc-new > button:hover, .ytx-rc-new > button:active { background: var(--yx-tone2); }
.ytx-rc-new > button:focus-visible { outline: 2px solid var(--yx-fg); }
.ytx-rc-new > span { padding: 0 4px; color: var(--yx-fg2); background: none; }
.ytx-rc-empty { color: var(--yx-fg2); }
`

export const closeRecap = () => closeSheet()

const pct = (v, max) => `${max ? Math.max(v ? 4 : 0, Math.round((v / max) * 100)) : 0}%`

export function recapBody(r) {
  const line = (cls, text) => h('div', { class: cls, text })
  const withVar = (el, v) => {
    el.style.setProperty('--v', v)
    return el
  }
  const maxDay = Math.max(...r.days)
  const maxArtist = r.topArtists[0]?.listenedSec || 0
  const more = r.newArtistCount - r.newArtists.length
  return h('div', { class: 'ytx-rc' },
    h('div', { class: 'ytx-rc-sum' }, h('b', { text: formatDuration(r.listenedSec) }), ` gehört, ${r.songCount} Titel von ${r.artistCount} Künstlern`),
    h('div', { class: 'ytx-rc-days' }, ...r.days.map((sec, i) => withVar(h('div', { class: 'ytx-rc-day', 'data-top': maxDay > 0 && sec === maxDay, title: formatDuration(sec) }, h('i'), DAYS[i]), pct(sec, maxDay)))),
    h('h4', { text: 'Am längsten gehört' }),
    ...r.topArtists.map((a) => withVar(h('div', { class: 'ytx-rc-artist' }, h('div', null, line('ytx-rc-name', a.name), line('ytx-rc-num', formatDuration(a.listenedSec))), h('i')), pct(a.listenedSec, maxArtist))),
    h('h4', { text: 'Am häufigsten gespielt' }),
    ...r.topSongs.map((s) => h('div', { class: 'ytx-rc-song' },
      h('img', { src: `https://i.ytimg.com/vi/${encodeURIComponent(s.videoId)}/mqdefault.jpg`, alt: '', loading: 'lazy' }),
      h('div', null, line('ytx-rc-name', s.title), line('ytx-rc-name', s.artists.map((a) => a.name).join(', '))),
      line('ytx-rc-num', `${s.plays}×`))),
    h('h4', { text: 'Neu entdeckt' }),
    r.newArtists.length
      ? h('div', { class: 'ytx-rc-new' },
        ...r.newArtists.map((a) => a.id
          ? h('button', { type: 'button', text: a.name, onclick: () => {
            closeSheet()
            navigateEndpoint(endpoints.browse(a.id, null, 'ARTIST'))
          } })
          : h('div', { text: a.name })),
        more > 0 && h('span', { text: `und ${more} weitere` }))
      : line('ytx-rc-empty', 'Diese Woche war kein neuer Künstler dabei.')
  )
}

function render(r) {
  openSheet({
    title: 'Deine Musikwoche',
    sub: r.label,
    css: CSS,
    body: recapBody(r),
    actions: [{ icon: 'copy', label: 'Als Text kopieren', run: async () => toast((await copyText(recapText(r, formatDuration))) ? 'Rückblick kopiert' : 'Kopieren fehlgeschlagen') }]
  })
}

// letzte volle woche oder eine bestimmte woche anzeigen
export async function showRecap(start = lastWeekStart(Date.now())) {
  const plays = await music.history.list({ from: 0 })
  const r = weeklyRecap(plays, start)
  if (!r) return false
  render(r)
  return true
}

export const weeklyFeature = {
  id: 'm.weekly',
  site: 'music',
  label: 'Wochenrückblick',
  group: 'Hören',
  description: 'Ab Montag einmal pro Woche eine kleine Karte: Hörzeit, Top-Künstler, Top-Songs und neu entdeckte Künstler der letzten Woche. Jederzeit auch im Tab „Statistik“',
  stability: 'hoch',
  settings: {},
  setup(ctx) {
    let last = null
    const check = async () => {
      try {
        const start = lastWeekStart(Date.now())
        if ((await music.getMeta(SEEN)) === start) return
        const shown = await showRecap(start)
        // auch ohne daten als erledigt markieren, sonst jeden tag neu pruefen
        await music.setMeta(SEEN, start)
        last = { at: Date.now(), start, shown }
      } catch (e) {
        ctx.log.warn('music weekly', e)
        last = { at: Date.now(), error: e.message }
      }
    }
    const t = setTimeout(check, 6000)
    return {
      check,
      dispose() {
        clearTimeout(t)
        closeRecap()
      },
      health() {
        if (!last) return { status: 'skip', detail: 'prüft kurz nach dem Laden' }
        if (last.error) return { status: 'warn', detail: last.error }
        return { status: 'ok', detail: last.shown ? 'Rückblick dieser Woche gezeigt' : 'keine Hördaten letzte Woche' }
      }
    }
  }
}
