// The WebGL scenes: one small runner (a full-screen triangle and a hand-written fragment shader), the ambient stage behind the page (velvet, beams, fog, and bokeh, kept dark enough for 4.5:1 text), and the event scenes the looks play for a moment (curtain, spots, and ink). Every caller has a CSS fallback: createScene returns null without WebGL.
import { h } from './ui.js';

/** The canvas buffer for a window: the pixel ratio capped at 1.5 on phones and 2 on desktop, times the scene's own scale. */
export function bufferSize({ w, h: hh, dpr = 1, scale = 1, phone = w < 768 }) {
  const r = Math.min(dpr, phone ? 1.5 : 2) * scale;
  return [Math.max(1, Math.round(w * r)), Math.max(1, Math.round(hh * r))];
}

const HEAD = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 u_res; uniform float u_time; uniform vec2 u_ptr; uniform float u_scroll; uniform float u_energy;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 hash2(vec2 p){ return vec2(hash(p),hash(p+17.17)); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); vec2 u=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y); }
mat2 R=mat2(.8,.6,-.6,.8);
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=R*p*2.03+7.1; a*=.5; } return s; }
float fbm2(vec2 p){ return .62*noise(p)+.38*noise(R*p*2.1+3.7); }
float lum(vec3 c){ return dot(c*c,vec3(.2126,.7152,.0722)); }
// Text sits on top: hold the (gamma 2) luminance under a cap, softly, so 4.5:1 stands wherever the light goes.
vec3 cap(vec3 c,float m){ float l=lum(c); return l>m*.6 ? c*sqrt((m*.6+(m*.4)*(1.-exp(-(l-m*.6)/(m*.4))))/l) : c; }
vec3 dither(vec3 c){ float n=hash(gl_FragCoord.xy+fract(u_time)*61.)+hash(gl_FragCoord.xy+19.7+fract(u_time)*37.)-1.; return c+n/255.; }
// Outside the 1200 px column there is no text: the light may rise there. u_side is the column's half width in half windows.
uniform float u_side;
float sides(vec2 uv){ return smoothstep(u_side,u_side+.12,abs(uv.x*2.-1.)); }
`;

// Cloth: vertical folds that wander, seen as a velvet sheen (bright where the pile turns away from the eye).
const CLOTH = `
float foldH(float x,float w){ return sin(x*2.+w*2.1)*.56+sin(x*4.7+1.3+w*3.7)*.27+sin(x*10.3+w*5.)*.09; }
vec3 cloth(float x,float w,vec2 light,float gain,vec3 deep,vec3 body,vec3 sheen){
  float e=.035; float a=foldH(x,w), d=(foldH(x+e,w)-foldH(x-e,w))/(2.*e);
  vec3 n=normalize(vec3(-d*.62,0.,1.)); vec3 l=normalize(vec3(light,.72));
  float dif=max(dot(n,l),0.); float graze=pow(1.-abs(n.z),1.35); float deepen=smoothstep(-.95,.55,a);
  vec3 c=mix(deep,body,dif*deepen); c+=sheen*graze*(.35+.65*dif)*deepen*gain; return c;
}
`;

const SCENES = {
  velvet: {
    scale: 0.5,
    frag: CLOTH + `
uniform vec3 u_deep,u_body,u_sheen; uniform float u_cap;
void main(){ vec2 uv=gl_FragCoord.xy/u_res; float ar=u_res.x/u_res.y; vec2 p=vec2((uv.x-.5)*ar,uv.y);
  float t=u_time*.055; float w=fbm(vec2(p.x*.9+3.,p.y*.5-t+u_scroll*.10))*1.7+.25*sin(t*3.+p.x*1.2);
  float x=p.x*3.1+(p.y-.5)*.25*sin(t*2.+p.x)+u_ptr.x*.10;
  vec2 L=vec2(u_ptr.x*.55+.35*sin(t*1.7),.0);
  vec3 c=cloth(x,w,L,1.05,u_deep,u_body,u_sheen);
  float pool=exp(-pow(length((uv-vec2(.5+.28*u_ptr.x+.12*sin(t*2.3),.62-.10*u_ptr.y))*vec2(ar*.62,1.05)),2.)*2.3);
  float breath=.5+.5*sin(u_time*.22);
  float s=sides(uv); c*=.42+pool*(.80+.16*breath)+u_energy*1.2+s*.55;
  c*=.62+.38*smoothstep(0.,.6,uv.y);
  c=cap(c,u_cap*(1.+s*2.6+u_energy*3.)); gl_FragColor=vec4(dither(c),1.); }`,
    params: { u_deep: [0.050, 0.022, 0.024], u_body: [0.185, 0.022, 0.034], u_sheen: [0.44, 0.045, 0.075], u_cap: 0.0165 },
  },
  beams: {
    scale: 0.5,
    frag: `
uniform vec3 u_base,u_warm,u_red; uniform float u_cap;
float beam(vec2 p,vec2 o,float a,float w){ vec2 d=p-o; float c=cos(a),s=sin(a); vec2 q=vec2(d.x*c-d.y*s,d.x*s+d.y*c); float r=-q.y; if(r<0.) return 0.;
  float k=q.x/(w*(.12+r)); float core=exp(-k*k*k*k*3.2); return (core*.8+exp(-k*k*1.4)*.2)*exp(-r*r*1.15)*smoothstep(0.,.10,r); }
void main(){ vec2 uv=gl_FragCoord.xy/u_res; float ar=u_res.x/u_res.y; vec2 p=vec2((uv.x-.5)*ar,uv.y); float t=u_time;
  float hz=fbm(vec2(p.x*1.6+t*.035,p.y*1.5-t*.05+u_scroll*.25)); float dust=fbm2(vec2(p.x*5.-t*.06,p.y*4.+t*.10));
  float haze=.35+.95*hz*hz+.25*dust; float px=u_ptr.x*.16; float wd=ar*.5; float ww=.055+.085*min(ar,1.6);
  float b=0.,r=0.;
  b+=beam(p,vec2(-wd*.92,1.12), -.46+.10*sin(t*.17)+px,ww)*1.05;
  b+=beam(p,vec2( wd*.92,1.12),.46+.10*sin(t*.14+1.7)+px,ww)*1.05;
  r+=beam(p,vec2(-wd*.36,1.16), -.13+.17*sin(t*.11+.6)+px,ww*1.25)*1.15;
  r+=beam(p,vec2( wd*.40,1.16),.15+.17*sin(t*.13+2.9)+px,ww*1.25)*1.15;
  vec3 c=u_base*(.8+.5*hz)*(1.1-.5*uv.y); c+=u_red*r*haze*.42+u_warm*b*haze*.24;
  c+=u_red*exp(-uv.y*4.4)*(.05+.10*hz)*(1.+.25*sin(t*.3)); c*=1.+u_energy*1.4;
  float mote=0.; vec2 g=vec2(p.x*9.+t*.05,p.y*9.-t*.10); vec2 id=floor(g); vec2 f=fract(g)-.5; vec2 o=(hash2(id)-.5)*.7; mote=smoothstep(.05,.0,length(f-o))*step(.80,hash(id+4.))*(.5+.5*sin(t*1.3+hash(id)*20.));
  c+=u_warm*mote*(b+r*.6)*.55;
  c=cap(c,u_cap*(1.+sides(uv)*2.6+u_energy*2.5)); gl_FragColor=vec4(dither(c),1.); }`,
    params: { u_base: [0.062, 0.020, 0.030], u_warm: [1.0, 0.80, 0.70], u_red: [0.86, 0.07, 0.15], u_cap: 0.026 },
  },
  fog: {
    scale: 0.4,
    frag: `
uniform vec3 u_ink,u_grey,u_light; uniform float u_cap;
void main(){ vec2 uv=gl_FragCoord.xy/u_res; float ar=u_res.x/u_res.y; vec2 p=vec2((uv.x-.5)*ar,uv.y-.5); float t=u_time*.032;
  if(ar<1.) p*=1.45; p+=u_ptr*vec2(.035,-.03); p.y-=u_scroll*.07;
  vec2 q=vec2(fbm(p*1.25+vec2(0.,t)),fbm(p*1.25+vec2(5.2,1.3-t*.8)));
  vec2 r=vec2(fbm(p*1.5+q*1.9+vec2(1.7,9.2)+t*.7),fbm(p*1.5+q*1.9+vec2(8.3,2.8)-t*.5));
  float f=fbm(p*1.4+r*1.8); float veil=smoothstep(.22,.86,f+.25*length(q)-.05);
  vec3 c=mix(u_ink,u_grey,pow(veil,1.35)); c=mix(c,u_grey*1.55,smoothstep(.55,.95,r.x*f*1.9)*.55); c=mix(c,u_ink*.55,smoothstep(.45,.75,r.y)*.55);
  vec2 lp=p-vec2((ar<1.?.42:.30)*ar+.05*sin(t*3.)+u_ptr.x*.04,-.10+.03*cos(t*2.)); float gl=exp(-dot(lp,lp)*(ar<1.?14.:6.));
  c+=u_light*gl*(.06+.94*pow(1.-veil,2.2))*(.80+.20*sin(u_time*.35)+.06*sin(u_time*1.7))*(1.+u_energy*2.);
  c=cap(c,u_cap*(1.+sides(uv)*1.1+u_energy*2.)); gl_FragColor=vec4(dither(c),1.); }`,
    params: { u_ink: [0.030, 0.042, 0.060], u_grey: [0.140, 0.182, 0.238], u_light: [0.30, 0.040, 0.075], u_cap: 0.023 },
  },
  bokeh: {
    scale: 0.6,
    frag: `
uniform vec3 u_base,u_lilac,u_gold; uniform float u_cap;
vec3 bulbs(vec2 p,float s,float seed,float soft,float t){ vec2 g=p*s; vec2 id=floor(g); vec3 c=vec3(0.);
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 k=id+vec2(float(i),float(j)); vec2 h2=hash2(k+seed); float on=step(.46,hash(k+seed*1.7)); if(on<.5) continue;
    vec2 o=k+.5+(h2-.5)*.72+.05*vec2(sin(t*.23+h2.x*20.),cos(t*.19+h2.y*20.)); float r=mix(.20,.46,h2.x); float d=length(g-o)/r;
    float disc=smoothstep(1.,1.-soft,d)*(.55+.45*smoothstep(.45,1.,d)); float br=.55+.45*sin(t*(.35+h2.y*.5)+h2.x*31.); br*=br;
    c+=mix(u_lilac,u_gold,step(.62,h2.y))*disc*(.25+.75*br)*(.55+.45*h2.y); }
  return c; }
void main(){ vec2 uv=gl_FragCoord.xy/u_res; float ar=u_res.x/u_res.y; vec2 p=vec2((uv.x-.5)*ar,uv.y); float t=u_time;
  vec3 c=u_base*(.75+.55*fbm2(p*1.3+t*.02))+u_lilac*.05*exp(-dot(uv-vec2(.9,1.05),uv-vec2(.9,1.05))*2.4);
  vec2 par=vec2(u_ptr.x,-u_ptr.y);
  c+=bulbs(p+par*.012+vec2(t*.004,u_scroll*.05),1.55,3.1,.42,t)*.085;
  c+=bulbs(p+par*.028+vec2(-t*.006,u_scroll*.12),2.7,11.7,.26,t)*.115;
  c+=bulbs(p+par*.050+vec2(t*.009,u_scroll*.22),5.2,23.3,.16,t)*.13;
  c*=1.+u_energy*2.2; c=cap(c,u_cap*(1.+sides(uv)*2.4+u_energy*3.)); gl_FragColor=vec4(dither(c),1.); }`,
    params: { u_base: [0.078, 0.062, 0.118], u_lilac: [0.74, 0.62, 1.0], u_gold: [1.0, 0.70, 0.34], u_cap: 0.030 },
  },

  // ---------- event scenes: see-through where they do not draw (premultiplied alpha) ----------

  // Two velvet halves. u_open 0 closed to 1 gathered at the sides; u_pool the spotlight on the cloth; u_sway a push while moving.
  curtain: {
    scale: 0.8,
    frag: CLOTH + `
uniform float u_open,u_pool,u_sway,u_dim; uniform vec3 u_deep,u_body,u_sheen,u_trim; uniform vec2 u_at;
void main(){ vec2 uv=gl_FragCoord.xy/u_res; float ar=u_res.x/u_res.y; float sx=uv.x*2.-1.; float side=sx<0.?-1.:1.; float ax=abs(sx);
  float lag=(1.-uv.y); float e=u_open*1.16; e-=u_sway*.16*lag*lag; e+=.018*sin(uv.y*7.+u_time*1.6+side)*smoothstep(.02,.4,u_open)*(1.-u_open*.7);
  e=max(e,-.01); float s=(ax-e)/max(1.02-e*.86,.06);
  float px=2./u_res.x; float a=smoothstep(-px*1.5,px*1.5,ax-e);
  float shadow=(1.-a)*exp(-(e-ax)*9.)*.55*smoothstep(0.,.08,u_open);
  float n=max(1.,ar)*4.2; float w=fbm2(vec2(s*1.6+side*4.,uv.y*.55+u_time*.05+side))*1.5+.10*sin(u_time*.9+uv.y*3.);
  float x=s*n+(uv.y-.5)*.20*sin(s*5.+side)+.02*noise(vec2(gl_FragCoord.x*.35,gl_FragCoord.y*.06));
  vec2 L=vec2((u_at.x*2.-1.-sx)*.55,0.);
  vec3 c=cloth(x,w,L,1.15+u_open*.5,u_deep,u_body,u_sheen);
  float pool=exp(-pow(length((uv-u_at)*vec2(ar*.95,1.)),2.)*(4.6-u_open*2.6));
  c*=.20+.10*uv.y+pool*u_pool*1.15; c*=1.-.55*smoothstep(.80,1.02,uv.y)*(1.-u_open*.5); c*=1.-.35*smoothstep(.10,.0,uv.y);
  float tw=mix(.013,.030,u_open); float tr=smoothstep(tw,tw*.8,s)*smoothstep(.002,.005,s); float beadY=.80+.20*sin(uv.y*u_res.y*.22+s*60.); c=mix(c,u_trim*beadY*(.30+.95*pool*u_pool+.25*uv.y),tr*.92);
  float hem=smoothstep(.052,.046,uv.y)*smoothstep(.004,.012,uv.y); c=mix(c,u_trim*(.22+.6*pool*u_pool)*(.6+.4*sin(x*18.)),hem*.75);
  c*=1.-u_dim; c+=(hash(gl_FragCoord.xy+u_time)-.5)/200.;
  float al=max(a,shadow); gl_FragColor=vec4(max(c,0.)*a,al); }`,
    params: { u_open: 0, u_pool: 1, u_sway: 0, u_dim: 0, u_at: [0.5, 0.56], u_deep: [0.060, 0.004, 0.010], u_body: [0.44, 0.012, 0.035], u_sheen: [0.86, 0.10, 0.15], u_trim: [1.0, 0.78, 0.40] },
  },
  // Three spotlights over darkness. u_dark 0 to 1; u_a* the target (0 to 1 across, up), u_i* each light's strength, u_w its width.
  spots: {
    scale: 0.6,
    frag: `
uniform float u_dark,u_w; uniform vec2 u_a0,u_a1,u_a2,u_o0,u_o1,u_o2; uniform vec3 u_i; uniform vec3 u_warm,u_tint;
vec2 lit(vec2 p,vec2 o,vec2 a,float w){ vec2 ax=a-o; float L=length(ax); ax/=L; vec2 d=p-o; float r=dot(d,ax); float k=abs(d.x*ax.y-d.y*ax.x); float ww=w*(.10+max(r,0.)/L*.90);
  float cone=smoothstep(ww,ww*.35,k)*smoothstep(0.,.08,r)*(1.-smoothstep(L*.96,L*1.22,r));
  vec2 q=p-a; float along=dot(q,ax), across=q.x*ax.y-q.y*ax.x; float pool=1.-smoothstep(.62,1.05,length(vec2(across/w,along/(w*1.02)))); return vec2(cone*(.45+.55*r/L),pool); }
void main(){ vec2 uv=gl_FragCoord.xy/u_res; float ar=u_res.x/u_res.y; vec2 m=vec2(ar,1.); vec2 p=uv*m;
  vec2 a=lit(p,u_o0*m,u_a0*m,u_w)*u_i.x, b=lit(p,u_o1*m,u_a1*m,u_w)*u_i.y, c=lit(p,u_o2*m,u_a2*m,u_w)*u_i.z;
  float hz=.55+.75*fbm(vec2(p.x*2.2+u_time*.08,p.y*2.2-u_time*.12)); float cone=(a.x+b.x+c.x)*hz; float pool=max(a.y,max(b.y,c.y));
  float al=u_dark*(1.-clamp(pool,0.,1.)*.94)*(1.-clamp(cone,0.,1.)*.25);
  cone=1.-exp(-cone*1.1); vec3 col=u_warm*(cone*.20)+u_tint*(cone*.06+min(pool,1.)*.035); col+=(hash(gl_FragCoord.xy+u_time)-.5)/220.;
  al=clamp(max(al,lum(col)*.4),0.,1.); gl_FragColor=vec4(max(col,0.),al); }`,
    params: { u_dark: 1, u_w: 0.2, u_a0: [0.5, 0.5], u_a1: [0.5, 0.5], u_a2: [0.5, 0.5], u_o0: [0.5, 1.15], u_o1: [-0.05, 1.1], u_o2: [1.05, 1.1], u_i: [1, 0, 0], u_warm: [1.0, 0.86, 0.74], u_tint: [0.86, 0.10, 0.18] },
  },
  // A picture that prints to still ink and bleeds back to color. u_p 0 color to 1 print; u_img a texture (cover fit); u_fade its own opacity.
  ink: {
    scale: 1,
    texture: 'u_img',
    frag: `
uniform sampler2D u_img; uniform vec2 u_isize; uniform float u_p,u_fade,u_zoom,u_dot; uniform vec3 u_paper,u_inkc,u_edge;
void main(){ vec2 uv=gl_FragCoord.xy/u_res; float ar=u_res.x/u_res.y, ir=u_isize.x/u_isize.y; vec2 s=ar>ir?vec2(1.,ir/ar):vec2(ar/ir,1.);
  vec2 k=(uv-.5)*s/u_zoom+.5; vec3 c=texture2D(u_img,vec2(k.x,1.-k.y)).rgb; vec2 q=vec2(uv.x*ar,uv.y);
  float n=fbm(q*3.2)*.62+fbm(q*13.)*.16+length(uv-vec2(.5,.52))*.34; float m=smoothstep(n-.045,n+.045,u_p*1.32-.10);
  float g=dot(c,vec3(.30,.59,.11)); g=smoothstep(.03,.80,g);
  float a=.4; mat2 rt=mat2(cos(a),-sin(a),sin(a),cos(a)); vec2 cell=rt*gl_FragCoord.xy/u_dot; float d=length(fract(cell)-.5); float dotv=smoothstep(.10,-.10,d-sqrt(1.-g)*.62);
  float pr=mix(1.-dotv,g,.55); vec3 print=mix(u_inkc,u_paper,pr*.92)*(1.-.10*fbm(q*40.));
  float front=smoothstep(.10,.0,abs(u_p*1.32-.10-n))*step(.01,u_p)*step(u_p,.99);
  vec3 o=mix(c,print,m)+u_edge*front*.55; gl_FragColor=vec4(o*u_fade,u_fade); }`,
    params: { u_p: 0, u_fade: 1, u_zoom: 1, u_dot: 4, u_paper: [0.80, 0.83, 0.87], u_inkc: [0.045, 0.06, 0.085], u_edge: [1.0, 0.24, 0.30] },
  },
};
export const sceneNames = Object.keys(SCENES);

const VERT = 'attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }';

/**
 * A scene on a canvas: { set(params), draw(timeSeconds, inputs), resize(cssW, cssH), dispose(), canvas } or null without WebGL.
 * params are the scene's uniforms (numbers or arrays) and, for ink, image (an <img> that has loaded).
 */
export function createScene(canvas, name, params = {}, { maxDpr = 1.5, scale = 1, alpha = true, onLost = () => {} } = {}) {
  const def = SCENES[name];
  if (!def) return null;
  let gl = null;
  const attrs = { alpha, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: false };
  try { gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs); } catch { gl = null; }
  if (!gl) return null;
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  const fs = make(gl.FRAGMENT_SHADER, HEAD + def.frag);
  gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  let ready = false;
  let dead = false;
  const par = gl.getExtension('KHR_parallel_shader_compile');
  const uni = {};
  const values = { u_res: [1, 1], u_time: 0, u_ptr: [0, 0], u_scroll: 0, u_energy: 0, u_side: 2, ...def.params };
  let tex = null;
  /** True once the shader is in; asks without blocking where the browser compiles it on another thread. */
  function check() {
    if (ready || dead) return ready;
    if (par && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn(`[stage] ${name} did not compile:`, gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog)); dead = true; onLost(); return false; }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(prog, i); uni[u.name] = { loc: gl.getUniformLocation(prog, u.name), type: u.type }; }
    ready = true;
    return true;
  }
  function put(k, v) {
    const u = uni[k];
    if (!u) return;
    if (typeof v === 'number') { if (u.type === gl.SAMPLER_2D) gl.uniform1i(u.loc, v); else gl.uniform1f(u.loc, v); }
    else if (v.length === 2) gl.uniform2f(u.loc, v[0], v[1]);
    else if (v.length === 3) gl.uniform3f(u.loc, v[0], v[1], v[2]);
  }
  function setImage(img) {
    tex = tex || gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); // throws where the frame may not read the file: the caller falls back
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    values.u_isize = [img.naturalWidth || img.width, img.naturalHeight || img.height];
  }
  const set = (p) => { for (const [k, v] of Object.entries(p || {})) { if (k === 'image') setImage(v); else values[k.startsWith('u_') ? k : 'u_' + k] = v; } };
  const lost = (e) => { e.preventDefault(); dead = true; onLost(); };
  canvas.addEventListener('webglcontextlost', lost);
  try { set(params); } catch (e) { console.warn('[stage] the picture could not be used:', e.message); canvas.removeEventListener('webglcontextlost', lost); return null; }
  return {
    canvas, name, set,
    get dead() { return dead; },
    values,
    resize(w, hh) {
      const r = Math.min(globalThis.devicePixelRatio || 1, maxDpr) * def.scale * scale;
      const bw = Math.max(1, Math.round(w * r)), bh = Math.max(1, Math.round(hh * r));
      if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
      values.u_side = w >= 1240 ? Math.min(1.9, 1200 / w) : 2;
    },
    /** Draw one frame; false until the shader is ready. */
    draw(time, inputs = {}) {
      if (dead || !check()) return false;
      Object.assign(values, inputs);
      values.u_time = time;
      values.u_res = [canvas.width, canvas.height];
      gl.viewport(0, 0, canvas.width, canvas.height);
      for (const k of Object.keys(uni)) if (values[k] !== undefined) put(k, values[k]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost);
      dead = true;
      // Let the canvas leave the screen first: giving the context back in the same frame showed one white page in Chromium.
      setTimeout(() => { const x = gl.getExtension('WEBGL_lose_context'); if (x && !gl.isContextLost()) x.loseContext(); }, 1500);
    },
  };
}

/**
 * A scene for one moment inside host (the lock's gate, a layer over the page): { set, scene, canvas, ready } or null without WebGL.
 * It draws every frame until the signal fires or stop() is called. ready resolves after the first drawn frame (false if it never draws).
 */
export function eventScene(host, name, params, { onFrame, signal, maxDpr = 1.5, scale = 1, className = '' } = {}) {
  const canvas = h('canvas', { class: ['m-scene', className], 'aria-hidden': 'true' });
  const scene = createScene(canvas, name, params, { maxDpr, scale });
  if (!scene) return null;
  host.append(canvas);
  let first = null;
  const ready = new Promise((r) => { first = r; });
  const guard = setTimeout(() => first(false), 900);
  let size = 0;
  const stopFrame = onFrame((dt, t) => {
    if (!canvas.isConnected) { stop(); return; } // its layer was taken away: let the context go
    if (size % 20 === 0) scene.resize(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight);
    size += 1;
    if (scene.draw(t % 1000)) { clearTimeout(guard); first(true); }
    if (scene.dead) stop();
  }, { signal });
  let over = false;
  const stop = () => { if (over) return; over = true; clearTimeout(guard); first(false); stopFrame(); scene.dispose(); canvas.remove(); };
  if (signal) signal.addEventListener('abort', stop, { once: true });
  return { set: scene.set, scene, canvas, ready, stop, /** Keep the last frame on screen and stop drawing. */ freeze: stopFrame };
}

/** The ambient stage behind the page. show(scene, params), pause() (the player), hide() (calm), pulse(amount, ms), dim(0 to 1). */
export function createAmbient({ onFrame, pointer, isPhone, maxDpr, quality }) {
  const root = document.documentElement;
  let canvas = null;
  let scene = null;
  let stop = null;
  let energy = 0;
  let energyAim = 0;
  let frame = 0;
  let clock = 20;
  let shown = false;
  let size = '';

  function build(name, params) {
    drop();
    canvas = h('canvas', { class: 'm-stage', 'aria-hidden': 'true' });
    scene = createScene(canvas, name, params, { maxDpr: maxDpr(), alpha: false, onLost: () => { root.removeAttribute('data-stage'); if (stop) { stop(); stop = null; } } });
    if (!scene) { canvas = null; return false; }
    document.body.prepend(canvas);
    return true;
  }
  function drop() {
    if (stop) stop();
    stop = null;
    if (scene) scene.dispose();
    if (canvas) canvas.remove();
    scene = null; canvas = null; shown = false; size = '';
    root.removeAttribute('data-stage');
  }
  function run() {
    if (stop || !scene || scene.dead) return;
    stop = onFrame((dt) => {
      clock += dt;
      energy += (energyAim - energy) * (1 - Math.exp(-dt * (energyAim > energy ? 9 : 2.2)));
      frame += 1;
      const every = quality() < 2 ? 3 : isPhone() ? 2 : 1; // the light moves slowly: 30 frames a second is enough on a phone
      if (frame % every && shown) return;
      const now = `${window.innerWidth}x${canvas.clientHeight}`;
      if (now !== size) { size = now; scene.resize(window.innerWidth, canvas.clientHeight || window.innerHeight); }
      const ok = scene.draw(clock, { u_ptr: [pointer.x, pointer.y], u_scroll: pointer.scroll % 400, u_energy: energy });
      if (ok && !shown) { shown = true; root.dataset.stage = 'on'; canvas.classList.add('is-on'); }
    });
  }
  return {
    show(name, params = {}) { if (!scene || scene.dead || scene.name !== name) { if (!build(name, params)) return; } else scene.set(params); canvas.hidden = false; if (shown) root.dataset.stage = 'on'; run(); },
    pause() { if (stop) stop(); stop = null; if (canvas) canvas.hidden = true; root.removeAttribute('data-stage'); },
    hide: drop,
    set(params) { if (scene) scene.set(params); },
    /** A swell of light that falls back on its own. */
    pulse(amount = 1, ms = 500) { energyAim = amount; setTimeout(() => { energyAim = 0; }, ms); },
    dim(v = 1) { if (canvas) canvas.style.setProperty('--stage-on', String(1 - v)); },
    get running() { return !!stop; },
    state: () => ({ scene: scene && scene.name, running: !!stop, size: canvas ? [canvas.width, canvas.height] : null, shown }),
    scene: () => scene,
  };
}
