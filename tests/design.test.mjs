import { test } from 'node:test'
import assert from 'node:assert/strict'
import { designs } from '../src/registry/designs.js'
import { normalize } from '../src/core/config.js'
import { sites } from '../src/sites/index.js'
import { scanPage, setDiscovered, discovered } from '../src/appliers/hashTokens.js'

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

test('designs sind lesbar', () => {
  for (const { id, values: v } of designs)
    for (const back of [v.bg, v.raised, v.menu])
      for (const front of [v.text, v.textSecondary, v.accent]) assert.ok(contrast(front, back) >= 4.5, `${id}: ${front} auf ${back}`)
})

test('designs gelten auf allen seiten', () => {
  for (const site of [sites.youtube, sites.music, sites.mobile])
    for (const d of designs) assert.equal(normalize({ vars: { theme: d.id } }, site).vars.theme, d.id)
})

test('farbvariable, die beim ersten lesen noch hell ist, wird spaeter gefunden', () => {
  let text = '#ffffff'
  globalThis.document = { documentElement: {} }
  globalThis.getComputedStyle = () => ({ 0: '--t3e41d7b0', length: 1, getPropertyValue: () => text })
  setDiscovered({})
  assert.equal(scanPage(true), 0)
  text = '#f1f1f1'
  assert.equal(scanPage(true), 1)
  assert.equal(discovered().text[0].name, '--t3e41d7b0')
  delete globalThis.document
  delete globalThis.getComputedStyle
})
