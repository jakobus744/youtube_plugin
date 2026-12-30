import test from 'node:test'
import assert from 'node:assert/strict'
import { entryVideo, failReason, removalRequest } from '../src/behaviors/playlistRemove.js'
import { accountHeaders } from '../src/core/innertube.js'

test('Playlist: nur Einträge der offenen Playlist lassen sich wegwischen', () => {
  assert.equal(entryVideo('/watch?v=aircAruvnKk&list=PLabc&index=1&pp=x', 'PLabc'), 'aircAruvnKk')
  assert.equal(entryVideo('/watch?v=aircAruvnKk&list=WL&index=3', 'WL'), 'aircAruvnKk')
  // vorschläge unter der playlist
  assert.equal(entryVideo('/watch?v=aircAruvnKk', 'PLabc'), null)
  assert.equal(entryVideo('/watch?v=aircAruvnKk&list=RDabc', 'PLabc'), null)
  assert.equal(entryVideo('/watch?v=aircAruvnKk', null), null)
  assert.equal(entryVideo(null, 'PLabc'), null)
})

test('Playlist: aus „Videos, die ich mag“ entfernen nimmt das „Mag ich“ zurück', () => {
  assert.deepEqual(removalRequest('LL', 'aircAruvnKk'), ['like/removelike', { target: { videoId: 'aircAruvnKk' } }])
  assert.equal(removalRequest('PLabc', 'aircAruvnKk')[0], 'browse/edit_playlist')
  assert.equal(removalRequest('WL', 'aircAruvnKk')[1].playlistId, 'WL')
})

test('Playlist: Meldung nennt den Grund', () => {
  assert.equal(failReason('PLabc', { ok: true, code: 200, json: { status: 'STATUS_SUCCEEDED' } }), null)
  assert.equal(failReason('LL', { ok: true, code: 200, json: {} }), null)
  assert.equal(failReason('PLabc', { ok: true, code: 200, json: { status: 'STATUS_FAILED' } }), 'von YouTube abgelehnt')
  assert.equal(failReason('LL', { ok: false, code: 403, json: null }), 'YouTube-Fehler 403')
  assert.equal(failReason('PLabc', null), 'nicht angemeldet')
})

test('Aufrufe laufen über das gewählte Konto und den gewählten Kanal', () => {
  const cfg = (o) => (k) => o[k]
  assert.deepEqual(accountHeaders(cfg({})), { 'x-goog-authuser': '0' })
  assert.deepEqual(accountHeaders(cfg({ SESSION_INDEX: '1', DELEGATED_SESSION_ID: '123' })), { 'x-goog-authuser': '1', 'x-goog-pageid': '123' })
})
