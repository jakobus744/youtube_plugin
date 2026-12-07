import test from 'node:test'
import assert from 'node:assert/strict'
import { sameStart } from '../src/behaviors/musicQueue.js'

test('schon stehende zeilen der warteschlange zaehlen nur vom anfang an', () => {
  assert.equal(sameStart(['a', 'b'], ['a', 'b', 'c']), 2)
  assert.equal(sameStart(['x', 'b'], ['a', 'b']), 0)
  assert.equal(sameStart([], ['a']), 0)
  assert.equal(sameStart(['a', 'b', 'c'], ['a']), 1)
  assert.equal(sameStart([undefined], [undefined]), 0)
})
