// The sums behind the guided pictures, kept apart from the page so they can be checked (test/camera.test.mjs).
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// which sentence is being told, and how far through it we are. gone: pixels scrolled past the section's top
export function beatAt(gone, step, count) {
  const x = clamp(gone / step, 0, count), beat = Math.min(count - 1, Math.floor(x));
  return { beat, part: x - beat };
}

// Frame a region of a picture [x, y, w, h] in a window of width W and height H. It is drawn as large as fits, up to max.
// When that would leave the text too small to read (below min), it keeps min and travels across the region instead.
export function frame([x, y, w, h], W, H, { min = 0, max = Infinity, part = 0.5 }) {
  const scale = Math.max(min, Math.min(W / w, H / h, max));
  const place = (at, size, room) => size * scale <= room + 0.5 ? (room - size * scale) / 2 - at * scale : -at * scale - part * (size * scale - room);
  return { scale, x: place(x, w, W), y: place(y, h, H) };
}

// the sentence people take to their 1:1; blanks are left out
export function note({ pain, cost, worth }) {
  return [pain && `What slows me down: ${pain}`, cost && `What it costs us: ${cost}`, worth && `What a fix is worth: ${worth}`].filter(Boolean).join('\n');
}
