import { h } from '../../core/dom.js'
import { formatDuration } from '../../core/format.js'
import { catColors, catLabel } from './colors.js'

// grafik bausteine aus html, ohne fremde bibliotheken

export const mins = (sec) => formatDuration(sec)
export const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

// vier gleiche viertel, jede zahl steht genau ueber ihrer stunde
const HOURS = ['0 Uhr', '6', '12', '18']

const span = (color, size) => h('i', { style: { background: color, ...size } })

// balken nebeneinander, teile gestapelt. antippen waehlt einen aus, die ganze spalte ist die flaeche dafuer
// cols: { label, title, parts: [[wert, farbe]] }
export function columns(cols, { onPick, small, marks, hours } = {}) {
  const n = cols.length
  const sum = (c) => c.parts.reduce((t, [v]) => t + v, 0)
  const max = Math.max(1, ...cols.map(sum))
  const plot = h('div', { class: ['cplot', n > 20 && 'tight'] }, ...cols.map((c) => {
    const fills = c.parts.filter(([v]) => v > 0).reverse().map(([v, color]) => span(color, { height: `${(v / max) * 100}%` }))
    const b = h(onPick ? 'button' : 'div', { class: 'col', title: c.title, ...(onPick ? { type: 'button', 'aria-label': c.title, 'aria-pressed': 'false' } : {}) }, ...(fills.length ? fills : [h('i', { class: 'none' })]))
    if (onPick) b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') !== 'true'
      for (const x of plot.children) x.setAttribute('aria-pressed', String(on && x === b))
      plot.classList.toggle('picked', on)
      onPick(on ? c : null)
    })
    return b
  }))
  // wenige balken einzeln beschriften, viele nur an anfang, mitte und ende
  const each = marks ? null : n <= 7
  const labels = marks || (each ? cols.map((c) => c.label) : [cols[0], cols[Math.floor(n / 2)], cols[n - 1]].map((c) => c?.label))
  return h('div', { class: ['cols-chart', small && 'small'] }, plot, h('div', { class: ['cax', each && 'each', hours && 'hours'] }, ...labels.map((t) => h('span', { text: t }))))
}

export const hourColumns = (hours, color) => columns(hours.map((v, i) => ({ label: `${i}`, title: `${i} bis ${i + 1} Uhr: ${mins(v)}`, parts: [[v, color]] })), { small: true, marks: HOURS, hours: true })

// zehn faecher: an welcher stelle uebersprungen oder abgebrochen
export const skipColumns = (bins, color) => columns(bins.map((v, i) => ({ label: '', title: `${i * 10} bis ${i * 10 + 10} %: ${v}`, parts: [[v, color]] })), { small: true, marks: ['Anfang', 'Mitte', 'Ende'] })

// wochentag und stunde, je mehr zeit desto kraeftiger. die zeile darunter nennt die staerkste oder die angetippte stunde
export function heatmap(grid, color) {
  const flat = grid.flat()
  const max = Math.max(1, ...flat)
  const top = flat.indexOf(Math.max(...flat))
  const name = (i) => `${WEEKDAYS[Math.floor(i / 24)]}, ${i % 24} bis ${(i % 24) + 1} Uhr`
  const note = h('p', { class: 'note' })
  const say = (i) => (note.textContent = i == null ? `Am meisten: ${name(top)}` : `${name(i)}: ${mins(flat[i])}`)
  const cells = h('div', { class: 'hcells' }, ...grid.flatMap((r, d) => [
    h('span', { text: WEEKDAYS[d] }),
    ...r.map((v, hr) => h('i', { 'data-i': d * 24 + hr, title: `${name(d * 24 + hr)}: ${mins(v)}`, style: v ? { background: color, opacity: (0.25 + 0.75 * Math.sqrt(v / max)).toFixed(2) } : {} }))
  ]))
  let picked = null
  cells.addEventListener('click', (e) => {
    const c = e.target.closest('[data-i]')
    if (!c) return
    picked?.classList.remove('on')
    picked = picked === c ? null : c
    picked?.classList.add('on')
    say(picked ? Number(c.dataset.i) : null)
  })
  say(null)
  return h('div', { class: 'heat' }, cells, h('div', { class: 'cax hours' }, ...HOURS.map((t) => h('span', { text: t }))), note)
}

// anteile als ein gestapelter balken mit legende
export function shareBar(cats, { onPick } = {}) {
  const bar = h('div', { class: 'share' })
  const legend = h('div', { class: 'legend' })
  const colors = catColors(cats.list.map((c) => c.name))
  for (const c of cats.list) {
    const color = colors.get(c.name)
    const label = catLabel(c.name)
    const pct = `${Math.round(c.share * 100)} %`
    bar.append(h('span', { title: `${label}: ${pct}`, style: { flex: `${c.share} 0 0`, background: color } }))
    const item = h('button', { type: 'button', class: 'leg', disabled: c.other || !onPick }, span(color), h('span', { text: label }), h('b', { text: pct }))
    if (onPick && !c.other) item.addEventListener('click', () => onPick(c.name))
    legend.append(item)
  }
  return h('div', null, bar, legend)
}

const trendOf = (x) => {
  if (x.prevPlace === null && x.place) return h('span', { class: 'tr', text: 'neu' })
  if (x.prevPlace > x.place) return h('span', { class: 'tr up', text: `▲ ${x.prevPlace - x.place}`, title: 'Plätze gewonnen' })
  if (x.prevPlace && x.prevPlace < x.place) return h('span', { class: 'tr down', text: `▼ ${x.place - x.prevPlace}`, title: 'Plätze verloren' })
  return null
}

// personen: name, zeit und balken im vergleich zum ersten platz
export function rankList(list, { color, onPick, sub } = {}) {
  const max = Math.max(1, ...list.map((x) => x.sec))
  return h('ol', { class: 'rank' }, ...list.map((x) => {
    const kids = [
      h('div', { class: 'rl' }, h('span', { class: 'nm', text: x.name }), trendOf(x), h('span', { class: 'val', text: mins(x.sec) })),
      h('div', { class: 'rb' }, span(color, { width: `${Math.max(1, (x.sec / max) * 100)}%` })),
      sub ? h('small', { text: sub(x) }) : null
    ]
    if (!onPick) return h('li', null, ...kids)
    const b = h('button', { type: 'button' }, ...kids)
    b.addEventListener('click', () => onPick(x))
    return h('li', null, b)
  }))
}

// songs und videos mit bild. music quadratisch, youtube im breiten format
export function mediaList(list, { sub, value = (x) => mins(x.sec) } = {}) {
  return h('ol', { class: 'media' }, ...list.map((x) => h('li', null,
    h('img', { class: x.src, src: `https://i.ytimg.com/vi/${encodeURIComponent(x.key)}/mqdefault.jpg`, alt: '', loading: 'lazy' }),
    h('div', { class: 'mt' }, h('div', { class: 'nm', text: x.name }), sub ? h('small', { text: sub(x) }) : null),
    h('span', { class: 'val', text: value(x) })
  )))
}

export const CHART_CSS = `
.cplot { display: flex; align-items: stretch; gap: 6px; height: 132px; border-bottom: 1px solid var(--line); }
.cplot.tight { gap: 2px; }
.small .cplot { gap: 2px; height: 56px; }
.col { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 2px; padding: 0; border: 0; background: none; }
button.col { cursor: pointer; }
.col i { display: block; width: 100%; max-width: 32px; min-height: 2px; flex: none; }
.col i:first-child { border-radius: 4px 4px 0 0; }
.col:has(i + i) { padding-top: 2px; }
.col i.none { height: 2px; background: var(--tone2); }
.cplot.picked .col:not([aria-pressed="true"]) { opacity: .35; }
.col:focus-visible { outline: 2px solid var(--fg); outline-offset: 1px; border-radius: 4px; }
.cax { display: flex; justify-content: space-between; gap: 6px; margin-top: 6px; color: var(--fg2); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.cax.hours { gap: 0; }
.cax.hours span { flex: 1; }
.cax.each span { flex: 1; min-width: 0; text-align: center; }
.heat .hcells { display: grid; grid-template-columns: 24px repeat(24, minmax(0, 1fr)); gap: 2px; align-items: center; }
.heat .hcells span { color: var(--fg2); font-size: 12px; line-height: 1; }
.heat .hcells i { height: 16px; border-radius: 3px; background: var(--tone); cursor: pointer; }
.heat .hcells i.on { outline: 2px solid var(--fg); outline-offset: 0; }
.heat .cax { margin-left: 26px; }
.share { display: flex; height: 16px; border-radius: 8px; overflow: hidden; gap: 2px; margin: 4px 0 12px; }
.legend { display: grid; grid-template-columns: 1fr 1fr; gap: 0 20px; }
.leg { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 7px 0; border: 0; background: none; color: var(--fg); font: inherit; font-size: 14px; text-align: left; cursor: pointer; }
.leg[disabled] { cursor: default; }
.leg i { flex: none; width: 10px; height: 10px; border-radius: 50%; }
.leg span { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.leg b { font-weight: 400; color: var(--fg2); font-variant-numeric: tabular-nums; }
.rank, .media { list-style: none; margin: 0; padding: 0; }
.rank li { padding: 9px 0; }
.rank li:has(> button) { padding: 0; }
.rank button { display: block; width: 100%; padding: 9px 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.rank button:active .nm, .rank button:hover .nm { text-decoration: underline; text-underline-offset: 3px; }
.rank .rl { display: flex; align-items: baseline; gap: 10px; }
.nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rank .nm { flex: 1; font-weight: 500; }
.val { flex: none; width: auto; color: var(--fg2); font-size: 13px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.rank .rb { height: 6px; margin: 7px 0 5px; border-radius: 3px; background: var(--tone); }
.rank .rb i { display: block; height: 100%; border-radius: 3px; }
.rank small, .media small { display: block; color: var(--fg2); font-size: 13px; line-height: 1.35; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.media li { display: flex; align-items: center; gap: 12px; padding: 7px 0; }
.media img { flex: none; width: 48px; height: 48px; border-radius: 6px; object-fit: cover; background: var(--tone); }
.media img.yt { width: 80px; height: 45px; }
.media .mt { flex: 1; min-width: 0; }
.media .nm { font-weight: 500; }
.tr { flex: none; font-size: 12px; color: var(--fg2); }
.tr.up { color: var(--ok); }
.tr.down { color: var(--fail); }
`
