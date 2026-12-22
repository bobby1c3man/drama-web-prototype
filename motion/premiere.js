// Premiere's motion, one film: a glass D turns in the crossed beams and opens on the page, the lock drops every light but the one on a glass star that then flies to the paywall, the unlock is opening night (beams, camera flashes, and gold), and headlines catch the light as they come in. The glass is ray traced here, in one small WebGL2 shader; without it the moments fall back to pictures or to a plain cut.
import { LOGO, logoStrokes } from '../core/opener.js';

const D_ART = 'assets/illustrations/logo-d-red.webp';
const GOLD = ['#FFE9A8', '#F6C95B', '#D9962B', '#FFF6D8', '#FFD98A'];
const mix = (a, b, k) => a + (b - a) * k;
const mix2 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)];
const span = (p, a, b) => Math.min(1, Math.max(0, (p - a) / (b - a))); // where p stands between a and b, 0 to 1
const smooth = (t) => t * t * (3 - 2 * t);

// ---------- the glass and the lights ----------

const FRAG = `
precision highp float;
uniform vec2 R; uniform float T; uniform sampler2D F;
uniform vec3 uO; uniform vec2 uRot; uniform float uTube,uGlass,uDark,uKey,uRake,uW,uHaze,uOpen; uniform vec3 uFlare;
uniform vec4 uB[5]; uniform float uI[5]; uniform vec3 uP[4];
const vec3 WARM=vec3(1.,.86,.72), RED=vec3(.90,.05,.13);
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float haze(vec2 p){ return .55*noise(p*2.1+vec2(T*.10,-T*.16))+.30*noise(p*4.7+vec2(-T*.12,-T*.2))+.15*noise(p*10.+T*.2); }
// One beam: x the shaft through the haze, y the pool of light where it lands.
vec2 beam(vec2 p,vec4 b,float w){ vec2 o=(b.xy-.5)*vec2(R.x/R.y,1.),a=(b.zw-.5)*vec2(R.x/R.y,1.); vec2 ax=a-o; float L=length(ax); ax/=L; vec2 d=p-o; float r=dot(d,ax),k=abs(d.x*ax.y-d.y*ax.x);
  float ww=w*(.07+max(r,0.)/L*.93); float e=k/ww; float shaft=(exp(-e*e*1.9)*.62+smoothstep(1.,.72,e)*.38)*smoothstep(0.,.06,r)*(1.-smoothstep(L*.92,L*1.30,r))*mix(2.1,.60,clamp(r/L,0.,1.));
  vec2 q=p-a; float al=dot(q,ax),ac=q.x*ax.y-q.y*ax.x; float pool=1.-smoothstep(.55,1.08,length(vec2(ac/w,al/(w*1.04)))); return vec2(shaft,pool); }
vec2 lights(vec2 p){ vec2 s=vec2(0.); for(int i=0;i<5;i++){ if(uI[i]<.004) continue; vec2 b=beam(p,uB[i],uW)*uI[i]; s.x+=b.x; s.y=max(s.y,b.y); } return s; }
float fld(vec2 p){ return texture2D(F,p/3.+.5).r; }
float bic(vec2 p){ vec2 u=(p/3.+.5)*160.-.5; vec2 i=floor(u),f=u-i; vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3; vec2 g0=w0+w1,g1=w2+w3; vec2 a=(i-.5+w1/g0)/160.,b=(i+1.5+w3/g1)/160.;
  return g0.y*(g0.x*texture2D(F,a+vec2(0.)).r+g1.x*texture2D(F,vec2(b.x,a.y)).r)+g1.y*(g0.x*texture2D(F,vec2(a.x,b.y)).r+g1.x*texture2D(F,b).r); }
float map(vec3 p){ return sqrt(max(fld(p.xy),0.)+p.z*p.z)-uTube; }
vec3 nrm(vec3 p){ float e=.022; return normalize(vec3((bic(p.xy+vec2(e,0.))-bic(p.xy-vec2(e,0.)))/(4.*e),(bic(p.xy+vec2(0.,e))-bic(p.xy-vec2(0.,e)))/(4.*e),p.z+1e-4)); }
mat3 rot(vec2 a){ float c=cos(a.x),s=sin(a.x),d=cos(a.y),e=sin(a.y); return mat3(c,0.,s, 0.,1.,0., -s,0.,c)*mat3(1.,0.,0., 0.,d,-e, 0.,e,d); }
// The room the glass reflects: two tall lamps that rake across, a lamp from above, red walls.
vec3 room(vec3 d){ float az=atan(d.x,d.z); vec3 c=vec3(.010,.002,.005); float tall=smoothstep(-.80,-.2,d.y)*smoothstep(1.,.6,d.y);
  float s=smoothstep(.17,.09,abs(az-uRake))+.7*smoothstep(.07,.03,abs(az-uRake+.40))+.5*smoothstep(.05,.02,abs(az-uRake-.36)); c+=WARM*s*tall*5.6*uKey;
  c+=WARM*smoothstep(.70,.80,d.y)*smoothstep(.99,.90,d.y)*2.6*uKey; c+=vec3(1.,.34,.55)*smoothstep(.72,.97,abs(d.x))*(.30+.9*uKey)*(.55+.45*d.y); c+=vec3(.60,.62,1.)*smoothstep(.80,.99,-d.x)*.8*uKey; c+=RED*smoothstep(.25,.95,-d.y)*1.1*(.25+uKey); return c; }
void main(){ vec2 p=(gl_FragCoord.xy-.5*R)/R.y; vec2 l=lights(p); float hb=haze(p); float hz=.22+2.5*hb*hb*uHaze; float shaft=1.-exp(-l.x*hz*1.05);
  vec3 col=vec3(1.,.90,.90)*shaft*shaft*.62+RED*(shaft*.30+min(l.y,1.)*.05); float al=uDark*(1.-min(l.y,1.)*.94*uOpen)*(1.-shaft*.22*uOpen);
  // dust that crosses the light
  vec2 g=p*13.+vec2(T*.12,-T*.22); vec2 id=floor(g); float dust=smoothstep(.055,.0,length(fract(g)-.5-(vec2(hash(id),hash(id+7.))-.5)*.7))*step(.70,hash(id+3.)); col+=WARM*dust*min(l.x,1.4)*.55;
  if(uGlass>.003){ vec2 c=(uO.xy-.5)*vec2(R.x/R.y,1.); vec2 q=(p-c)/uO.z; float glow=exp(-dot(q,q)*1.1); col+=RED*glow*.13*uKey*uGlass; al=max(al,al*(1.-glow*.2));
    if(abs(q.x)<1.55&&abs(q.y)<1.5){ mat3 M=rot(uRot); vec3 ro=vec3(0.,0.,5.)*M, rd=normalize(vec3(q,-5.))*M; float iz=1./(abs(rd.z)<1e-3?1e-3:rd.z); float ta=(-uTube-ro.z)*iz,tb=(uTube-ro.z)*iz; float t=max(min(ta,tb),3.2),te=min(max(ta,tb),6.8); float px=1.6/(R.y*uO.z),mn=1e3,mt=t; bool hit=false;
      for(int i=0;i<44;i++){ float f=map(ro+rd*t); if(f<mn){ mn=f; mt=t; } if(f<.0022){ hit=true; break; } t+=max(f*.85,.004); if(t>te) break; }
      float cov=hit?1.:1.-smoothstep(0.,px,mn);
      if(cov>.01){ vec3 h=ro+rd*(hit?t:mt),n=nrm(h); float nv=clamp(-dot(n,rd),0.,1.); float fr=.06+.94*pow(1.-nv,3.4); vec3 rf=M*reflect(rd,n);
        vec3 rr=refract(rd,n,.72); float s=.03; for(int i=0;i<14;i++){ float f=map(h+rr*s); if(f>-.001) break; s+=max(-f,.012); } vec3 n2=-nrm(h+rr*s); vec3 ex=normalize(rr+n2*.10-n2*dot(rr,n2)*.28);
        vec3 a=M*normalize(ex+n2*.05),b=M*normalize(ex+n2*.13),d=M*normalize(ex+n2*.21); vec2 b1=c+(q+a.xy*.9)*uO.z; vec2 L2=lights(b1); vec3 back=WARM*(1.-exp(-L2.x*.9))*.40+RED*min(L2.y,1.)*.05;
        vec3 th=vec3(room(a).r,room(b).g,room(d).b)*.85+back; vec3 tint=exp(-s*vec3(.20,2.6,1.55)*.13/uTube)*vec3(1.05,.92,.96); float rim=pow(1.-nv,2.2); vec3 gl=th*tint+RED*(.06+.34*rim)*uKey+vec3(1.,.40,.60)*.05*(uTube/.118)*uKey*(1.-rim);
        gl=mix(gl,room(rf)*1.3,fr); vec3 L=normalize(vec3(-.55,.62,.56)),K=normalize(vec3(.62,.58,.52)); gl+=WARM*uKey*(pow(max(dot(rf,L),0.),260.)*6.+pow(max(dot(rf,K),0.),160.)*3.);
        col=mix(col,gl,cov*uGlass); al=max(al,cov*uGlass); } } }
  // the glint: a long flat streak and a small star
  if(uFlare.z>.003){ vec2 q=p-(uFlare.xy-.5)*vec2(R.x/R.y,1.); float r=length(q); col+=uFlare.z*(vec3(1.,.72,.66)*exp(-abs(q.y)*150.)*exp(-abs(q.x)*3.4)*.85+WARM*exp(-abs(q.x)*170.)*exp(-abs(q.y)*13.)*.5+WARM*exp(-r*38.)*1.3+RED*exp(-r*7.)*.30); }
  // camera flashes in the crowd
  for(int i=0;i<4;i++){ if(uP[i].z<.01) continue; vec2 q=p-(uP[i].xy-.5)*vec2(R.x/R.y,1.); float r=length(q); col+=uP[i].z*(vec3(.92,.96,1.)*(exp(-r*46.)*1.8+exp(-abs(q.x)*160.)*exp(-abs(q.y)*20.)*.6+exp(-abs(q.y)*160.)*exp(-abs(q.x)*12.)*.7)+vec3(.8,.75,.9)*exp(-r*9.)*.16); }
  col=1.-exp(-col*1.35); col+=(hash(gl_FragCoord.xy+T)-.5)/230.; col=clamp(col,0.,1.);
  // the alpha is never under the color: Safari wraps a premultiplied color that is brighter than its alpha into greens
  al=clamp(max(al,max(col.r,max(col.g,col.b))),0.,1.); gl_FragColor=vec4(col,al); }`;

const N = 160; // the field's side: the squared distance to the shape's spine, over -1.5 to 1.5
const fields = {};
/** The D as a tube along the logo's own stroke. */
function dField() {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', LOGO.d);
  const L = path.getTotalLength(), pts = [];
  for (let i = 0; i <= 150; i++) { const q = path.getPointAtLength((L * i) / 150); pts.push((q.x - 422) / 372, (404 - q.y) / 372); }
  return (x, y) => { let m = 9; for (let i = 0; i < pts.length - 2; i += 2) { const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2] - ax, by = pts[i + 3] - ay, px = x - ax, py = y - ay; const k = Math.min(1, Math.max(0, (px * bx + py * by) / (bx * bx + by * by + 1e-9))); const dx = px - bx * k, dy = py - by * k, d = dx * dx + dy * dy; if (d < m) m = d; } return m; };
}
/** The star: five soft arms that swell into one body, as the house's glass star. */
function starField(tube) {
  const arms = [0, 1, 2, 3, 4].map((i) => { const a = Math.PI / 2 + (i * Math.PI * 2) / 5; return [Math.cos(a), Math.sin(a)]; });
  return (x, y) => { let s = 0; for (const [cx, cy] of arms) { const k = Math.min(0.86, Math.max(0, x * cx + y * cy)); const d = Math.hypot(x - cx * k, y - cy * k) - (0.40 - 0.36 * k); s += Math.exp(-d * 13); } const e = Math.max(0, -Math.log(s) / 13 + tube); return e * e; };
}
const SHAPES = { d: { tube: 0.118, make: dField }, star: { tube: 0.30, make: () => starField(0.30) } };
function field(shape) {
  if (fields[shape]) return fields[shape];
  const f = SHAPES[shape].make(), a = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) a[j * N + i] = f(((i + 0.5) / N - 0.5) * 3, ((j + 0.5) / N - 0.5) * 3);
  return (fields[shape] = a);
}

// The glass never turns past about 55 degrees: seen from the side, a star or the D is only an upright rod, and stops reading as itself.
const REST = { uO: [0.5, 0.5, 0.2], uRot: [0, 0], uGlass: 0, uDark: 1, uKey: 1, uRake: 0, uW: 0.2, uHaze: 1, uOpen: 1, uFlare: [0, 0, 0], uB: new Array(20).fill(0.5), uI: [0, 0, 0, 0, 0], uP: new Array(12).fill(0) };

/** The lights over host: { set(uniforms), ready, freeze(), stop() }, or null where the browser has no WebGL2. Places run 0 to 1 with y up; beams are [from x, from y, to x, to y]. */
let spare = null; // one made ready ahead of the lock, so its star is there the moment the beam strikes
function make(api, shape) {
  const canvas = api.h('canvas', { class: 'm-scene', 'aria-hidden': 'true' });
  let gl = null;
  try { gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }); } catch { gl = null; }
  if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const prog = gl.createProgram(), fs = sh(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); gl.attachShader(prog, fs); gl.linkProgram(prog);
  return { shape, canvas, gl, prog, fs, par: gl.getExtension('KHR_parallel_shader_compile') };
}
/** Compile and measure in a quiet moment; the lock on the same screen takes it. */
function warm(api, shape) {
  if (spare) return;
  spare = make(api, shape);
  const mine = spare;
  if (mine) { field(shape); api.signal.addEventListener('abort', () => { if (spare === mine) { spare = null; const x = mine.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } }, { once: true }); }
}
function night(host, api, shape, params = {}) {
  const ready0 = spare && spare.shape === shape && !spare.gl.isContextLost() ? spare : null;
  if (ready0) spare = null;
  const made = ready0 || make(api, shape);
  if (!made) return null;
  const { canvas, gl, prog, fs, par } = made;
  const val = { ...REST, uTube: SHAPES[shape].tube, ...params };
  let loc = null, dead = false, first = null, on = true;
  const ready = new Promise((r) => { first = r; });
  const guard = setTimeout(() => { if (!loc) { dead = true; first(false); } }, 900);
  const size = () => { const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight, k = Math.min(api.maxDpr(), 1.5) * Math.min(1, Math.sqrt(1.5e6 / (w * h * Math.min(api.maxDpr(), 1.5) ** 2))); canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); };
  function start() {
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('[motion] the glass did not compile:', gl.getShaderInfoLog(fs)); dead = true; first(false); return; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, N, N, 0, gl.RED, gl.FLOAT, field(shape));
    for (const [k, v] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[v]);
    loc = {}; for (const k of ['R', 'T', 'F', 'uTube', ...Object.keys(REST)]) loc[k] = gl.getUniformLocation(prog, k);
    size();
  }
  const draw = (t) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(loc.R, canvas.width, canvas.height); gl.uniform1f(loc.T, t % 500); gl.uniform1i(loc.F, 0);
    for (const k of ['uTube', 'uGlass', 'uDark', 'uKey', 'uRake', 'uW', 'uHaze', 'uOpen']) gl.uniform1f(loc[k], val[k]);
    gl.uniform2fv(loc.uRot, val.uRot); gl.uniform3fv(loc.uO, val.uO); gl.uniform3fv(loc.uFlare, val.uFlare); gl.uniform4fv(loc.uB, val.uB); gl.uniform1fv(loc.uI, val.uI); gl.uniform3fv(loc.uP, val.uP);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  host.append(canvas);
  const stopFrame = api.onFrame((dt, t) => {
    if (dead || !canvas.isConnected) { stop(); return; }
    if (!loc) { if (par && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) return; start(); if (!loc) return; }
    draw(t); clearTimeout(guard); first(true);
  }, { signal: api.signal });
  function stop() { if (!on) return; on = false; clearTimeout(guard); first(false); stopFrame(); canvas.remove(); setTimeout(() => { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }, 1500); }
  if (api.signal) api.signal.addEventListener('abort', stop, { once: true });
  return { set: (p) => Object.assign(val, p), ready, stop, freeze: stopFrame, canvas };
}

// ---------- 1. the opening: the light finds the glass D, it turns, and we go through it ----------

const opener = {
  play(root, api) {
    const { h, signal } = api;
    root.style.background = '#060203';
    const phone = api.isPhone();
    const ar = innerWidth / innerHeight;
    const half = phone ? 0.40 * ar : 0.27; // the D's half size, in window heights
    const at = [0.5, phone ? 0.56 : 0.555];
    const word = logoStrokes({ width: phone ? 132 : 168, color: '#FFFFFF', stroke: 56 });
    word.el.style.cssText = `position:absolute;left:50%;top:${((1 - at[1] + half * 1.12) * 100 + (phone ? 2 : 1)).toFixed(1)}%;margin-left:-${phone ? 66 : 84}px;opacity:0`;
    root.append(word.el);
    const s = night(root, api, 'd', { uGlass: 0, uO: [...at, half], uW: half * 1.25 });
    if (s) root.append(word.el); // above the light
    const fallback = async () => { // no WebGL2: the picture of the glass D, a glint, and out
      const img = h('img', { src: D_ART, alt: '', style: `position:absolute;left:50%;top:44%;width:${phone ? 260 : 420}px;height:${phone ? 260 : 420}px;margin:-${phone ? 130 : 210}px` });
      root.append(img);
      await api.tween(900, (p, k) => { img.style.transform = `perspective(900px) rotateY(${-100 * (1 - k)}deg)`; img.style.opacity = String(Math.min(1, p * 3)); }, { signal });
    };
    const finished = (async () => {
      if (!s || !(await s.ready)) { if (!signal.aborted) await fallback(); return; }
      const L = [-0.06, 1.10], Rr = [1.06, 1.10], top = [0.5, 1.25];
      const l1 = [[0.10, 0.70], [0.74, 0.36], [0.44, 0.60], at], l2 = [[0.94, 0.30], [0.24, 0.62], [0.58, 0.50], at];
      const along = (l, k) => { const x = k * (l.length - 1), i = Math.min(l.length - 2, Math.floor(x)); return mix2(l[i], l[i + 1], smooth(x - i)); };
      // 0 to 1.62 s: one clock for everything, so the turn, the beams, and the raking light stay one move
      await api.tween(1620, (p) => {
        const ms = p * 1620;
        const find = 1 - (1 - span(ms, 0, 980)) ** 1.7;
        const a = along(l1, find), b = along(l2, find);
        const turn = 1 - (1 - span(ms, 120, 1420)) ** 2.6;
        const third = smooth(span(ms, 900, 1120));
        const hot = span(ms, 1020, 1130) * (1 - smooth(span(ms, 1130, 1600)));
        s.set({
          uB: [...L, ...a, ...Rr, ...b, ...top, ...at, 0, 0, 0, 0, 0, 0, 0, 0],
          uI: [Math.min(1, ms / 160), Math.min(1, Math.max(0, ms - 110) / 180), third * 0.9, 0, 0],
          uGlass: smooth(span(ms, 60, 420)), uKey: 0.16 + 0.34 * smooth(span(ms, 200, 900)) + 0.62 * third,
          uRot: [-1.10 * (1 - turn) + 0.10 * Math.sin(ms / 900), 0.16 * (1 - turn)], uRake: -1.5 + 2.5 * smooth(span(ms, 380, 1620)),
          uO: [...at, half * (0.90 + 0.12 * turn)], uFlare: [at[0] - half * 0.52 / ar, at[1] + half * 0.62, hot * 1.15],
        });
        const w = span(ms, 1060, 1420); word.el.style.opacity = String(w); word.el.style.transform = `translateY(${(14 * (1 - api.ease.out(w))).toFixed(1)}px)`;
      }, { signal, easing: (t) => t });
      if (signal.aborted) return;
      root.style.background = 'transparent';
      api.uncover();
      // through the D's own opening, and the beams swing away and open on the page
      await api.tween(700, (p, k) => {
        const z = api.ease.in(Math.min(1, p * 1.25));
        s.set({
          uDark: 1 - smooth(span(p, 0.02, 0.72)), uGlass: 1 - smooth(span(p, 0.30, 0.74)), uKey: 1.12 + 0.5 * z, uRake: 1.0 + p,
          uO: [at[0], at[1] - 0.05 * z, half * (1.02 + 5.2 * z)], uRot: [0.10 * (1 - p) + 0.35 * z, 0], uW: half * (1.25 + 2.6 * k),
          uB: [...L, ...mix2(at, [0.10, 0.30], k), ...Rr, ...mix2(at, [0.90, 0.30], k), ...top, ...at, 0, 0, 0, 0, 0, 0, 0, 0], uI: [1 - k, 1 - k, 0.9 * (1 - k), 0, 0], uFlare: [0, 0, 0],
        });
        word.el.style.opacity = String(1 - span(p, 0, 0.3)); word.el.style.transform = `scale(${1 + 0.5 * z})`;
      }, { signal, easing: api.ease.inOut });
    })();
    return { finished, skip() {} };
  },
};

// ---------- 5. the lock: a held breath ----------

/** Where an element's middle is inside box: 0 to 1 across, and up. */
const place = (el, box) => { const a = el.getBoundingClientRect(), g = box.getBoundingClientRect(); return g.width && a.width ? { at: [(a.left + a.width / 2 - g.left) / g.width, 1 - (a.top + a.height / 2 - g.top) / g.height], size: a.width / g.height, g } : { at: [0.5, 0.7], size: 0.16, g }; };

let gateStar = null; // the traced star, while it hangs in the gate's beam

async function lock(gate, api) {
  const { signal } = api;
  api.beat(1180);
  const bg = gate.querySelector('.pl-gate__bg'), shade = gate.querySelector('.pl-gate__shade'), body = gate.querySelector('.pl-gate__body'), art = gate.querySelector('.pl-gate__art');
  const { at, size, g } = place(art, gate);
  const ar = g.width / (g.height || 1);
  const host = api.layer({ host: gate, signal });
  shade.after(host);
  gate.dataset.lit = '';
  art.style.visibility = 'hidden'; // the traced star stands in for the picture until it leaves for the paywall
  // The house lights drop in two steps (0.18 s and 0.42 s), then the dark holds for a beat before the one beam comes on.
  api.animate(bg, [{ filter: 'blur(0px) saturate(1.1) brightness(1)', transform: 'scale(1)' }, { filter: 'blur(1px) saturate(.75) brightness(.58)', offset: 0.24 }, { filter: 'blur(2px) saturate(.4) brightness(.30)', offset: 0.5 }, { filter: 'blur(9px) saturate(.15) brightness(.5)', transform: 'scale(1.05)' }], { duration: 860, easing: 'linear' }, { signal });
  api.animate(shade, [{ opacity: 0 }, { opacity: 1 }], { duration: 560, easing: 'ease-in' }, { signal });
  [...body.children].forEach((p, i) => { if (p !== art) api.animate(p, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: 780 + i * 60 }, { signal }); });
  const star = size * 0.50;
  const s = night(host, api, 'star', { uOpen: 0.25, uDark: 0, uGlass: 0, uO: [...at, star], uW: size * 0.92, uKey: 0 });
  if (!s || !(await s.ready) || signal.aborted) { art.style.visibility = ''; return; }
  gateStar = { fly() { gateStar = null; api.tween(120, (p) => s.set({ uGlass: 1 - p }), { signal }); } };
  signal.addEventListener('abort', () => { art.style.visibility = ''; gateStar = null; }, { once: true });
  const one = [at[0], 1.34, at[0], at[1] - 0.015];
  await api.tween(1700, (p) => {
    const ms = p * 1700;
    const a = 1 - span(ms, 170, 250), b = 1 - span(ms, 410, 490);
    const strike = span(ms, 600, 660); // the beam strikes, dips once as a cold lamp does, and holds
    const lamp = strike * (1 - 0.35 * Math.exp(-(((ms - 735) / 45) ** 2))) * (1 + 0.25 * Math.exp(-Math.max(0, ms - 780) / 260) * span(ms, 740, 800));
    const turn = 1 - (1 - span(ms, 600, 1300)) ** 2.4;
    const hot = span(ms, 860, 930) * (1 - smooth(span(ms, 930, 1360)));
    s.set({
      uDark: 0.40 * (1 - a) + 0.42 * (1 - b) + 0.12 * strike, uW: size * mix(1.25, 0.92, smooth(span(ms, 600, 1200))),
      uB: [-0.06, 1.12, 0.24, 0.35, 1.06, 1.12, 0.76, 0.35, ...one, 0, 0, 0, 0, 0, 0, 0, 0], uI: [a * 0.55, b * 0.55, lamp, 0, 0],
      ...(gateStar ? { uGlass: smooth(span(ms, 600, 700)) } : {}), uKey: 1.35 * lamp, uRot: [-0.92 * (1 - turn) + 0.12 * Math.sin(ms / 700), 0.12], uRake: -1.3 + 2.0 * smooth(span(ms, 640, 1350)),
      uO: [at[0], at[1] + 0.012 * (1 - turn), star * (0.86 + 0.14 * turn)], uFlare: [at[0] + (star * 0.30) / ar, at[1] + star * 0.55, hot * 0.8],
    });
  }, { signal, easing: (t) => t });
  if (signal.aborted) return;
  // it keeps breathing in the beam for as long as it can be seen
  let t = 1.7;
  const stop = api.onFrame((dt) => { t += dt; s.set({ uRot: [0.12 * Math.sin(t / 0.7) * 2.2, 0.12], uRake: 0.9 + 0.5 * Math.sin(t * 0.9), uO: [at[0], at[1] + 0.006 * Math.sin(t * 1.3), star] }); if (t > 5.2) { stop(); s.freeze(); } }, { signal });
}

// ---------- 6. the paywall: the star leaves its beam and lands on the sheet's edge ----------

async function paywall(el, api) {
  const { signal } = api;
  api.shared.paywall(el, api, { from: 'translate3d(0,96px,0) rotateX(-38deg) scale(.92)', step: 85 });
  await api.unheld(signal);
  const sheet = el.closest('.sheet');
  const art = document.querySelector('.pl-gate:not([hidden]) .pl-gate__art');
  if (signal.aborted || !sheet || !art || typeof sheet.animate !== 'function') return;
  setTimeout(() => { art.style.visibility = ''; }, 800); // behind the sheet by then: closing it finds the gate's own star
  if (gateStar) gateStar.fly();
  const cs = getComputedStyle(sheet, '::before'), w = parseFloat(cs.width) || 104;
  const a = art.getBoundingClientRect();
  try { sheet.animate([{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], { duration: 1000, pseudoElement: '::after' }); } catch { /* the beam is simply there */ }
  const x0 = sheet.offsetLeft + (api.isPhone() ? 0 : -sheet.offsetWidth / 2) + parseFloat(cs.left) + w / 2; // the sheet's resting place, not where the rise has it now
  const y0 = api.isPhone() ? innerHeight - sheet.offsetHeight + parseFloat(cs.top) + w / 2 : (innerHeight - sheet.offsetHeight) / 2 + parseFloat(cs.top) + w / 2;
  const dx = a.left + a.width / 2 - x0, dy = a.top + a.height / 2 - y0, k = a.width / w;
  try {
    const f = sheet.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(0deg)`, opacity: 1 }, { transform: `translate(${dx * 0.42}px, ${dy * 0.55 - 46}px) scale(${(k + 1) / 2 + 0.08}) rotate(-16deg)`, opacity: 1, offset: 0.5 }, { transform: 'none', opacity: 1 }], { duration: 780, easing: 'cubic-bezier(.3,.7,.2,1)', pseudoElement: '::before' });
    signal.addEventListener('abort', () => f.cancel(), { once: true });
    await f.finished.catch(() => {});
  } catch { return; } // no pseudo-element animation here: the skin's own drop plays
  if (!signal.aborted) { const r = sheet.getBoundingClientRect(); api.burst({ x: r.left + parseFloat(cs.left) + w / 2, y: r.top + parseFloat(cs.top) + w * 0.4, kind: 'sparks', count: 16, speed: 300, colors: ['#FFF1C9', '#FFD98A', '#FF8D9A'], signal }); }
}

// ---------- 7. the unlock: opening night ----------

async function unlock(el, api) {
  const { signal } = api;
  api.beat(1980);
  const html = document.documentElement;
  html.dataset.sky = 'under'; // the gold falls behind the welcome sheet, never over its words
  const fallen = setInterval(() => { if (!document.querySelector('.m-sky')) { clearInterval(fallen); delete html.dataset.sky; } }, 3000);
  const host = api.layer({ signal });
  host.style.background = '#060203';
  const ph = api.isPhone(), W = innerWidth, H = innerHeight, ar = W / H;
  const star = ph ? 0.30 * ar : 0.17, at = [0.5, 0.55];
  const s = night(host, api, 'star', { uOpen: 0, uDark: 1, uGlass: 1, uO: [...at, star], uW: star * 1.5, uKey: 1, uB: [0.5, 1.3, ...at, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], uI: [0.9, 0, 0, 0, 0] });
  const ok = s && (await s.ready);
  host.style.background = 'transparent';
  if (!ok || signal.aborted) { host.remove(); return; }
  const gold = () => {
    for (const side of [0, 1]) api.burst({ x: side ? W + 10 : -10, y: H * 0.74, kind: 'gold', count: ph ? 70 : 120, angle: side ? -122 : -58, spread: 38, speed: ph ? 1050 : 1650, over: 260, colors: GOLD, life: 2.0, signal });
    api.burst({ x: W / 2, y: -30, kind: 'gold', count: ph ? 60 : 110, width: W * 1.1, angle: 90, spread: 50, speed: 260, delay: 160, over: 800, gravity: 340, life: 2.6, colors: GOLD, signal });
  };
  let thrown = false;
  const pops = [[0.07, 0.33, 640], [0.93, 0.40, 1010], [0.14, 0.24, 1390], [0.88, 0.27, 1760]]; // a flash in the crowd every 0.37 s at most
  await api.tween(2250, (p) => {
    const ms = p * 2250;
    const up = 1 - (1 - span(ms, 480, 1500)) ** 2.4, out = smooth(span(ms, 1250, 2150));
    const wind = api.ease.in(span(ms, 0, 480)), sw = Math.sin((ms - 480) / 210) * (1 - span(ms, 480, 2000));
    const strike = (n) => span(ms, 480 + n * 85, 560 + n * 85);
    if (ms > 470 && !thrown) { thrown = true; gold(); }
    s.set({
      uDark: 1 - smooth(span(ms, 500, 1050)), uOpen: span(ms, 480, 900), uW: star * mix(1.5, 2.1, up),
      uB: [0.5, 1.3, at[0], at[1], -0.05, -0.12, 0.30 + 0.16 * sw, 1.02, 1.05, -0.12, 0.70 - 0.16 * sw, 1.02, -0.05, 1.12, 0.40 + 0.22 * sw, 0.10, 1.05, 1.12, 0.60 - 0.22 * sw, 0.10],
      uI: [mix(0.9, 1.5, wind) * (1 - smooth(span(ms, 620, 1100))), ...[0, 1, 2, 3].map((n) => strike(n) * (n < 2 ? 0.55 : 1) * mix(0.8, 0.32, span(ms, 620, 1100)) * (1 - out))],
      uRot: [0.62 * wind * (1 - up) - 0.72 * Math.sin(Math.PI * up), 0.10 * (1 - up)], uRake: -0.8 + 3.2 * p, uKey: 1 + 0.9 * wind * (1 - up), uGlass: 1 - smooth(span(ms, 1050, 1420)),
      uO: [at[0], at[1] + 0.05 * up, star * (1 - 0.10 * wind + 1.5 * api.ease.in(span(ms, 560, 1420)))], uFlare: [...at, 1.7 * wind * (1 - smooth(span(ms, 490, 900)))],
      uP: pops.flatMap(([x, y, t0]) => [x, y, ms < t0 ? 0 : 1.3 * Math.exp(-(ms - t0) / 95)]),
    });
  }, { signal, easing: (t) => t });
  host.remove();
}

// ---------- headlines catch the light as they come in ----------

/** One pass of light over the letters. The words stay white or lighter than the page the whole time. */
function glance(el, api, delay = 0) {
  if (!el || !el.isConnected || (window.CSS && !CSS.supports('(background-clip: text) or (-webkit-background-clip: text)'))) return;
  el.classList.add('pm-glance');
  const a = api.animate(el, [{ backgroundPosition: '115% 0' }, { backgroundPosition: '-15% 0' }], { duration: 1250, delay, easing: 'cubic-bezier(.45,.05,.3,1)' }, { signal: api.signal });
  a.finished.then(() => el.classList.remove('pm-glance'));
}

async function home(root, api) {
  if (api.info.opening) await api.info.opening;
  const { signal } = api;
  if (signal.aborted) return;
  const now = () => glance(root.querySelector('.hero__slide.is-active .hero__title'), api, 260);
  now();
  const slides = root.querySelector('.hero__slides');
  if (slides) { let last = root.querySelector('.hero__slide.is-active'); const mo = new MutationObserver(() => { const a = root.querySelector('.hero__slide.is-active'); if (a && a !== last) { last = a; now(); } }); mo.observe(slides, { subtree: true, attributes: true, attributeFilter: ['class'] }); signal.addEventListener('abort', () => mo.disconnect(), { once: true }); }
  api.reveal(root.querySelectorAll('.mk-title:not(:has(.badge-max))'), { onShow: (t) => glance(t, api, 220), signal });
}
/** While an episode plays, get the lock's star ready, once, after the start. */
function player(root, api) { const t = setTimeout(() => { if (!api.signal.aborted) warm(api, 'star'); }, 2600); api.signal.addEventListener('abort', () => clearTimeout(t), { once: true }); }
const series = (root, api) => glance(root.querySelector('.series__title'), api, 420);

export default {
  id: 'premiere',
  stage: { scene: 'beams', params: {} },
  palette: { points: ['#E3243B', '#D9962B', '#C20017', '#F6A53B'], pointsInk: '#7A000F', hearts: ['#FF5C6F', '#E3243B', '#FFD98A'], sparks: ['#FFF1C9', '#FFD98A', '#FF8D9A'] },
  opener,
  moments: { home, series, player, lock, paywall, unlock },
};
