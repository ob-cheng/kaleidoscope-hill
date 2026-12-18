// The sums behind the guided pictures, kept apart from the page so they can be checked (test/camera.test.mjs).
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// which sentence is being told, and how far through it we are. gone: pixels scrolled past the section's top
export function beatAt(gone, step, count) {
  const x = clamp(gone / step, 0, count), beat = Math.min(count - 1, Math.floor(x));
  return { beat, part: x - beat };
}

// Is the hand still pushing, or is the trackpad only coasting? One push can send events for two seconds, and must count
// once. While it coasts, each event is weaker than the last ten, those than the ten before, or than the push as a whole.
// In a new push, or the next notch of a wheel, none of that is so. fullPage.js (src/js/mouse/wheel.js) compares with the last 70 only, and then takes the long even end of a coast
// for a new push (its issues 2407 and 2921). A light brush of a few pixels is no push at all.
export function pushes() {
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  let log = [], sum = 0, count = 0, last = -Infinity, way = 0;
  return (delta, t) => {
    if (!delta) return false;
    // after a pause it is a new push, but a busy page also pauses: what comes back weaker, or faint, is still the same coasting
    const gap = t - last, size = Math.abs(delta); if (gap > 600 || gap > 200 && size >= 12 && size >= log.at(-1) || Math.sign(delta) !== way) { log = []; sum = count = 0; }
    last = t; way = Math.sign(delta); sum += size; count++; log = [...log, size].slice(-20);
    const ten = mean(log.slice(-10)), before = log.length > 10 ? mean(log.slice(0, -10)) : 0;
    return sum >= 12 && size >= 0.99 * ten && ten >= 0.99 * before && ten >= 0.99 * sum / count;
  };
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
