import { beatAt, frame, note } from './camera.js';

// The plan is presented, not just shown. Each section holds one picture and a few sentences; scrolling moves from one
// sentence to the next, and a camera frames the part of the picture that sentence is about. The rest is dimmed.
//   data-box  "x y w h"       what the camera frames on an upright phone, in rem inside the picture
//   data-lit  "x y w h; ..."  what stays bright, if that is not simply everything inside data-box
const root = document.documentElement, story = document.querySelector('#story'), rail = document.querySelector('#rail');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).has('t');
export const STEP = 0.5;   // of a screen's height, per sentence. Matches --step in the styles
const rects = (s) => s.split(';').map((r) => r.trim().split(/\s+/).map(Number));
let rem, portrait;

const parts = [...story.querySelectorAll('section')].map((el) => {
  const om = el.querySelector('.om'), lines = [...el.querySelectorAll('.say > p')];
  el.style.setProperty('--n', lines.length);
  const p = { el, om, lines, view: om?.parentElement, beat: -1, now: null, link: rail.querySelector(`[href="#${el.id}"]`),
    boxes: lines.map((l) => l.dataset.box && rects(l.dataset.box)[0]), lits: lines.map((l) => (l.dataset.lit || l.dataset.box) && rects(l.dataset.lit || l.dataset.box)) };
  return p;
});

// the middle of every piece of a picture, in rem. Lanes run the whole width, so only their height counts
function measure() {
  if (!story.offsetHeight) return;   // not on the page until the film is over
  rem = parseFloat(getComputedStyle(root).fontSize); portrait = innerWidth < innerHeight;
  for (const p of parts) {
    const b = p.el.getBoundingClientRect(); p.top = b.top + scrollY; p.height = b.height; p.now = null;
    if (!p.om) continue;
    p.full = p.view.clientWidth; p.H = p.view.clientHeight;
    p.pieces ??= [...p.om.querySelectorAll(':scope > :not(svg), :scope > svg > :is(path, circle, g, line)')].map((el) => {
      if (el.ownerSVGElement) { const g = el.getBBox(); return { el, x: (g.x + g.width / 2) / 10, y: (g.y + g.height / 2) / 10 }; }
      return { el, x: el.classList.contains('lane') ? null : (el.offsetLeft + el.offsetWidth / 2) / rem, y: (el.offsetTop + el.offsetHeight / 2) / rem };
    });
  }
}

function tell(p, beat) {
  p.beat = beat; p.el.dataset.beat = beat; p.el.classList.toggle('all', beat === p.lines.length - 1);
  p.lines.forEach((l, i) => l.classList.toggle('on', i === beat));
  // what is not being talked about is dimmed; in a close-up, what lies outside the frame goes altogether, so nothing is left half cut
  const fresh = [], first = !p.told; p.told = true;
  for (const { el, x, y } of p.pieces ?? []) {
    const inside = ([a, b, w, h]) => (x === null || x >= a && x <= a + w) && y >= b && y <= b + h;
    const off = !p.lits[beat].some(inside); if (!off && (el.classList.contains('off') || first)) fresh.push({ el, x: x ?? -1, y });
    el.classList.toggle('off', off); el.classList.toggle('gone', !inside(p.boxes[beat]));
  }
  fresh.sort((a, b) => a.x - b.x || a.y - b.y).forEach(({ el }, i) => el.style.setProperty('--i', Math.min(i, 14)));
}

let queued = false, last = 0, here = null;
const wake = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
function update(t) {
  queued = false; if (!rem) return;
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016), h = innerHeight; last = t;
  let moving = false, current = null;
  for (const p of parts) {
    if (scrollY >= p.top - h / 2) current = p;
    if (scrollY < p.top - h || scrollY > p.top + p.height) { p.now = null; continue; }
    if (scrollY > p.top - h * 0.55) p.el.classList.add('in');
    const { beat, part } = beatAt(scrollY - p.top, STEP * h, p.lines.length || 1);
    if (beat !== p.beat && p.lines.length) tell(p, beat);
    p.link?.style.setProperty('--p', Math.min(1, (beat + part) / p.lines.length));
    if (!p.om) continue;
    const whole = beat === p.lines.length - 1;
    // 15px is the smallest comfortable text; an upright phone has to travel to get it, a laptop screen always shows the whole region
    // On a screen that is wider than tall the whole picture always stays in view, and only the light moves. An upright
    // phone cannot show it whole at a readable size, so there the camera goes to the part being told.
    const region = portrait ? p.boxes[beat] : p.boxes.at(-1), box = region.map((v) => v * rem), room = p.full - (portrait ? 3.2 : 8) * rem;
    p.el.classList.toggle('close', portrait && !whole);
    const to = frame(box, room, p.H, { max: portrait ? 2.3 : 1.3, min: portrait ? (whole ? 12 : 15) / (2.05 * rem) : 0, part });
    to.x += (p.full - room) / 2;
    if (!portrait) p.el.style.setProperty('--s', to.scale.toFixed(4));   // the headline keeps to the picture's left edge
    if (!p.now || calm) p.now = to;
    else { const k = 1 - Math.exp(-dt * 5.5); let far = 0; for (const i in to) { const d = to[i] - p.now[i]; p.now[i] += d * k; far = Math.max(far, Math.abs(i === 'scale' ? d * 1000 : d)); } if (far > 0.3) moving = true; else p.now = to; }
    p.om.style.transform = `translate(${p.now.x.toFixed(2)}px, ${p.now.y.toFixed(2)}px) scale(${p.now.scale.toFixed(4)})`;
  }
  if (current !== here) { here = current; for (const p of parts) p.link?.setAttribute('aria-current', p === here); rail.classList.toggle('on', !!here && here.el.id !== 'end'); }
  if (moving) wake(); else last = 0;
}

// one step of the presentation per key press. A presenter's clicker sends Page Up and Page Down
let glide = (y) => scrollTo(0, y);
export const setGlide = (fn) => { glide = fn; };
const stops = () => [0, ...parts.flatMap((p) => p.lines.length > 1 ? p.lines.map((_, i) => p.top + (i && i + 0.3) * STEP * innerHeight) : [p.top])].map((y) => Math.min(Math.round(y), root.scrollHeight - innerHeight));
addEventListener('keydown', (e) => {
  if (!root.classList.contains('rest') || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input, button, a')) return;
  const dir = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1, ' ': e.shiftKey ? -1 : 1 }[e.key]; if (!dir) return;
  e.preventDefault(); const s = stops(), y = dir > 0 ? s.find((v) => v > scrollY + 8) : s.findLast((v) => v < scrollY - 8); if (y !== undefined) glide(y);
});
export const goTo = (id, jump = glide) => { const p = parts.find((q) => q.el.id === id); if (p) jump(Math.round(p.top)); return !!p; };
document.addEventListener('click', (e) => { const id = e.target.closest('a[href^="#"]')?.hash.slice(1); if (id && goTo(id)) { e.preventDefault(); history.replaceState(null, '', '#' + id); } });

// the answer stays on this page: it is only copied, or handed to the visitor's own mail program
const form = document.querySelector('#tell'), said = form.querySelector('output');
const written = () => note(Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()])));
const check = () => { if (written()) return true; said.textContent = 'Write one thing first.'; form.elements.pain.focus(); };
form.addEventListener('submit', (e) => { e.preventDefault(); if (check()) location.href = `mailto:?subject=${encodeURIComponent('For our first 1:1')}&body=${encodeURIComponent(written())}`; });
form.querySelector('[type=button]').addEventListener('click', async () => { if (!check()) return; try { await navigator.clipboard.writeText(written()); said.textContent = 'Copied.'; } catch { said.textContent = 'This browser blocked copying. Use the email button.'; } });
form.addEventListener('input', () => { said.textContent = ''; });

story.classList.add('live');
export function refresh() { measure(); wake(); }
addEventListener('scroll', wake, { passive: true });
new ResizeObserver(refresh).observe(story); addEventListener('resize', refresh);
