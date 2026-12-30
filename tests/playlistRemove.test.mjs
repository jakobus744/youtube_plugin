import test from 'node:test'
import assert from 'node:assert/strict'
import { entryVideo } from '../src/behaviors/playlistRemove.js'

test('Playlist: nur Einträge der offenen Playlist lassen sich wegwischen', () => {
  assert.equal(entryVideo('/watch?v=aircAruvnKk&list=PLabc&index=1&pp=x', 'PLabc'), 'aircAruvnKk')
  assert.equal(entryVideo('/watch?v=aircAruvnKk&list=WL&index=3', 'WL'), 'aircAruvnKk')
  // vorschläge unter der playlist
  assert.equal(entryVideo('/watch?v=aircAruvnKk', 'PLabc'), null)
  assert.equal(entryVideo('/watch?v=aircAruvnKk&list=RDabc', 'PLabc'), null)
  assert.equal(entryVideo('/watch?v=aircAruvnKk', null), null)
  assert.equal(entryVideo(null, 'PLabc'), null)
})
