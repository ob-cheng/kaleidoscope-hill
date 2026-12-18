// What lies under the meadow: a cut through soil and roots that fades to black.
// Stage units: 1 = screen height, origin in the middle of the screen.
import * as THREE from 'three';

let seed = 77; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const { lerp, clamp } = THREE.MathUtils;
export const ease = (t, a, b) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
export const LINE = 0.09;                                         // where the ground sits once the camera has levelled out
export const NEAR = 9.2, SEE = 2 * Math.tan(37 * Math.PI / 360) * NEAR;   // how far away the cut then is, and how many units of meadow fit the screen's height there

const NOISE = /* glsl */`
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n2(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
vec3 toS(vec3 c){ return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)); }
`;
function createRoots() {
  // fine roots: soft wandering threads that thin out to nothing
  const P = [], C = [], idx = [];
  const root = (x, y, a, len, w, kids, vis) => { const n = Math.max(14, Math.round(len * 150)), start = P.length / 3, f1 = lerp(3, 7, R()), f2 = lerp(9, 16, R()), p1 = R() * 6, p2 = R() * 6, amp = lerp(0.15, 0.5, R()); let px = x, py = y;
    for (let i = 0; i <= n; i++) { const t = i / n, b = a + (-Math.PI / 2 - a) * t * 0.7 + amp * (Math.sin(p1 + t * f1) - Math.sin(p1)) * 0.6 + amp * 0.35 * Math.sin(p2 + t * f2) * t; px += Math.cos(b) * len / n; py += Math.sin(b) * len / n;
      const hw = w * Math.min(1, 0.25 + t * 9) * Math.pow(1 - t, 0.8) + 0.00016, nx = -Math.sin(b), ny = Math.cos(b), fade = vis * Math.pow(1 - t, 1.2);
      for (const s of [-1, 1]) { P.push(px + nx * s * hw, py + ny * s * hw, 0); C.push(fade); }
      if (i) { const k = start + i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); }
      if (kids && i > 2 && t < 0.8 && R() < 0.10) root(px, py, b + (R() < 0.5 ? -1 : 1) * lerp(0.3, 0.8, R()), len * lerp(0.12, 0.40, R()), w * 0.5, kids - 1, fade * 0.85); } };
  for (let i = 0; i < 100; i++) { const x = (i + R()) / 74 * 2.6 - 1.3, n = 2 + Math.floor(R() * 4); for (let k = 0; k < n; k++) root(x + (R() - 0.5) * 0.03, 0.004 - R() * 0.012, -Math.PI / 2 + (R() - 0.5) * 1.0, lerp(0.05, 0.44, Math.pow(R(), 1.9)), lerp(0.0003, 0.0010, R()), 2, 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(C, 1)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, 
    vertexShader: 'attribute float aF; varying float f; varying vec2 p; void main(){ f=aF; p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: NOISE + 'varying float f; varying vec2 p; void main(){ float day=exp(p.y*9.); gl_FragColor=vec4(toS(film(vec3(.19,.132,.066)*day+vec3(.018,.014,.010))),f*min(1.,day*1.3+.12)); }' }));
  m.frustumCulled = false; return m;
}

// The one root that tells the plan. It starts under the kaleidoscope, travels under the ground and comes up at each place in
// `ups`. Drawn in meadow units along the cut (x across, y = depth below the surface) and revealed along its length, the way
// THREE.MeshLine reveals a line: every corner knows how far along it is (aG) and the shader hides what lies past uGrow.
// aG runs 0..1 up to the first place, and 1..2 for the rest.
function storyRoot(from, ups) {
  const P = [], G = [], S = [], idx = [], V = THREE.Vector3, v = (x, y) => new V(x, y, 0); seed = 4211;
  const tube = (pts, n, g0, g1, w0, w1, taper = 0) => {
    const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal').getSpacedPoints(n), start = P.length / 3;
    c.forEach((p, i) => { const t = i / n, q = c[Math.min(i + 1, n)], o = c[Math.max(i - 1, 0)], dx = q.x - o.x, dy = q.y - o.y, l = Math.hypot(dx, dy) || 1, hw = lerp(w0, w1, t) * (taper ? Math.pow(1 - t, taper) : 1 + 0.2 * Math.sin(t * 31 + n) * Math.sin(t * 13.7 + 2) + 0.1 * Math.sin(t * 83)) + 0.0015;
      for (const s of [-1, 1]) { P.push(p.x - dy / l * s * hw, p.y + dx / l * s * hw, 0); G.push(lerp(g0, g1, t)); S.push(s); }
      if (i) { const k = start + i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); } });
    return c;
  };
  const hairs = (c, g0, g1, every, len) => { for (let i = 6; i < c.length - 8; i += every + Math.floor(R() * every)) {
    const p = c[i], g = lerp(g0, g1, i / (c.length - 1)), side = R() < 0.72 ? -1 : 1, l = len * lerp(0.4, 1, R()), a = lerp(0.25, 1.1, R()) * (R() < 0.5 ? -1 : 1);
    tube([p, v(p.x + Math.sin(a) * l * 0.4, p.y + side * l * 0.45), v(p.x + Math.sin(a) * l * 0.75 + (R() - 0.5) * 0.08, p.y + side * l * 0.8), v(p.x + Math.sin(a) * l, p.y + side * l)].map((q) => (q.y = Math.min(q.y, -0.03), q)), 14, g, g + 0.07, 0.009, 0.004, 0.9); } };
  const first = ups[0], span = first - from, deep = (t) => -(0.46 + 0.13 * Math.sin(t * 5.3 + 1.2) + 0.06 * Math.sin(t * 12.1));
  const main = [v(from - 0.25, -0.03), v(from, -0.13), v(from + 0.1 * span, -0.33), v(from + 0.2 * span, -0.42)]; for (let t = 0.3; t < 0.88; t += 0.145) main.push(v(from + t * span, deep(t)));
  main.push(v(first - 0.2, -0.5), v(first - 0.04, -0.27), v(first, 0.02));
  hairs(tube(main, 260, 0, 1, 0.011, 0.04), 0, 1, 9, 0.42);
  // further on, the same root runs under the later ones and sends each of them up in turn
  const run = [v(first - 0.12, -0.42), v(first + 0.35, -0.56)], last = ups.at(-1); for (let x = first + 0.9; x < last - 0.3; x += 0.75) run.push(v(x, -0.5 - 0.09 * Math.sin(x * 2.3)));
  run.push(v(last - 0.16, -0.4), v(last - 0.03, -0.2), v(last, 0.02));
  const c = tube(run, 220, 1, 1.9, 0.03, 0.017); hairs(c, 1, 1.9, 13, 0.3);
  for (const x of ups.slice(1, -1)) { const i = c.findIndex((p) => p.x > x - 0.14), p = c[i]; tube([p, v(x - 0.05, p.y * 0.55), v(x, 0.02)], 26, 1 + 0.9 * i / 220, 1 + 0.9 * i / 220 + 0.1, 0.022, 0.016); }
  const g = new THREE.BufferGeometry(), add = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); add('position', P, 3); add('aG', G, 1); add('aS', S, 1); g.setIndex(idx);
  return g;
}

export function createGround(renderer) {
  const stage = new THREE.OrthographicCamera(-1, 1, 0.5, -0.5, -10, 10), scene = new THREE.Scene(), plane = new THREE.PlaneGeometry(1, 1), v = (x) => ({ value: x });
  const sheet = (fs, uniforms, o = {}) => { const m = new THREE.Mesh(plane, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms, vertexShader: 'varying vec2 p; void main(){ vec4 w=modelMatrix*vec4(position,1.); p=w.xy; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying vec2 p;\n' + fs, ...o })); m.frustumCulled = false; return m; };

  // the grain of the soil never changes, so it is drawn once and kept
  const grain = new THREE.WebGLRenderTarget(2048, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping });
  { const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -1, 1), m = sheet(NOISE + `float spot(vec2 q){ vec2 i=floor(q),f=fract(q)-.5, o=(vec2(h2(i),h2(i+9.))-.5)*.5; float z=.10+.26*h2(i+31.); return smoothstep(z,z*.5,length((f-o)*vec2(1.,1.25)))*step(.55,h2(i+5.))*h2(i+6.); }
      void main(){ vec2 q=(p+.5)*vec2(2.,1.); float c=fbm(q*vec2(15.,19.)), f=fbm(q*88.+4.), s=.26+1.15*c*c+.8*f*f+.45*spot(mat2(.8,.6,-.6,.8)*q*58.)+.6*spot(mat2(.6,-.8,.8,.6)*q*23.)*step(.6,h2(floor(q*7.)))*.7; gl_FragColor=vec4(vec3(s*.5),1.); }`, {}, { transparent: false }); s.add(m);
    const was = renderer.getRenderTarget(); renderer.setRenderTarget(grain); renderer.render(s, cam); renderer.setRenderTarget(was); }

  const uS = { tSoil: v(grain.texture), uLine: v(-1), uCam: v(new THREE.Vector4(0, SEE, 0, 1.2)) };
  const soil = sheet(NOISE + /* glsl */`uniform float uLine; uniform vec4 uCam; uniform sampler2D tSoil;
    // the meadow is not quite flat along the cut: where it rises, the soil has to rise with it (GROUND in meadow.js; the cut is at z = uCam.w)
    float rise(float x){ float z=uCam.w, m=smoothstep(3.,16.,length(vec2(x,z))); return max(0.,m*(.45*sin(x*.13+1.)*cos(z*.11)+2.5*sin(x*.045+z*.03)*cos(z*.05-1.)-.4)); }
    // x is a place in the ground, not on the screen: the camera moves sideways on its way down, and the soil has to pass by with the grass
    void main(){ float x=p.x+uCam.x/uCam.y, base=uLine+uCam.z*rise(x*uCam.y)/uCam.y+.011+.008*(fbm(vec2(x*7.,2.))-.5), edge=base+.007*(fbm(vec2(x*70.,5.))-.5)+.003*(n2(vec2(x*330.,1.))-.5), k=edge-p.y, a=smoothstep(-.0012,.0012,k); if(a<=0.) discard;
    float kk=max(base-p.y,0.), day=exp(-kk*8.), s=texture2D(tSoil,vec2(x*.5,p.y-uLine)).r*2.; vec3 c=mix(vec3(.018,.013,.009),vec3(.074,.044,.022),day)*s*mix(.10,1.45,day)+vec3(.05,.06,.018)*exp(-kk*120.)*s; c*=exp(-max(kk-.08,0.)*5.)*smoothstep(.75,.5,kk);
    gl_FragColor=vec4(mix(vec3(.0118,.0157,.0118),toS(film(c*1.15)),smoothstep(.78,.5,kk)),a); }`, uS);
  const roots = createRoots(); roots.renderOrder = 1; scene.add(soil, roots);
  const uR = { uGrow: v(0), uTip: v(0) };
  const story = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, uniforms: uR,
    vertexShader: 'attribute float aG, aS; varying float g, s; varying vec2 p; void main(){ g=aG; s=aS; p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    // lit like a round thing from above, paler than the grass roots around it, with a pale growing tip
    fragmentShader: NOISE + `uniform float uGrow, uTip; varying float g, s; varying vec2 p; void main(){ float seen=smoothstep(0.,.012,uGrow-g); if(seen<=0.) discard;
      float day=exp(p.y*1.25), rnd=sqrt(max(0.,1.-s*s)), top=.5+.5*s, tip=exp(-pow((uGrow-g)/.035,2.))*uTip;
      float skin=(.66+.5*n2(p*vec2(26.,70.)))*(.82+.3*n2(vec2(g*420.,s*1.5)))*(1.-.3*smoothstep(.55,.9,n2(vec2(g*95.,3.))));
      vec3 c=vec3(.33,.235,.13)*day*(.12+.6*rnd+.52*top*rnd)*skin+vec3(.8,.62,.36)*tip*.45;
      gl_FragColor=vec4(toS(film(c)),seen*smoothstep(1.,.72,abs(s))); }` }));
  story.frustumCulled = false; story.renderOrder = 2; story.scale.set(1 / SEE, 1 / SEE, 1); scene.add(story);
  return {
    resize(A) { stage.left = -A / 2; stage.right = A / 2; stage.updateProjectionMatrix(); soil.scale.set(A, 1, 1); },
    // line: the height of the surface. It is drawn on top of whatever is on the screen
    // where the story root starts and comes up, in meadow units along the cut
    plant(from, ups) { story.geometry.dispose(); story.geometry = storyRoot(from, ups); },
    // grow: 0..1 reaches the first place, ..2 the rest; tip: 1 while it is on the move
    grow(g, tip) { uR.uGrow.value = g; uR.uTip.value = tip; },
    // level: how much of the ground's rise shows; z: where the cut is
    render(line, camX = 0, level = 0, z = 1.2) { uS.uLine.value = line; uS.uCam.value.set(camX, SEE, level, z); story.position.set(-camX / SEE, line, 0); story.visible = uR.uGrow.value > 0; roots.position.set(-camX / SEE, line, 0); renderer.setScissorTest(false); renderer.setRenderTarget(null); renderer.render(scene, stage); },
  };
}
