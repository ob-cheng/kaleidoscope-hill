// node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { beatAt, frame, note } from '../src/camera.js';

test('every stretch of scrolling belongs to one sentence', () => {
  assert.equal(beatAt(-500, 100, 4).beat, 0);
  assert.equal(beatAt(99, 100, 4).beat, 0);
  assert.equal(beatAt(100, 100, 4).beat, 1);
  assert.deepEqual(beatAt(9000, 100, 4), { beat: 3, part: 1 });
});
test('a region is centred and fits its window', () => {
  const f = frame([10, 0, 20, 10], 100, 100, { max: 3 });
  assert.deepEqual(f, { scale: 3, x: 20 - 30, y: 35 });
});
test('a region too wide to read is travelled from edge to edge', () => {
  const at = (part) => frame([0, 0, 200, 10], 100, 100, { min: 1, part });
  assert.equal(at(0).x + 0, 0); assert.equal(at(1).x, -100);
});
test('the note leaves blanks out', () => {
  assert.equal(note({ pain: 'a', cost: '', worth: 'b' }), 'What slows me down: a\nWhat a fix is worth: b');
  assert.equal(note({}), '');
});
