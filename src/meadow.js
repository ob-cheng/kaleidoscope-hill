// The meadow: every blade is a bent ribbon placed on the GPU.
// Blade model (clumps, bezier bend, rounded normals) follows the approach in
// simondevyoutube/Quick_Grass (MIT). 1 unit = 10 cm.
import * as THREE from 'three';

export const TUBE = { half: 1.32, r: 0.33, yaw: 0.62, y: 0.42, pitch: 0.035 };

// gentle hills, flat where the kaleidoscope lies; must match GROUND in GLSL
export function groundHeight(x, z) {
  const r = Math.hypot(x, z), m = THREE.MathUtils.smoothstep(r, 3, 16);
  return m * (0.45 * Math.sin(x * 0.13 + 1) * Math.cos(z * 0.11) + 2.5 * Math.sin(x * 0.045 + z * 0.03) * Math.cos(z * 0.05 - 1) - 0.4);
}

const COMMON = /* glsl */`
uniform float uTime, uTile, uInner, uOuter, uWind;
uniform vec2 uCenter;
uniform vec3 uTubeA, uTubeB;
uniform float uTubeR;
uniform vec4 uBrush;      // xz position of the cursor gust, strength, radius
uniform float uPart;      // 1 once the camera is down at ground level: the grass in front of the kaleidoscope lies low
attribute vec2 aRoot;
attribute vec4 aRnd;
varying vec3 vCol;
varying vec4 vInfo;       // height along plant, side, ao, translucency
varying float vSun;       // drifting cloud shadow, brighter where a gust turns the blades
varying float vLean;      // on-screen angle of the blade, 0..1 = 0..180 degrees
uniform float uAspect;
float leanOf(vec3 p, vec3 T){ vec4 a=projectionMatrix*viewMatrix*vec4(p,1.), b=projectionMatrix*viewMatrix*vec4(p+T*.05,1.);
  vec2 d=(b.xy/max(b.w,.01)-a.xy/max(a.w,.01))*vec2(uAspect,1.); return fract(atan(d.y,d.x)/3.14159265+1.); }

float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n = h21(p); return vec2(n, h21(p+n+17.13)); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float ground(vec2 p){ float m = smoothstep(3.,16.,length(p));
  return m*(.45*sin(p.x*.13+1.)*cos(p.y*.11)+2.5*sin(p.x*.045+p.y*.03)*cos(p.y*.05-1.)-.4); }

// 1 where something tall would stand between the resting camera and the tube
float sight(vec2 p, float w){ vec2 a=vec2(-.25,0.), ab=vec2(0.,4.8); float t=clamp(dot(p-a,ab)/dot(ab,ab),0.,1.);
  return 1.-smoothstep(w*.75,w,length((p-a-ab*t)*vec2(.8,1.))); }
struct Plant { vec3 root; vec3 tip; vec3 mid; vec2 dir; float H; float vis; float clump; float tubeD; };

vec2 windAt(vec2 p){
  vec2 wd = normalize(vec2(.92,.38));
  float g = vn(p*.16 - wd*uTime*1.1);
  float g2 = vn(p*.55 - wd*uTime*1.9 + 9.);
  float gust = smoothstep(.25,.95,g)*.75 + g2*.25;
  vec2 w = wd*gust*uWind;
  vec2 bd = p-uBrush.xy; float bl = length(bd);
  w += (bd/max(bl,.001))*uBrush.z*exp(-bl*bl/(uBrush.w*uBrush.w));
  return w;
}

vec2 rootAt(){ return uCenter + mod(aRoot*uTile - uCenter + .5*uTile, uTile) - .5*uTile; }
// nothing within 3.5 units of this root can be on screen: skip all the work below
bool offscreen(){ vec2 r=rootAt(); if(length(r-uCenter)>uOuter) return true; vec4 c=projectionMatrix*viewMatrix*vec4(r.x,ground(r)+1.,r.y,1.);
  return c.w<-3.5 || any(greaterThan(abs(c.xy), vec2(max(c.w,0.))+3.5*vec2(projectionMatrix[0][0],projectionMatrix[1][1]))); }

Plant plant(float Hmin, float Hmax, float lean, float stiff){
  Plant P;
  vec2 r = rootAt();
  float d = length(r-uCenter);
  P.vis = step(uInner*(.9+.2*aRnd.y), d) * (1.-smoothstep(uOuter*.82, uOuter, d));

  // tufts: blades fan out of the nearest clump centre
  vec2 q = r*.85, ci = floor(q), best = vec2(0.); float bd = 9.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 c = ci+vec2(x,y); vec2 o = c+h22(c); float dd = distance(o,q); if(dd<bd){bd=dd;best=o;} }
  float cr = h21(best*3.1+.7); P.clump = cr;
  float a = aRnd.x*6.2831853;
  vec2 rd = vec2(cos(a),sin(a));
  vec2 cd = (q-best)/max(bd,.001);
  float ca = cr*6.2831853;
  vec2 dir = normalize(rd*.75 + cd*.55 + vec2(cos(ca),sin(ca))*.45);
  float H = mix(Hmin,Hmax,aRnd.y*aRnd.y*.6+aRnd.y*.4) * mix(.72,1.2,cr) * mix(1.08,.82,clamp(bd,0.,1.));
  float L = lean*mix(.25,1.15,aRnd.z);

  // the kaleidoscope flattens what is under it and parts what is beside it
  vec2 A=uTubeA.xz, B=uTubeB.xz, ab=B-A; float t = clamp(dot(r-A,ab)/dot(ab,ab),0.,1.);
  vec2 nv = r-(A+ab*t); float td = length(nv); P.tubeD = td;
  vec2 out2 = nv/max(td,.001);
  float under = 1.-smoothstep(uTubeR*.75,uTubeR*1.25,td);
  float near = 1.-smoothstep(uTubeR,uTubeR+1.15,td);
  H *= mix(1.,.2,under); 
  float press = near*step(.22,aRnd.w);
  H *= mix(1.,.62,press)*mix(1.,.62,sight(r,2.1));
  H *= mix(1.,.42,uPart*(1.-smoothstep(uTubeR+.5,uTubeR+1.7,td))*smoothstep(-.1,.25,nv.y));
  dir = normalize(mix(dir,out2,press*.8)+1e-4);
  L = mix(L,max(L,.85),press);

  vec2 w0 = windAt(r), w = w0*mix(1.,.35,near);
  float fl = sin(uTime*(3.+3.*aRnd.z)+aRnd.x*40.)*.035*(.4+length(w));
  vec2 disp = dir*sin(L)*H + w*H*stiff + vec2(-dir.y,dir.x)*fl*H;
  float dl = length(disp); disp *= min(1.,.96*H/max(dl,.001)); dl = min(dl,.96*H);
  float cl = vn(r*.030 - vec2(.92,.38)*uTime*.10 + 21.)*.7 + vn(r*.011 + 5.)*.3;
  vSun = mix(mix(.66,1.12,smoothstep(.15,.80,cl)),1.,1.-smoothstep(8.,40.,length(r))) * (.82+.42*length(w0));
  P.root = vec3(r.x, ground(r), r.y);
  P.tip = P.root + vec3(disp.x, sqrt(H*H-dl*dl), disp.y);
  P.mid = P.root + vec3(disp.x*.22, H*.62, disp.y*.22);
  P.dir = dl>.01 ? normalize(disp) : dir; P.H = H;
  return P;
}
vec3 bez(Plant P,float t){ return mix(mix(P.root,P.mid,t),mix(P.mid,P.tip,t),t); }
vec3 bezT(Plant P,float t){ return normalize(mix(P.mid-P.root,P.tip-P.mid,t)); }
// drape over the tube instead of cutting through it
vec3 clear3(vec3 p){
  vec3 ab=uTubeB-uTubeA; float s=dot(p-uTubeA,ab)/dot(ab,ab);
  if(s<-.02||s>1.02) return p;
  vec3 c=uTubeA+ab*s, v=p-c; float l=length(v), R=uTubeR*1.05;
  return l<R ? c+v/max(l,.001)*R : p;
}
float aoAt(vec3 p, vec3 root, float tubeD){
  float a = smoothstep(-.05,1.05,(p.y-root.y));
  return mix(.1,1.,a)*mix(.45,1.,smoothstep(uTubeR*.9,uTubeR+.55,tubeD));
}`;

const BLADE = /* glsl */`
// 0 when the blade runs through the inside of the tube: its tip would come out of the lacquer as a loose flake
float clearOfTube(Plant P){
  vec3 ab=uTubeB-uTubeA; float l=9.;
  for(int i=1;i<=6;i++){ vec3 p=bez(P,float(i)/6.); float s=dot(p-uTubeA,ab)/dot(ab,ab); if(s>0.&&s<1.) l=min(l,length(p-uTubeA-ab*s)); }
  return smoothstep(.68,.8,l/uTubeR);
}
uniform float uWidth, uPixel;
void build(out vec3 P3, out vec3 N3){
  float side = position.x, t = position.y;
  Plant P = plant(.75,1.75,1.05,.62);
  float whole = P.tubeD<3.2 ? clearOfTube(P) : 1.;         // such a blade draws back to its root; thinning it would leave dashes
  vec3 p = bez(P,t*whole), T = bezT(P,t*whole);
  float tw = (aRnd.z-.5)*2.2;
  vec3 s0 = vec3(-P.dir.y,0.,P.dir.x);
  vec3 S = normalize(s0*cos(tw)+cross(T,s0)*sin(tw));
  float w = uWidth*mix(.55,1.25,aRnd.w)*(1.-pow(t,2.2))*mix(.7,1.,smoothstep(0.,.25,t))*P.vis*step(.01,whole);
  p += S*side*w;
  // beside the tube, never thinner than a pixel: finer tips break up into bright specks against its shadow and lacquer
  float close = (1.-smoothstep(2.4,3.2,P.tubeD))*step(projectionMatrix[2][3],-.5)*P.vis*step(.01,whole);   // not in the shadow map
  if(close>0.){ vec3 V=cameraPosition-p, F=normalize(cross(T,V)); float seen=dot(S,F); p += F*(seen<0.?-1.:1.)*side*close*max(.5*uPixel*length(V)/projectionMatrix[1][1]-w*abs(seen),0.); }
  vec3 N = normalize(cross(S,T) + S*side*.55);
  float dry = step(.945,aRnd.w);
  float hue = P.clump*.6+vn(P.root.xz*.22)*.6+aRnd.x*.35;
  vec3 base = vec3(.028,.055,.010);
  vec3 midc = mix(vec3(.050,.112,.020),vec3(.110,.158,.026),smoothstep(.3,1.2,hue));
  vec3 tipc = mix(vec3(.120,.205,.040),vec3(.250,.285,.075),smoothstep(.3,1.2,hue));
  vec3 c = mix(mix(base,midc,smoothstep(0.,.45,t)),tipc,smoothstep(.4,1.,t));
  c = mix(c, vec3(.34,.26,.11)*mix(.5,1.,t), dry*.85);
  vCol = c*mix(.8,1.2,aRnd.z);
  p = clear3(p);
  vInfo = vec4(t,side,aoAt(p,P.root,P.tubeD),1.);
  if(P.vis<.01) p = P.root-vec3(0.,50.,0.);
  vLean = leanOf(p,T);
  P3=p; N3=N;
}`;

const PLANT = /* glsl */`
attribute float aT; attribute vec3 aColor; attribute float aThin;
uniform float uTall, uSize; uniform vec4 uShape; // min height, max height, lean, stiffness
void build(out vec3 P3, out vec3 N3){
  Plant P = plant(uShape.x,uShape.y,uShape.z,uShape.w);
  vec3 T = bezT(P,aT);
  float a = aRnd.x*6.2831853;
  vec3 X = normalize(cross(T,vec3(sin(a),.02,cos(a)))), Z = cross(X,T);
  mat3 M = mat3(X,T,Z);
  vec3 p = bez(P,aT)+M*position*uSize*mix(.75,1.15,aRnd.z)*P.vis;
  vCol = aColor*mix(.82,1.15,aRnd.w);
  p = clear3(p);
  vInfo = vec4(aT,0.,max(aoAt(p,P.root,P.tubeD),aThin*.35),aThin);
  if(P.vis<.01 || sight(P.root.xz,2.3)*uTall>.4 || P.tubeD<uTubeR*1.5) p = P.root-vec3(0.,50.,0.);
  vLean = leanOf(p,T);
  P3=p; N3=M*normal;
}`;

// front light + light glowing through the leaf + a soft waxy sheen
const LIGHTS = /* glsl */`
varying vec3 vViewPosition; varying float vSun;
struct BlinnPhongMaterial { vec3 diffuseColor; vec3 specularColor; float specularShininess; float specularStrength; };
void RE_Direct_Leaf(const in IncidentLight L, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 gcn, const in BlinnPhongMaterial m, inout ReflectedLight r){
  float nl = dot(gn,L.direction);
  float front = clamp((nl+.25)/1.25,0.,1.);
  float back = clamp((-nl+.15)/1.15,0.,1.);
  float thru = pow(clamp(dot(-gv,L.direction)*.5+.5,0.,1.),3.);
  vec3 tc = m.diffuseColor*vec3(1.24,1.14,.52);
  float ao = vInfo.z; vec3 sunC = L.color*vSun;
  r.directDiffuse += sunC*RECIPROCAL_PI*(m.diffuseColor*front + tc*back*(.55+1.6*thru)*vInfo.w)*mix(.35,1.,ao);
  vec3 H = normalize(L.direction+gv);
  float sp = pow(clamp(dot(gn,H),0.,1.),38.);
  float fr = .04+.5*pow(1.-clamp(dot(gv,H),0.,1.),5.);
  r.directSpecular += sunC*sp*fr*.9*ao*vInfo.w;
}
void RE_IndirectDiffuse_Leaf(const in vec3 irr, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 gcn, const in BlinnPhongMaterial m, inout ReflectedLight r){
  r.indirectDiffuse += irr*RECIPROCAL_PI*m.diffuseColor*vInfo.z*mix(.5,1.,min(vSun,1.));
}
#define RE_Direct RE_Direct_Leaf
#define RE_IndirectDiffuse RE_IndirectDiffuse_Leaf
`;

function leafMaterial(uniforms, body) {
  const patchVertex = (s) => s.vertexShader
    .replace('#include <common>', '#include <common>\n' + COMMON + body)
    .replace('void main() {', 'void main() { vec3 bP=vec3(0.,-60.,0.), bN=vec3(0.,1.,0.); vInfo=vec4(0.); vCol=vec3(0.); vSun=vLean=0.; if(!offscreen()) build(bP,bN);')
    .replace('#include <begin_vertex>', 'vec3 transformed = bP;');
  const m = new THREE.MeshPhongMaterial({ side: THREE.DoubleSide, shininess: 30 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = patchVertex(s).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = bN;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying vec4 vInfo; varying float vLean;')
      .replace('#include <lights_phong_pars_fragment>', LIGHTS)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vCol*(1.-.18*(1.-smoothstep(0.,.25,abs(vInfo.y)))*step(.001,abs(vInfo.y)));')
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight, .02+.28*vLean);'); // alpha under .31 = grass and its lean, 1 = solid things
  };
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniforms); s.vertexShader = patchVertex(s); };
  const key = body;     // same text, same program: compile it once, not once per plant
  m.customProgramCacheKey = () => key; depth.customProgramCacheKey = () => key + 'd';
  return { m, depth };
}

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function scatter(geo, n, seed) {
  const R = rng(seed), g = new THREE.InstancedBufferGeometry();
  g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  const root = new Float32Array(n * 2), rnd = new Float32Array(n * 4);
  for (let i = 0; i < n * 2; i++) root[i] = R();
  for (let i = 0; i < n * 4; i++) rnd[i] = R();
  g.setAttribute('aRoot', new THREE.InstancedBufferAttribute(root, 2));
  g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 4));
  g.instanceCount = n;
  return g;
}

function ribbon(seg) {
  const p = [], idx = [];
  for (let i = 0; i <= seg; i++) { const t = i / seg; p.push(-1, t, 0, 1, t, 0); }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx);
  return g;
}

// plants = list of [geometry, tAlongStem (number | fn), colour (hex | fn), thin]
function assemble(parts) {
  const P = [], N = [], T = [], C = [], F = [], idx = [], seen = new Map();   // identical corners are stored, and computed, once
  for (const [g0, t, col, thin] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0; if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const isStem = typeof t === 'function';
      if (typeof col === 'function') col(c, x, y, z); else c.set(col);
      const v = [x, isStem ? 0 : y, z, n.getX(i), n.getY(i), n.getZ(i), isStem ? t(y) : t, c.r, c.g, c.b, thin], key = v.join();
      let k = seen.get(key); if (k === undefined) { seen.set(key, k = T.length); P.push(...v.slice(0, 3)); N.push(...v.slice(3, 6)); T.push(v[6]); C.push(...v.slice(7, 10)); F.push(thin); }
      idx.push(k);
    }
  }
  const g = new THREE.BufferGeometry();
  const add = (k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  add('position', P, 3); add('normal', N, 3); add('aT', T, 1); add('aColor', C, 3); add('aThin', F, 1); g.setIndex(idx);
  return g;
}
const stem = (r, colour, seg = 7) => [new THREE.CylinderGeometry(r * 0.7, r, 1, 5, seg, true).translate(0, 0.5, 0), (y) => y, colour, 0.6];

// a soft obovate petal/leaflet lying outwards along +x
function petal(len, wid, cup, droop, rotY) {
  const g = new THREE.PlaneGeometry(1, 1, 5, 4), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5, v = p.getY(i) * 2;
    const w = wid * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.8)), 0.8) * (0.55 + 0.6 * u);
    p.setXYZ(i, u * len, cup * u * u * len + 0.12 * wid * v * v - droop * u * len, v * w * 0.5);
  }
  g.rotateY(rotY); g.computeVertexNormals();
  return g;
}

function seedHead() {
  const parts = [stem(0.011, 0x8f9a4a, 10)], R = rng(5);
  for (let i = 0; i < 46; i++) {
    const t = 0.68 + 0.32 * (i / 46), a = i * 2.4, k = Math.sin(Math.PI * (0.12 + 0.86 * (i / 46)));
    const g = new THREE.OctahedronGeometry(1, 0).scale(0.016, 0.062, 0.016);
    g.rotateZ(-0.45 - 0.25 * R()); g.translate(0.022 + 0.05 * k, 0.03, 0); g.rotateY(a);
    parts.push([g, t, R() < 0.5 ? 0xc9b27a : 0xa89a5c, 0.8]);
  }
  return assemble(parts);
}
function clover() {
  const parts = [stem(0.012, 0x4c7a2a, 4)];
  for (let k = 0; k < 3; k++) parts.push([petal(0.2, 0.22, 0.12, 0.05, k * 2.094), 1, (c, x, y, z) => {
    const r = Math.hypot(x, z) / 0.2; c.set(0x4d7030).lerp(new THREE.Color(0x94b06a), Math.exp(-Math.pow((r - 0.55) / 0.1, 2)) * 0.55);
  }, 0.9]);
  return assemble(parts);
}
function buttercup() {
  const parts = [stem(0.012, 0x6f9436)];
  for (let k = 0; k < 5; k++) parts.push([petal(0.15, 0.17, 0.75, 0, k * 1.2566), 1, 0xffc400, 1]);
  parts.push([new THREE.IcosahedronGeometry(0.035, 1).translate(0, 0.03, 0), 1, 0xb99412, 0.5]);
  return assemble(parts);
}
function whiteClover() {
  const parts = [stem(0.012, 0x6f9436)], v = new THREE.Vector3();
  for (let i = 0; i < 70; i++) {
    const y = 1 - 1.75 * (i / 70), r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996;
    v.set(r * Math.cos(a), y, r * Math.sin(a));
    const g = new THREE.ConeGeometry(0.014, 0.075, 4).translate(0, 0.085, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v)); g.translate(0, 0.06, 0);
    parts.push([g, 1, y < -0.3 ? 0xcdb493 : 0xf3efe2, 1]);
  }
  return assemble(parts);
}
function daisy() {
  const parts = [stem(0.01, 0x6f9436)];
  for (let k = 0; k < 13; k++) parts.push([petal(0.12, 0.042, 0.1, 0, k * 0.4833), 1, 0xfaf8f0, 1]);
  parts.push([new THREE.SphereGeometry(0.036, 8, 6).scale(1, 0.6, 1), 1, 0xf0b400, 0.5]);
  return assemble(parts);
}

// a field poppy, the red of the kaleidoscope's lacquer: four broad petals cupped around a dark eye
function poppy() {
  const parts = [stem(0.013, 0x5f8a35, 10)], dark = new THREE.Color(0x1d0406), R = rng(31);
  const crumpled = (len, wid, cup, rotY) => { const g = new THREE.PlaneGeometry(1, 1, 10, 8), p = g.attributes.position, f = [R() * 6, R() * 6, R() * 6];
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, v = p.getY(i) * 2, w = wid * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + u * 0.84)), 0.7) * (0.5 + 0.7 * u), edge = u * u;
      p.setXYZ(i, u * len * (1 - 0.07 * edge * Math.cos(v * 6 + f[0])), cup * u * u * len + 0.16 * wid * v * v + edge * len * (0.07 * Math.sin(v * 5 + f[1]) + 0.04 * Math.sin(v * 11 + f[2])), v * w * 0.5); }
    g.rotateY(rotY); g.computeVertexNormals(); return g; };
  for (let k = 0; k < 4; k++) parts.push([crumpled(0.26, k % 2 ? 0.34 : 0.42, k % 2 ? 0.8 : 0.5, k * 1.5708 + 0.4), 1, (c, x, y, z) => { const r = Math.hypot(x, z) / 0.25, vein = 0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 34); c.set(k % 2 ? 0xb01216 : 0xd01e19).lerp(new THREE.Color(0xf04a2e), Math.max(0, r - 0.5) * 1.1).multiplyScalar(1 - 0.16 * vein * vein * (1 - r * 0.6)).lerp(dark, Math.max(0, 1 - r / 0.3)); }, 1]);
  parts.push([new THREE.SphereGeometry(0.038, 8, 6).scale(1, 0.85, 1).translate(0, 0.035, 0), 1, 0x44531f, 0.5]);
  for (let i = 0; i < 16; i++) parts.push([new THREE.ConeGeometry(0.007, 0.06, 3).translate(0, 0.03, 0).rotateZ(-1.0).translate(0.045, 0.03, 0).rotateY(i * 0.3927), 1, 0x17110a, 0.4]);
  return assemble(parts);
}
// The few flowers that stand for releases. Unlike the scattered plants they stand exactly where they are put,
// and each one grows: aGrow = its full height, and how far it has come (0 nothing, 1 in bloom).
const BLOOM = /* glsl */`
attribute float aT; attribute vec3 aColor; attribute float aThin; attribute vec2 aGrow;
uniform float uSize;
void build(out vec3 P3, out vec3 N3){
  vec2 r = rootAt(); float g = aGrow.y, H = aGrow.x*(1.-(1.-g)*(1.-g));
  vec2 w = windAt(r), dir = normalize(vec2(aRnd.z-.5, 1.));                    // they lean a little towards the camera
  vec2 disp = dir*sin(.2)*H + w*H*.1 + vec2(-dir.y,dir.x)*sin(uTime*2.1+aRnd.x*40.)*.012*H;
  float dl = min(length(disp), .9*H);
  Plant P; P.root = vec3(r.x, ground(r), r.y); P.tip = P.root + vec3(disp.x, sqrt(max(H*H-dl*dl, 0.)), disp.y); P.mid = P.root + vec3(disp.x*.22, H*.62, disp.y*.22);
  vec3 T = bezT(P,aT); float a = aRnd.x*6.2831853, head = step(.99,aT);
  T = normalize(T + head*vec3(dir.x*.25,0.,.62));                               // the open flower turns its face to us
  vec3 X = normalize(cross(T,vec3(sin(a),.02,cos(a)))), Z = cross(X,T); mat3 M = mat3(X,T,Z);
  vec3 p = bez(P,aT) + M*position*uSize*mix(1.,smoothstep(.45,1.,g),head);     // the head opens once the stem is most of the way up
  vCol = aColor; vSun = 1.05; vInfo = vec4(aT,0.,max(smoothstep(-.05,1.05,p.y-P.root.y),aThin*.35),aThin);
  if(g<.002) p = P.root-vec3(0.,50.,0.);
  vLean = leanOf(p,T); P3 = p; N3 = M*normal;
}`;

// near, far = how many segments each blade is bent in
export function createMeadow({ density = 1, near = 7, far = 4 } = {}) {
  const group = new THREE.Group();
  const axis = new THREE.Vector3(Math.cos(TUBE.yaw), 0, -Math.sin(TUBE.yaw)).multiplyScalar(TUBE.half);
  const shared = {
    uTime: { value: 0 }, uWind: { value: 0.75 }, uCenter: { value: new THREE.Vector2() },
    uTubeA: { value: new THREE.Vector3(-axis.x, TUBE.y - TUBE.pitch * TUBE.half, -axis.z) },
    uTubeB: { value: new THREE.Vector3(axis.x, TUBE.y + TUBE.pitch * TUBE.half, axis.z) },
    uTubeR: { value: TUBE.r }, uPart: { value: 0 }, uBrush: { value: new THREE.Vector4(0, 0, 0, 1.4) }, uAspect: { value: 1.78 }, uPixel: { value: 0 },
  };
  const add = (geo, n, seed, u, body, shadow = true) => {
    const uniforms = { ...shared }; for (const k in u) uniforms[k] = { value: u[k] };
    const { m, depth } = leafMaterial(uniforms, body);
    const mesh = new THREE.Mesh(scatter(geo, Math.round(n), seed), m);
    mesh.customDepthMaterial = depth; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = shadow;
    group.add(mesh); return mesh;
  };
  add(ribbon(near), 190000 * density, 1, { uTile: 26, uInner: -1, uOuter: 13, uWidth: 0.034 }, BLADE);
  add(ribbon(far), 230000 * density, 2, { uTile: 84, uInner: 11.5, uOuter: 42, uWidth: 0.075 }, BLADE, false);
  const P = (geo, n, seed, size, tall, shape, tile = 26) => add(geo, n * density, seed, { uTile: tile, uInner: -1, uOuter: tile / 2, uSize: size, uTall: tall, uShape: new THREE.Vector4(...shape) }, PLANT);
  P(seedHead(), 420, 3, 0.62, 1, [1.7, 2.7, 0.6, 0.55]);
  P(clover(), 5200, 4, 0.85, 0, [0.45, 0.95, 0.5, 0.3]);
  P(buttercup(), 90, 5, 0.78, 1, [1.2, 1.9, 0.35, 0.35]);
  P(whiteClover(), 120, 6, 0.7, 1, [1.0, 1.6, 0.35, 0.35]);
  P(daisy(), 80, 7, 0.75, 1, [1.0, 1.7, 0.35, 0.35]);

  const blooms = add(poppy(), 4, 9, { uTile: 1000, uInner: -1, uOuter: 1e5, uSize: 1 }, BLOOM);
  blooms.geometry.setAttribute('aGrow', new THREE.InstancedBufferAttribute(new Float32Array(8), 2));

  const soil = new THREE.PlaneGeometry(260, 260, 260, 260).rotateX(-Math.PI / 2), sp = soil.attributes.position;
  for (let i = 0; i < sp.count; i++) sp.setY(i, groundHeight(sp.getX(i), sp.getZ(i)));
  soil.computeVertexNormals();
  const soilMat = new THREE.MeshLambertMaterial({ color: 0x1c2410 });
  soilMat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight*.35, 0.);'); };
  const soilMesh = new THREE.Mesh(soil, soilMat); soilMesh.receiveShadow = true; group.add(soilMesh);
  return { group, uniforms: shared, blooms };
}
