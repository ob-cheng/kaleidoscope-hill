// Everything after the 3D render: motion blur, lens blur, glow, the drawn look,
// the photographic look, the wipe between them, and the mirrors.
// The drawn look adapts the oriented strokes of yusen-dev/living-ascii (MIT).
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const LIB = /* glsl */`
varying vec2 vUv;
uniform sampler2D tC,tD,tB,tCell,tDir; uniform vec2 res,uMist,uGrid; uniform float uNear,uFar,uFocus,uAperture,uExposure,uTime,uScale; uniform vec3 uBg,uDark,uMistLin;
const vec2 CELL=vec2(5.,7.);
float luma(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
// filmic curve (ACES fit by Narkowicz)
vec3 film(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
vec3 toS(vec3 c){ return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)); }
float dist(vec2 uv){ float z=texture2D(tD,uv).r*2.-1.; return 2.*uNear*uFar/(uFar+uNear-z*(uFar-uNear)); }
float coc(float d){ return clamp(abs(1./uFocus-1./d)*uAperture*res.y*.055,0.,res.y*.016); }
float mistAt(vec2 uv){ return smoothstep(uMist.x,uMist.y,dist(uv)); }
`;

// pollen by day, sparks over the drawn meadow by night; each one blurs with the lens
export function createMotes(n = 520) {
  const p = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n; i++) { p[i * 3] = Math.random(); p[i * 3 + 1] = Math.random(); p[i * 3 + 2] = Math.random(); s[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uCenter: { value: new THREE.Vector2() }, uAmount: { value: 0 }, uFocus: { value: 12 }, uAperture: { value: 3 }, res: { value: new THREE.Vector2() }, tD: { value: null }, uNF: { value: new THREE.Vector2(0.1, 200) }, uColour: { value: new THREE.Color() } },
    vertexShader: /* glsl */`attribute float aS; uniform float uTime,uFocus,uAperture,uAmount; uniform vec2 uCenter,res,uNF; uniform sampler2D tD; varying float vB; varying float vSoft;
      void main(){ vec3 b=vec3(34.,8.,34.), c=vec3(uCenter.x,4.2,uCenter.y); vec3 q=position*b+vec3(uTime*.55,sin(uTime*.5+aS*40.)*.5,uTime*.22)+.35*sin(vec3(1.3,1.7,1.1)*uTime*.6+aS*60.);
        q=c+mod(q-c+.5*b,b)-.5*b; vec4 v=viewMatrix*vec4(q,1.); gl_Position=projectionMatrix*v; float d=-v.z;
        float blur=min(abs(1./uFocus-1./max(d,.3))*uAperture*res.y*.055,res.y*.02), px=.022*projectionMatrix[1][1]*res.y*.5/max(d,.3);
        float r=max(px+blur,res.y*.0011); gl_PointSize=r*2.6; vSoft=clamp(blur/(px+blur),0.,1.);
        vec2 uv=gl_Position.xy/gl_Position.w*.5+.5; float z=texture2D(tD,uv).r*2.-1., sd=2.*uNF.x*uNF.y/(uNF.y+uNF.x-z*(uNF.y-uNF.x));
        vB=uAmount*(.45+.55*sin(uTime*(1.+2.*aS)+aS*90.))*min(1.,pow(res.y*.004/r,1.3))*1.5*step(d,sd+.1)*smoothstep(17.,12.,length(q.xz-c.xz))*smoothstep(.6,1.6,d); }`,
    fragmentShader: /* glsl */`uniform vec3 uColour; varying float vB,vSoft; void main(){ float r=length(gl_PointCoord-.5)*2.; float g=exp(-r*r*5.), disc=smoothstep(.8,.7,r)*.55; gl_FragColor=vec4(uColour*mix(g,disc,vSoft)*vB,1.); }` });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; const scene = new THREE.Scene(); scene.add(pts);
  return { scene, u: m.uniforms };
}

export function createPost(renderer, W, H, taps, motes, chamber) {
  renderer.autoClear = false; motes.u.res.value.set(W, H);
  const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
  const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  const scale = Math.max(1, H / 1080);
  const cols = Math.ceil(W / (5 * scale)), rows = Math.ceil(H / (7 * scale));
  const scene = rt(W, H, { depthBuffer: true, samples: 4, depthTexture: new THREE.DepthTexture(W, H, THREE.FloatType) });
  const ping = rt(W, H), lens = rt(W, H), b1 = rt(W >> 2, H >> 2), b2 = rt(W >> 2, H >> 2);
  const cell = rt(cols, rows, near), dir = rt(cols, rows, near), flat = rt(W, H, { type: THREE.UnsignedByteType }), iris = rt(W, H, { type: THREE.UnsignedByteType });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(); qs.add(quad); quad.frustumCulled = false;
  const v = (x) => ({ value: x });
  const U = {
    res: v(new THREE.Vector2(W, H)), uGrid: v(new THREE.Vector2(cols, rows)), uNear: v(0.1), uFar: v(200), uFocus: v(12), uAperture: v(5),
    uMist: v(new THREE.Vector2(16, 34)), uBg: v(new THREE.Color()), uDark: v(new THREE.Color()), uMistLin: v(new THREE.Color()),
    uExposure: v(1), uTime: v(0), uScale: v(scale), tC: v(null), tD: v(scene.depthTexture), tB: v(b1.texture), tCell: v(cell.texture), tDir: v(dir.texture),
    uGrass: v(1), uReveal: v(new THREE.Vector3(0.5, 0.35, 0)), uFade: v(0), uDir: v(new THREE.Vector2()),
    uInvVP: v(new THREE.Matrix4()), uPrevVP: v(new THREE.Matrix4()), uShutter: v(0),
    uBall: v(0.47), uMirror: v(0.14), uCurve: v(0), uSpin: v(0), uLight: v(0), uRosette: v(1), uReach: v(chamber.reach), tThrough: v(chamber.through), tGlint: v(chamber.glints),
    uLens: v(new THREE.Vector4(0, 0, 1, 1)), uSpot: v(new THREE.Vector4(0, 0, 0.064, 0)), uWake: v(0), tEye: v(null),
  };
  const mat = (fs) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: LIB + fs, uniforms: U, depthTest: false, depthWrite: false });

  const motion = mat(/* glsl */`uniform mat4 uInvVP,uPrevVP; uniform float uShutter;
    void main(){ float z=texture2D(tD,vUv).r; vec4 w=uInvVP*vec4(vUv*2.-1.,z*2.-1.,1.); w/=w.w; vec4 p=uPrevVP*w; vec2 vel=(vUv-(p.xy/p.w*.5+.5))*uShutter;
      float l=length(vel*res); vel*=min(1.,res.y*.045/max(l,1e-4)); 
      vec4 a=vec4(0.); float j=ign(gl_FragCoord.xy); for(int i=0;i<12;i++) a+=min(texture2D(tC,vUv+vel*((float(i)+j)/12.-.5)),vec4(14.)); gl_FragColor=a/12.; }`);
  const lensMat = mat(/* glsl */`void main(){
    float d0=dist(vUv), c0=coc(d0); vec4 s0=texture2D(tC,vUv); vec4 acc=s0; float w=1.; float a0=ign(gl_FragCoord.xy)*6.283;
    float R=c0; for(int i=0;i<12;i++){ float a=a0+float(i)*2.39996, r=sqrt((float(i)+.5)/12.)*res.y*.016; R=max(R,coc(dist(vUv+vec2(cos(a),sin(a))*r/res))); }
    if(R<.6){ gl_FragColor=s0; return; }
    for(int i=0;i<${taps};i++){ float r=sqrt((float(i)+.5)/${taps}.)*R, a=a0+float(i)*2.39996; vec2 uv=vUv+vec2(cos(a),sin(a))*r/res;
      float d=dist(uv), c=coc(d); if(d>d0) c=min(c,c0*1.5+.5); float k=smoothstep(r-1.,r+1.,c);
      vec4 s=texture2D(tC,uv); s.rgb=min(s.rgb,vec3(12.)); acc+=s*k; w+=k; }
    gl_FragColor=acc/w; }`);
  // the lens pass is noisy on purpose; settle it where the blur is wide
  const settle = mat(/* glsl */`void main(){ vec4 a=vec4(0.); float w=0.; float m=coc(dist(vUv)); for(int i=0;i<8;i++){ float a=float(i)*.785; m=max(m,coc(dist(vUv+vec2(cos(a),sin(a))*res.y*.008/res))); } float r=clamp(m*.3,0.,1.5);
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float k=(x==0&&y==0)?1.6:1.; a+=texture2D(tC,vUv+vec2(x,y)*r/res)*k; w+=k; } gl_FragColor=a/w; }`);
  const bright = mat('void main(){ vec3 c=texture2D(tC,vUv).rgb; gl_FragColor=vec4(min(max(c-.9,0.),vec3(6.))*(1.-mistAt(vUv)),1.); }');
  const blur = mat('uniform vec2 uDir; void main(){ vec3 a=vec3(0.); float w=0.; for(int i=-10;i<=10;i++){ float k=exp(-float(i*i)/40.); a+=texture2D(tC,vUv+uDir*float(i)/res*4.).rgb*k; w+=k; } gl_FragColor=vec4(a/w,1.); }');

  // per character cell: colour with the pale mist taken back out, then the lean of the grass
  const cellMat = mat(/* glsl */`void main(){ vec2 c0=floor(gl_FragCoord.xy); vec3 c=vec3(0.),mx=vec3(0.); float n=0., mist=0., here=0.;
    for(int y=0;y<3;y++) for(int x=0;x<3;x++){ vec2 uv=(c0+(vec2(x,y)+.5)/3.)*CELL*uScale/res; vec4 t=texture2D(tC,uv); vec3 s=t.rgb; float f=min(mistAt(uv),.97)*(1.-t.a);
      s=max(s-uMistLin*f,0.)/(1.-f)*smoothstep(.72,.25,f); s=max(s-max(s.b-.4*s.g,0.)*1.67*step(.06,f),0.); s=min(s,vec3(1.6));
      if(t.a<.34){ c+=s; mx=max(mx,s); n++; mist+=mistAt(uv); if(x==1&&y==1) here=1.; } }   // solid things are not drawn in strokes: keep their colour and distance out
    gl_FragColor=n<1.?vec4(-1.,0.,0.,0.):vec4(mix(c/n,mx,.35),here>0.?mistAt((c0+.5)*CELL*uScale/res):mist/n); }`);
  const dirMat = mat(/* glsl */`void main(){ vec2 c0=floor(gl_FragCoord.xy); vec3 T=vec3(0.);
    for(int y=0;y<3;y++) for(int x=0;x<3;x++){ vec4 t=texture2D(tC,(c0+(vec2(x,y)+.5)/3.)*CELL*uScale/res);
      if(t.a>.01&&t.a<.31){ float a=(t.a-.02)/.28*6.2831853, w=.05+luma(t.rgb); T+=vec3(cos(a),sin(a),1.)*w; } }   // doubled angle; bright blades lead
    gl_FragColor=vec4(T,1.); }`);

  const finish = mat(/* glsl */`uniform vec3 uReveal; uniform float uFade,uGrass;
    void main(){
      vec4 raw=texture2D(tC,vUv); vec3 real=toS(film((raw.rgb+texture2D(tB,vUv).rgb*.35)*uExposure)); float mask=smoothstep(.35,.75,raw.a);
      vec2 fc=gl_FragCoord.xy/(CELL*uScale), cl=floor(fc), f=(fract(fc)-.5)*CELL, asp=vec2(res.x/res.y,1.);
      // wipe: a ragged ring that grows from the kaleidoscope
      vec2 cp=(cl+.5)*CELL*uScale/res; float d=length((cp-uReveal.xy)*asp); float rag=(vnoise(cp*asp*5.)-.5)*.13+(hash(cl)-.5)*.03;
      float k=clamp((uReveal.z-d-rag)/.24,0.,1.); if(uReveal.z<=0.) k=0.;
      vec3 o=real; float m0=mistAt(vUv);
      if(k<1.){
        vec4 c=texture2D(tCell,(cl+.5)/uGrid); float mist=c.a; if(c.r<0.){ mask=1.; c.r=0.; }   // no grass in this cell: show what is there
        vec3 T=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) T+=texture2D(tDir,(cl+.5+vec2(x,y))/uGrid).xyz*exp(-float(x*x+y*y)*.5);
        float coh=length(T.xy)/max(T.z,1e-5), th=.5*atan(T.y,T.x); th=floor(th/(3.14159265/12.)+.5)*(3.14159265/12.);
        vec3 g3=film(pow(c.rgb*uExposure*1.62*vec3(.84,1.02,.88),vec3(1.5))); vec2 dr=vec2(cos(th),sin(th)); float v=pow(luma(g3),.62);
        float len=mix(.5,3.,smoothstep(.05,.45,v))*mix(.12,1.,smoothstep(.05,.4,coh)), wd=mix(.4,1.05,smoothstep(.1,.85,v));
        float sd=length(vec2(max(abs(dot(f,dr))-len,0.),dot(f,vec2(-dr.y,dr.x))))-wd, m=1.-smoothstep(-.5/uScale,.5/uScale,sd);
        vec3 s=toS(g3); // dusk grade: cool deep shadow, sage in the middle, pale gold only where the light catches
        float sl=luma(s); vec3 dusk=mix(vec3(.030,.095,.080),vec3(.255,.380,.215),smoothstep(0.,.48,sl)); dusk=mix(dusk,vec3(.86,.83,.58),smoothstep(.36,.92,sl)); s=mix(s,dusk,.62);
        vec3 ink=s*min(1.45,.96/max(max(s.r,s.g),.01))+.02; ink=mix(ink,vec3(luma(ink))*vec3(.98,1.,.78),.22*smoothstep(.7,1.,luma(ink)));
        vec3 under=mix(uDark,s*.52,.86);
        ink+=vec3(1.,.9,.6)*.6*smoothstep(0.,.25,k);                                            // strokes catch light just before they turn
        float keep=step(hash(cl+3.),1.-mist); vec3 g=mix(under,ink,m); g=mix(g,uDark,mist*mist); g=mix(mix(uDark,under,1.-mist),g,keep); g=mix(uDark*.6,g,uGrass);
        float fg=min(m0,.97)*step(4.,dist(vUv)); vec3 solid=toS(film((max(raw.rgb-uMistLin*fg,0.)/(1.-fg)+texture2D(tB,vUv).rgb*.35)*uExposure)); g=mix(g,solid,mask);
        float tile=k*2.1-abs(f.x)/CELL.x-abs(f.y)/CELL.y; o=mix(g,real,smoothstep(-.06,.06,tile)*step(.001,k)); }   // each cell opens as a small diamond
      vec2 q=vUv-.5; o*=1.-.28*smoothstep(.25,.85,length(q*vec2(1.,.85)))*(1.-m0*step(.5,k));
      o+=(hash(gl_FragCoord.xy+fract(uTime)*91.)-.5)*.022;
      gl_FragColor=vec4(mix(uDark,o,uFade),1.); }`);

  // Three mirrors in a triangle, as in a real scope. Light is folded back into the open
  // triangle, losing a little at each bounce. Tapered mirrors make the field curve away like
  // a ball (uCurve). Widening the triangle (uMirror) walks us out of the tube: the mirrors
  // leave the frame evenly on all sides and the plain view is what was in the middle all along.
  const mirrors = mat(/* glsl */`uniform sampler2D tThrough,tGlint; uniform float uMirror,uCurve,uSpin,uLight,uReach,uRosette;
    // the light beyond the glass: soft, coloured, never bare white
    vec3 daylight(vec2 q){ float a=vnoise(q*4.2+vec2(uTime*.16,3.)), b=vnoise(q*3.3+vec2(7.,uTime*.13)), d=vnoise(q*5.1+vec2(uTime*.11,15.));
      vec3 c=mix(vec3(1.,.82,.60),vec3(.96,.58,.64),smoothstep(.35,.70,a)); c=mix(c,vec3(.42,.78,.88),smoothstep(.42,.72,b)); c=mix(c,vec3(1.,.95,.90),smoothstep(.50,.86,d)*.85); return pow(c,vec3(1.7))*(1.18-.95*length(q)); }
    void main(){ vec2 asp=vec2(res.x/res.y,1.), p=(vUv-.5)*asp; float r=length(p), x=r*uCurve; 
      float ball=uCurve>.002?1.-smoothstep(.975,1.,x):1.; vec2 q=uCurve>.002&&r>1e-5?p/r*asin(min(x,.9999))/uCurve:p;
      // the rosette where six triangles meet sits dead centre; on the way out we drift to the open middle
      float tv=uSpin+2.6179939; q+=uRosette*2.*uMirror*vec2(cos(tv),sin(tv));
      float n=0., seam=1e3; vec2 slack=vec2(0.);
      for(int j=0;j<14;j++){ bool hit=false; for(int i=0;i<3;i++){ float t=uSpin+1.5707963+float(i)*2.0943951; vec2 m=vec2(cos(t),sin(t)); float d=dot(q,m)-uMirror; 
          if(d>0.){ q-=2.*d*m; slack+=m.yx*.0016; n+=1.; hit=true; } } if(!hit) break; }
      for(int i=0;i<3;i++){ float t=uSpin+1.5707963+float(i)*2.0943951; seam=min(seam,uMirror-dot(q,vec2(cos(t),sin(t)))); }
      float lod=.2+n*.38; vec2 g=(q+slack*(1.-uLight))/uReach*.5+.5;    // mirrors are never quite true
      vec3 T=textureLod(tThrough,g,lod).rgb, S=textureLod(tGlint,g,lod).rgb+textureLod(tGlint,g,4.5).rgb*.35;
      // the meadow opens from the middle, like a pupil; glass thins just behind its edge, so none is left as a stain
      float here=smoothstep(0.,1.,uLight*2.3-r*1.15), thin=smoothstep(.15,1.15,uLight*2.6-r*1.15); T=mix(T,vec3(1.),thin); S*=1.-thin;
      vec2 uv=1.-abs(1.-mod(q/asp+.5,2.)); vec3 field=texture2D(tC,uv).rgb;
      vec3 lit=film(daylight(q)*(pow(T,vec3(.64))+.02)*1.62+S*.40); lit=mix(lit,lit*lit*(3.-2.*lit),.35); lit=mix(vec3(luma(lit)),lit,1.16); vec3 c=mix(lit,field*pow(T,vec3(.5))+S*.3,here);
      vec3 bloom=textureLod(tThrough,g,5.).rgb; c+=bloom*.05*(1.-uLight);
      c*=pow(vec3(.885,.90,.895),vec3(n)); 
      float edge=1.-.13*exp(-seam*res.y/(1.1*uScale))*step(uMirror,2.); c*=edge;
      float turn=sqrt(max(1.-x*x,0.)); if(uCurve>.002) c*=mix(1.,pow(turn,.75),smoothstep(.0,.6,uCurve));
      float near=smoothstep(.9,2.2,uMirror); c=mix(c,c*(1.-.30*smoothstep(.35,1.05,r)),1.-near);
      c+=(hash(gl_FragCoord.xy+fract(uTime)*91.)-.5)*.018*(1.-uLight);
      gl_FragColor=vec4(c*ball,1.); }`);

  // the filmed eye that opens the piece. The screen reflected in the pupil turns into the
  // kaleidoscope, its colours fall on the skin, and the camera goes in through it.
  // Lengths are in heights of the video frame. uLens = where we look, zoom, how far the rim has opened.
  const eye = mat(/* glsl */`varying vec3 vGlow; uniform float uBall; uniform vec4 uLens,uSpot; uniform float uWake; uniform sampler2D tEye;
    vec3 plate(vec2 q, float lod){ vec2 uv=clamp(q/vec2(16./9.,1.)+.5,vec2(.002),vec2(.998)); return textureLod(tEye,uv,lod).rgb; }
    vec3 grade(vec3 c){ c=max(c-vec3(.045,.045,.055),0.)*1.08; float l=luma(c); c=mix(vec3(l)*vec3(.84,1.04,1.04),c,.72); c=pow(c,vec3(1.22))*1.55; return c/(1.+c*.22); }
    vec3 glass(vec2 p){ vec2 u=p/vec2(res.x/res.y,1.)+.5; return texture2D(tC,clamp(u,0.,1.)).rgb*step(abs(u.x-.5),.5)*step(abs(u.y-.5),.5); }
    void main(){
      vec2 asp=vec2(res.x/res.y,1.), p=(vUv-.5)*asp; float fit=max(1.,asp.x*9./16.), z=uLens.z;
      float zz=z*.47/uBall, into=smoothstep(1.8,5.5,zz), cover=mix(fit,1.,into); vec2 q=uLens.xy+p*cover/z;
      vec2 d=q-uSpot.xy; float a=-.17*(1.-into); vec2 e=mat2(cos(a),sin(a),-sin(a),cos(a))*d; e.x/=mix(.88,1.,into);
      float R=uSpot.z, r=length(e)/R, k=uSpot.w;
      // blur grows with distance from the reflection as we close in, like a macro lens
      float lod=clamp(log2(max(zz,1.))*.55+into*2.2*smoothstep(.8,3.,r),0.,5.);
      vec3 c=grade(plate(q,lod)); vec2 lamps=(d-vec2(.002,.080))/vec2(.078,.046); c*=1.-.96*k*(1.-smoothstep(.6,1.15,length(lamps)));   // the room lights above it go out
      float lum=luma(c);
      // light from the pattern falling on the skin
      vec3 glow=vGlow;
      float far=length(d); c+=glow*(lum*2.3+.018)*k*(exp(-far*far*26.)*1.1+.18);
      // the reflection itself: bent by the cornea, soft at the rim, light laid over the dark pupil
      float open=uLens.w, m=1.-smoothstep(mix(.62,.96,into)*open,1.04*open,r);
      vec2 s=e/R*uBall*(1.+.22*(1.-into)*(r*r-.5)); vec3 g=vec3(0.);
      // out of focus and slightly colour-split at first; the focus is pulled on to it as we move in
      float soft=.075*(1.-smoothstep(1.35,3.6,zz)); if(r<1.06*uLens.w&&k>0.) for(int i=0;i<14;i++){ float t=float(i)*2.39996+ign(gl_FragCoord.xy)*6.283; vec2 o=vec2(cos(t),sin(t))*sqrt((float(i)+.5)/14.)*soft; g+=vec3(glass(s*(1.+soft*.35)+o).r,glass(s+o).g,glass(s*(1.-soft*.35)+o).b); } g/=14.; g=mix(g,g*g*1.9,smoothstep(0.,.05,soft)*.8);
      float sheen=.5+.5*smoothstep(1.1,.1,length(e/R-vec2(-.25,.35)));
      vec3 refl=g*mix(vec3(.92,1.02,1.18)*1.12*sheen,vec3(1.),smoothstep(1.4,4.,zz))+glow*.10*(1.-into);
      c*=1.-.97*k*(1.-smoothstep(.98,1.28,r/max(open,1.)));                                        // the old reflection fades out of the pupil
      c=mix(c,c*.10+refl,m*k);
      c+=glow*.35*k*(1.-into)*exp(-pow((r-1.)*3.2,2.))*.35;
      float done=smoothstep(2.4,4.6,open); vec2 v=vUv-.5;
      c*=1.-(1.-done)*.75*smoothstep(.28,.80,length(v*vec2(.95,1.)));
      c=mix(c,texture2D(tC,vUv).rgb,done); c+=(hash(gl_FragCoord.xy+fract(uTime)*91.)-.5)*.030*(1.-done);
      gl_FragColor=vec4(mix(uDark*.3,c,uWake),1.); }`);

  // its average colour is the same for the whole picture, so take it once per corner
  eye.vertexShader = /* glsl */`varying vec2 vUv; varying vec3 vGlow; uniform sampler2D tC; uniform vec2 res; uniform float uBall;
    void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); vGlow=vec3(0.);
      for(int i=0;i<10;i++){ float t=float(i)*2.4; vGlow+=texture2D(tC,vec2(cos(t),sin(t))*(.17+.072*float(i))*uBall/vec2(res.x/res.y,1.)+.5).rgb; }
      vGlow/=10.; vGlow*=.55/max(dot(vGlow,vec3(.2126,.7152,.0722)),.12); }`;

  const pass = (m, src, dst) => { U.tC.value = src; quad.material = m; renderer.setRenderTarget(dst); renderer.render(qs, cam); };
  const glow = (x, y, s, d) => { U.uDir.value.set(x, y); pass(blur, s.texture, d); };
  return {
    target: scene, U,
    // below this height (stage units, -1 for none) the ground will cover the picture: do not work on it
    cut(line) { const f = Math.max(0, line + 0.5 - 0.02); for (const t of [scene, ping, lens, b1, b2, cell, dir, flat]) { t.scissorTest = f > 0; t.scissor.set(0, Math.floor(f * t.height), t.width, t.height); } const s = renderer.getSize(new THREE.Vector2()); renderer.setScissorTest(f > 0); renderer.setScissor(0, Math.floor(f * s.y), s.x, s.y); },
    // field: the meadow is in the picture. glass: the pattern is.
    render(camera, field, glass) {
      U.uNear.value = camera.near; U.uFar.value = camera.far;
      const folded = U.uMirror.value < 3.5, looking = U.uLens.value.w < 4.6;
      if (field) {
        if (U.uShutter.value > 0) { pass(motion, scene.texture, lens); pass(lensMat, lens.texture, ping); } else pass(lensMat, scene.texture, ping);
        pass(settle, ping.texture, lens);
        pass(bright, lens.texture, b1); glow(1, 0, b1, b2); glow(0, 1, b2, b1); glow(2.2, 0, b1, b2); glow(0, 2.2, b2, b1);
        if (U.uReveal.value.z < 2.4 && U.uGrass.value > 0) { pass(cellMat, lens.texture, cell); pass(dirMat, lens.texture, dir); }
        pass(finish, lens.texture, folded ? flat : null);
        motes.u.tD.value = scene.depthTexture; motes.u.uFocus.value = U.uFocus.value; motes.u.uNF.value.set(camera.near, camera.far); motes.u.uAperture.value = Math.max(2.5, U.uAperture.value); renderer.render(motes.scene, camera);
      }
      if (folded && glass) pass(mirrors, flat.texture, looking ? iris : null);
      if (looking) pass(eye, iris.texture, null);
    },
    dispose() { for (const t of [scene, ping, lens, b1, b2, cell, dir, flat, iris]) t.dispose(); scene.depthTexture.dispose(); },
  };
}
