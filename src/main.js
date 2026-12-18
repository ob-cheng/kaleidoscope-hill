import * as THREE from 'three';
import { createMeadow, groundHeight, TUBE } from './meadow.js';
import { createKaleidoscope, createEnvironment } from './kaleidoscope.js';
import { createChamber } from './chamber.js';
import { createPost, createMotes } from './post.js';
import track from './eye-track.js';
import { createGround, ease, LINE, NEAR, SEE } from './ground.js';
import Lenis from '../vendor/lenis.mjs';
import { goTo, refresh, setGlide, STEP } from './story.js';

// The film is cut on two clocks. T is real seconds. script(T) is the position in the
// camera script, so scenes can be held or stretched without rewriting them.
const CUT = [[0, 0.3], [4.4, 1.0], [7.2, 1.9], [9.6, 3.9], [13.5, 6.9], [15.9, 9.4]], END = 9.4;
const slope = CUT.map((k, i) => { const d = (j) => (CUT[j + 1][1] - CUT[j][1]) / (CUT[j + 1][0] - CUT[j][0]); if (i === 0) return d(0); if (i === CUT.length - 1) return 1; const a = d(i - 1), b = d(i); return 2 * a * b / (a + b); });
function script(T) {
  const n = CUT.length - 1; if (T >= CUT[n][0]) return CUT[n][1] + T - CUT[n][0];
  let i = 0; while (T > CUT[i + 1][0]) i++;
  const [t0, s0] = CUT[i], [t1, s1] = CUT[i + 1], h = t1 - t0, x = (T - t0) / h, x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * s0 + (x3 - 2 * x2 + x) * h * slope[i] + (3 * x2 - 2 * x3) * s1 + (x3 - x2) * h * slope[i + 1];
}
const query = new URLSearchParams(location.search), frozen = query.has('t') ? +query.get('t') : null;
// S is how far the story has been scrolled, in screens. 0 is the meadow at rest; everything below it is under the ground.
let S = 0, unit = innerHeight; const held = query.has('s') ? +query.get('s') : null;
history.scrollRestoration = 'manual';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement, canvas = document.querySelector('canvas'), replay = document.querySelector('#replay');
// a mouse wheel moves the page in steps; Lenis glides it instead. Touch keeps the phone's own scrolling.
const lenis = calm || frozen !== null ? null : new Lenis({ lerp: 0.09 });
// a chosen move (a link, a key, a clicker) glides there and is not pulled anywhere afterwards
setGlide((y) => { if (!lenis) return scrollTo(0, y); gliding = true; lenis.scrollTo(y, { duration: clamp(0.5 + 0.35 * Math.abs(y - scrollY) / innerHeight, 0.8, 1.8), easing: (t) => t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2, onComplete: () => { gliding = false; } }); });
// The page ends where it began: on the last screen the meadow is back, behind an opening that widens like the one in the film.
// Where the story is: the meadow again at the end, otherwise how far down we are
const finale = document.querySelector('#end');
let seen = 0;   // where we were before a resize: a shorter page moves the scroll position by itself
// The first chapter of the plan is told in the last shot of the descent: level with the ground, meadow above, soil below.
// The shot is held while that chapter is on screen and leaves with it. On a wide screen the whole of it fits; on a narrow
// one the camera travels along it.
const opener = document.querySelector('#start'), shot = { cam: -1.75, wide: 8, see: SEE, truck: 0, from: 9, hold: 0, at: [], tube: 0 };
const SPOTS = [0.5, 0.6, 0.7, 0.88], TALL = [1.5, 1.28, 1.4, 1.3], BACK = 0.85;   // where the flowers stand along the shot, how tall, and how far behind the cut
function compose() {
  const see = SEE * camera.aspect, r = opener.getBoundingClientRect(); shot.see = see; shot.wide = Math.max(see, 8);
  shot.cam = (see / 2 - 0.19 * shot.wide) / (NEAR / 10.4);                    // the kaleidoscope, 10.4 away, sits 19% along the shot
  shot.from = (r.top + scrollY) / unit; shot.hold = (r.height - innerHeight) / unit;
  // everything is placed by where it appears along the cut; what stands behind the cut is moved out a little to appear there
  shot.at = SPOTS.map((f) => shot.cam - see / 2 + f * shot.wide); shot.tube = shot.cam * (1 - NEAR / 10.4);
  under.plant(shot.tube + 0.5, shot.at);
  const a = meadow.blooms.geometry.attributes; shot.at.forEach((x, i) => { a.aRoot.setXY(i, (shot.cam + (x - shot.cam) * (10.4 - BACK) / NEAR) / 1000, BACK / 1000); a.aGrow.setX(i, TALL[i]); a.aRnd.setXYZW(i, [0.1, 0.62, 0.35, 0.8][i], 0, [0.55, 0.3, 0.7, 0.45][i], 0); });
  a.aRoot.needsUpdate = a.aRnd.needsUpdate = true; root.classList.add('shot'); mark();
}
// the captions stand by the things they name
let marked = -1; const captions = [...opener.querySelectorAll('.when')];
function mark() {
  const [a, b, c, d] = shot.at, where = { tube: shot.tube, mid: lerp(shot.tube, a, 0.46), b0: a, b12: (b + c) / 2, b3: d }, on = (x) => (x - camX()) / shot.see + 0.5; marked = shot.truck;
  for (const k in where) opener.style.setProperty('--' + k, (on(where[k]) * 100).toFixed(2) + '%');
  // where the camera travels, a caption shows only while all of it is on the screen
  for (const el of captions) { const x = on(where[el.dataset.at]) * innerWidth, half = el.lastElementChild.offsetWidth / 2 + 10; el.classList.toggle('cut', shot.wide > shot.see && (x < half || x > innerWidth - half)); }
}
// Growing takes its own time, whatever the scrolling does: the root first, then the first flower, then the rest in turn.
const grown = { root: 0, rise: 0, later: 0, bloom: [0, 0, 0, 0], stage: -2 }, soft = (x) => x * x * (3 - 2 * x);
function tend(dt) {
  const s = scrollY / unit - shot.from, beat = !shown || s < -0.55 || s > shot.hold + 0.6 ? -1 : clamp(Math.floor(s / STEP), 0, 2), to = (v, on, secs) => clamp(v + (on ? dt / secs : -dt / 0.4), 0, 1), b = grown.bloom;
  grown.root = to(grown.root, beat >= 0, beat > 0 ? 1.1 : 2.8);
  grown.rise = to(grown.rise, beat >= 1 && grown.root === 1, 0.9);                        // it stays under the ground until the story says it comes up
  b[0] = to(b[0], beat >= 1 && grown.rise === 1, 1.8);
  grown.later = to(grown.later, beat >= 2 && b[0] > 0.6, 2.8);
  [0.36, 0.62, 0.99].forEach((need, i) => { b[i + 1] = to(b[i + 1], beat >= 2 && soft(grown.later) >= need, 1.6); });
  const moving = [grown.root, grown.rise, grown.later].some((v) => v > 0 && v < 1) ? 1 : 0;
  under.grow(0.9 * soft(grown.root) + 0.1 * soft(grown.rise) + soft(grown.later), moving);
  const a = meadow.blooms.geometry.attributes.aGrow; b.forEach((v, i) => a.setY(i, soft(v))); a.needsUpdate = true;
  const stage = b[3] > 0.7 ? 3 : b[0] > 0.7 ? 2 : grown.root > 0.85 ? 1 : beat; if (stage !== grown.stage) opener.dataset.grown = grown.stage = stage;
  if (shot.truck !== marked) mark();
}

// Where the camera travels (a narrow screen), it stops on what each sentence is about: the kaleidoscope, the first flower,
// the monthly ones, and at the very end the last. `truck` is how far the chapter has been scrolled, in screens.
function camX() {
  if (shot.wide <= shot.see || !shot.at.length) return shot.cam;
  const [a, b, c, d] = shot.at, keys = [[0, shot.cam], [1.3 * STEP, a - 0.12 * shot.see], [2.3 * STEP, (b + c) / 2], [shot.hold, d - 0.2 * shot.see]];
  const i = Math.max(1, keys.findIndex(([at]) => at >= shot.truck)), [t0, x0] = keys[i - 1], [t1, x1] = keys.at(i < 0 ? -1 : i);
  return lerp(x0, x1, smooth(shot.truck, t0 + 0.15 * (t1 - t0), t1 - 0.1 * (t1 - t0)));
}
function under0(s) { const x = s - shot.from; shot.truck = clamp(x, 0, shot.hold); return s < 1.12 ? s : x < shot.hold ? 1.12 : 1.12 + x - shot.hold; }
function depth() { seen = scrollY / unit; const k = shown ? 1 - finale.getBoundingClientRect().top / innerHeight : 0, end = k > 0.25; root.classList.toggle('shut', end); root.classList.toggle('dawn', k > 0.96); return end ? 0 : under0(scrollY / unit); }
const jump = (y) => { lenis?.reset(); scrollTo(0, y); };

// Once the page comes to rest it is pulled onto a screen. Each screen holds still for a stretch of scrolling, and anywhere
// in that stretch is fine. The descent from the meadow is always finished in the way it was going; between two screens
// the page is only pulled when it stopped within 30% of a screen of one of them.
let snapping = 0, gliding = false;
function snap() {
  const y = scrollY, h = innerHeight, holds = [[0, 0], ...[...document.querySelectorAll('#story section')].map((s) => { const r = s.getBoundingClientRect(); return [r.top + y, r.bottom + y - h]; })];
  const i = holds.findIndex(([a]) => a > y + 1); if (i < 1 || y <= holds[i - 1][1] + 1) return;
  const a = holds[i - 1][1], b = holds[i][0], down = i === 1 ? (lenis.direction ? lenis.direction > 0 : y - a > b - y) : y - a > b - y;
  if (i > 1 && Math.min(y - a, b - y) > 0.3 * h) return;
  const to = down ? b : a;
  gliding = true; lenis.scrollTo(to, { duration: Math.min(1.8, 0.5 + 0.6 * Math.abs(to - y) / h), easing: (t) => t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2, onComplete: () => { gliding = false; } });
}
// any new wheel or touch input cancels a pull, waiting or under way
lenis?.on('virtual-scroll', () => { clearTimeout(snapping); snapping = 0; gliding = false; });
// a glide eases out for a long time over its last few pixels: pull as soon as it is nearly there, not once it has stopped
lenis?.on('scroll', () => { if (gliding || snapping || lenis.isTouching || lenis.isStopped) return;
  if (lenis.isScrolling === false || lenis.isScrolling === 'smooth' && Math.abs(lenis.targetScroll - lenis.animatedScroll) < 4) snapping = setTimeout(() => { snapping = 0; snap(); }, 120); });

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const ramp = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const smooth = (t, a, b) => { const x = ramp(t, a, b); return x * x * x * (x * (x * 6 - 15) + 10); };

const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', preserveDrawingBuffer: frozen !== null });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; let beat = 0;

const scene = new THREE.Scene();
const sunDir = new THREE.Vector3(-0.62, 0.74, -0.42).normalize();
scene.environment = createEnvironment(renderer, sunDir);
const sun = new THREE.DirectionalLight(0xffdfae, 11); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 70 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.012; sun.shadow.radius = 1.6;
scene.add(sun, sun.target, new THREE.HemisphereLight(0xbcd2ee, 0x37461a, 2.1));

const camera = new THREE.PerspectiveCamera(27, 1, 0.1, 200); scene.add(camera);
const chamber = createChamber(renderer, 1024);
const { tube, wires } = createKaleidoscope(); scene.add(tube);
const motes = createMotes();
const under = createGround(renderer);
let meadow, post, size = new THREE.Vector2();

const css = getComputedStyle(root), raw = (n) => new THREE.Color().setStyle(css.getPropertyValue(n).trim(), THREE.LinearSRGBColorSpace);
const EXPOSURE = 0.62, bg = raw('--bg'), dark = raw('--dark');
// mist is the colour that the film curve turns back into --bg
const unfilm = (s) => { const t = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; let a = 0, b = 40; for (let i = 0; i < 50; i++) { const x = (a + b) / 2; (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14) < t ? a = x : b = x; } return a / EXPOSURE; };
const mist = new THREE.Color(unfilm(bg.r), unfilm(bg.g), unfilm(bg.b));
const night = new THREE.Color(unfilm(dark.r), unfilm(dark.g), unfilm(dark.b));   // the same, for the drawn half
scene.fog = new THREE.Fog(mist.clone(), 12, 40);
// only seen once the camera levels out: from above there is no horizon
const haze = new THREE.Mesh(new THREE.PlaneGeometry(500, 240), new THREE.MeshBasicMaterial({ color: mist, fog: false })); haze.position.z = -70; haze.visible = false; scene.add(haze);

// quality is picked once, before the film starts, so it never changes mid-shot
const TIERS = [{ px: 3.7e6, density: 1, shadow: 4096, taps: 64 }, { px: 2.1e6, density: 0.8, shadow: 3072, taps: 40 }, { px: 1.1e6, density: 0.5, shadow: 2048, taps: 24 }, { px: 0.55e6, density: 0.3, shadow: 1024, taps: 16 },
  { px: 0.36e6, density: 0.2, shadow: 1024, taps: 8, near: 4, far: 3 }];   // the last one is only for machines that cannot hold 30 fps on the one before
const auto = frozen === null && !query.has('tier');
let tier = auto ? TIERS.length - 2 : clamp(+query.get('tier') || 0, 0, TIERS.length - 1);
function build() {
  const q = TIERS[tier];
  if (meadow) { scene.remove(meadow.group); meadow.group.traverse((o) => o.geometry?.dispose()); }   // materials stay: disposing them would throw away compiled programs the next tier reuses
  meadow = createMeadow(q); scene.add(meadow.group);
  sun.shadow.mapSize.set(q.shadow, q.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null;
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight, q = TIERS[tier], dpr = query.has('ss') ? +query.get('ss') : Math.min(devicePixelRatio, 2, Math.sqrt(q.px / (w * h)));
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); renderer.getDrawingBufferSize(size); size.w = w; size.h = h;
  post?.dispose(); post = createPost(renderer, size.x, size.y, q.taps, motes, chamber);
  post.U.tEye.value = plate; post.U.uBg.value = bg; post.U.uDark.value = dark; post.U.uExposure.value = EXPOSURE;
  camera.aspect = w / h; frame(); black = false;
  unit = document.querySelector('main').offsetHeight || h; under.resize(w / h); compose();
  // the fine brass wires are 0.012 wide: once that is about a pixel they break up into orange dots, so leave them out
  const pixel = 2 * rest.pos.distanceTo(rest.aim) * Math.tan(rest.fov * Math.PI / 360) / size.y; for (const x of wires) x.visible = pixel < 0.008;
}

// the resting shot: text above, kaleidoscope below. Narrow screens step back less.
const rest = { pos: new THREE.Vector3(), aim: new THREE.Vector3(), fov: 27 };
function frame() {
  const tall = clamp((1.5 - camera.aspect) / 0.9, 0, 1), el = lerp(30, 36, tall) * Math.PI / 180, d = lerp(18.6, 17, tall);
  rest.fov = lerp(27, 31, tall); rest.aim.set(0, 0.3, lerp(-3.5, -2.2, tall));
  rest.pos.set(0, rest.aim.y + Math.sin(el) * d, rest.aim.z + Math.cos(el) * d);
  path = new THREE.CatmullRomCurve3([over(61, 7.5, -26), over(56, 4.6, -4), over(44, 5.4, 13), over(31, 4.2, 20), over(17, 5.4, 22.5), new THREE.Vector3(4.6, 9, rest.pos.z + 3.4), rest.pos.clone()], false, 'centripetal');
}
let path, warming = false;   // warming: draw everything, seen or not, so every program gets compiled
const over = (x, h, z) => new THREE.Vector3(x, groundHeight(x, z) + h, z);

const dirA = new THREE.Vector3(), dirB = new THREE.Vector3(), look = new THREE.Vector3(), pos = new THREE.Vector3(), tmp = new THREE.Vector3();
const vp = new THREE.Matrix4(), prevVP = new THREE.Matrix4();
const pointer = { x: 0, y: 0, sx: 0, sy: 0, hit: new THREE.Vector3(0, 0, 99), gust: 0 };

function pose(T) {
  const x = ramp(T, 0.6, END), s = 1 - Math.pow(1 - Math.pow(x, 1.75), 2.5);
  path.getPointAt(s, pos); path.getTangentAt(Math.min(s, 0.985), dirA); dirA.y = lerp(-1.25, -0.46, smooth(T, 2.9, 5.2)); dirA.normalize();
  dirB.copy(rest.aim).sub(pos).normalize();
  const turn = smooth(T, 3.9, 8.3); look.copy(dirA).lerp(dirB, turn).normalize();
  const settle = smooth(T, 7.5, END + 1.5);
  pos.x += (pointer.sx * 0.35 + Math.sin(T * 0.23) * 0.12) * settle; pos.y += (-pointer.sy * 0.22 + Math.sin(T * 0.31) * 0.07) * settle;
  camera.position.copy(pos);
  if (settle > 0) look.lerp(tmp.copy(rest.aim).sub(pos).normalize(), settle).normalize();
  camera.up.set(0, 1, 0); camera.lookAt(tmp.copy(pos).add(look)); camera.rotateZ(0.13 * Math.sin(Math.PI * smooth(T, 3.2, 8.2)) + 0.5 * (1 - smooth(T, 0, 3.2)));
  camera.fov = lerp(52, rest.fov, smooth(T, 3.8, 9)); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  return turn;
}

// Going under. The camera drops and levels out while its near plane stays on a line across the ground, and that is the cut:
// whatever lies closer is simply not drawn. A lens shift then slides the cut up the screen, in the end at the speed of the page.
// Returns the height of the line.
function sink(s) {
  const d = ease(s, 0, 1.12), a0 = Math.asin(-look.y), fov0 = rest.fov * Math.PI / 360, y0 = pos.y, z0 = pos.z - y0 / Math.tan(a0 + fov0) + 0.4;
  camera.position.set(lerp(pos.x, camX(), d), lerp(y0, 0.62, d), lerp(pos.z, 10.4, d)); const a = lerp(a0, 0, d);
  camera.rotation.set(-a, Math.atan2(-look.x, -look.z) * (1 - d), 0, 'YXZ'); camera.fov = lerp(rest.fov, 37, d);
  const p = camera.position, n = p.y * Math.sin(a) + (p.z - lerp(z0, 1.2, d)) * Math.cos(a), see = 2 * Math.tan(camera.fov * Math.PI / 360), x = Math.max(0, s - 1.12), shift = d * (LINE + 0.1007) + (x < 0.2 ? x * x * 2.5 : x - 0.1);
  camera.near = Math.max(0.1, n); camera.setViewOffset(innerWidth, innerHeight, 0, shift * innerHeight, innerWidth, innerHeight); camera.updateMatrixWorld(); pos.copy(p);
  return (n * Math.sin(a) - p.y) / Math.cos(a) / (n * see) + shift;
}
let black = false;

// The filmed eye. It plays at life speed through the blink, then slows while we move in.
const film = document.createElement('video'); Object.assign(film, { src: 'media/eye-blink.mp4', muted: true, playsInline: true, preload: 'auto', width: 1920, height: 1080 });
const plate = new THREE.Texture(film); plate.colorSpace = THREE.NoColorSpace; plate.generateMipmaps = true; plate.minFilter = THREE.LinearMipmapLinearFilter;
const LAST = (track.length - 1) / 24, filmAt = (clock) => Math.min(LAST, clock < 2.95 ? clock : 2.95 + (clock - 2.95) * 0.6);
const spot = new THREE.Vector2();
// the reflection is placed by the frame that is really on screen, not by the clock
let shown24 = 0, onFrame = () => {};
(function next() { film.requestVideoFrameCallback?.((_, m) => { shown24 = m.mediaTime * 24; plate.needsUpdate = true; onFrame(); next(); }); })();
function eye(clock, U) {
  if (frozen === null && clock < 5.6) {
    const want = filmAt(clock); film.playbackRate = clock < 2.95 ? 1 : 0.6;
    if (want >= LAST) film.pause(); else if (film.paused) film.play().catch(() => {});
    if (Math.abs(film.currentTime - want) > 0.12) film.currentTime = want;
  }
  if (!film.requestVideoFrameCallback) { shown24 = film.currentTime * 24; plate.needsUpdate = true; }   // older browsers
  const f = clamp(shown24 + 0.01, 0, track.length - 1), i = Math.floor(f), a = track[i], b = track[Math.min(i + 1, track.length - 1)];
  spot.set(lerp(a[0], b[0], f - i) / 1080 - 16 / 18, 0.5 - lerp(a[1], b[1], f - i) / 1080);
  const dive = smooth(clock, 3.25, 5.35), lock = smooth(clock, 2.7, 4.3), tall = clamp((1.5 - camera.aspect) / 0.9, 0, 1), push = 1.14 + 0.10 * ramp(clock, 0, 3.6);
  U.uLens.value.set(lerp(lerp(0.015, 0.06, tall), spot.x, lock), lerp(-0.055, spot.y, lock), push * Math.pow(0.47 * Math.min(1, camera.aspect) / 0.064 / 1.24, dive), 1 + 3.8 * smooth(clock, 4.5, 5.75));
  U.uSpot.value.set(spot.x, spot.y, 0.064, smooth(clock, 2.78, 3.6)); U.uWake.value = smooth(clock, 0.1, 1.5);
  return 2.4 * smooth(clock, 2.4, 4.0);
}

function draw(clock, dt) {
  const T = script(clock), U = post.U, g = meadow.uniforms, turn = pose(T);
  let line = -1, d = 0; haze.visible = S > 0;
  if (S > 0) { line = sink(S); d = ease(S, 0, 1.12); } else if (camera.view) { camera.clearViewOffset(); camera.near = 0.1; camera.updateProjectionMatrix(); }
  if (line > 0.56) {                                                        // the meadow has left the screen; soon the soil has too, and then there is nothing to draw
    if (black) return; black = line > 1.35;
    renderer.setScissorTest(false); renderer.setRenderTarget(null); renderer.setClearColor(0x030403, 1); renderer.clear(); if (!black) under.render(line, camera.position.x, 1); return;
  }
  black = false; post.cut(S > 0 ? line : -1);
  const turned = eye(clock, U);
  meadow.group.visible = tube.visible = clock > 6.3;
  // grass, and sharp shadows, are only kept around what the camera sees
  const ahead = lerp(9, 0, turn), fl = Math.hypot(look.x, look.z);
  const cx = lerp(pos.x + look.x / fl * ahead, 0, turn), cz = lerp(pos.z + look.z / fl * ahead, -1.5, turn);
  g.uCenter.value.set(lerp(cx, camX() + 0.75, d), lerp(cz, -3, d));
  const snap = 30 / sun.shadow.mapSize.x * 8; sun.target.position.set(Math.round(cx / snap) * snap, 0, Math.round(cz / snap) * snap); sun.position.copy(sun.target.position).addScaledVector(sunDir, 34);
  g.uTime.value = clock; g.uWind.value = lerp(0.95, 0.6, turn); g.uPart.value = d;
  g.uBrush.value.set(pointer.hit.x, pointer.hit.z, pointer.gust, 1.7);

  // inside the scope: it fills our view, the glass slides away, then the mirrors recede
  const gone = 0.75 * smooth(clock, 7, 9.2), near = smooth(clock, 5.2, 7.1);
  const ball = U.uBall.value = 0.47 * Math.min(1, camera.aspect);
  U.uCurve.value = (1 / ball) * lerp(1, ball / 1.7, near) * (1 - smooth(clock, 7, 8.8));
  U.uMirror.value = 0.30 * ball * lerp(1, 0.2 / (0.30 * ball), near) * Math.pow(21, smooth(clock, 7.6, 10)); U.uSpin.value = 0.16 * clock + 0.3 * turned; U.uLight.value = smooth(clock, 6.9, 8.8); U.uRosette.value = 1 - smooth(clock, 7.3, 8.9);
  U.uFade.value = 1;
  // Work that cannot reach the picture is skipped. Before the pupil lights up there is only the filmed eye;
  // the meadow has no weight in the mirrors until uLight leaves 0 (6.9 s; 0.1 s early so a fresh shadow map is
  // ready); and once the glass has thinned to nothing out to the corners, the pattern is gone.
  const corner = 1.15 * 0.5 * Math.hypot(camera.aspect, 1), field = warming || clock > 6.8;
  const glass = warming || U.uSpot.value.w > 0, clear = U.uLight.value === 1 && 2.3 - corner >= 1 && 2.6 - corner >= 1.15;
  if (clock < 10 && glass && (warming || !clear)) chamber.render(clock * 0.8 + turned, gone, U.uSpin.value, U.uMirror.value);

  const toTube = pos.distanceTo(tmp.set(0, TUBE.y, 0));
  U.uFocus.value = lerp(lerp(2.65, 13, smooth(T, 1.5, 3)), toTube, smooth(T, 5, 7.4)); U.uAperture.value = lerp(lerp(0.5, 6.5, smooth(T, 5.8, 9)), 3.4, d); if (d) U.uFocus.value = lerp(toTube, camera.near + 0.5, d);
  const close = smooth(T, 5, 7.2); scene.fog.near = lerp(11, toTube + 0.9, close); scene.fog.far = lerp(38, toTube + lerp(11, lerp(6.2, 8.4, d), smooth(T, 6.8, 9)), close); U.uMist.value.set(scene.fog.near, scene.fog.far);
  tmp.set(0, TUBE.y, 0).project(camera); U.uReveal.value.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, 2.5 * Math.pow(ramp(T, 6.9, 9.4), 1.6)); U.uGrass.value = smooth(clock, 6.3, 7.4); U.uTime.value = clock;

  const fogged = scene.fog.color.copy(night).lerp(mist, smooth(T, 6.2, 7.6)); U.uMistLin.value = fogged; renderer.setClearColor(fogged, 0);
  g.uAspect.value = camera.aspect; g.uPixel.value = 2 / size.y * smooth(T, 6.9, 8);   // only for the photoreal half; from afar it would bury the tube
  const day = smooth(T, 7, 9); motes.u.uTime.value = clock; motes.u.uCenter.value.set(cx, cz); motes.u.uAmount.value = smooth(T, 2.6, 4.4) * lerp(1, 0.12, day); motes.u.uColour.value.setRGB(1, lerp(0.8, 0.95, day), lerp(0.36, 0.75, day));
  vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); U.uInvVP.value.copy(vp).invert(); U.uPrevVP.value.copy(prevVP);
  U.uShutter.value = dt > 0 && T > 2 && T < END + 0.5 ? clamp(0.5 * (1 / 60) / dt * (dt * 60), 0, 0.6) : 0; prevVP.copy(vp);
  renderer.shadowMap.needsUpdate = frozen !== null || dt === 0 || (beat ^= 1) === 1;       // grass shadows at half rate are indistinguishable
  if (field) { renderer.setRenderTarget(post.target); renderer.clear(); renderer.render(scene, camera); }
  post.render(camera, field, glass);
  if (S > 0) under.render(line + 0.016 * (1 - d), camera.position.x, d ** 8);
}

// the replay button sits on the kaleidoscope itself
function place() {
  const a = tmp.set(0, TUBE.y, 0).project(camera), w = innerWidth, h = innerHeight, x = (a.x * 0.5 + 0.5) * w, y = (0.5 - a.y * 0.5) * h;
  const r = h / (2 * Math.tan(camera.fov * Math.PI / 360) * camera.position.distanceTo(new THREE.Vector3(0, TUBE.y, 0)));
  replay.style.cssText = `left:${x - r * 1.35}px;top:${y - r * 0.8}px;width:${r * 2.7}px;height:${r * 1.6}px`;
}

let T = 0, last = 0, shown = false;
const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6);
addEventListener('pointermove', (e) => {
  const nx = e.clientX / innerWidth * 2 - 1, ny = e.clientY / innerHeight * 2 - 1, v = Math.hypot(nx - pointer.x, ny - pointer.y);
  pointer.x = nx; pointer.y = ny; if (!shown || calm || S > 0.6) return;
  pointer.gust = Math.min(1.1, pointer.gust + v * 5);
  ray.setFromCamera(new THREE.Vector2(nx, -ny), camera); ray.ray.intersectPlane(ground, pointer.hit);
});
let placed = false;
let hash = location.hash.slice(1);   // a link straight to a chapter skips the film
function show(on) { shown = on; placed = false; if (!on) { lenis?.stop(); jump(0); S = 0; } root.classList.toggle('rest', on); if (on) { lenis?.start(); unit = document.querySelector('main').offsetHeight; refresh(); compose(); if (held !== null) jump(held * unit); else if (hash && goTo(hash, jump)) hash = ''; } settle(); }
// the replay button lies on the kaleidoscope, so it only works while that is where it was measured
function settle() { replay.disabled = !shown || scrollY > 0.15 * unit; root.classList.toggle('under', scrollY > 0.04 * unit); if (shown && S === 0 && !placed) { placed = true; place(); } }
replay.addEventListener('click', start);
// seen in headless Chrome: these keys on a locked page starve the film of frames
addEventListener('keydown', (e) => { if (!shown && ['End', 'Home', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', ' '].includes(e.key)) e.preventDefault(); });
let timer, place0 = null; addEventListener('resize', () => { place0 ??= seen; clearTimeout(timer); timer = setTimeout(() => { const at = place0; place0 = null;
  if (at > 0.6 && innerWidth === size.w && Math.abs(innerHeight - size.h) < 130) return;   // a phone's address bar sliding away
  resize(); placed = false; if (shown) { jump(at * unit); S = depth(); draw(T, 0); settle(); } }, 150); });   // a screen is now a different number of pixels: stay at the same moment of the story

function tick(now) {
  const dt = Math.min((now - last) / 1000, 1 / 20); last = now; T += dt;
  pointer.sx += (pointer.x - pointer.sx) * 0.04; pointer.sy += (pointer.y - pointer.sy) * 0.04; pointer.gust *= Math.exp(-dt * 1.6);
  lenis?.raf(now);
  if (shown) { S = depth(); settle(); }   // Lenis already glides the page; easing S again would let the picture trail the text
  tend(dt); draw(T, dt); if (!shown && script(T) > END - 0.9) show(true);
  requestAnimationFrame(tick);
}

// the film must be decodable before the clock starts; if it never arrives, begin inside the pattern
const ready = calm ? Promise.resolve(false) : new Promise((r) => { film.oncanplaythrough = () => r(true); film.onerror = () => r(false); setTimeout(() => r(film.readyState > 2), 8000); film.load(); });
let first = hash ? 13.6 : 0;
document.querySelector('#skip').addEventListener('click', () => { if (!shown) { film.pause(); T = Math.max(T, 13.6); } });   // the meadow still opens up, only the way there is skipped
function start() { T = first; film.pause(); film.currentTime = 0; show(false); }

const loading = document.querySelector('#loading');
build();
if (frozen !== null) {
  if (await ready && frozen < 6) { await new Promise((r) => { onFrame = () => { if (Math.abs(shown24 - filmAt(frozen) * 24) < 1.6) r(); }; film.currentTime = filmAt(frozen) + 0.02; setTimeout(r, 3000); }); }
  T = frozen; draw(Math.max(0, T - 1 / 60), 1 / 60); draw(T, 1 / 60); if (script(T) > END - 0.9) show(true);
  if (held !== null && depth() === 0 && held > 2) { S = 0; draw(T - 1 / 60, 1 / 60); draw(T, 1 / 60); } else if (held !== null) { tend(99); tend(99); tend(99); tend(99); for (let i = 20; i >= 0; i--) { S = under0(held - i * 0.004); draw(T - i / 60, 1 / 60); } }
  document.fonts.ready.then(() => { window.__ready = true; });
} else {
  // time a few real frames on this machine, starting from the lightest regular tier, and climb while the next one
  // still fits: a slow machine never has to draw the heavy tiers just to find out that it can't
  const LIMIT = 9.5, SLOW = 1000 / 30;
  const px = new Uint8Array(4), gl = renderer.getContext();
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  // the fastest of several frames: other busy tabs must not talk us into a blurry picture
  const cost = () => { draw(11, 1 / 60); sync(); let best = 1e9; for (let i = 0; i < 10; i++) { const t = performance.now(); draw(14 + i * 0.4, 1 / 60); draw(14.2 + i * 0.4, 1 / 60); sync(); best = Math.min(best, (performance.now() - t) / 2); if (i > 1 && best > 2 * SLOW) break; } return best; };
  warming = true; draw(1, 1 / 60); draw(7, 1 / 60); draw(9, 1 / 60); under.render(LINE); warming = false;            // compile the opening too, so it does not stutter
  let ms = cost();
  if (auto && ms > SLOW) { tier++; build(); draw(11, 1 / 60); }            // not timed again; the draw compiles its lens
  while (auto && tier > 0 && ms <= LIMIT) { tier--; build(); const up = cost(); if (up > LIMIT) { tier++; build(); break; } ms = up; }
  root.dataset.tier = tier; root.dataset.ms = ms.toFixed(1);
  // and what the held shot at the top of the plan costs on this machine (root.dataset.underMs), for comparison
  { compose(); S = 1.12; tend(99); tend(99); tend(99); tend(99); draw(21, 1 / 60); sync(); const t = performance.now(); for (let i = 0; i < 6; i++) draw(21 + i / 60, 1 / 60); sync(); root.dataset.underMs = ((performance.now() - t) / 6).toFixed(1); S = 0; tend(99); }
  if (calm) { T = 20; draw(T, 0); show(true); addEventListener('scroll', () => requestAnimationFrame(() => { S = depth(); settle(); tend(99); draw(T, 0); })); } else { if (!(await ready)) first = Math.max(first, 5.8); start(); requestAnimationFrame((t) => { last = t; tick(t); }); }
}
if (frozen === null) loading.animate({ opacity: 0 }, { duration: 700, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => loading.remove(); else loading.remove();
