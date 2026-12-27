// schauzeit auswerten, reine logik

export const DAY = 24 * 3600 * 1000

export function dayKey(ts) {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function startOfDay(ts) {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

// laufende sitzung, zaehlt echte zeit solange ein video spielt
export function createSession(p, now, device = null) {
  return { id: `${now}-${p.videoId}`, videoId: p.videoId, kind: p.kind, title: p.title, channel: p.channel, category: p.category || null, device, startedAt: now, endedAt: now, day: dayKey(now), wallSec: 0, maxPos: 0, durationSec: Math.round(p.dur || 0) }
}

export function tickSession(s, p, dtSec, now) {
  if (p.playing && !p.ad) s.wallSec += dtSec
  s.maxPos = Math.max(s.maxPos, p.pos || 0)
  if (p.dur) s.durationSec = Math.round(p.dur)
  if (!s.title && p.title) s.title = p.title
  if (!s.channel?.name && p.channel?.name) s.channel = p.channel
  if (!s.category && p.category) s.category = p.category
  s.endedAt = now
  s.percent = s.durationSec ? Math.min(1, s.maxPos / s.durationSec) : null
  return s
}

// erinnerungen: tageslimit einmal, danach im abstand, pause nach laengerem schauen am stueck
export function reminderDue({ todaySec, streakSec, limitMin, breakMin, remindEveryMin, state }) {
  // limitOff: fuer heute ignoriert, limitNext: verschoben (+1 stunde)
  if (limitMin > 0 && !state.limitOff && todaySec >= limitMin * 60) {
    const next = state.limitNext ?? (state.limitAt == null ? limitMin * 60 : state.limitAt + Math.max(1, remindEveryMin) * 60)
    if (todaySec >= next) return { kind: 'limit', mark: todaySec }
  }
  if (breakMin > 0 && streakSec >= breakMin * 60 && (state.breakAt == null || streakSec >= state.breakAt + breakMin * 60)) return { kind: 'break', mark: streakSec }
  return null
}
