import * as THREE from 'three';
import { createMeadow, groundHeight, TUBE } from './meadow.js';
import { createKaleidoscope, createEnvironment } from './kaleidoscope.js';
import { createChamber } from './chamber.js';
import { createPost, createMotes } from './post.js';
import track from './eye-track.js';

// The film is cut on two clocks. T is real seconds. story(T) is the position in the
// camera script, so scenes can be held or stretched without rewriting them.
const CUT = [[0, 0.3], [4.4, 1.0], [7.2, 1.9], [9.6, 3.9], [13.5, 6.9], [15.9, 9.4]], END = 9.4;
const slope = CUT.map((k, i) => { const d = (j) => (CUT[j + 1][1] - CUT[j][1]) / (CUT[j + 1][0] - CUT[j][0]); if (i === 0) return d(0); if (i === CUT.length - 1) return 1; const a = d(i - 1), b = d(i); return 2 * a * b / (a + b); });
function story(T) {
  const n = CUT.length - 1; if (T >= CUT[n][0]) return CUT[n][1] + T - CUT[n][0];
  let i = 0; while (T > CUT[i + 1][0]) i++;
  const [t0, s0] = CUT[i], [t1, s1] = CUT[i + 1], h = t1 - t0, x = (T - t0) / h, x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * s0 + (x3 - 2 * x2 + x) * h * slope[i] + (3 * x2 - 2 * x3) * s1 + (x3 - x2) * h * slope[i + 1];
}
const query = new URLSearchParams(location.search), frozen = query.has('t') ? +query.get('t') : null;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement, canvas = document.querySelector('canvas'), replay = document.querySelector('#replay');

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
let meadow, post, size = new THREE.Vector2();

const css = getComputedStyle(root), raw = (n) => new THREE.Color().setStyle(css.getPropertyValue(n).trim(), THREE.LinearSRGBColorSpace);
const EXPOSURE = 0.62, bg = raw('--bg'), dark = raw('--dark');
// mist is the colour that the film curve turns back into --bg
const unfilm = (s) => { const t = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; let a = 0, b = 40; for (let i = 0; i < 50; i++) { const x = (a + b) / 2; (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14) < t ? a = x : b = x; } return a / EXPOSURE; };
const mist = new THREE.Color(unfilm(bg.r), unfilm(bg.g), unfilm(bg.b));
const night = new THREE.Color(unfilm(dark.r), unfilm(dark.g), unfilm(dark.b));   // the same, for the drawn half
scene.fog = new THREE.Fog(mist.clone(), 12, 40);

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
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); renderer.getDrawingBufferSize(size);
  post?.dispose(); post = createPost(renderer, size.x, size.y, q.taps, motes, chamber);
  post.U.tEye.value = plate; post.U.uBg.value = bg; post.U.uDark.value = dark; post.U.uExposure.value = EXPOSURE;
  camera.aspect = w / h; frame();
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
  const T = story(clock), U = post.U, g = meadow.uniforms, turn = pose(T), turned = eye(clock, U);
  meadow.group.visible = tube.visible = clock > 6.3;
  // grass, and sharp shadows, are only kept around what the camera sees
  const ahead = lerp(9, 0, turn), fl = Math.hypot(look.x, look.z);
  const cx = lerp(pos.x + look.x / fl * ahead, 0, turn), cz = lerp(pos.z + look.z / fl * ahead, -1.5, turn);
  g.uCenter.value.set(cx, cz);
  const snap = 30 / sun.shadow.mapSize.x * 8; sun.target.position.set(Math.round(cx / snap) * snap, 0, Math.round(cz / snap) * snap); sun.position.copy(sun.target.position).addScaledVector(sunDir, 34);
  g.uTime.value = clock; g.uWind.value = lerp(0.95, 0.6, turn);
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
  U.uFocus.value = lerp(lerp(2.65, 13, smooth(T, 1.5, 3)), toTube, smooth(T, 5, 7.4)); U.uAperture.value = lerp(0.5, 6.5, smooth(T, 5.8, 9));
  const close = smooth(T, 5, 7.2); scene.fog.near = lerp(11, toTube + 0.9, close); scene.fog.far = lerp(38, toTube + lerp(11, 6.2, smooth(T, 6.8, 9)), close); U.uMist.value.set(scene.fog.near, scene.fog.far);
  tmp.set(0, TUBE.y, 0).project(camera); U.uReveal.value.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, 2.5 * Math.pow(ramp(T, 6.9, 9.4), 1.6)); U.uGrass.value = smooth(clock, 6.3, 7.4); U.uTime.value = clock;

  const fogged = scene.fog.color.copy(night).lerp(mist, smooth(T, 6.2, 7.6)); U.uMistLin.value = fogged; renderer.setClearColor(fogged, 0);
  g.uAspect.value = camera.aspect; g.uPixel.value = 2 / size.y * smooth(T, 6.9, 8);   // only for the photoreal half; from afar it would bury the tube
  const day = smooth(T, 7, 9); motes.u.uTime.value = clock; motes.u.uCenter.value.set(cx, cz); motes.u.uAmount.value = smooth(T, 2.6, 4.4) * lerp(1, 0.12, day); motes.u.uColour.value.setRGB(1, lerp(0.8, 0.95, day), lerp(0.36, 0.75, day));
  vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); U.uInvVP.value.copy(vp).invert(); U.uPrevVP.value.copy(prevVP);
  U.uShutter.value = dt > 0 && T > 2 && T < END + 0.5 ? clamp(0.5 * (1 / 60) / dt * (dt * 60), 0, 0.6) : 0; prevVP.copy(vp);
  renderer.shadowMap.needsUpdate = frozen !== null || dt === 0 || (beat ^= 1) === 1;       // grass shadows at half rate are indistinguishable
  if (field) { renderer.setRenderTarget(post.target); renderer.clear(); renderer.render(scene, camera); }
  post.render(camera, field, glass);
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
  pointer.x = nx; pointer.y = ny; if (!shown || calm) return;
  pointer.gust = Math.min(1.1, pointer.gust + v * 5);
  ray.setFromCamera(new THREE.Vector2(nx, -ny), camera); ray.ray.intersectPlane(ground, pointer.hit);
});
function show(on) { shown = on; root.classList.toggle('rest', on); replay.disabled = !on; if (on) place(); }
replay.addEventListener('click', start);
let timer; addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { resize(); if (shown) { draw(T, 0); place(); } }, 150); });

function tick(now) {
  const dt = Math.min((now - last) / 1000, 1 / 20); last = now; T += dt;
  pointer.sx += (pointer.x - pointer.sx) * 0.04; pointer.sy += (pointer.y - pointer.sy) * 0.04; pointer.gust *= Math.exp(-dt * 1.6);
  draw(T, dt); if (!shown && story(T) > END - 0.9) show(true);
  requestAnimationFrame(tick);
}

// the film must be decodable before the clock starts; if it never arrives, begin inside the pattern
const ready = calm ? Promise.resolve(false) : new Promise((r) => { film.oncanplaythrough = () => r(true); film.onerror = () => r(false); setTimeout(() => r(film.readyState > 2), 8000); film.load(); });
let first = 0;
function start() { T = first; film.pause(); film.currentTime = 0; show(false); }

const loading = document.querySelector('#loading');
build();
if (frozen !== null) {
  if (await ready && frozen < 6) { await new Promise((r) => { onFrame = () => { if (Math.abs(shown24 - filmAt(frozen) * 24) < 1.6) r(); }; film.currentTime = filmAt(frozen) + 0.02; setTimeout(r, 3000); }); }
  T = frozen; draw(Math.max(0, T - 1 / 60), 1 / 60); draw(T, 1 / 60); if (story(T) > END - 0.9) show(true);
  document.fonts.ready.then(() => { window.__ready = true; });
} else {
  // time a few real frames on this machine, starting from the lightest regular tier, and climb while the next one
  // still fits: a slow machine never has to draw the heavy tiers just to find out that it can't
  const LIMIT = 9.5, SLOW = 1000 / 30;
  const px = new Uint8Array(4), gl = renderer.getContext();
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  // the fastest of several frames: other busy tabs must not talk us into a blurry picture
  const cost = () => { draw(11, 1 / 60); sync(); let best = 1e9; for (let i = 0; i < 10; i++) { const t = performance.now(); draw(14 + i * 0.4, 1 / 60); draw(14.2 + i * 0.4, 1 / 60); sync(); best = Math.min(best, (performance.now() - t) / 2); if (i > 1 && best > 2 * SLOW) break; } return best; };
  warming = true; draw(1, 1 / 60); draw(7, 1 / 60); draw(9, 1 / 60); warming = false;            // compile the opening too, so it does not stutter
  let ms = cost();
  if (auto && ms > SLOW) { tier++; build(); draw(11, 1 / 60); }            // not timed again; the draw compiles its lens
  while (auto && tier > 0 && ms <= LIMIT) { tier--; build(); const up = cost(); if (up > LIMIT) { tier++; build(); break; } ms = up; }
  root.dataset.tier = tier; root.dataset.ms = ms.toFixed(1);
  if (calm) { T = 20; draw(T, 0); show(true); } else { if (!(await ready)) first = 5.8; start(); requestAnimationFrame((t) => { last = t; tick(t); }); }
}
if (frozen === null) loading.animate({ opacity: 0 }, { duration: 700, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => loading.remove(); else loading.remove();
