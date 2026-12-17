// What lies under the meadow: a cut through soil and roots that fades to black.
// Stage units: 1 = screen height, origin in the middle of the screen.
import * as THREE from 'three';

let seed = 77; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const { lerp, clamp } = THREE.MathUtils;
export const ease = (t, a, b) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
export const LINE = 0.262;                                        // where the ground sits once the camera has levelled out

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
  for (let i = 0; i < 74; i++) { const x = (i + R()) / 74 * 2.6 - 1.3, n = 2 + Math.floor(R() * 4); for (let k = 0; k < n; k++) root(x + (R() - 0.5) * 0.03, 0.004 - R() * 0.012, -Math.PI / 2 + (R() - 0.5) * 1.0, lerp(0.05, 0.44, Math.pow(R(), 1.9)), lerp(0.0003, 0.0010, R()), 2, 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(C, 1)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, 
    vertexShader: 'attribute float aF; varying float f; varying vec2 p; void main(){ f=aF; p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: NOISE + 'varying float f; varying vec2 p; void main(){ float day=exp(p.y*9.); gl_FragColor=vec4(toS(film(vec3(.19,.132,.066)*day+vec3(.018,.014,.010))),f*min(1.,day*1.3+.12)); }' }));
  m.frustumCulled = false; return m;
}

export function createGround(renderer) {
  const stage = new THREE.OrthographicCamera(-1, 1, 0.5, -0.5, -10, 10), scene = new THREE.Scene(), plane = new THREE.PlaneGeometry(1, 1), v = (x) => ({ value: x });
  const sheet = (fs, uniforms, o = {}) => { const m = new THREE.Mesh(plane, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms, vertexShader: 'varying vec2 p; void main(){ vec4 w=modelMatrix*vec4(position,1.); p=w.xy; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying vec2 p;\n' + fs, ...o })); m.frustumCulled = false; return m; };

  // the grain of the soil never changes, so it is drawn once and kept
  const grain = new THREE.WebGLRenderTarget(2048, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping });
  { const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -1, 1), m = sheet(NOISE + `float spot(vec2 q){ vec2 i=floor(q),f=fract(q)-.5, o=(vec2(h2(i),h2(i+9.))-.5)*.5; float z=.10+.26*h2(i+31.); return smoothstep(z,z*.5,length((f-o)*vec2(1.,1.25)))*step(.55,h2(i+5.))*h2(i+6.); }
      void main(){ vec2 q=(p+.5)*vec2(2.,1.); float c=fbm(q*vec2(15.,19.)), f=fbm(q*88.+4.), s=.26+1.15*c*c+.8*f*f+.45*spot(mat2(.8,.6,-.6,.8)*q*58.)+.6*spot(mat2(.6,-.8,.8,.6)*q*23.)*step(.6,h2(floor(q*7.)))*.7; gl_FragColor=vec4(vec3(s*.5),1.); }`, {}, { transparent: false }); s.add(m);
    const was = renderer.getRenderTarget(); renderer.setRenderTarget(grain); renderer.render(s, cam); renderer.setRenderTarget(was); }

  const uS = { tSoil: v(grain.texture), uLine: v(-1) };
  const soil = sheet(NOISE + /* glsl */`uniform float uLine; uniform sampler2D tSoil; void main(){ float base=uLine+.011+.008*(fbm(vec2(p.x*7.,2.))-.5), edge=base+.007*(fbm(vec2(p.x*70.,5.))-.5)+.003*(n2(vec2(p.x*330.,1.))-.5), k=edge-p.y, a=smoothstep(-.0012,.0012,k); if(a<=0.) discard;
    float kk=max(base-p.y,0.), day=exp(-kk*8.), s=texture2D(tSoil,vec2(p.x*.5,p.y-uLine)).r*2.; vec3 c=mix(vec3(.018,.013,.009),vec3(.074,.044,.022),day)*s*mix(.10,1.45,day)+vec3(.05,.06,.018)*exp(-kk*120.)*s; c*=exp(-max(kk-.08,0.)*5.)*smoothstep(.75,.5,kk);
    gl_FragColor=vec4(mix(vec3(.0118,.0157,.0118),toS(film(c*1.15)),smoothstep(.78,.5,kk)),a); }`, uS);
  const roots = createRoots(); roots.renderOrder = 1; scene.add(soil, roots);
  return {
    resize(A) { stage.left = -A / 2; stage.right = A / 2; stage.updateProjectionMatrix(); soil.scale.set(A, 1, 1); },
    // line: the height of the surface. It is drawn on top of whatever is on the screen
    render(line) { uS.uLine.value = line; roots.position.y = line; renderer.setScissorTest(false); renderer.setRenderTarget(null); renderer.render(scene, stage); },
  };
}
