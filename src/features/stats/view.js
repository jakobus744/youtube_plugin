import { icon } from '../../core/icons.js'
import { h } from '../../core/dom.js'
import { copyText } from '../../core/clipboard.js'
import { formatDate } from '../../core/format.js'
import { PANEL_CSS } from '../../panel/styles.js'
import { toast } from '../ui.js'
import { analyze, detail, period } from './logic.js'
import { localEvents, remoteEvents, cachedRemote, pushHistory } from './data.js'
import { columns, heatmap, shareBar, rankList, mediaList, skipColumns, hourColumns, mins, WEEKDAYS, CHART_CSS } from './charts.js'
import { SRC_COLOR, SRC_LABEL, catColor, catLabel } from './colors.js'

// statistik fuer youtube und music, im panel und als eigene seite im vollbild, plan in docs/STATS.md

const KINDS = [['week', 'Woche'], ['month', 'Monat'], ['year', 'Jahr'], ['all', 'Gesamt']]
const SRCS = [['all', 'Alles'], ['yt', 'YouTube'], ['music', 'Music']]
const BEFORE = { week: 'in der Vorwoche', month: 'im Vormonat', year: 'im Vorjahr' }
const WORDS = {
  yt: { who: 'YouTuber', what: 'Videos', one: 'Video', cats: 'Kategorien und Gruppen', done: 'zu Ende geschaut', skipped: 'früh abgebrochen', where: 'Wie weit du schaust' },
  music: { who: 'Künstler', what: 'Songs', one: 'Song', cats: 'Genres', done: 'zu Ende gehört', skipped: 'übersprungen', where: 'Wo du im Song überspringst' }
}
const FEW = 5
const MANY = 25
const pct = (x) => (x == null ? 'offen' : `${Math.round(x * 100)} %`)
const played = (n) => (n === 1 ? 'einmal gehört' : `${n} Mal gehört`)
const times = (n) => `${n}×`

const VIEW_CSS = `
.st .seg { display: flex; }
.st .seg button { flex: 1; padding: 9px 4px; font-size: 13px; }
.st .when { display: flex; align-items: center; justify-content: space-between; margin: 8px -10px 0; }
.st .when span { font-weight: 500; }
.st .when .prev svg { transform: scaleX(-1); }
.st .when button:disabled { opacity: .3; cursor: default; }
.st .hero { margin: 20px 0 16px; min-height: 64px; }
.st .hero b { display: block; font-size: 34px; line-height: 40px; font-weight: 700; letter-spacing: -.01em; }
.st .hero span { color: var(--fg2); }
.st .split { display: flex; flex-wrap: wrap; gap: 4px 24px; margin: 14px 0 0; }
.st .split span { display: flex; align-items: center; gap: 8px; color: var(--fg2); }
.st .split i { width: 10px; height: 10px; border-radius: 50%; }
.st .split b { font-weight: 500; color: var(--fg); }
.st .line { margin: 14px 0 0; color: var(--fg2); }
.st .line b { font-weight: 500; color: var(--fg); }
.st h3 { margin: 36px 0 10px; font-size: 18px; }
.st h4 { margin: 0 0 8px; font-size: 13px; font-weight: 500; color: var(--fg2); }
.st .heat + h4 { margin-top: 20px; }
.st .note { margin: 10px 0 0; color: var(--fg2); font-size: 13px; }
.st .all { display: inline-flex; align-items: center; gap: 4px; margin: 6px 0 0; padding: 8px 0; border: 0; background: none; color: var(--accent); font: 500 14px/20px inherit; font-family: inherit; cursor: pointer; }
.st .facts { display: grid; grid-template-columns: 1fr 1fr; gap: 16px 20px; margin: 0 0 24px; }
.st .facts b { display: block; font-size: 20px; line-height: 26px; font-weight: 700; }
.st .facts span { color: var(--fg2); font-size: 13px; }
.st .chips .chip { max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.st .btns { margin: 32px 0 0; }
.st .empty { margin: 32px 0; color: var(--fg2); }
.st.full .hero b { font-size: 44px; line-height: 52px; }
.st.full .cplot { height: 200px; }
.st.full .small .cplot { height: 64px; }
.st.full .duo { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(340px, 100%), 1fr)); gap: 0 48px; }
.st.full .top { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 8px 24px; }
.st.full .when { margin: 0; }
`

let full = null

export function closeFull() {
  full?.remove()
  full = null
}

// grosse ansicht als eigene ebene ueber der seite
export function openFull({ src = 'all' } = {}) {
  closeFull()
  full = h('ytx-stats', { 'data-ytx-own': '' })
  const shadow = full.attachShadow({ mode: 'closed' })
  const style = document.createElement('style')
  style.textContent = `${PANEL_CSS}\n${CHART_CSS}\n${VIEW_CSS}
.panel.fullv { inset: 0; top: 0; right: 0; bottom: 0; width: auto; max-width: none; max-height: none; height: auto !important; border-radius: 0; resize: none; z-index: 2300; }
.fullv header { cursor: default; }
.fullv main { padding: 12px 20px 40px; max-width: 1040px; width: 100%; margin: 0 auto; }`
  const close = h('button', { class: 'iconbtn', title: 'Schließen', 'aria-label': 'Schließen' }, icon('close', 22))
  close.addEventListener('click', closeFull)
  const main = h('main')
  shadow.append(style, h('div', { class: 'panel fullv' }, h('header', null, h('span', { class: 'logo', text: 'Medienzeit' }), close), main))
  document.body.append(full)
  renderStats(main, { full: true, src })
}

// zeitraum bleibt beim wechsel zwischen alles, youtube und music stehen
const shared = { kind: 'week', offset: 0 }

// src: all | yt | music. onSrc: von „Alles“ zu einer quelle, actions: weitere knoepfe am ende
export function renderStats(root, { full: isFull = false, src: startSrc = 'all', onSrc, actions = [] } = {}) {
  const ui = { src: startSrc, detail: null, open: new Set() }
  const st = { events: [], remote: [], note: '' }
  const box = h('div', { class: ['st', isFull && 'full'] })
  if (!isFull) root.append(h('style', { text: `${CHART_CSS}\n${VIEW_CSS}` }))
  root.append(box)

  const seg = (list, cur, pick) => h('div', { class: 'seg', role: 'group' }, ...list.map(([k, l]) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(k === cur), text: l })
    b.addEventListener('click', () => pick(k))
    return b
  }))

  function controls(p) {
    const step = (n, label, off) => {
      const b = h('button', { type: 'button', class: ['iconbtn', n < 0 && 'prev'], title: label, 'aria-label': label, disabled: off }, icon('next', 24))
      b.addEventListener('click', () => ((shared.offset = Math.min(0, shared.offset + n)), draw()))
      return b
    }
    return h('div', { class: 'top' },
      isFull && !ui.detail ? seg(SRCS, ui.src, (k) => ((ui.src = k), draw())) : null,
      seg(KINDS, shared.kind, (k) => ((shared.kind = k), (shared.offset = 0), draw())),
      shared.kind === 'all' ? null : h('div', { class: 'when' }, step(-1, 'Zeitraum davor'), h('span', { text: p.label }), step(1, 'Zeitraum danach', shared.offset >= 0)))
  }

  const openDetail = (d) => {
    ui.detail = d
    draw()
    box.scrollIntoView?.({ block: 'start' })
  }

  // grosse zahl, ein angetippter balken ersetzt sie
  function hero(total, text) {
    const b = h('b')
    const sub = h('span')
    const show = (c) => {
      b.textContent = mins(c ? c.sec : total)
      sub.textContent = c ? c.when : text
    }
    show(null)
    return [h('div', { class: 'hero', 'aria-live': 'polite' }, b, sub), show]
  }

  function timeline(bars, unit, srcs, show) {
    const label = (b, i) => (unit === 'day' && bars.length === 7 ? WEEKDAYS[i] : b.label)
    return columns(bars.map((b, i) => {
      const sec = srcs.reduce((t, k) => t + (b[k] || 0), 0)
      const day = unit === 'day' ? new Date(b.from).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }) : unit === 'week' ? `Woche ab ${b.label}` : new Date(b.from).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })
      const parts = srcs.length > 1 && sec ? `, YouTube ${mins(b.yt)}, Music ${mins(b.music)}` : ''
      return { label: label(b, i), title: `${day}: ${mins(sec)}`, sec, when: `${day}${parts}`, parts: srcs.map((k) => [b[k] || 0, SRC_COLOR[k]]) }
    }), { onPick: show })
  }

  function compare(r) {
    if (!r.prevPeriod || !r.prevTotal) return ''
    const d = Math.round((r.total / r.prevTotal - 1) * 100)
    const when = `${BEFORE[r.period.kind]}${r.running ? ' zur gleichen Zeit' : ''}`
    return Math.abs(d) < 3 ? `etwa so viel wie ${when}` : `${Math.abs(d)} % ${d > 0 ? 'mehr' : 'weniger'} als ${when}`
  }

  // lange listen zeigen erst die ersten fuenf
  function section(title, id, list, make) {
    if (!list.length) return null
    const open = ui.open.has(id)
    const sec = h('div', null, h('h3', { text: title }), make(open ? list : list.slice(0, FEW)))
    if (list.length > FEW) {
      const b = h('button', { type: 'button', class: 'all', text: open ? 'Weniger zeigen' : `Top ${list.length} zeigen` })
      b.addEventListener('click', () => {
        open ? ui.open.delete(id) : ui.open.add(id)
        draw()
      })
      sec.append(b)
    }
    return sec
  }

  const people = (r, src) => section(WORDS[src].who, `who.${src}`, r[src].top, (l) => rankList(l, { color: SRC_COLOR[src], onPick: (x) => openDetail({ src, key: x.key }), sub: (x) => src === 'music' ? played(x.count) : `${x.count} ${x.count === 1 ? 'Video' : 'Videos'}` }))

  const fact = (value, label) => h('div', null, h('b', { text: value }), h('span', { text: label }))

  // alles, was nur eine quelle betrifft
  function sourceSections(r, src) {
    const side = r[src]
    const w = WORDS[src]
    const color = SRC_COLOR[src]
    const b = side.behavior
    const ses = side.sessions
    const avg = ses.length ? ses.reduce((n, x) => n + x.sec, 0) / ses.length : 0
    return [
      h('div', { class: 'duo' },
        section(w.what, `what.${src}`, side.items, (l) => mediaList(l, { sub: (x) => (x.count > 1 ? `${x.by}, ${times(x.count)}` : x.by) })),
        people(r, src),
        section('Alben', 'albums', side.albums.filter((x) => x.count > 1), (l) => rankList(l, { color, sub: (x) => played(x.count) })),
        section('Oft übersprungen', 'often', side.often, (l) => mediaList(l, { sub: (x) => x.by, value: (x) => `${x.skips} von ${x.count}` }))
      ),
      side.cats.list.length ? h('div', null, h('h3', { text: w.cats }), shareBar(side.cats, { onPick: (cat) => openDetail({ src, cat }) }), side.cats.unknownSec ? h('p', { class: 'note', text: `Dazu ${mins(side.cats.unknownSec)} ohne Zuordnung.` }) : null) : null,
      h('div', null, h('h3', { text: 'Gewohnheiten' }),
        h('div', { class: 'facts' },
          fact(pct(b.done), w.done),
          fact(pct(b.skipped), w.skipped),
          fact(mins(avg), 'am Stück im Schnitt'),
          src === 'yt' ? fact(pct(side.sec ? b.shorts / side.sec : 0), 'davon Shorts') : fact(String(b.liked), 'mit „Mag ich“')),
        b.skipBins.reduce((n, v) => n + v, 0) >= 5 ? [h('h4', { text: w.where }), skipColumns(b.skipBins, color)] : null)
    ]
  }

  function overview(r) {
    const p = r.period
    const srcs = ui.src === 'all' ? ['yt', 'music'] : [ui.src]
    if (!r.total) return [controls(p), h('p', { class: 'empty', text: `In diesem Zeitraum ist nichts gespeichert.${ui.src === 'all' ? '' : ` ${SRC_LABEL[ui.src]}-Zeiten anderer Geräte und Seiten kommen über den Nextcloud-Abgleich.`}` })]
    const [head, show] = hero(r.total, compare(r))
    const one = srcs.length === 1 ? r[srcs[0]] : null
    const nodes = [
      controls(p),
      head,
      timeline(r.bars, r.unit, srcs, show),
      one ? null : h('div', { class: 'split' }, ...srcs.filter((k) => r[k].sec).map((k) => h('span', null, h('i', { style: { background: SRC_COLOR[k] } }), SRC_LABEL[k], h('b', { text: mins(r[k].sec) })))),
      h('p', { class: 'line' }, 'Im Schnitt ', h('b', { text: mins(r.total / r.days) }), ' am Tag', one ? [', ', h('b', { text: `${one.itemCount} ${one.itemCount === 1 ? WORDS[ui.src].one : WORDS[ui.src].what}` }), ` von ${one.topCount} ${ui.src === 'yt' ? 'Kanälen' : 'Künstlern'}`] : null)
    ]
    if (one) nodes.push(...sourceSections(r, ui.src))
    else {
      nodes.push(h('div', { class: 'duo' }, ...srcs.map((k) => {
        const sec = people(r, k)
        if (!sec || !onSrc) return sec
        const b = h('button', { type: 'button', class: 'all' }, `Mehr zu ${SRC_LABEL[k]}`, icon('next', 18))
        b.addEventListener('click', () => onSrc(k))
        sec.querySelector('.all')?.remove()
        sec.append(b)
        return sec
      })))
    }
    nodes.push(h('div', null, h('h3', { text: 'Wann' }), h('div', { class: 'duo' }, ...srcs.filter((k) => r[k].sec).map((k) => h('div', null, one ? null : h('h4', { text: SRC_LABEL[k] }), heatmap(r.heat[k], SRC_COLOR[k]))))))
    const fresh = r.discovery.freshList
    if (fresh.length) nodes.push(h('div', null, h('h3', { text: `${fresh.length} neu entdeckt` }), h('div', { class: 'chips' }, ...fresh.slice(0, isFull ? 30 : 10).map((x) => {
      const b = h('button', { type: 'button', class: 'chip', text: x.name })
      b.addEventListener('click', () => openDetail({ src: x.src, key: x.key }))
      return b
    }))))
    const rec = r.records
    nodes.push(h('div', null, h('h3', { text: 'Rekorde' }), h('div', { class: 'facts' },
      rec.topDay ? fact(mins(rec.topDay.sec), `stärkster Tag, ${formatDate(rec.topDay.day)}`) : null,
      rec.longestSession ? fact(mins(rec.longestSession.sec), 'längste Sitzung') : null,
      fact(`${rec.streak} ${rec.streak === 1 ? 'Tag' : 'Tage'}`, 'längste Serie'),
      fact(mins(rec.totalSec), 'seit Beginn')),
      r.milestones.length ? h('p', { class: 'note', text: `Meilensteine: ${r.milestones.map((m) => `${m.name} zum ${m.n}. Mal`).join(', ')}` }) : null))
    const btns = [...actions, !isFull && ['Große Ansicht', () => openFull({ src: ui.src })], ['Als Text kopieren', async () => toast((await copyText(asText(r, srcs))) ? 'Kopiert' : 'Kopieren fehlgeschlagen')]].filter(Boolean)
    nodes.push(h('div', { class: 'btns' }, ...btns.map(([text, run]) => h('button', { type: 'button', class: 'btn', text, onclick: run }))))
    return nodes
  }

  function asText(r, srcs) {
    const out = [`Medienzeit, ${r.period.label}`, `${mins(r.total)}, im Schnitt ${mins(r.total / r.days)} am Tag`]
    for (const k of srcs) {
      if (!r[k].sec) continue
      out.push('', `${SRC_LABEL[k]}: ${mins(r[k].sec)}`)
      out.push('', WORDS[k].who, ...r[k].top.slice(0, 10).map((x, i) => `${i + 1}. ${x.name} (${mins(x.sec)})`))
      out.push('', WORDS[k].what, ...r[k].items.slice(0, 10).map((x, i) => `${i + 1}. ${x.name}, ${x.by} (${times(x.count)})`))
    }
    return out.join('\n')
  }

  function detailView(d, p) {
    const r = detail([...st.events, ...st.remote], d, p)
    const color = d.cat ? catColor(d.cat) : SRC_COLOR[d.src]
    const name = d.cat ? catLabel(d.cat) : r.name
    const [head, show] = hero(r.total, `${times(r.count)} in diesem Zeitraum`)
    const back = h('button', { type: 'button', class: 'all' }, icon('back', 18), 'Übersicht')
    back.addEventListener('click', goBack)
    const bars = r.bars.map((x) => ({ ...x, [d.src]: x.sec }))
    const unit = bars.length && bars[0].to - bars[0].from <= 25 * 3600e3 ? 'day' : bars[0]?.to - bars[0]?.from <= 8 * 24 * 3600e3 ? 'week' : 'month'
    return [
      isFull ? back : null,
      h('h3', { text: name, style: { margin: '4px 0 14px', fontSize: '22px' } }),
      controls(p),
      head,
      timeline(bars, unit, [d.src], show),
      h('div', null, h('h3', { text: 'Uhrzeit' }), hourColumns(r.hours, color)),
      r.items.length ? h('div', null, h('h3', { text: WORDS[d.src].what }), mediaList(r.items, { sub: (x) => times(x.count) })) : null,
      h('div', null, h('h3', { text: 'Insgesamt' }), h('div', { class: 'facts' },
        fact(mins(r.allTime), 'seit Beginn'),
        fact(r.first ? formatDate(new Date(r.first).toISOString()) : 'offen', 'zum ersten Mal'),
        fact(pct(r.behavior.done), WORDS[d.src].done)))
    ]
  }

  // true, wenn eine einzelansicht offen war
  function goBack() {
    if (!ui.detail) return false
    ui.detail = null
    draw()
    return true
  }

  function draw() {
    const now = Date.now()
    const all = [...st.events, ...st.remote]
    const p = period(shared.kind, now, shared.offset, all.reduce((m, e) => Math.min(m, e.start), now))
    const nodes = ui.detail ? detailView(ui.detail, p) : overview(analyze(ui.src === 'all' ? all : all.filter((e) => e.src === ui.src), p, { limit: MANY, now }))
    box.replaceChildren(...nodes.filter(Boolean), h('p', { class: 'note', text: st.note }))
  }

  async function load() {
    try {
      st.events = await localEvents(0)
      st.remote = await cachedRemote()
    } catch (e) {
      box.replaceChildren(h('p', { class: 'err', text: e.message }))
      return
    }
    st.note = 'Gleicht mit der Nextcloud ab …'
    draw()
    const before = st.remote.length
    try {
      await pushHistory()
      const r = await remoteEvents()
      st.remote = r.events
      st.note = r.note || `Daten von ${r.devices} Gerät${r.devices === 1 ? '' : 'en'} aus der Nextcloud.`
    } catch (e) {
      st.note = `Abgleich nicht möglich: ${e.message}. Gezeigt wird der letzte Stand.`
    }
    // nur neu zeichnen, wenn neue daten kamen, sonst springt ein angetippter balken zurueck
    if (st.remote.length !== before) draw()
    else box.lastElementChild.textContent = st.note
  }

  load()
  return { goBack }
}
