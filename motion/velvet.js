// Velvet's motion: a real theater curtain (two hanging cloths simulated row by row, drawn as pleated velvet with a gold cord, a fringe, and a swagged valance), the logo embroidered into that cloth in gold thread, the same curtain at the lock and the unlock, a valance on the paywall, gold stitching round the leading plan, and rails that are lit from the stage.
import { LOGO } from '../core/opener.js';

const GOLD = ['#FFE9A8', '#F6C95B', '#D9962B', '#FFF6D8'];
const ROWS = 36; // points down each hanging edge

// ---------- the cloth, drawn ----------

const VERT = 'attribute vec4 a; varying float v_e; varying float v_vel; void main(){ v_e=a.z; v_vel=a.w; gl_Position=vec4(a.xy,0.,1.); }';
const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying float v_e; varying float v_vel;
uniform vec2 u_res; uniform float u_time,u_folds,u_swags,u_val,u_valh,u_pool,u_foot,u_dim,u_px,u_emb,u_bare,u_wind; uniform vec2 u_at; uniform vec4 u_er; uniform sampler2D u_tex;
const vec3 BODY=vec3(.300,.0035,.0125); const vec3 SHEEN=vec3(1.,.085,.115); const vec3 GOLDC=vec3(.95,.52,.13); const vec3 WARM=vec3(1.,.80,.56);
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n1(float x){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(hash(vec2(i,3.7)),hash(vec2(i+1.,3.7)),f); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
// One pleat: a round ridge and a tight dark valley, with a smaller fold riding on it.
float pleat(float p,float v,float seed){ float w=p+.62*(n1(p*.55+seed)-.5)+.16*sin(v*2.6+p*1.7+seed); float a=abs(cos(3.14159*w)); float b=.5+.5*cos(6.28318*w*1.73+seed+v*1.1);
  return pow(a,.72)*(.80+.20*n1(w*1.3+seed+9.))+.13*b*a; }
// Where on the cloth this point is: the carriers bunch the leading folds first, the rest still hangs as it was.
float material(float d,float e){ float a=d/.23, b=d+max(e,0.); float k=.10*smoothstep(0.,.12,e)+.0001; float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }
vec3 lit(float slope,float h,float sx,float y,float light,vec2 at,float ao){
  vec3 n=normalize(vec3(-slope,.10,1.)); vec3 l=normalize(vec3((at.x*2.-1.-sx)*.9,.35,1.05)); float dif=max(dot(n,l),0.);
  vec3 k=normalize(vec3(.92,.25,.40)); float key=max(dot(n,k),0.); vec3 k2=normalize(vec3(-.92,.25,.40)); float key2=max(dot(n,k2),0.);
  float graze=pow(1.-n.z,1.5); float occ=mix(.035,1.,smoothstep(.04,.86,h))*ao;
  vec3 c=BODY*(.025+dif*dif*light*1.30+.075*(key+key2)); c+=SHEEN*graze*(.02+.50*light*dif+.085*key*key+.05*key2*key2);
  float f=u_foot*exp(-y*3.4); c+=(BODY*1.3+SHEEN*.22*graze)*WARM*f*(.35+.65*max(n.z,0.))*1.5; return c*occ; }
vec3 rope(float t,float along){ float r=sqrt(max(1.-t*t,0.)); float tw=.5+.5*sin(along+t*2.2); return GOLDC*(.16+.95*r*pow(tw,1.4))+vec3(1.,.86,.55)*pow(tw,9.)*pow(r,5.)*.55; }
void main(){
  vec2 uv=gl_FragCoord.xy/u_res; float ar=u_res.x/u_res.y; float sx=uv.x*2.-1.; float side=sx<0.?-1.:1.; float ax=abs(sx); float v=1.-uv.y;
  float pool=exp(-pow(length((uv-u_at)*vec2(ar,1.)*vec2(ar<1.?1.25:.92,1.)),2.)*6.6)*u_pool; float light=.055+pool;
  vec4 o=vec4(0.);
  // --- the two drapes
  float e=v_e; float d=ax-e; float half_px=2./u_res.x;
  if(u_bare<.5){
    float q=material(d,e); float dq=.004; float q2=material(d+dq,e); float rho=(q2-q)/dq;
    float full=sqrt(max(1.-1./pow(1.34*max(rho,.8),2.),0.)); float seed=side*4.3+11.;
    float v2=v+u_wind*.03*sin(q*7.+u_time*2.1);
    float stiff=0.; vec4 em=vec4(0.);
    if(u_emb>.001){ vec2 t=vec2((side*q*.5+.5-u_er.x)/u_er.z*.5+.5,(uv.y-u_er.y)/u_er.w*.5+.5); if(t.x>0.&&t.x<1.&&t.y>0.&&t.y<1.){ em=texture2D(u_tex,vec2(t.x,1.-t.y)); vec2 g=t*2.-1.; stiff=smoothstep(1.,.15,dot(g,g))*.30*u_emb; } }
    float p=q*u_folds; float h=pleat(p,v2,seed); float dp=.018; float dh=(pleat(p+dp,v2,seed)-pleat(p-dp,v2,seed))/(2.*dp);
    float slope=side*dh*full*1.12*(1.-stiff)*(1.+.35*clamp(abs(v_vel),0.,1.5)); float ao=1.;
    ao*=mix(1.,.24,smoothstep(.055,.0,v-u_valh*.80)*step(.01,u_val)); // under the valance
    vec3 c=lit(slope,mix(h,1.,stiff*.8),sx,uv.y,light,u_at,ao);
    float nap=noise(vec2(q*u_res.x*.42,gl_FragCoord.y*.10)); c*=.86+.28*nap; c*=mix(1.,.30,smoothstep(.30,1.02,ax));
    if(em.a>.003){ vec3 g=em.rgb/max(em.a,.003); g*=g; float L=.16+light*1.05*(.72+.28*h); c=mix(c,g*L*vec3(1.,.93,.80),em.a); }
    // hem: a braid and a hanging fringe
    float hy=gl_FragCoord.y/u_px; float len=15.+2.*sin(q*u_folds*6.28); float fr=1.; float swing=v_vel*5.*smoothstep(20.,0.,hy);
    if(hy<26.){ float gl=.20+.95*light+u_foot*.55; if(hy>18.) c=rope((hy-22.)/4.,q*u_res.x/u_px*.55)*gl*(.35+.65*h); else { float st=.5+.5*cos((q*u_res.x*.5/u_px+swing)*2.1); fr=smoothstep(.12,.42,st)*step(18.-len,hy); c=GOLDC*(.10+.55*st)*gl*(.40+.60*h)*(.55+.45*hy/18.); } }
    float al=smoothstep(-half_px,half_px,d)*max(fr,.82); c*=fr; // behind the threads it is dark: the stage never shows through the hem
    // the cord along the leading edge
    float cw=(2.6*u_px)*half_px; float ct=(d-cw)/cw; if(ct>-1.&&ct<1.&&em.a<.35){ c=rope(ct,(uv.y*u_res.y/u_px)*.95)*(.22+1.05*light+u_foot*exp(-uv.y*3.4)*.6)*mix(.34,1.,smoothstep(.0,.05,e)); al=smoothstep(-half_px,half_px,d); }
    else if(d<cw*4.) c*=mix(.45+.55*smoothstep(cw*2.,cw*4.,d),1.,smoothstep(0.,.5,em.a));
    float sh=(1.-smoothstep(-half_px,half_px,d))*exp(d*10.)*.62*smoothstep(.01,.16,e);
    o=vec4(sqrt(max(c,0.))*(1.-u_dim),1.)*al; o.a=max(o.a,sh);
  }
  // --- the valance: swags of the same cloth, scalloped, with their own fringe
  if(u_val>.001){
    float vy=v+(1.-u_val)*(u_valh*1.5); float sc=uv.x*u_swags; float id=floor(sc); float f=fract(sc)*2.-1.; float arc=sqrt(max(1.-f*f*.94,0.)); float sway=.010*u_wind*sin(u_time*2.3+id*1.3);
    float dep=u_valh*(.54+.46*arc)+sway*arc; float k=vy/dep; float fl=9./ (u_res.y/u_px);
    float hh=vy; if(hh<dep+fl){
      vec3 c; float a=1.; float glow=.13+.95*exp(-pow((uv.x-u_at.x)*ar*(ar<1.?1.5:.85),2.)*3.)*u_pool*.55+u_foot*.10+u_bare*.25;
      if(hh<dep-3.2/(u_res.y/u_px)){ float r=k*(3.5+.6*sin(id*2.1))+.35*(1.-arc)*2.; float fh=pow(abs(sin(3.14159*r)),.7); float ds=cos(3.14159*r)*sign(sin(3.14159*r));
        vec3 n=normalize(vec3(-f*.75*arc,-ds*1.05,1.)); vec3 l=normalize(vec3((u_at.x*2.-1.-sx)*.7,-.55,.9)); float dif=max(dot(n,l),0.); float gz=pow(1.-n.z,1.6);
        c=(BODY*(.12+1.25*dif*glow)+SHEEN*gz*(.05+.42*dif*glow))*mix(.14,1.,smoothstep(0.,.8,fh))*(.90+.2*noise(gl_FragCoord.xy*vec2(.12,.4)/u_px)); c*=mix(.20,1.,smoothstep(0.,.30,1.-abs(f))); }
      else if(hh<dep){ float t=(hh-dep)/(3.2/(u_res.y/u_px))*2.+1.; c=rope(t,uv.x*u_res.x/u_px*.62)*glow; }
      else { float st=.5+.5*cos(uv.x*u_res.x/u_px*2.0+sway*200.); a=smoothstep(.10,.45,st)*(1.-smoothstep(.75,1.,(hh-dep)/fl)); c=GOLDC*(.10+.52*st)*glow; }
      vec4 w=vec4(sqrt(max(c,0.))*(1.-u_dim*.8),1.)*a; o=w+o*(1.-w.a); }
    else if(u_bare>.5){ float s=exp(-(hh-dep-fl)*u_res.y/u_px*.07)*.42; o.a=max(o.a,s); }
  }
  o.rgb+=(hash(gl_FragCoord.xy+fract(u_time))-.5)/220.*o.a; gl_FragColor=o; }`;

/** A canvas in host that draws the cloth: { ready, set(uniforms), edges(side0, side1), texture(canvas), freeze, stop } or null without WebGL. */
function cloth(host, api, start, step) {
  const canvas = api.h('canvas', { class: start.u_bare ? 'vv-cloth' : 'm-scene', 'aria-hidden': 'true' }); // a valance is part of its sheet, not a passing scene
  let gl = null;
  try { gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }); } catch { gl = null; }
  if (!gl) return null;
  const make = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; };
  const prog = gl.createProgram(), fs = make(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, fs); gl.linkProgram(prog);
  const par = gl.getExtension('KHR_parallel_shader_compile');
  const u = { u_time: 0, u_folds: 8.5, u_swags: 5, u_val: 0, u_valh: 0.16, u_pool: 0, u_foot: 0, u_dim: 0, u_emb: 0, u_bare: 0, u_wind: 0, u_at: [0.5, 0.54], u_er: [0.5, 0.5, 0.2, 0.1], u_px: 1, ...start };
  const loc = {};
  const verts = new Float32Array(2 * ROWS * 2 * 4);
  let live = false, dead = false, over = false, n = 0, tex = null, pending = null;
  let first = null;
  const ready = new Promise((r) => { first = r; });
  const guard = setTimeout(() => first(false), 900);
  const onLost = (ev) => { ev.preventDefault(); stop(); };
  canvas.addEventListener('webglcontextlost', onLost);
  host.append(canvas);
  function check() {
    if (live || dead) return live;
    if (par && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('[velvet] the cloth did not compile:', gl.getShaderInfoLog(fs)); dead = true; first(false); return false; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    const a = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 0, 0);
    for (const k of [...Object.keys(u), 'u_res']) loc[k] = gl.getUniformLocation(prog, k);
    live = true;
    return true;
  }
  const edge = [new Float32Array(ROWS), new Float32Array(ROWS)], vel = [new Float32Array(ROWS), new Float32Array(ROWS)];
  const stopFrame = api.onFrame((dt, t) => {
    if (!canvas.isConnected) { stop(); return; }
    if (n++ % 20 === 0) {
      const r = Math.min(globalThis.devicePixelRatio || 1, api.isPhone() ? 1.5 : 1.35);
      const w = Math.max(1, Math.round((host.clientWidth || innerWidth) * r)), hh = Math.max(1, Math.round((host.clientHeight || innerHeight) * r));
      if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh; }
      u.u_px = r;
    }
    if (!check()) return;
    if (step) step(dt, edge, vel);
    if (pending) {
      if (!tex) { tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pending); pending = null;
    }
    let i = 0;
    for (let s = 0; s < 2; s++) for (let k = 0; k < ROWS; k++) {
      const y = 1 - (2 * k) / (ROWS - 1), x = s ? 1 : -1;
      for (const px of s ? [0, x] : [x, 0]) { verts[i++] = px; verts[i++] = y; verts[i++] = edge[s][k]; verts[i++] = vel[s][k]; }
    }
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
    gl.viewport(0, 0, canvas.width, canvas.height);
    u.u_time = t % 600;
    gl.uniform2f(loc.u_res, canvas.width, canvas.height);
    for (const k in u) { const v = u[k]; if (typeof v === 'number') gl.uniform1f(loc[k], v); else if (v.length === 2) gl.uniform2f(loc[k], v[0], v[1]); else gl.uniform4f(loc[k], v[0], v[1], v[2], v[3]); }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, ROWS * 2); gl.drawArrays(gl.TRIANGLE_STRIP, ROWS * 2, ROWS * 2);
    clearTimeout(guard); first(true);
  }, { signal: api.signal });
  function stop() {
    if (over) return; over = true; dead = true; clearTimeout(guard); first(false); stopFrame(); canvas.removeEventListener('webglcontextlost', onLost); canvas.remove();
    setTimeout(() => { const x = gl.getExtension('WEBGL_lose_context'); if (x && !gl.isContextLost()) x.loseContext(); }, 1500); // after the canvas has left the screen
  }
  api.signal.addEventListener('abort', stop, { once: true });
  return { canvas, ready, stop, freeze: stopFrame, set: (p) => Object.assign(u, p), texture(c) { pending = c; } };
}

/**
 * The curtain: each leading edge is a hanging chain of rows. The top runs on its rail (rail(0 closed to 1.3 off the stage)); everything below
 * follows through the cloth's own tension, so it lags, swings through, and settles; two edges that meet push against each other.
 */
function curtain(host, api, { open = 0, ...uniforms } = {}) {
  const phone = host.clientWidth < 600;
  const x = [new Float64Array(ROWS).fill(open), new Float64Array(ROWS).fill(open)], v = [new Float64Array(ROWS), new Float64Array(ROWS)];
  let rail = open;
  const G = 34, DRAG = 2.2, STIFF = 0.045, N = ROWS - 1; // STIFF: heavy cloth resists a sharp bend, so a dropped frame never leaves a kink
  const shown = new Float64Array(ROWS), run = [open, open]; // run: the carriers have weight too, the top never jumps to the rail
  const step = (dt, edge, vel) => {
    const subs = Math.min(24, Math.max(1, Math.round(dt * 300))), d = Math.min(dt, 0.08) / subs;
    for (let s = 0; s < 2; s++) {
      const X = x[s], V = v[s], from = run[s], to = rail;
      for (let k = 1; k <= subs; k++) {
        X[0] += (from + ((to - from) * k) / subs - X[0]) * Math.min(1, d * 26);
        for (let i = 1; i < ROWS; i++) {
          const up = (1 - (i - 0.5) / N) * (X[i] - X[i - 1]), dn = i < N ? (1 - (i + 0.5) / N) * (X[i + 1] - X[i]) : 0;
          const bend = (i < N ? V[i + 1] : V[i]) - 2 * V[i] + V[i - 1];
          V[i] += ((dn - up) * G * N * N * (i === N ? 0.5 : 1) + bend * STIFF * N * N - V[i] * DRAG) * d * (s ? 1 : 0.965); // the left one is a touch slower: two cloths, not a mirror
        }
        for (let i = 1; i < ROWS; i++) { X[i] += V[i] * d; if (X[i] < 0) { X[i] = 0; if (V[i] < 0) V[i] *= -0.05; } }
      }
      run[s] = to;
      shown.set(X);
      for (let pass = 0; pass < 2; pass++) for (let i = 1, was = shown[0]; i < N; i++) { const now = shown[i]; shown[i] = (was + 2 * now + shown[i + 1]) / 4; was = now; }
      for (let i = 0; i < ROWS; i++) { edge[s][i] = shown[i]; vel[s][i] = V[i]; }
    }
  };
  const gl = cloth(host, api, { u_folds: phone ? 4.6 : 8.2, u_swags: phone ? 3 : 5, u_valh: phone ? 0.13 : 0.17, ...uniforms }, step);
  if (gl) return { ...gl, rail: (r) => { rail = r; }, lowest: () => Math.min(...x[0], ...x[1]) };
  // No WebGL: two painted panels.
  const half = (side) => api.h('span', { style: `position:absolute;top:0;bottom:0;${side}:0;width:51%;transform-origin:${side};background:repeating-linear-gradient(90deg,#2a0408 0,#7A000F 26px,#a3061a 38px,#4a0610 58px,#2a0408 72px)` });
  const l = half('left'), r = half('right');
  host.append(l, r);
  const move = (o) => { rail = o; l.style.transform = r.style.transform = `scaleX(${Math.max(0, 1 - o)})`; };
  move(open);
  return { ready: Promise.resolve(true), set() {}, texture() {}, rail: move, lowest: () => rail, freeze() {}, stop() { l.remove(); r.remove(); } };
}

// ---------- the logo, sewn ----------

/** The logo as satin stitches on a canvas: sew(0 to 1) adds the stitches up to there and returns the needle's place (0 to 1 across, down). */
function embroidery(api, cssW) {
  const dpr = Math.min(2, api.maxDpr() * 1.25), PAD = 0.03;
  const w = Math.round(cssW * dpr), hh = Math.round((w * 720) / 1960);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = hh;
  const g = canvas.getContext('2d'), S = (w * (1 - PAD * 2)) / 1960;
  g.translate(w * PAD + 20 * S, hh * PAD - 60 * S * 0.94); g.scale(S, S * 0.97);
  const paths = [LOGO.d, ...LOGO.rama].map((d) => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); return { p, len: p.getTotalLength(), big: d === LOGO.d }; });
  // The needle takes the D at length, and the letters together at the end of it.
  const total = paths.reduce((s, x) => s + x.len, 0);
  const pitch = Math.max(5.2, 1.15 * dpr / S);
  let at = 0;
  const seq = [];
  for (const x of paths) for (let l = 0; l <= x.len; l += pitch) seq.push([x, l]);
  const st = (x, l, lift) => {
    const a = x.p.getPointAtLength(l), b = x.p.getPointAtLength(Math.min(x.len, l + 3)), c = l + 3 > x.len ? x.p.getPointAtLength(l - 3) : null;
    let tx = c ? a.x - c.x : b.x - a.x, ty = c ? a.y - c.y : b.y - a.y; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L;
    return { a, nx: -ty + tx * 0.42, ny: tx + ty * 0.42, tx, ty, lift };
  };
  return {
    canvas, aspect: hh / w,
    sew(k) {
      const end = Math.min(seq.length, Math.round(k * seq.length));
      if (end <= at) return null;
      const batch = [];
      for (let i = at; i < end; i++) batch.push([st(...seq[i]), i]);
      g.lineCap = 'round';
      const R = 28;
      g.lineWidth = pitch * 3.2; g.strokeStyle = 'rgba(12,0,2,.5)'; g.globalCompositeOperation = 'destination-over'; // its shadow on the pile
      g.beginPath(); for (const [s] of batch) { g.moveTo(s.a.x - s.nx * R + 5, s.a.y - s.ny * R + 11); g.lineTo(s.a.x + s.nx * R + 5, s.a.y + s.ny * R + 11); } g.stroke();
      g.globalCompositeOperation = 'source-over';
      for (const [s, i] of batch) {
        const j = (((i * 7919) % 13) - 6) * 0.45, shade = 0.5 + 0.5 * (s.nx * -0.35 + s.ny * -0.75); // thread catches light by its own direction
        const x0 = s.a.x - s.nx * (R + j), y0 = s.a.y - s.ny * (R + j), x1 = s.a.x + s.nx * (R - j), y1 = s.a.y + s.ny * (R - j);
        const gr = g.createLinearGradient(x0, y0, x1, y1), lo = i % 3 ? '#B06A14' : '#8E500C', hi = shade > 0.5 ? '#FFF0BC' : '#FFDF92';
        gr.addColorStop(0, lo); gr.addColorStop(0.3, '#F0AE3C'); gr.addColorStop(0.48, hi); gr.addColorStop(0.7, '#EDA935'); gr.addColorStop(1, '#8A4D0B');
        g.strokeStyle = gr; g.lineWidth = pitch * (i % 2 ? 1.5 : 1.15);
        g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(s.a.x + s.tx * 5, s.a.y + s.ty * 5, x1, y1); g.stroke();
      }
      at = end;
      const p = batch[batch.length - 1][0].a, m = g.getTransform();
      return { x: (m.a * p.x + m.e) / w, y: (m.d * p.y + m.f) / hh, share: total };
    },
  };
}

const opener = {
  play(root, api) {
    const { signal } = api, W = window.innerWidth, H = window.innerHeight, phone = api.isPhone();
    root.style.background = '#0a0103';
    const at = [0.5, phone ? 0.55 : 0.53];
    const c = curtain(root, api, { u_at: at, u_val: 1, u_foot: 0 });
    const lw = phone ? W * 0.80 : Math.min(620, W * 0.44);
    const sewn = embroidery(api, lw);
    c.set({ u_er: [0.5, at[1], lw / W / 2, (lw * sewn.aspect) / H / 2] });
    const glint = api.h('span', { style: 'position:absolute;left:0;top:0;width:44px;height:44px;margin:-22px;border-radius:50%;opacity:0;background:radial-gradient(circle,#fff 0 6%,rgba(255,224,150,.9) 12%,rgba(255,170,60,.28) 34%,rgba(255,150,40,0) 68%)' });
    root.append(glint);
    const finished = (async () => {
      if (!(await c.ready) || signal.aborted) return;
      // The footlights come up first, then the spot finds the middle.
      api.tween(700, (p, k) => c.set({ u_foot: 0.42 * k }), { signal });
      api.tween(720, (p, k) => c.set({ u_pool: 1.3 * k }), { signal, delay: 80, easing: api.ease.inOut });
      api.tween(820, (p, k) => c.set({ u_emb: k }), { signal, delay: 130 });
      await api.tween(900, (p, k) => {
        const n = sewn.sew(k);
        if (n) { c.texture(sewn.canvas); glint.style.opacity = String(Math.min(1, p * 8) * (p > 0.93 ? (1 - p) / 0.07 : 1)); glint.style.transform = `translate3d(${W / 2 + (n.x - 0.5) * lw}px,${H * (1 - at[1]) + (n.y - 0.5) * lw * sewn.aspect}px,0) scale(${0.8 + 0.35 * Math.sin(p * 60)})`; }
      }, { signal, delay: 130, easing: (t) => (t < 0.5 ? 2 * t * t * 0.9 + t * 0.1 : 1 - 2 * (1 - t) ** 2 * 0.9 - (1 - t) * 0.1) });
      if (signal.aborted) return;
      glint.remove();
      api.tween(260, (p) => c.set({ u_pool: 1.3 + 0.55 * Math.sin(p * Math.PI) }), { signal }); // one breath of light on the finished thread
      await api.wait(120, signal);
      root.style.background = 'transparent';
      api.uncover();
      api.tween(760, (p, k) => c.set({ u_val: 1 - k }), { signal, delay: 170, easing: api.ease.in });
      await api.tween(1000, (p, k) => { c.rail(1.34 * k); c.set({ u_wind: Math.sin(p * Math.PI) }); }, { signal, easing: (t) => (t < 0.4 ? 2.1 * t * t : 1 - 0.664 * ((1 - t) / 0.6) ** 2.2) });
    })();
    return { finished, skip() {} };
  },
};

// ---------- the moments ----------

/** Episode 9: the picture drains while the curtain comes in, the two cloths meet and push back, and the gate stands in its spotlight. */
async function lock(gate, api) {
  const { signal } = api;
  api.beat(api.info.trigger === 'auto' ? 1150 : 1000);
  const bg = gate.querySelector('.pl-gate__bg'), shade = gate.querySelector('.pl-gate__shade'), body = gate.querySelector('.pl-gate__body');
  const host = api.layer({ host: gate, signal });
  shade.after(host);
  api.animate(bg, [{ filter: 'blur(0px) saturate(1.1) brightness(1)' }, { filter: 'blur(6px) saturate(.1) brightness(.45)' }], { duration: 620, easing: 'ease-in' }, { signal });
  api.animate(shade, [{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-in' }, { signal });
  [...body.children].forEach((p, i) => api.animate(p, [{ opacity: 0, transform: i ? 'translateY(16px)' : 'perspective(600px) rotateY(-140deg) scale(.5)' }, { opacity: 1, transform: 'none' }], { duration: i ? 480 : 820, delay: 640 + i * 55 }, { signal }));
  const c = curtain(host, api, { open: 1.06, u_pool: 0.7, u_foot: 0.6, u_val: 0, u_at: [0.5, 0.5] });
  if (!(await c.ready) || signal.aborted) return;
  api.tween(620, (p, k) => c.set({ u_val: k }), { signal, delay: 60 });
  api.tween(700, (p, k) => c.set({ u_dim: 0.46 * k }), { signal, delay: 260, easing: api.ease.inOut }); // the words will stand on the cloth: it is dark enough before they come
  await api.tween(620, (p, k) => { c.rail(1.06 * (1 - k)); c.set({ u_wind: 1 - p * 0.5 }); }, { signal, easing: (t) => (t < 0.45 ? 1.7 * t * t : 1 - 0.656 * ((1 - t) / 0.55) ** 2) });
  await api.tween(1500, (p, k) => c.set({ u_wind: 0.5 * (1 - p), u_pool: 0.7 - 0.35 * k, u_foot: 0.6 - 0.1 * k }), { signal });
  c.freeze(); // it hangs still; nothing runs behind the paywall
}

/** Paid: the curtain holds for a breath in full light, then flies open on episode 9. */
async function unlock(el, api) {
  const { signal } = api;
  api.beat(1600);
  const host = api.layer({ signal });
  host.style.background = '#120205';
  const c = curtain(host, api, { open: 0, u_pool: 0.5, u_foot: 0.4, u_val: 1, u_at: [0.5, 0.55] });
  const ok = await c.ready;
  host.style.background = 'transparent';
  if (!ok || signal.aborted) { host.remove(); return; }
  await api.tween(340, (p, k) => { c.set({ u_pool: 0.5 + k * 0.9, u_foot: 0.4 + k * 0.9 }); }, { signal });
  const w = window.innerWidth, hh = window.innerHeight, phone = api.isPhone();
  for (const side of [0, 1]) api.burst({ x: side ? w : 0, y: hh * 0.76, kind: 'gold', count: phone ? 60 : 110, angle: side ? -128 : -52, spread: 46, speed: phone ? 1000 : 1500, delay: 60, over: 200, life: 1.45, colors: GOLD, signal });
  api.tween(640, (p, k) => c.set({ u_val: 1 - k }), { signal, delay: 120, easing: api.ease.in });
  await api.tween(900, (p, k) => { c.rail(1.36 * k); c.set({ u_wind: 1 }); }, { signal, easing: (t) => (t < 0.32 ? 2.7 * t * t : 1 - 0.7235 * ((1 - t) / 0.68) ** 2.4) });
  for (let i = 0; i < 40 && c.lowest() < 1.02 && !signal.aborted; i++) await api.wait(30, signal); // the hem is the last to leave
  host.remove();
}

/** A running stitch of gold thread sewn round a box, once. The box keeps its own border under it. */
function stitch(box, api, { delay = 0, duration = 900 } = {}) {
  const r = box.getBoundingClientRect();
  if (!r.width || api.signal.aborted) return;
  const w = box.offsetWidth, hh = box.offsetHeight, i = 5, rad = Math.max(0, parseFloat(getComputedStyle(box).borderRadius) - i), id = `vv-st-${Math.round(performance.now())}`;
  const rect = (o) => api.h('rect', { x: i, y: i, width: w - i * 2, height: hh - i * 2, rx: rad, fill: 'none', ...o });
  const guide = rect({ stroke: '#fff', 'stroke-width': 6, pathLength: '1', 'stroke-dasharray': '1 1', 'stroke-dashoffset': '1' });
  const svg = api.h('svg', { class: 'vv-stitch', viewBox: `0 0 ${w} ${hh}`, 'aria-hidden': 'true', focusable: 'false' }, api.h('mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: w, height: hh }, guide),
    api.h('g', { mask: `url(#${id})` }, rect({ stroke: 'rgba(0,0,0,.55)', 'stroke-width': 2, 'stroke-dasharray': '7 5', 'stroke-linecap': 'round', transform: 'translate(0 1.2)' }), rect({ stroke: '#E9B64E', 'stroke-width': 1.6, 'stroke-dasharray': '7 5', 'stroke-linecap': 'round' })));
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  box.append(svg);
  api.tween(duration, (p, k) => guide.setAttribute('stroke-dashoffset', String(1 - k)), { signal: api.signal, delay, easing: api.ease.inOut });
  api.signal.addEventListener('abort', () => svg.remove(), { once: true });
}

/** Hang a valance along a sheet's top while the sheet is still below the edge, so nothing on it shifts in view. Returns swing(), or null. */
function valance(sheet, api) {
  if (!sheet) return null;
  const { signal } = api, host = api.h('div', { class: 'vv-valance', 'aria-hidden': 'true' });
  sheet.append(host);
  const c = cloth(host, api, { u_bare: 1, u_val: 0.35, u_valh: 0.5, u_swags: api.isPhone() ? 4 : 7, u_pool: 0.9, u_foot: 0.4, u_at: [0.5, 0.4], u_wind: 1 });
  if (!c) { host.remove(); return null; }
  sheet.classList.add('has-valance');
  signal.addEventListener('abort', () => host.remove(), { once: true });
  return async () => {
    if (!(await c.ready)) { host.remove(); sheet.classList.remove('has-valance'); return; }
    await api.tween(760, (p, k) => c.set({ u_val: 0.35 + 0.65 * k }), { signal, delay: 90, easing: (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2 });
    await api.tween(1600, (p) => c.set({ u_wind: (1 - p) ** 2 }), { signal });
    c.freeze();
  };
}

/** The sheet after the unlock hangs from the same valance. */
async function welcome(el, api) {
  const swing = valance(el.closest('.sheet'), api);
  await api.unheld(api.signal);
  if (api.signal.aborted) return;
  if (swing) swing();
  api.shared.welcome(el, api);
}

/** The paywall comes up like a small stage: a valance swings along its top, the plans are dealt, and gold thread is sewn round the leading one. */
async function paywall(el, api) {
  const { signal } = api, swing = valance(el.closest('.sheet'), api);
  await api.unheld(signal);
  if (signal.aborted) return;
  if (swing) swing();
  api.shared.paywall(el, api, { sweep: false });
  const lead = el.querySelector('.pw-plan--anchor') || el.querySelector('.pw-plan');
  if (!lead) return;
  await api.wait(620, signal);
  if (!signal.aborted && lead.isConnected) stitch(lead, api);
}

/** Rails sit in a dark house: as one comes in, the stage light runs along it from the left. */
function lightRail(cards, api) {
  cards.forEach((c, i) => {
    const p = c.querySelector('.card__poster') || c, d = Math.min(i, 8) * 52;
    api.animate(c, [{ transform: 'translate3d(0,26px,0)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 760, delay: d }, { signal: api.signal });
    api.animate(p, [{ filter: 'brightness(.12) saturate(.6)' }, { filter: 'brightness(1.28) saturate(1.1)', offset: 0.55 }, { filter: 'brightness(1) saturate(1)' }], { duration: 920, delay: d, easing: 'ease-out' }, { signal: api.signal });
  });
}

async function home(root, api) {
  const { signal } = api;
  api.tilt(root, { target: '.card__poster', within: '.card', signal });
  const inView = (r) => [...r.querySelectorAll('.rail__item')].filter((k) => { const b = k.getBoundingClientRect(); return b.left < innerWidth && b.right > 0; });
  api.reveal(root.querySelectorAll('.rail'), { onShow: (r) => { if (r.getBoundingClientRect().top > innerHeight * 0.5) lightRail(inView(r), api); }, signal });
  api.reveal(root.querySelectorAll('.home-rows__grid li'), { y: 30, scale: 0.95, duration: 700, signal });
  api.reveal(root.querySelectorAll('.max-band, [data-reveal]'), { y: 28, duration: 760, signal });
  const lead = root.querySelector('.mk-plan--lead');
  if (lead) api.reveal([lead], { onShow: (x) => stitch(x, api, { delay: 350, duration: 1100 }), signal });
  if (!api.info.opening) return;
  await api.info.opening; // the curtain is parting: the hero's words walk on as it clears them, and the first rail is lit
  if (signal.aborted) return;
  const rail = root.querySelector('.rail');
  if (rail && rail.getBoundingClientRect().top < innerHeight) setTimeout(() => { if (!signal.aborted) lightRail(inView(rail), api); }, 380);
}

export default {
  id: 'velvet',
  common: false,
  stage: { scene: 'velvet', params: {} },
  palette: { points: ['#E3243B', '#C20017', '#D9962B', '#FF5C6F'], pointsInk: '#7A000F', hearts: ['#FF5C6F', '#E3243B', '#FF8D9A'] },
  opener,
  moments: { home, series: (el, api) => api.shared.common('series', el, api), lock, unlock, paywall, welcome },
};
