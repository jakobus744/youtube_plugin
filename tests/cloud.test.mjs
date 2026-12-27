import { test } from 'node:test'
import assert from 'node:assert/strict'
import { store } from '../src/core/store.js'
import { cloudPull, cloudPush, cloudRequest, cloudError } from '../src/core/cloudSync.js'

// einstellungsspeicher ohne browser starten
const saved = new Map()
globalThis.GM_getValue = (k, d) => (saved.has(k) ? saved.get(k) : d)
globalThis.GM_setValue = (k, v) => saved.set(k, v)
globalThis.window ||= { addEventListener() {} }
globalThis.document ||= { addEventListener() {}, hidden: false }
store.init()

const GOOD = 'aaaaa-bbbbb-ccccc-ddddd-eeeee'
const login = (pass) => store.updateSettings((s) => (s.cloud = { url: 'http://cloud.test', user: 'u', pass, rejected: false }))

// kleiner nextcloud ersatz, der nur ein passwort annimmt
let calls = 0
function server(status = null) {
  calls = 0
  globalThis.GM_xmlhttpRequest = (o) => {
    calls++
    const ok = o.headers.Authorization === `Basic ${btoa(`u:${GOOD}`)}`
    o.onload({ status: status || (ok ? (o.method === 'MKCOL' ? 405 : 200) : 401), responseText: '' })
  }
}

test('cloud: falsches passwort wird automatisch nur einmal probiert', async () => {
  server()
  login('falsch')
  assert.equal((await cloudRequest('GET', 'x')).status, 401)
  assert.equal((await cloudRequest('GET', 'x')).status, 401)
  assert.equal(calls, 1)
  // die knoepfe duerfen es weiter versuchen
  await assert.rejects(cloudPush())
  assert.equal(calls, 2)
  await assert.rejects(cloudPull())
  assert.equal(calls, 3)
})

test('cloud: richtiges passwort hebt die pause auf', async () => {
  server()
  login(GOOD)
  store.updateSettings((s) => (s.cloud.rejected = true))
  await cloudPush()
  assert.equal(store.settings.cloud.rejected, false)
  assert.equal((await cloudRequest('GET', 'x')).status, 200)
})

test('cloud: sperre nach 429 aendert die pause nicht', async () => {
  server(429)
  login(GOOD)
  await assert.rejects(cloudPush(), /30 Minuten/)
  assert.equal(store.settings.cloud.rejected, false)
})

test('cloud: meldung nennt eine falsche passwortlaenge, nie das passwort', () => {
  assert.match(cloudError(401, 'x'.repeat(60)), /60 Zeichen/)
  assert.doesNotMatch(cloudError(401, 'x'.repeat(60)), /xxx/)
  assert.doesNotMatch(cloudError(401, GOOD), /Zeichen/)
})
