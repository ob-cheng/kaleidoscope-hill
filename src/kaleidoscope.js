// The kaleidoscope: red lacquer, engraved brass, a glass chamber of beads.
// Built along +x (glass end at -x), then laid in the grass.
import * as THREE from 'three';
import { TUBE } from './meadow.js';

const at = (f) => -TUBE.half + 2 * TUBE.half * f;   // fraction along the tube -> x
let seed = 11; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function lathe(points, seg = 160) {
  return new THREE.LatheGeometry(points.map(([s, r]) => new THREE.Vector2(r, s)), seg).rotateZ(-Math.PI / 2);
}
function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c;
}
function tex(c, srgb, rx = 1) {
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.repeat.set(rx, 1); t.anisotropy = 16; return t;
}

// one repeat of the gilt ornament: rosette, leaves, dotted borders
function ornament(g, w, h, ink) {
  g.strokeStyle = g.fillStyle = ink; g.lineCap = 'round';
  const cx = w / 2, cy = h / 2;
  g.fillRect(0, 0, w, h * 0.045); g.fillRect(0, h * 0.955, w, h * 0.045);
  g.fillRect(0, h * 0.135, w, h * 0.014); g.fillRect(0, h * 0.851, w, h * 0.014);
  for (let i = 0; i < 16; i++) for (const y of [0.09, 0.91]) { g.beginPath(); g.arc((i + 0.5) * w / 16, h * y, h * 0.017, 0, 7); g.fill(); }
  for (let k = 0; k < 8; k++) {
    g.save(); g.translate(cx, cy); g.rotate(k * Math.PI / 4);
    g.beginPath(); g.moveTo(0, -h * 0.05); g.bezierCurveTo(h * 0.1, -h * 0.12, h * 0.06, -h * 0.22, 0, -h * 0.27);
    g.bezierCurveTo(-h * 0.06, -h * 0.22, -h * 0.1, -h * 0.12, 0, -h * 0.05); g.fill(); g.restore();
  }
  g.beginPath(); g.arc(cx, cy, h * 0.04, 0, 7); g.fill();
  g.lineWidth = h * 0.018; g.beginPath(); g.arc(cx, cy, h * 0.31, 0, 7); g.stroke();
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    g.save(); g.translate(sx < 0 ? 0 : w, cy); g.scale(-sx, sy);
    g.lineWidth = h * 0.022; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(h * 0.02, h * 0.16, h * 0.12, h * 0.3, h * 0.2, h * 0.26);
    g.bezierCurveTo(h * 0.26, h * 0.2, h * 0.16, h * 0.14, h * 0.13, h * 0.2); g.stroke();
    for (let i = 1; i < 4; i++) { g.beginPath(); g.ellipse(h * (0.015 + i * 0.03), h * (0.06 + i * 0.065), h * 0.035, h * 0.014, 0.8, 0, 7); g.fill(); }
    g.restore();
  }
}
function engraving(g, w, h) {
  g.fillStyle = '#b0b0b0'; g.fillRect(0, 0, w, h); g.strokeStyle = '#303030'; g.lineWidth = h * 0.03;
  for (let i = -1; i < 5; i++) {
    const x = i * w / 4;
    g.beginPath(); g.moveTo(x, h * 0.15); g.bezierCurveTo(x + w / 8, h * 0.2, x + w / 8, h * 0.8, x + w / 4, h * 0.85); g.stroke();
    g.beginPath(); g.moveTo(x, h * 0.85); g.bezierCurveTo(x + w / 8, h * 0.8, x + w / 8, h * 0.2, x + w / 4, h * 0.15); g.stroke();
    g.beginPath(); g.arc(x + w / 8, h / 2, h * 0.1, 0, 7); g.stroke();
    g.beginPath(); g.ellipse(x, h / 2, w * 0.02, h * 0.2, 0, 0, 7); g.stroke();
  }
  g.fillStyle = '#303030'; g.fillRect(0, h * 0.06, w, h * 0.03); g.fillRect(0, h * 0.91, w, h * 0.03);
}
function smudges(w, h, lo, hi, streak) {
  return canvas(w, h, (g) => {
    g.fillStyle = `rgb(${lo},${lo},${lo})`; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const v = lo + (hi - lo) * R(); g.globalAlpha = 0.10; g.fillStyle = `rgb(${v},${v},${v})`;
      const x = R() * w, y = R() * h, l = (0.05 + R() * 0.4) * h;
      g.fillRect(x, y, streak ? 1 + R() * 3 : 4 + R() * 30, streak ? l : 4 + R() * 30);
    }
  });
}

export function createKaleidoscope() {
  const tube = new THREE.Group();
  const add = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = shadow; tube.add(m); return m; };

  const brassRough = tex(smudges(512, 512, 70, 150, false), false, 3);
  // both sides: the open end and the glass let you see the rings from inside
  const brass = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, color: 0xc2913f, metalness: 1, roughness: 0.62, roughnessMap: brassRough, envMapIntensity: 1.15 });
  const lacquerGrain = tex(smudges(1024, 512, 120, 200, true), false, 2);
  const lacquerColour = tex(canvas(1024, 512, (g, w, h) => {
    g.fillStyle = '#8f0d17'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { g.globalAlpha = 0.07; g.fillStyle = R() < 0.5 ? '#5a040c' : '#b81a22'; g.fillRect(R() * w, R() * h - h * 0.3, 1 + R() * 4, (0.2 + R() * 0.8) * h); }
  }), true, 2);
  const lacquer = new THREE.MeshPhysicalMaterial({ map: lacquerColour, color: 0xd8c8c8, roughness: 0.75, specularIntensity: 0.4, roughnessMap: lacquerGrain, clearcoat: 1, clearcoatRoughness: 0.09, envMapIntensity: 0.62 });

  const N = 9, ow = 512, oh = 512;
  const oCol = tex(canvas(ow, oh, (g, w, h) => { g.fillStyle = '#6d0a12'; g.fillRect(0, 0, w, h); ornament(g, w, h, '#d9ab58'); }), true, N);
  const oMet = tex(canvas(ow, oh, (g, w, h) => { g.fillStyle = '#009000'; g.fillRect(0, 0, w, h); ornament(g, w, h, '#0060ff'); }), false, N);
  const oBump = tex(canvas(ow, oh, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); ornament(g, w, h, '#fff'); }), false, N);
  const gilt = new THREE.MeshPhysicalMaterial({ map: oCol, metalness: 1, metalnessMap: oMet, roughness: 1, roughnessMap: oMet, bumpMap: oBump, bumpScale: 1.4, clearcoat: 0.5, clearcoatRoughness: 0.2 });
  const engraved = brass.clone(); engraved.bumpMap = tex(canvas(1024, 256, engraving), false, 4); engraved.bumpScale = 2.2;

  const bore = brass.clone(); bore.color.multiplyScalar(0.22);          // the inside of the open end: dull, or the sun on it reads as a loose gold chip
  // cast shadows from the sunny side: the far side is so close to the rings that sunlight leaked on to their undersides as orange dots
  for (const m of [brass, engraved, lacquer, gilt]) m.shadowSide = THREE.FrontSide;

  // body
  const r0 = 0.3;
  add(lathe([[at(0.315), r0], [at(0.57), r0]]), lacquer); add(lathe([[at(0.615), r0], [at(0.892), r0]]), lacquer);
  add(lathe([[at(0.245), r0 + 0.004], [at(0.318), r0 + 0.004]]), gilt); add(lathe([[at(0.888), r0 + 0.004], [at(0.955), r0 + 0.004]]), gilt);
  const ring = (a, b, r, bead = 0.012) => add(lathe([[at(a), r - 0.05], [at(a), r - bead], [at(a) + bead * 0.5, r - bead * 0.3], [at(a) + bead * 1.4, r],
    [at(b) - bead * 1.4, r], [at(b) - bead * 0.5, r - bead * 0.3], [at(b), r - bead], [at(b), r - 0.05]]), brass);
  add(lathe([[at(0.566), r0 + 0.014], [at(0.62), r0 + 0.014]]), engraved);
  ring(0.562, 0.57, r0 + 0.022, 0.006); ring(0.616, 0.624, r0 + 0.022, 0.006);
  ring(0.314, 0.321, r0 + 0.012, 0.005); ring(0.884, 0.891, r0 + 0.012, 0.005);
  ring(0.2, 0.222, r0 + 0.034); ring(0.224, 0.248, r0 + 0.022);        // behind the chamber
  ring(0.0, 0.032, r0 + 0.034); ring(0.034, 0.048, r0 + 0.02);         // front bezel
  ring(0.95, 0.972, r0 + 0.02); ring(0.974, 1.0, r0 + 0.034);
  add(lathe([[at(0.0), 0.262], [at(0.0), r0 + 0.02]]), brass); add(lathe([[at(0.0), 0.262], [at(0.05), 0.262]]), bore);
  add(lathe([[at(1.0), 0.09], [at(1.0), r0 + 0.02]]), brass);
  const wires = [0.011, 0.986].map((a) => add(new THREE.TorusGeometry(r0 + 0.034, 0.006, 8, 160).rotateY(Math.PI / 2).translate(at(a), 0, 0), brass));

  // chamber: mirror floor behind, beads, then glass that only adds reflections
  add(new THREE.CircleGeometry(0.29, 64).rotateY(-Math.PI / 2).translate(at(0.205), 0, 0), new THREE.MeshPhysicalMaterial({ color: 0x8f9499, metalness: 1, roughness: 0.22 }));
  const beads = createBeads(); tube.add(beads.group);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.02, metalness: 0, ior: 1.6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 1.25, clearcoat: 1, clearcoatRoughness: 0.02 });
  const g1 = add(lathe([[at(0.04), 0.291], [at(0.21), 0.291]]), glass, false); g1.renderOrder = 2;
  const g2 = add(new THREE.CircleGeometry(0.265, 96).rotateY(-Math.PI / 2).translate(at(0.012), 0, 0), glass, false); g2.renderOrder = 3;

  tube.position.y = TUBE.y; tube.rotation.set(0, TUBE.yaw, TUBE.pitch, 'YXZ');
  return { tube, beads, wires };
}

const GEMS = [0xe01b2e, 0x1557d6, 0xf2b705, 0x0fa35a, 0xff6a13, 0x8a2be2, 0x12b5cb, 0xff3d8b, 0xf7f3e8, 0x0b2f9e, 0xd9f043];
function createBeads() {
  // drop spheres into the lower part of the chamber and let them push apart
  const n = 900, x0 = at(0.03) + 0.02, x1 = at(0.2) - 0.02, Rc = 0.272, b = [];
  for (let i = 0; i < n; i++) { const r = 0.012 + 0.021 * Math.pow(R(), 2.2); b.push({ r, x: x0 + R() * (x1 - x0), y: -Rc * R(), z: (R() - 0.5) * 0.42 }); }
  for (let it = 0; it < 90; it++) {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const p = b[i], q = b[j], dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, m = p.r + q.r, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < m * m && d2 > 1e-9) { const d = Math.sqrt(d2), k = (m - d) / d * 0.5; p.x -= dx * k; p.y -= dy * k; p.z -= dz * k; q.x += dx * k; q.y += dy * k; q.z += dz * k; }
    }
    for (const p of b) {
      p.y -= 0.0016; p.x = Math.min(x1 - p.r, Math.max(x0 + p.r, p.x));
      const l = Math.hypot(p.y, p.z), m = Rc - p.r; if (l > m) { p.y *= m / l; p.z *= m / l; }
    }
  }
  const shapes = [new THREE.IcosahedronGeometry(1, 2), new THREE.OctahedronGeometry(1.15, 0), new THREE.DodecahedronGeometry(1.05, 0), new THREE.CylinderGeometry(0.75, 0.75, 1.5, 10)];
  const group = new THREE.Group(), o = new THREE.Object3D(), c = new THREE.Color();
  shapes.forEach((g, k) => {
    const mine = b.filter((_, i) => i % 4 === k);
    const m = new THREE.InstancedMesh(g, new THREE.MeshPhysicalMaterial({ roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.6, flatShading: k === 1 || k === 2 }), mine.length);
    mine.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z); o.rotation.set(R() * 6, R() * 6, R() * 6); o.scale.setScalar(p.r); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, c.set(GEMS[Math.floor(R() * GEMS.length)]));
    });
    // light passing through the glass: coloured glow without real refraction
    m.material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb*diffuseColor.rgb*.30; diffuseColor.rgb*=.5;'); };
    m.receiveShadow = true; group.add(m);
  });
  return { group };
}

const SKY = /* glsl */`
  float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  vec3 skyAt(vec3 v, vec3 sun){ float y=v.y;
    vec3 sky=mix(vec3(1.1,1.05,.95),vec3(.34,.48,.74),smoothstep(0.,.7,y));
    vec2 q=v.xz/(abs(y)+.25)*1.6; float c=smoothstep(.48,.8,n(q)*.6+n(q*2.3)*.3+n(q*5.)*.1);
    sky=mix(sky,vec3(1.9,1.85,1.75),c*smoothstep(.02,.25,y));
    vec3 g=vec3(.05,.085,.02)*(.5+n(v.xz*14.)*1.1);
    vec3 col=mix(g,sky,smoothstep(-.02,.06+.1*n(v.xz*22.),y));
    float m=max(dot(v,sun),0.); return col+vec3(1.,.82,.55)*(pow(m,900.)*60.+pow(m,40.)*1.6); }`;

// sky, cloud and meadow for reflections
export function createEnvironment(renderer, sunDir) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { uSun: { value: sunDir } },
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 uSun; ${SKY} void main(){ gl_FragColor=vec4(skyAt(normalize(d),normalize(uSun)),1.); }`,
  })));
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(s, 0, 0.1, 100);
  pm.dispose(); return rt.texture;
}
