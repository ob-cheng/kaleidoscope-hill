// What lies at the end of the kaleidoscope: pieces of coloured glass against the light.
// Two pictures are kept: how much light each spot lets through (pieces multiply, so
// overlaps mix like real glass), and the light that glints off the surfaces.
import * as THREE from 'three';

let seed = 331; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
// two families that sit well together, warm and cool, plus near-clear glass to let light through
const GLASS = ['#b81f4a', '#de6484', '#f2aaa6', '#f7d9c6', '#eda43c', '#f9e2bf', '#f1c3cf', '#15808f', '#56bccd', '#c4e8e8', '#3558bd', '#9a80dc', '#f6f2e8', '#f6f2e8'];
const REACH = 0.56;                        // half-width of the pictures, in screen heights

function shard() {
  const n = 5 + Math.floor(R() * 3), s = new THREE.Shape();
  for (let i = 0; i < n; i++) { const a = (i + (R() - 0.5) * 0.8) / n * Math.PI * 2, r = 0.6 + R() * 0.5; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r * 0.85); }
  return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.2, bevelSegments: 3, curveSegments: 1 }).translate(0, 0, -0.02);
}
// a cut stone seen from above: flat table, two rows of facets
function stone(n) {
  const ring = (r, z, o) => Array.from({ length: n }, (_, i) => new THREE.Vector3(r * Math.cos((i + o) / n * 2 * Math.PI), r * Math.sin((i + o) / n * 2 * Math.PI), z));
  const a = ring(0.5, 0.42, 0), b = ring(0.82, 0.22, 0.5), c = ring(1, 0, 0), t = [], tri = (...v) => v.forEach((p) => t.push(p.x, p.y, p.z)), top = new THREE.Vector3(0, 0, 0.42);
  for (let i = 0; i < n; i++) { const k = (i + 1) % n; tri(top, a[i], a[k]); tri(a[i], b[i], a[k]); tri(a[k], b[i], b[k]); tri(b[i], c[i], c[k]); tri(b[i], c[k], b[k]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(t, 3)); g.computeVertexNormals(); return g;
}

const VERT = /* glsl */`
attribute vec4 aSeed; attribute vec3 aTint, aTint2; uniform float uTurn, uGone; varying vec3 vN, vP, vTint, vTint2; varying float vSeed;
mat3 rot(vec3 a,float t){ float c=cos(t),s=sin(t),o=1.-c; return mat3(o*a.x*a.x+c,o*a.x*a.y+a.z*s,o*a.z*a.x-a.y*s,o*a.x*a.y-a.z*s,o*a.y*a.y+c,o*a.y*a.z+a.x*s,o*a.z*a.x+a.y*s,o*a.y*a.z-a.x*s,o*a.z*a.z+c); }
void main(){
  vec3 c=instanceMatrix[3].xyz; float s=length(instanceMatrix[0].xyz);
  // the cell turns steadily; each piece holds, then slips and settles
  float k=uTurn*.42+aSeed.w*7., slip=floor(k)+smoothstep(.62,1.,fract(k));
  float a=uTurn*.30+slip*(.16+.16*aSeed.x); c.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*c.xy;
  c.xy+=.035*vec2(sin(slip*2.1+aSeed.y*9.),cos(slip*1.7+aSeed.z*9.));
  mat3 M=rot(vec3(0.,0.,1.),aSeed.x*6.28+slip*.9+uTurn*.2)*rot(normalize(vec3(aSeed.yz-.5,.12)),(aSeed.w-.5)*1.5+slip*.55);
  // at the end they slide away past the edge, from the middle outwards
  float g=clamp(uGone*1.9-length(c.xy)/.62*.9,0.,1.); g*=g; c.xy+=normalize(c.xy+1e-4)*g*1.5;
  vN=M*normal; vP=position; vTint=aTint; vTint2=aTint2; vSeed=aSeed.x*31.+aSeed.y*17.; gl_Position=projectionMatrix*viewMatrix*vec4(c+M*position*s,1.); }`;
const NOISE = /* glsl */`
float h3(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

// The mirrors only ever look at the triangle between them, so glass outside it is not worth shading.
// MARGIN is what the blurriest mip they sample (64 px texels, 1.5 of them) can pull in from beyond the edge.
const MARGIN = 0.11;
const KEEP = /* glsl */`uniform float uSpin, uEdge, uPx;
bool unseen(){ vec2 q=(gl_FragCoord.xy/uPx*2.-1.)*${REACH.toFixed(2)}; for(int i=0;i<3;i++){ float t=uSpin+1.5707963+float(i)*2.0943951; if(dot(q,vec2(cos(t),sin(t)))>uEdge) return true; } return false; }
`;

export function createChamber(renderer, px) {
  const uniforms = { uTurn: { value: 0 }, uGone: { value: 0 }, uSpin: { value: 0 }, uEdge: { value: 0 }, uPx: { value: px } }, through = new THREE.Scene(), glints = new THREE.Scene();
  // light passing through: absorbed along the path, lost at steep edges, bent a little by the surface
  const mThrough = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    fragmentShader: NOISE + KEEP + /* glsl */`varying vec3 vN,vP,vTint,vTint2; varying float vSeed;
      void main(){ if(unseen()) discard; vec3 N=normalize(vN); float v=abs(N.z);
        // poured glass: two colours drawn through each other, with a few seeds of air
        vec3 w=vP*1.7+vSeed; w+=1.3*vec3(n3(w*1.3),n3(w*1.3+9.),0.); float swirl=smoothstep(.30,.72,n3(w*vec3(1.,2.6,1.))), fine=n3(w*vec3(3.,11.,3.));
        vec3 tint=mix(vTint,vTint2,swirl); vec3 T=exp(log(max(tint,.03))*(.45+.5*fine)/max(v,.45));
        // each facet bends its sight line to a different part of the light outside
        vec2 look=N.xy*2.1+vec2(vSeed,vSeed*.37); float sky=n3(vec3(look*1.6,vSeed)); float e=mix(.50,1.8,smoothstep(.25,.75,sky));
        e=mix(1.,e,smoothstep(.02,.22,1.-v)); T*=e*mix(.42,1.,smoothstep(.10,.50,v));
        float air=n3(vP*13.+vSeed*3.); T*=1.-.35*smoothstep(.80,.86,air)+.5*smoothstep(.87,.93,air);
        gl_FragColor=vec4(T,1.); }` });
  const mGlint = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    fragmentShader: NOISE + KEEP + /* glsl */`varying vec3 vN,vP,vTint; varying float vSeed;
      void main(){ if(unseen()) discard; vec3 N=normalize(vN+.05*(n3(vP*6.+vSeed)-.5)); vec3 r=reflect(vec3(0.,0.,-1.),N);
        float win=smoothstep(.10,.03,abs(r.x+.42))*smoothstep(.34,.22,abs(r.y-.46)), dotl=pow(max(dot(r,normalize(vec3(.5,-.35,.79))),0.),60.);
        float rim=pow(1.-abs(N.z),3.)*smoothstep(-.2,.9,dot(normalize(N.xy+1e-4),vec2(-.55,.83)));
        gl_FragColor=vec4(mix(vec3(1.,.97,.9),vTint,.35)*(win*.30+dotl*.30)+sqrt(vTint)*rim*.35,1.); }` });

  // [shape, how many, smallest, largest, how pale]: washes of thin glass, cut stones, then seed beads and rods
  const kinds = [...Array.from({ length: 6 }, () => [shard(), 6, 0.11, 0.18, 0.45]), ...Array.from({ length: 4 }, () => [shard(), 11, 0.045, 0.08, 0.2]),
    [stone(8), 22, 0.032, 0.066, 0.1], [stone(6), 20, 0.026, 0.052, 0], [stone(5), 14, 0.02, 0.04, 0],
    [new THREE.SphereGeometry(1, 32, 24), 64, 0.007, 0.019, 0], [new THREE.CapsuleGeometry(0.10, 2.4, 6, 16), 22, 0.035, 0.07, 0.1]];
  const o = new THREE.Object3D(), c = new THREE.Color(), white = new THREE.Color('#fff8ea'), total = kinds.reduce((n, k) => n + k[1], 0); let j = 0;
  const order = Array.from({ length: total }, (_, i) => i);
  for (let i = total - 1; i > 0; i--) { const k = Math.floor(R() * (i + 1)); [order[i], order[k]] = [order[k], order[i]]; }   // same arrangement in every browser
  for (const [g, n, lo, hi, pale] of kinds) {
    const im = [mThrough, mGlint].map((m) => { const x = new THREE.InstancedMesh(g, m, n); x.frustumCulled = false; return x; }), s = new Float32Array(n * 4), t = new Float32Array(n * 3), t2 = new Float32Array(n * 3), tint = (a, i) => c.set(GLASS[Math.floor(R() * GLASS.length)]).lerp(white, pale).toArray(a, i * 3);
    for (let i = 0; i < n; i++) {
      const q = order[j++], r = 0.6 * Math.sqrt((q + 0.5) / total), a = q * 2.39996;
      o.position.set(r * Math.cos(a), r * Math.sin(a), 0); o.scale.setScalar(lo + (hi - lo) * R()); o.updateMatrix(); im.forEach((x) => x.setMatrixAt(i, o.matrix));
      tint(t, i); tint(t2, i); for (let k = 0; k < 4; k++) s[i * 4 + k] = R();
    }
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4)); g.setAttribute('aTint', new THREE.InstancedBufferAttribute(t, 3)); g.setAttribute('aTint2', new THREE.InstancedBufferAttribute(t2, 3));
    through.add(im[0]); if (pale < 0.4) glints.add(im[1]);   // the thin washes stay quiet
  }
  const cam = new THREE.OrthographicCamera(-REACH, REACH, REACH, -REACH, 0.1, 10); cam.position.z = 5;
  const rt = () => new THREE.WebGLRenderTarget(px, px, { type: THREE.HalfFloatType, samples: 4, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const T = rt(), G = rt();
  return { reach: REACH, through: T.texture, glints: G.texture,
    render(turn, gone, spin, mirror) {
      uniforms.uTurn.value = turn; uniforms.uGone.value = gone; uniforms.uSpin.value = spin; uniforms.uEdge.value = mirror + MARGIN;
      renderer.setRenderTarget(T); renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.render(through, cam);
      renderer.setRenderTarget(G); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(glints, cam);
    } };
}
