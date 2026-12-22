// Midnight's motion, a night at the printer's: a title card whose letters bleed in as ink and fall into register, headlines that are set letter by letter, posters that develop out of halftone, a phone feed that turns like printed pages, a lock where the picture prints to a still page, and an unlock where the color bleeds back in.
import { eventScene } from '../core/stage.js';
import { logoStrokes } from '../core/opener.js';

const scene = (host, name, api, params, extra) => eventScene(host, name, params, { onFrame: api.onFrame, signal: api.signal, ...extra });

// ---------- the title card, printed ----------

const VERT = 'attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }';
// u_tex: red the type, green each letter's turn (0 to 1), blue the type gone soft. u_in prints it, u_reg slides the red plate into register, u_out lets the ink run until the page shows.
const TYPE = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D u_tex; uniform vec2 u_res,u_mid,u_reg; uniform float u_time,u_in,u_out,u_px,u_fog;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
mat2 R=mat2(.8,.6,-.6,.8);
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=R*p*2.03+7.1; a*=.5; } return s; }
float dotv(float ang,float cell,float k){ mat2 r=mat2(cos(ang),-sin(ang),sin(ang),cos(ang)); float d=length(fract(r*gl_FragCoord.xy/(cell*u_px))-.5); return smoothstep(d-.09,d+.09,k*.84); }
float plate(vec2 uv,float lag,float cell,float ang,float wet){ vec3 t=texture2D(u_tex,uv).rgb; float k=clamp((u_in*(1.+lag)-t.g*.62-lag)/.38,0.,1.); if(k<=0.) return 0.;
  float f=mix(t.b,t.r,smoothstep(.25,.95,k)); float th=mix(.86,.5,smoothstep(0.,.8,k)); float e=mix(.10,.5,smoothstep(.75,1.,k)); return smoothstep(th-e*.5-.01,th+e*.5+.01,f+(wet-.5)*.62*(1.-k))*mix(dotv(ang,cell,k*1.25),1.,smoothstep(.55,.85,k)); }
void main(){ vec2 uv=gl_FragCoord.xy/u_res; float ar=u_res.x/u_res.y; vec2 q=vec2(uv.x*ar,uv.y); vec2 tv=vec2(uv.x,1.-uv.y);
  float n1=fbm(q*2.1+vec2(0.,u_time*.05)); float n2=fbm(q*2.6+n1*1.9+vec2(3.,-u_time*.04)); float veil=smoothstep(.25,.80,n2);
  vec3 c=mix(vec3(.030,.042,.060),vec3(.170,.226,.296),pow(veil,1.5)*u_fog); vec2 lp=(uv-vec2(.88,.60))*vec2(ar,1.); c+=vec3(.27,.030,.060)*exp(-dot(lp,lp)*(ar<1.?13.:4.6))*(.10+.90*pow(1.-veil,1.6))*u_fog;
  float wet=fbm(q*22.)*.65+fbm(q*70.)*.35; vec2 px=vec2(u_px)/u_res;
  float red=plate(tv+u_reg*px*vec2(1.,-1.),.06,6.,.26,wet); float ink=plate(tv,.0,5.,.78,wet);
  c=mix(c,vec3(1.,.27,.34)*(.90+.16*wet),red*.94); c=mix(c,vec3(.955,.960,.970)*(.965+.05*wet),ink);
  float al=1.;
  if(u_out>0.){ vec3 t=texture2D(u_tex,tv).rgb; vec2 o=px*46.; float soft=(texture2D(u_tex,tv+vec2(o.x,0.)).b+texture2D(u_tex,tv-vec2(o.x,0.)).b+texture2D(u_tex,tv+vec2(0.,o.y)).b+texture2D(u_tex,tv-vec2(0.,o.y)).b)*.25;
    float far=length((uv-u_mid)*vec2(ar,1.))/length(vec2(ar,1.)); float H=t.r*.42+t.b*.16+soft*.30-far*1.05+(fbm(q*4.6)-.5)*.62+(wet-.5)*.10; float th=mix(1.02,-1.45,u_out); float g=smoothstep(th-.02,th+.02,H);
    float edge=smoothstep(.085,.0,th-H)*(1.-g); c=mix(c,mix(vec3(.36,.45,.57),vec3(.80,.17,.24),smoothstep(.62,.80,n1))*(.35+.75*wet),edge*.85*dotv(.4,5.,edge*1.6)); al=1.-g; }
  c+=(hash(gl_FragCoord.xy+fract(u_time))-.5)/220.; gl_FragColor=vec4(max(c,0.)*al,al); }`;

/** Draw the words once into the shader's texture: { canvas, box } in device pixels. */
function typeCanvas(lines, { w, hh, fs, x, y, lead, font, r }) {
  const make = (cw, ch) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(cw)); c.height = Math.max(1, Math.round(ch)); return c; };
  const sharp = make(w * r, hh * r), g = sharp.getContext('2d');
  const letters = [];
  g.font = `800 ${fs * r}px ${font}`; g.textBaseline = 'alphabetic';
  lines.forEach((t, j) => { let cx = x * r; for (const ch of t) { const adv = g.measureText(ch).width; letters.push({ ch, x: cx, y: (y + j * lead) * r, w: adv }); cx += adv - 0.05 * fs * r; } });
  const words = (ctx, k, color) => { ctx.font = `800 ${fs * r * k}px ${font}`; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color; for (const l of letters) ctx.fillText(l.ch, l.x * k, l.y * k); };
  const out = make(w * r, hh * r), o = out.getContext('2d');
  o.fillStyle = '#000'; o.fillRect(0, 0, out.width, out.height);
  letters.forEach((l, i) => { o.fillStyle = `rgb(0,${Math.round((255 * i) / Math.max(1, letters.length - 1))},0)`; o.fillRect(l.x - 0.03 * fs * r, l.y - fs * r * 0.86, l.w + 0.03 * fs * r, fs * r * 1.12); });
  o.globalCompositeOperation = 'lighter';
  words(o, 1, '#f00');
  let k = 0.05; // soft: drawn small, brought up in two steps
  const tiny = make(w * r * k, hh * r * k); const tg = tiny.getContext('2d'); words(tg, k, '#00f');
  const half = make(w * r * k * 3, hh * r * k * 3), hg = half.getContext('2d'); hg.imageSmoothingQuality = 'high'; hg.drawImage(tiny, 0, 0, half.width, half.height);
  o.imageSmoothingQuality = 'high'; o.drawImage(half, 0, 0, out.width, out.height);
  return out;
}

/** The printed title on a canvas: { ready, set, stop } or null without WebGL. */
function press(host, api, image, start, r) {
  const canvas = api.h('canvas', { class: 'm-scene', 'aria-hidden': 'true', width: image.width, height: image.height });
  let gl = null;
  try { gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }); } catch { gl = null; }
  if (!gl) return null;
  const make = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; };
  const prog = gl.createProgram(), fs = make(gl.FRAGMENT_SHADER, TYPE);
  gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, fs); gl.linkProgram(prog);
  const par = gl.getExtension('KHR_parallel_shader_compile');
  const u = { u_time: 0, u_in: 0, u_out: 0, u_px: r, u_fog: 0, u_mid: [0.3, 0.3], u_reg: [0, 0], ...start }, loc = {};
  let live = false, over = false, first = null;
  const ready = new Promise((ok) => { first = ok; });
  const guard = setTimeout(() => first(false), 900);
  host.prepend(canvas);
  const stopFrame = api.onFrame((dt, t) => {
    if (!live) {
      if (par && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) return;
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('[midnight] the title did not compile:', gl.getShaderInfoLog(fs)); stop(); return; }
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      for (const k in u) loc[k] = gl.getUniformLocation(prog, k);
      gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(gl.getUniformLocation(prog, 'u_res'), canvas.width, canvas.height);
      live = true;
    }
    u.u_time = t % 600;
    for (const k in u) { const v = u[k]; if (typeof v === 'number') gl.uniform1f(loc[k], v); else gl.uniform2f(loc[k], v[0], v[1]); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    clearTimeout(guard); first(true);
  }, { signal: api.signal });
  function stop() { if (over) return; over = true; clearTimeout(guard); first(false); stopFrame(); canvas.remove(); setTimeout(() => { const x = gl.getExtension('WEBGL_lose_context'); if (x && !gl.isContextLost()) x.loseContext(); }, 1500); }
  api.signal.addEventListener('abort', stop, { once: true });
  return { canvas, ready, stop, set: (p) => Object.assign(u, p) };
}

/** A printer's register mark. */
const regMark = (api, style) => api.h('svg', { viewBox: '0 0 28 28', width: 28, height: 28, fill: 'none', stroke: 'rgba(245,246,248,.72)', 'stroke-width': 1, style: `position:absolute;opacity:0;${style}` }, api.h('circle', { cx: 14, cy: 14, r: 7 }), api.h('path', { d: 'M14 0v28M0 14h28' }));

const opener = {
  play(root, api) {
    const { h, signal } = api, W = window.innerWidth, H = window.innerHeight, phone = api.isPhone();
    root.style.background = '#0A0E13';
    const pad = phone ? 28 : Math.max(48, Math.min(72, W * 0.05)), fs = phone ? W * 0.30 : Math.min(W * 0.225, H * 0.40), lead = fs * 0.86;
    const base = H - (phone ? 118 : 104) - lead, r = Math.min(api.maxDpr(), phone ? 1.5 : 1.25);
    const family = getComputedStyle(document.documentElement).getPropertyValue('--font-display') || 'system-ui, sans-serif';
    const image = typeCanvas(['Short', 'series'], { w: W, hh: H, fs, x: pad - fs * 0.04, y: base, lead, font: family, r });
    const p = press(root, api, image, { u_mid: [(pad + fs * 1.1) / W, 1 - (base + lead * 0.25) / H], u_reg: [phone ? 11 : 20, phone ? 8 : 13] }, r);
    const logo = logoStrokes({ width: phone ? 108 : 150, color: '#FF5C6F', stroke: 56 });
    logo.draw(0);
    logo.el.style.cssText = `position:absolute;left:${pad - 2}px;top:${phone ? 84 : 64}px`;
    const m = phone ? 20 : 26, marks = [regMark(api, `left:${m}px;top:${m}px`), regMark(api, `right:${m}px;top:${m}px`), regMark(api, `left:${m}px;bottom:${m}px`), regMark(api, `right:${m}px;bottom:${m}px`)];
    const bar = h('span', { style: `position:absolute;right:${m + 44}px;bottom:${m + 9}px;display:flex;gap:3px` }, ['#F5F6F8', '#A1A9B5', '#5B6E85', '#2D3A4A', '#FF5C6F', '#8E2F3D'].map((c) => h('i', { style: `width:14px;height:10px;opacity:0;background:${c}` })));
    root.append(logo.el, ...marks, bar);
    const finished = (async () => {
      if (!p || !(await p.ready)) { await api.tween(600, (x, k) => logo.draw(k), { signal }); api.uncover(); await api.tween(300, (x, k) => { root.style.opacity = String(1 - k); }, { signal }); return; }
      api.tween(500, (x, k) => p.set({ u_fog: k }), { signal });
      api.tween(760, (x, k) => logo.draw(k), { signal, easing: api.ease.inOut });
      marks.forEach((x, i) => api.animate(x, [{ opacity: 0, transform: 'rotate(-90deg) scale(2)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: 60 + i * 50, fill: 'both' }, { signal }));
      [...bar.children].forEach((x, i) => api.animate(x, [{ opacity: 0, transform: 'scaleY(0)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 300 + i * 45, fill: 'both' }, { signal }));
      const reg = p && [phone ? 11 : 20, phone ? 8 : 13];
      await api.tween(820, (x) => p.set({ u_in: x * 1.02 }), { signal, delay: 30, easing: (t) => t });
      if (signal.aborted) return;
      await api.tween(190, (x, k) => p.set({ u_reg: [reg[0] * (1 - k), reg[1] * (1 - k)] }), { signal, easing: (t) => 1 + 3.2 * (t - 1) ** 3 + 2.2 * (t - 1) ** 2 }); // the red plate snaps into register
      await api.wait(90, signal);
      if (signal.aborted) return;
      root.style.background = 'transparent';
      api.uncover();
      for (const x of [logo.el, bar, ...marks]) api.animate(x, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }, { signal });
      await api.tween(680, (x, k) => p.set({ u_out: k }), { signal, easing: (t) => (t < 0.3 ? t * 0.9 : 0.27 + 0.73 * ((t - 0.3) / 0.7) ** 1.5) }); // the page shows through the letters first, then the ink runs
    })();
    return { finished, skip() {} };
  },
};

// ---------- halftone and set type ----------

/**
 * A halftone cover over a box: put(k) draws it from 1 (solid ink) to 0 (gone); the dots go in the order a print develops, from one side with an uneven front.
 * The box itself is never hidden: the cover is a canvas on top and leaves when it is through.
 */
function screenOf(box, api, { cell = 9, ink = '#0B1016', from = [0, 1], front = true } = {}) {
  const w = box.clientWidth, hh = box.clientHeight;
  const canvas = api.h('canvas', { class: 'mn-screen', 'aria-hidden': 'true', width: Math.max(1, w), height: Math.max(1, hh) });
  const g = canvas.getContext('2d');
  const cols = Math.ceil(w / cell) + 2, rows = Math.ceil(hh / cell) + 2, dots = new Float32Array(cols * rows * 3), s1 = Math.random() * 9;
  let n = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = (i - 0.5) * cell, y = (j - 0.5) * cell, u = x / w, v = y / hh;
    const along = (from[0] < 0.5 ? u : 1 - u) * 0.42 + (from[1] < 0.5 ? v : 1 - v) * 0.58;
    const wob = Math.sin(u * 5.1 + s1 + v * 3.3) * 0.5 + Math.sin(v * 8.3 - u * 4.7 + s1 * 2) * 0.32 + Math.sin(u * 17 + v * 13) * 0.14;
    dots[n++] = x; dots[n++] = y; dots[n++] = Math.min(1, Math.max(0, along * 0.80 + wob * 0.13 + 0.10));
  }
  const path = (list) => { g.beginPath(); for (let i = 0; i < list.length; i += 3) { const x = list[i], y = list[i + 1], r = list[i + 2]; g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); } g.fill(); };
  let last = -1;
  return {
    canvas,
    put(k) {
      if (Math.abs(k - last) < 0.002) return;
      last = k;
      canvas.style.visibility = k <= 0 ? 'hidden' : 'visible';
      if (k <= 0) return;
      if (k >= 1) { g.fillStyle = ink; g.fillRect(0, 0, w, hh); return; }
      g.clearRect(0, 0, w, hh);
      const p = (1 - k) * 1.42, solid = [], wet = [];
      for (let i = 0; i < n; i += 3) { const a = (p - dots[i + 2]) / 0.42; if (a >= 1) continue; const e = a <= 0 ? 1 : 1 - a * a * (3 - 2 * a), r = cell * 1.03 * e; (front && a > 0.72 ? wet : solid).push(dots[i], dots[i + 1], r); }
      g.fillStyle = ink; path(solid);
      if (wet.length) { g.fillStyle = '#FF5C6F'; path(wet); }
    },
  };
}

/** A picture comes up like a print in its tray: ink dots open over it while the gray takes its color. */
function develop(box, api, { duration = 780, delay = 0, cell, up = 0 } = {}) {
  if (!box || !box.clientWidth || api.signal.aborted) return Promise.resolve();
  const s = screenOf(box, api, { cell: cell || (box.clientWidth > 420 ? 11 : 8), from: [Math.random() < 0.5 ? 0 : 1, up] });
  s.put(1);
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  box.append(s.canvas);
  const off = () => s.canvas.remove();
  api.signal.addEventListener('abort', off, { once: true });
  return api.tween(duration, (p, k) => s.put(1 - k), { signal: api.signal, delay, easing: (t) => 0.16 + 0.84 * t ** 1.15 }).then(off); // the first dots are open in the first frame
}

/** Set a headline: its letters rise out of the baseline one after another. The text itself never changes, and the heading is whole again after. */
function setType(el, api, { delay = 0, step = 22, duration = 620 } = {}) {
  if (!el || el.children.length || el.dataset.setting || api.signal.aborted) return Promise.resolve();
  const text = el.textContent;
  if (!text.trim()) return Promise.resolve();
  const letters = [];
  el.dataset.setting = '1';
  el.replaceChildren(...text.split(/(\s+)/).map((w) => (/^\s*$/.test(w) ? w : api.h('span', { class: 'mn-word' }, [...w].map((c) => { const x = api.h('span', { class: 'mn-letter' }, c); letters.push(x); return x; })))));
  const whole = () => { if (el.dataset.setting) { delete el.dataset.setting; el.textContent = text; } };
  api.signal.addEventListener('abort', whole, { once: true });
  const st = Math.min(step, 520 / letters.length);
  return Promise.all(letters.map((x, i) => api.animate(x, [{ transform: 'translateY(112%) rotate(7deg)' }, { transform: 'none' }], { duration, delay: delay + i * st, easing: 'cubic-bezier(.16,1,.3,1)' }, { signal: api.signal }).finished)).then(whole);
}

/** Crop marks that close in on a picture's corners and stay. */
function cropMarks(box, api) {
  const el = api.h('span', { class: 'mn-crop', 'aria-hidden': 'true' }, [0, 1, 2, 3].map(() => api.h('i')));
  box.append(el);
  api.signal.addEventListener('abort', () => el.remove(), { once: true });
  return () => [...el.children].forEach((c, i) => api.animate(c, [{ opacity: 0, transform: `translate(${i % 2 ? 14 : -14}px, ${i > 1 ? 14 : -14}px)` }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 90 }, { signal: api.signal }));
}

// ---------- the home ----------

/** Phones: every trailer is a page off the press. While one passes, its picture goes to dots with the finger and the next one develops; as it lands, its title is set. */
function feed(root, api) {
  const { signal } = api, scroller = root.querySelector('.feed__scroller'), items = [...root.querySelectorAll('.feed__item')];
  if (!scroller || !items.length) return;
  const covers = new Map(), marks = new Map();
  const cover = (el) => {
    if (!covers.has(el)) { const f = el.querySelector('.feed__frame'); if (!f || !f.clientWidth) return null; const s = screenOf(f, api, { cell: 11, from: [0, 1] }); s.put(0); f.append(s.canvas); covers.set(el, s); }
    return covers.get(el);
  };
  let top = -1;
  api.onFrame(() => {
    const t = scroller.scrollTop;
    if (t === top) return;
    top = t;
    const H = scroller.clientHeight || 1, at = t / H, a = Math.floor(at);
    for (const [el, s] of covers) { const i = items.indexOf(el); if (i !== a && i !== a + 1) { s.canvas.remove(); covers.delete(el); } }
    for (const i of [a, a + 1]) { const el = items[i], go = Math.abs(i - at); if (!el || (go < 0.002 && !covers.has(el))) continue; const s = cover(el); if (s) s.put(Math.min(1, Math.max(0, (go - 0.05) / 1.05))); }
  }, { signal });
  const land = (el, first) => {
    const m = el.querySelector('.feed__media');
    if (!marks.has(el) && m) marks.set(el, cropMarks(el.querySelector('.feed__frame').parentElement, api));
    if (marks.has(el)) marks.get(el)();
    setType(el.querySelector('.feed__title'), api, { delay: first ? 80 : 30 });
    api.stagger(el.querySelectorAll('.feed__meta, .feed__tagline, .feed__chips'), { y: 12, step: 60, duration: 460, delay: first ? 240 : 140, signal });
  };
  let on = items.find((x) => x.classList.contains('is-active')) || items[0];
  const mo = new MutationObserver(() => { const now = items.find((x) => x.classList.contains('is-active')); if (now && now !== on) { on = now; land(now, false); } });
  for (const x of items) mo.observe(x, { attributes: true, attributeFilter: ['class'] });
  signal.addEventListener('abort', () => { mo.disconnect(); for (const s of covers.values()) s.canvas.remove(); }, { once: true });
  Promise.resolve(api.info.opening).then(() => { if (signal.aborted) return; land(on, true); if (api.info.opening) develop(on.querySelector('.feed__frame'), api, { duration: 900, cell: 11 }); });
}

/** Desktop: the wall. Posters develop as they come in, headlines are set. */
function wall(root, api) {
  const { signal } = api;
  api.tilt(root, { target: '.card__poster', within: '.card', signal });
  const show = (x) => { develop(x, api, { delay: (x.getBoundingClientRect().left / innerWidth) * 110 }); };
  api.reveal(root.querySelectorAll('.wall-tile__poster, .wall-cell .card__poster'), { onShow: (x) => { if (x.getBoundingClientRect().top > innerHeight * 0.45) show(x); }, signal });
  api.reveal(root.querySelectorAll('.wall-tile__title'), { onShow: (x) => { if (x.getBoundingClientRect().top > innerHeight * 0.45) setType(x, api); }, signal });
  api.reveal(root.querySelectorAll('.wall-tile__meta, .wall-tile__tagline, .wall-tile__genres, .wall-tile__actions, .wall-tile__synopsis'), { y: 16, duration: 560, signal });
  Promise.resolve(api.info.opening).then(() => {
    if (signal.aborted) return;
    setType(root.querySelector('.wall-mast__title'), api, { delay: api.info.opening ? 180 : 0 });
    const lead = root.querySelector('.wall-tile--lead');
    if (!lead || !api.info.opening) return;
    develop(lead.querySelector('.wall-tile__poster'), api, { duration: 1050, delay: 60, up: 1 });
    setType(lead.querySelector('.wall-tile__title'), api, { delay: 380 });
  });
}

function home(root, api) {
  if (root.querySelector('.feed__scroller')) feed(root, api);
  if (root.querySelector('.wall-mast, .wall-grid')) wall(root, api);
  api.reveal(root.querySelectorAll('.max-band, [data-reveal]'), { y: 28, duration: 760, signal: api.signal });
  api.reveal(root.querySelectorAll('.mk h2, .max-band h2, .feed__end-title'), { onShow: (x) => { if (x.getBoundingClientRect().top > innerHeight * 0.4) setType(x, api); }, signal: api.signal });
  api.reveal(root.querySelectorAll('.home-rows__grid li, .feed__grid li'), { y: 24, duration: 640, signal: api.signal });
}

function series(root, api) {
  const { signal } = api, title = root.querySelector('.series__title');
  api.tilt(root, { target: '.series__poster', max: 7, lift: 1.015, signal });
  api.stagger([...root.querySelectorAll('.series__info > *:not(.series__cta)')].filter((x) => x !== title && !x.contains(title)), { y: 14, step: 38, duration: 520, delay: 160, signal });
  setType(title, api, { delay: 60, step: 26 });
  api.reveal(root.querySelectorAll('[data-reveal]'), { y: 28, signal });
}

// ---------- the lock and what follows ----------

const loaded = (img) => (img.complete && img.naturalWidth ? Promise.resolve(true) : new Promise((r) => { img.addEventListener('load', () => r(true), { once: true }); img.addEventListener('error', () => r(false), { once: true }); setTimeout(() => r(false), 700); }));

/** The frame prints: color drains along a bleeding edge into halftone ink, and crop marks land round it. */
async function lock(gate, api) {
  const { signal, h } = api;
  api.beat(api.info.trigger === 'auto' ? 1150 : 1000);
  const bg = gate.querySelector('.pl-gate__bg');
  const shade = gate.querySelector('.pl-gate__shade');
  const body = gate.querySelector('.pl-gate__body');
  const host = api.layer({ host: gate, signal });
  shade.before(host);
  api.animate(bg, [{ filter: 'none' }, { filter: 'none' }], { duration: 1900 }, { signal }); // sharp under the ink, not blurred
  api.animate(shade, [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: 1050, easing: 'ease-in-out' }, { signal });
  [...body.children].forEach((p, i) => api.animate(p, [{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 640 + i * 60 }, { signal }));
  const marks = h('div', { style: 'position:absolute;inset:18px' }, ['top:0;left:0;border-width:1px 0 0 1px', 'top:0;right:0;border-width:1px 1px 0 0', 'bottom:0;left:0;border-width:0 0 1px 1px', 'bottom:0;right:0;border-width:0 1px 1px 0'].map((s) => h('span', { style: `position:absolute;width:22px;height:22px;border:0 solid rgba(245,246,248,.7);${s}` })));
  api.animate(marks, [{ opacity: 0, transform: 'scale(1.12)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: 480 }, { signal });
  if (!(await loaded(bg)) || signal.aborted) { host.append(marks); return; }
  const ink = scene(host, 'ink', api, { image: bg, u_p: 0, u_dot: 5 * api.maxDpr(), u_edge: [0.26, 0.40, 0.58] }, { maxDpr: api.maxDpr() });
  if (!ink) { api.animate(bg, [{ filter: 'blur(0) grayscale(0)' }, { filter: 'blur(6px) grayscale(1)' }], { duration: 1200, fill: 'forwards' }, { signal }); host.append(marks); return; }
  host.append(marks);
  await ink.ready;
  await api.tween(900, (p, k) => ink.set({ u_p: p, u_zoom: 1 + 0.05 * k }), { signal, easing: api.ease.out });
  if (!signal.aborted) ink.freeze();
}

/** Color floods back into the print, then the page wakes. */
async function unlock(el, api) {
  const { signal, h } = api;
  api.beat(1550);
  const veil = api.layer({ signal });
  veil.style.cssText += ';background:#808080;mix-blend-mode:saturation'; // a gray in the saturation blend takes the color out of the page; no backdrop-filter, which Safari did not show here
  const dim = api.layer({ signal });
  dim.style.background = 'rgba(8,11,15,.42)';
  const host = api.layer({ host: el, signal });
  host.style.zIndex = '4';
  const img = h('img', { alt: '', decoding: 'async', src: api.info.poster });
  if (!api.info.poster || !(await loaded(img)) || signal.aborted) { veil.remove(); dim.remove(); host.remove(); return; }
  const ink = scene(host, 'ink', api, { image: img, u_p: 1, u_dot: 5 * api.maxDpr(), u_edge: [0.62, 0.20, 0.16] }, { maxDpr: api.maxDpr() });
  if (ink) await ink.ready;
  await api.wait(120, signal);
  api.tween(1000, (p, k) => { veil.style.opacity = dim.style.opacity = String(1 - k); }, { signal, easing: api.ease.inOut, delay: 140 }).then(() => { veil.remove(); dim.remove(); });
  const marks = cropMarks(host, api); // the frame is trimmed as the color lands
  setTimeout(() => { if (!signal.aborted) marks(); }, 520);
  if (ink) {
    await api.tween(1080, (p) => ink.set({ u_p: 1 - (p < 0.5 ? 1.7 * p * p + 0.15 * p : 0.5 + (p - 0.5)), u_zoom: 1.05 - 0.05 * p }), { signal });
    await api.tween(260, (p, k) => ink.set({ u_fade: 1 - k }), { signal });
  }
  host.remove();
}

/** An editorial deal: straight up, no tilt; then the leading plan's red plate slides into register. */
async function paywall(el, api) {
  const { signal } = api;
  api.shared.paywall(el, api, { from: 'translate3d(0,44px,0)', step: 110, sweep: false });
  await api.unheld(signal);
  const lead = el.querySelector('.pw-plan--anchor');
  if (!lead || signal.aborted) return;
  const plates = [api.h('span', { class: 'mn-plate mn-plate--red', 'aria-hidden': 'true' }), api.h('span', { class: 'mn-plate', 'aria-hidden': 'true' })];
  await api.wait(420, signal);
  if (signal.aborted || !lead.isConnected) return;
  if (getComputedStyle(lead).position === 'static') lead.style.position = 'relative';
  lead.append(...plates);
  const run = plates.map((p, i) => api.animate(p, [{ opacity: 0, transform: i ? 'translate(-9px,-7px)' : 'translate(10px,8px)' }, { opacity: 1, transform: i ? 'translate(-7px,-5px)' : 'translate(8px,6px)', offset: 0.35 }, { opacity: 1, transform: 'none', offset: 0.72, easing: 'ease-in' }, { opacity: 0, transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.3,0,.1,1)' }, { signal }).finished);
  await Promise.all(run);
  plates.forEach((p) => p.remove());
}

export default {
  id: 'midnight',
  common: false,
  stage: { scene: 'fog', params: {} },
  palette: { points: ['#FF5C6F', '#2D3A4A', '#C2334A', '#5B6E85'], pointsInk: '#2D3A4A', hearts: ['#FF5C6F', '#FFB3BC', '#F5F6F8'], sparks: ['#FFD0D6', '#FF5C6F', '#F5F6F8'] },
  opener,
  moments: {
    home, series, lock, unlock, paywall,
  },
};
