// node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { beatAt, frame, note, pushes } from '../src/camera.js';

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

// how many steps a run of wheel events [time, delta] makes, when a step locks the page for 700 ms as in src/story.js
const steps = (events) => { const push = pushes(); let free = 0; return events.filter(([t, d]) => push(d, t) && t >= free && (free = t + 700)).map(([, d]) => Math.sign(d)); };
const swipe = (t0, peak = 60, way = 1, ms = 2000, every = 16) => Array.from({ length: ms / every | 0 }, (_, i) => [t0 + i * every, way * Math.max(1, Math.round(peak * (i * every < 130 ? (i + 1) * every / 130 : Math.exp(-(i * every - 130) / 350))))]);
test('a notch of the wheel is one step, and so is a quick spin', () => {
  assert.deepEqual(steps([[0, 100]]), [1]);
  assert.deepEqual(steps([0, 75, 150, 225, 300].map((t) => [t, 100])), [1]);
  assert.deepEqual(steps([[0, 100], [900, 100], [1800, -100]]), [1, 1, -1]);
});
test('a trackpad swipe is one step, however long it coasts', () => { for (const every of [8, 16]) for (const peak of [8, 30, 60, 200]) assert.deepEqual(steps(swipe(0, peak, 1, 3000, every)), [1], `${peak} every ${every} ms`); });
test('a new swipe counts while the last one is still coasting', () => {
  assert.deepEqual(steps([...swipe(0, 60, 1, 1200), ...swipe(1200)]), [1, 1]);
  assert.deepEqual(steps([...swipe(0, 60, 1, 1200), ...swipe(1200, 60, -1)]), [1, -1]);
});
test('a page that stalls while the trackpad coasts does not step again', () => {
  for (const at of [750, 900, 1200, 1600, 2000]) assert.deepEqual(steps(swipe(0).map(([t, d]) => [t > at ? t + 300 : t, d])), [1], String(at));
});
test('a long, slow or strong push is still one step', () => {
  for (const k of [1.5, 2, 3]) assert.deepEqual(steps(swipe(0).map(([t, d]) => [t * k, d])), [1], String(k));
  const drag = Array.from({ length: 19 }, (_, i) => [i * 16, 4]);   // fingers creep first, then flick
  assert.deepEqual(steps([...drag, ...swipe(304, 120)]), [1]);
  const slow = Object.values(Object.groupBy(swipe(0), ([t]) => Math.floor(t / 50))).map((g) => [g.at(-1)[0], g.reduce((s, [, d]) => s + d, 0)]);   // a slow machine gets the events in lumps
  assert.deepEqual(steps(slow), [1]);
});
test('brushing the trackpad is not a step', () => { assert.deepEqual(steps([[0, 1], [16, 2], [32, 1]]), []); });
