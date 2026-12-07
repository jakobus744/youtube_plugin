import { test } from 'node:test'
import assert from 'node:assert/strict'
import { watchDeadline, secondsLeft, isLoader, premiumState, logoTypeOf } from '../src/behaviors/adWait.js'

const loader = (proto) => Object.assign(Object.create(proto), { loader: {}, policy: {}, audioTrack: {}, videoTrack: {} })

test('Frist des Laders wird gemeldet und bleibt unverändert', () => {
  const proto = {}
  const seen = []
  const off = watchDeadline(proto, (d) => seen.push(d))
  const l = loader(proto)
  l.D = 17000
  assert.equal(l.D, 17000)
  l.D = undefined
  assert.equal(l.D, undefined)
  l.D = 5000
  assert.equal(l.D, 5000)
  assert.deepEqual(seen, [17000, 5000])
  off()
})

test('Andere Objekte behalten ihr Feld', () => {
  const proto = {}
  const off = watchDeadline(proto, () => assert.fail('kein Lader'))
  const o = Object.create(proto)
  o.D = 99999
  assert.deepEqual(Object.getOwnPropertyDescriptor(o, 'D'), { value: 99999, writable: true, enumerable: true, configurable: true })
  const frozen = Object.freeze(Object.create(proto))
  assert.doesNotThrow(() => { frozen.D = 1 })
  off()
  assert.equal('D' in proto, false)
})

test('Restzeit und Lader-Erkennung', () => {
  assert.equal(secondsLeft(16000, 1000), 15)
  assert.equal(secondsLeft(1500, 1000), 1)
  assert.equal(secondsLeft(500, 1000), 0)
  assert.equal(isLoader({ loader: 1, policy: 1, audioTrack: {}, videoTrack: {} }), true)
  assert.equal(isLoader({ loader: 1, policy: 1, audioTrack: {} }), false)
  assert.equal(isLoader({ loader: 1, policy: 1 }), false)
})

test('Premium am Konto erkannt', () => {
  // gemessen am handy, kaltstart noch ohne kopfleiste
  assert.equal(premiumState({ loggedIn: true, logoType: 'YOUTUBE_PREMIUM_LOGO', backgroundable: true }), true)
  assert.equal(premiumState({ loggedIn: true, backgroundable: true }), true)
  assert.equal(premiumState({ loggedIn: true, label: 'YouTube Premium-Startseite' }), true)
  // abgemeldet oder ohne premium
  assert.equal(premiumState({ loggedIn: false, logoType: 'YOUTUBE_LOGO' }), false)
  assert.equal(premiumState({ loggedIn: false, backgroundable: true }), false)
  assert.equal(premiumState({ loggedIn: true, logoType: 'YOUTUBE_LOGO', backgroundable: false }), false)
  // noch nichts geladen
  assert.equal(premiumState({ loggedIn: true }), null)
  assert.equal(premiumState({}), null)
})

test('Logo-Art aus den Seitendaten', () => {
  assert.equal(logoTypeOf({ topbar: { a: { iconType: 'SEARCH' }, b: [{ iconType: 'YOUTUBE_PREMIUM_LOGO' }] } }), 'YOUTUBE_PREMIUM_LOGO')
  assert.equal(logoTypeOf({ topbar: { a: { iconType: 'YOUTUBE_LOGO' } } }), 'YOUTUBE_LOGO')
  assert.equal(logoTypeOf(undefined), '')
})
