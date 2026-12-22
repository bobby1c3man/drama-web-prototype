// The painter behind living posters and the episode clips: one WebGL2 quad that stacks a poster's layers (back, middle, front, lettering) with parallax, depth of field, fog, weather in front of and behind the people, a travelling light, and film grain. Time is passed in, so the same scene renders live or offline, frame by frame.

/**
 * Weather recipes. far and near are particle fields behind and in front of the people:
 * [cells across, speed x, speed y (poster heights a second, down is +), size 0-0.4, stretch, sway, softness 0-1, density 0-1, twinkle 0-1, shape 0 dot | 1 paper, gain, color mix 0 mood | 1 white | 2 warm]
 */
export const WEATHER = {
  snow: { far: [[26, 0.1, 0.16, 0.12, 1, 0.5, 0.6, 0.8, 0, 0, 0.75, 1], [15, 0.17, 0.27, 0.12, 1.5, 0.5, 0.6, 0.75, 0, 0, 0.8, 1]], near: [[8, 0.3, 0.46, 0.15, 1.9, 0.4, 0.85, 0.65, 0, 0, 0.75, 1], [3.2, 0.5, 0.74, 0.2, 2.2, 0.3, 1, 0.3, 0, 0, 0.26, 1]], fog: [0.5, 0.05, 1], light: 0.5 },
  rain: { far: [[52, -0.05, 1.5, 0.08, 16, 0, 0.9, 0.7, 0, 0, 0.62, 0], [30, -0.08, 2.1, 0.07, 20, 0, 0.9, 0.62, 0, 0, 0.7, 1]], near: [[15, -0.16, 3.1, 0.05, 24, 0, 0.9, 0.55, 0, 0, 0.5, 1]], fog: [0.42, 0.025, 0], light: 1.1, neon: 1 },
  glass: { far: [[40, 0.02, 1.7, 0.05, 18, 0, 0.9, 0.35, 0, 0, 0.22, 2]], near: [[9, 0.008, -0.012, 0.05, 1, 0.8, 0.9, 0.35, 0.7, 0, 0.35, 2]], fog: [0.18, 0.015, 0], light: 0.55, glass: 1 },
  embers: { far: [[17, 0.05, -0.16, 0.055, 1.7, 1.1, 0.7, 0.55, 0.8, 0, 1.5, 0], [10, 0.08, -0.26, 0.06, 2.2, 1.1, 0.7, 0.5, 0.8, 0, 1.6, 0]], near: [[6.5, 0.14, -0.38, 0.05, 2.4, 0.9, 0.8, 0.42, 0.7, 0, 1.5, 0], [2.6, 0.2, -0.52, 0.1, 1.6, 0.7, 1, 0.3, 0.4, 0, 0.42, 0]], fog: [0.45, 0.045, 0], light: 0.8, fire: 1 },
  ash: { far: [[20, 0.05, 0.05, 0.08, 1, 1.2, 0.7, 0.55, 0.2, 0, 0.55, 0], [11, 0.08, 0.09, 0.07, 1.2, 1.2, 0.7, 0.5, 0.5, 0, 1, 0]], near: [[5, 0.13, 0.14, 0.07, 1.2, 1, 0.9, 0.4, 0.3, 0, 0.7, 0], [2.4, 0.18, 0.2, 0.14, 1, 0.8, 1, 0.25, 0.2, 0, 0.25, 0]], fog: [0.55, 0.03, 0], light: 0.6, fire: 0.5 },
  motes: { far: [[15, 0.012, -0.03, 0.06, 1, 1.6, 0.9, 0.55, 1, 0, 1.3, 0], [9, -0.015, -0.045, 0.06, 1, 1.6, 0.9, 0.5, 1, 0, 1.3, 1]], near: [[5, 0.02, -0.06, 0.055, 1, 1.4, 0.95, 0.42, 0.9, 0, 1.1, 0], [2.3, -0.02, -0.08, 0.13, 1, 1, 1, 0.3, 0.6, 0, 0.3, 0]], fog: [0.5, 0.02, 0], light: 0.8 },
  mist: { far: [], near: [[12, 0.05, 0.004, 0.03, 1, 1, 0.9, 0.3, 0.6, 0, 0.35, 2]], fog: [0.95, 0.035, 2], light: 0.7, godray: 0.35 },
  gold: { far: [[14, 0.01, 0.05, 0.05, 1, 1.4, 0.9, 0.5, 1, 0, 1.2, 2]], near: [[12, 0.03, 0.12, 0.09, 1, 1, 0.1, 0.3, 1, 1, 1.05, 2], [7, 0.05, 0.19, 0.085, 1, 1, 0.5, 0.24, 1, 1, 0.85, 2]], fog: [0.35, 0.02, 2], light: 1, bokeh: 1 },
  stars: { far: [[24, 0.002, 0.001, 0.045, 1, 0, 0.8, 0.45, 1, 0, 1, 1]], near: [[6, 0.03, -0.01, 0.035, 1, 1, 0.9, 0.3, 0.5, 0, 0.45, 1]], fog: [0.8, 0.035, 1], light: 0.6, low: 1 },
  haze: { far: [[12, 0.01, -0.012, 0.045, 1, 1.4, 0.9, 0.5, 0.9, 0, 0.7, 2]], near: [[5.5, 0.015, -0.02, 0.05, 1, 1.4, 0.95, 0.42, 0.8, 0, 0.6, 2], [2.1, 0.02, -0.025, 0.15, 1, 1, 1, 0.3, 0.4, 0, 0.16, 2]], fog: [0.4, 0.015, 2], light: 0.9, godray: 1 },
  city: { far: [[16, 0.006, -0.006, 0.03, 1, 1.4, 0.9, 0.35, 0.8, 0, 0.4, 1]], near: [[4.5, 0.012, -0.014, 0.035, 1, 1.4, 0.95, 0.35, 0.7, 0, 0.35, 1]], fog: [0.2, 0.012, 1], light: 0.9, bands: 1 },
  smoke: { far: [[13, 0.008, -0.02, 0.04, 1, 1.4, 0.9, 0.4, 0.9, 0, 0.7, 2]], near: [[5, 0.012, -0.03, 0.04, 1, 1.4, 0.95, 0.35, 0.8, 0, 0.5, 2]], fog: [0.8, 0.03, 2], light: 1, bokeh: 0.5 },
};

const VERT = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = p * .5 + .5; v.y = 1. - v.y; gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uBack, uMid, uFront, uTitle, uNoise;
uniform vec2 uRes, uAt, uSpan;           // canvas size; poster uv at the canvas center, and poster uv the canvas spans
uniform float uT, uHasMid, uTitleA, uWide, uAlpha, uWipe, uDir, uGrain, uFlatten;
uniform vec4 uCam;                        // x, y, dolly, roll
uniform vec3 uDepth;                      // how far back, middle, and front move (poster widths)
uniform vec4 uLod;                        // blur of back, middle, front, and near weather
uniform vec3 uMood, uTint; uniform float uTintA;
uniform vec3 uFog; uniform vec4 uFx;      // fx: neon, fire, bokeh, bands
uniform vec4 uFx2;                        // godray, glass, low (stars above, cloud below), light gain
uniform vec4 uFar[6], uNear[6]; uniform int uFarN, uNearN;
uniform float uPart, uLightX, uExpo;      // weather amount; where the travelling light is (-1.5 to 1.5); exposure
uniform float uAR, uVeil, uRim;                 // the art's shape; extra fog in front of the lens (the clips' reveals)
#define AR uAR

float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
vec4 h4(vec2 q){ vec4 a = fract(vec4(q.xyxy) * vec4(.1031, .1030, .0973, .1099)); a += dot(a, a.wzxy + 33.33); return fract((a.xxyz + a.yzzw) * a.zywx); }
float n2(vec2 q){ return texture(uNoise, q).r; }
float fbm(vec2 q){ return n2(q * .031) * .5 + n2(q * .067 + .37) * .3 + n2(q * .143 + .71) * .2; }
vec3 pal(float k){ return k < .5 ? uMood : k < 1.5 ? vec3(.93, .97, 1.) : vec3(1., .82, .56); }

// one field of particles: a grid that travels with the wind; every column has its own speed, every cell its own size, place, and phase
vec3 field(vec2 q, vec4 a, vec4 b, vec4 c, float seed){
  vec2 vel = a.yz; float cells = a.x, sp = max(length(vel), 1e-4); vec2 d = vel / sp;
  vec2 r = b.x > 1.05 ? vec2(q.x * d.y - q.y * d.x, dot(q, d)) : q;   // streaks line up with the wind
  vec2 g = vec2(cells, cells / max(1., b.x * .55));
  vec2 s = r * g; float col = floor(s.x);
  float fast = .72 + .56 * h1(col + seed * 17.);
  if (b.x > 1.05) s.y -= uT * sp * g.y * fast; else { s -= uT * vel * g; s.y -= uT * vel.y * g.y * (fast - 1.); }
  s.y += h1(col * 3.1 + seed) * 7.;
  vec2 id = floor(s), f = fract(s) - .5; vec4 r4 = h4(id + seed * 31.7);
  if (r4.x > b.w) return vec3(0.);
  float ph = r4.y * 6.283;
  vec2 off = (r4.zw - .5) * .5; off.x += sin(uT * (.5 + r4.y) + ph) * .12 * b.y; off.y += cos(uT * (.37 + r4.z * .5) + ph) * .06 * b.y;
  float size = a.w * (.45 + .75 * r4.w); off = clamp(off, vec2(size * 1.15 - .48), vec2(.48 - size * 1.15)); // never cut by its cell's edge
  vec2 e = f - off;
  float m;
  if (c.y > .5) {                                                     // a slip of gold paper, turning as it falls
    float w = uT * (1.2 + 2.2 * r4.y) + ph, cs = cos(ph + uT * .6), sn = sin(ph + uT * .6);
    e = mat2(cs, -sn, sn, cs) * e; float turn = abs(cos(w));
    vec2 bx = vec2(size * .55, size * 1.1 * max(turn, .12)); vec2 z = smoothstep(bx + .02 + b.z * .06, bx - .01, abs(e));
    m = z.x * z.y * (.28 + .9 * pow(turn, 6.));
  } else {
    e.y *= b.x > 1.05 ? g.x / g.y / b.x : 1.;
    m = smoothstep(size, size * (1. - b.z) - .001, length(e)); m *= m * (3. - 2. * m) * .6 + .4;
  }
  float tw = mix(1., .35 + .65 * (.5 + .5 * sin(uT * (.7 + 1.9 * r4.z) + ph)), c.x);
  return pal(c.w) * (m * tw * c.z);
}

// drops running down a window: a few slow big ones with trails, many small ones that sit; returns the bend of the picture
vec3 drops(vec2 q){
  vec3 acc = vec3(0.);
  for (int k = 0; k < 2; k++) {
    float sc = k == 0 ? 7. : 12.; vec2 g = vec2(sc, sc * .42); vec2 s = q * g; float col = floor(s.x);
    s.y -= uT * .045 * g.y * (.6 + .8 * h1(col + float(k) * 9.)) ; s.y += h1(col * 1.7) * 5.;
    vec2 id = floor(s), f = fract(s) - .5; vec4 r = h4(id + float(k) * 13.);
    float run = fract(uT * (.05 + .06 * r.x) + r.y), y = (.42 - .84 * smoothstep(0., 1., run)) * -1.;
    float x = (r.z - .5) * .5 + .05 * sin(y * 14. + r.w * 6.);
    vec2 e = (f - vec2(x, y)) / vec2(1., g.x / g.y) ; e.y *= 1.; e = (f - vec2(x, y)) * vec2(1., g.x / g.y * .42);
    float dr = smoothstep(.11, .03, length(e)), tr = smoothstep(.05, .0, abs(f.x - x)) * step(f.y, y) * smoothstep(-.5, y, f.y);
    acc.xy += e * dr * 1.6; acc.z += dr + tr * .35;
  }
  vec2 s = q * 34.; vec2 id = floor(s); vec4 r = h4(id); vec2 e = fract(s) - .5 - (r.xy - .5) * .6; float fade = fract(uT * .06 * (.5 + r.z) + r.w);
  float dr = smoothstep(.24, .06, length(e)) * step(r.z, .4) * (1. - fade); acc.xy += e * dr * .9; acc.z += dr * .6;
  return acc;
}

vec2 plane(vec2 uv, float d, float sgn){                              // the same picture seen from a camera that moved: near planes move and grow more
  vec2 c = vec2(.5, .42), q = uv - c; q.x *= AR; float cr = cos(uCam.w), sr = sin(uCam.w); q = mat2(cr, -sr, sr, cr) * q; q.x /= AR;
  return c + q / (1. + uCam.z * sgn) - vec2(uCam.x, uCam.y * AR) * d;
}
vec4 lay(sampler2D s, vec2 uv, float lod){
  vec4 c = textureLod(s, uv, lod);
  if (lod > .6) { vec2 e = exp2(lod) / vec2(1272. * uAR, 1272.) * .7; c = c * .4 + .15 * (textureLod(s, uv + e * vec2(1., .4), lod) + textureLod(s, uv + e * vec2(-1., -.4), lod) + textureLod(s, uv + e * vec2(-.4, 1.), lod) + textureLod(s, uv + e * vec2(.4, -1.), lod)); }
  return c;
}
float edge(vec2 uv){                                                  // a poster set in a wide picture melts away at its sides
  if (uWide < .5) return 1.;
  return smoothstep(-.005, .16, uv.x) * smoothstep(1.005, .84, uv.x);
}
void main(){
  vec2 uv = uAt + (v - .5) * uSpan;
  vec2 q = vec2(uv.x * AR, uv.y);                                    // square units, one poster tall
  // the cut: a soft diagonal edge that crosses the picture with light on it
  float a = uAlpha, seam = 0.;
  if (uWipe < 1.) { float x = (uDir > 0. ? 1. - v.x : v.x) + (v.y - .5) * .22; float k = uWipe * 1.75 - .35; a *= smoothstep(k + .16, k - .16, x); seam = exp(-pow((x - k) * 5., 2.)) * sin(uWipe * 3.1416); }
  if (a < .003) { o = vec4(0.); return; }

  vec2 ub = plane(uv, uDepth.x, -.35), um = plane(uv, uDepth.y, .45), uf = plane(uv, uDepth.z, 1.);
  vec3 gl = vec3(0.); if (uFx2.y > .5) { gl = drops(vec2(ub.x * AR, ub.y)); ub += gl.xy * .09; }
  float far = uWide > .5 ? smoothstep(.06, -.45, uv.x) + smoothstep(.94, 1.3, uv.x) : 0.;
  vec3 col = lay(uBack, ub, uLod.x + far * 3.6).rgb;
  float bl = dot(col, vec3(.3, .59, .11));
  if (uFx2.y > .5) col += (col * .5 + .02) * clamp(gl.z, 0., 1.) * .5;
  // lights in the background breathe: neon, windows, fire
  float hi = smoothstep(.42, .85, bl);
  if (uFx.x > .5) col += col * hi * (.35 * sin(uT * 1.7 + ub.x * 9.) + .25 * sin(uT * 2.9 + ub.y * 13.));
  if (uFx.y > .0) col *= 1. + uFx.y * .22 * (n2(vec2(uT * .11, ub.y * .1)) - .5) * 2. * smoothstep(.12, .5, bl) + uFx.y * .12 * (fbm(vec2(q.x * 3., q.y * 4. + uT * .6)) - .5);
  if (uFx.z > .0) {                                                   // out-of-focus lamps drifting far behind
    vec2 s = (q + vec2(uT * .006, uT * -.004) + uCam.xy * uDepth.x * 2.) * 4.6; vec4 r = h4(floor(s)); vec2 e = fract(s) - .5 - (r.xy - .5) * .3;
    float d = length(e), R = .16 + .16 * r.z; float b = smoothstep(R, R - .05, d) * (.55 + .45 * smoothstep(R * .5, R, d)) * step(r.w, .42);
    col += vec3(1., .68, .34) * b * .10 * uFx.z * (.6 + .4 * sin(uT * (.4 + r.x) + r.y * 6.)) * smoothstep(.75, .3, q.y);
  }
  if (uFx.w > .5) {                                                   // headlights and signs sliding over the glass
    float x = q.x * 1.5 + q.y * .35; float b1 = exp(-pow((fract(x * .55 - uT * .055) - .5) * 9., 2.)), b2 = exp(-pow((fract(x * .8 - uT * .034 + .4) - .5) * 14., 2.));
    col += (vec3(.75, .88, 1.) * b1 * .22 + vec3(1., .78, .55) * b2 * .16) * (.35 + bl);
  }
  vec2 fq = q * 2.1 + vec2(-uT * uFog.y * 4., uT * uFog.y * 1.); float fg = fbm(fq + fbm(fq * .5 + uT * .03) * .8);
  float fy = uFx2.z > .5 ? smoothstep(.42, .75, q.y) : mix(.55, 1., smoothstep(.1, .9, q.y));
  vec3 fc = mix(uMood, uFog.z > 1.5 ? vec3(1., .84, .66) : uFog.z > .5 ? vec3(.86, .92, 1.) : uMood, .45);
  float fa = smoothstep(.40, .70, fg) * uFog.x * fy;
  col = mix(col, fc * (.32 + bl * .75), fa * .62);
  for (int i = 0; i < uFarN; i += 3) col += field(q + uCam.xy * uDepth.x * .5, uFar[i], uFar[i + 1], uFar[i + 2], float(i) + 1.) * uPart * (uFx2.z > .5 ? smoothstep(.55, .2, q.y) * smoothstep(.34, .08, bl) : 1.);

  // the light that travels across the scene, and what it catches
  float L = exp(-pow((uv.x - .5 + (uv.y - .4) * .3 - uLightX) * 2.1, 2.)) * uFx2.w;
  col *= 1. + L * .38;
  if (uFx2.x > 0.) { vec2 s = uv - vec2(.95, -.12); float an = atan(s.y, s.x); float ray = n2(vec2(an * .062 + uT * .0011, .2)) * .6 + n2(vec2(an * .13 - uT * .0016, .7)) * .4; col += vec3(1., .74, .48) * smoothstep(.42, .85, ray) * smoothstep(1.5, .1, length(s)) * uFx2.x * .30; }

  if (uHasMid > .5) {
    vec4 m = lay(uMid, um, uLod.y); m *= edge(um) ;
    float rim = clamp(m.a - textureLod(uMid, um + vec2(.012, -.006), 2.).a, 0., 1.);
    m.rgb *= 1. + L * .28; m.rgb += mix(uMood, vec3(1.), .35) * uRim * rim * rim * m.a * (.08 + L * .3) * (.35 + dot(m.rgb, vec3(.9)));
    col = m.rgb + col * (1. - m.a);
    float fg2 = smoothstep(.42, .72, fbm(fq * 1.3 + 4.7)) * uFog.x * smoothstep(.35, 1., q.y); col = mix(col, fc * .5, fg2 * .22);
  }
  if (uNearN > 3) col += field(q + uCam.xy * uDepth.y * .6, uNear[0], uNear[1], uNear[2], 21.) * uPart * .7;
  {
    vec4 f = lay(uFront, uf, uLod.z); f *= edge(uf);
    float al = textureLod(uFront, uf + vec2(.014, -.008), 2.).a; float rim = clamp(f.a - al, 0., 1.);
    f.rgb *= 1. + L * .30; f.rgb += mix(uMood, vec3(1.), .4) * uRim * rim * rim * f.a * (.10 + L * .42) * (.35 + dot(f.rgb, vec3(.9)));
    col = f.rgb + col * (1. - f.a);
  }
  if (uTitleA > 0.) { vec4 t = texture(uTitle, plane(uv, uDepth.z * .35, .25)); t.rgb *= 1. + L * .25; col = mix(col, t.rgb + col * (1. - t.a), uTitleA); }
  for (int i = uNearN > 3 ? 3 : 0; i < uNearN; i += 3) { vec4 b = uNear[i + 1]; b.z = min(1., b.z + uLod.w * .3); col += field(q - uCam.xy * uDepth.z * 1.6, uNear[i], b, uNear[i + 2], float(i) + 40.) * uPart; }
  // a veil of fog close to the lens
  float nf = smoothstep(.44, .76, fbm(q * 1.5 + vec2(-uT * uFog.y * 6., 0.) + 9.)) * uFog.x; col = mix(col, fc * .7, nf * .24 * smoothstep(.2, 1., q.y));
  if (uVeil > 0.) { float vf = smoothstep(.3, .7, fbm(q * 1.1 + vec2(-uT * .09, uT * .03) + 3.)); col = mix(col, fc * (.34 + .16 * vf) + col * .25, clamp(uVeil * (.62 + .55 * vf), 0., 1.)); }

  float lum = dot(col, vec3(.3, .59, .11));
  if (uTintA > 0.) col = mix(col, uTint * (lum * 1.5 + .02) + col * .12, uTintA);
  col *= uExpo;
  col += (vec3(1., .93, .84) * .55 + uMood * .5) * seam * .55;
  vec2 c = v - .5; col *= 1. - dot(c, c) * .5;
  col = col / (1. + max(col - .82, 0.) * .75);                        // a shoulder: highlights roll off instead of clipping
  if (uGrain > 0.) { vec4 g = h4(floor(v * uRes / 1.5) + fract(uT * 7.3) * 517.); col += (g.x + g.y - 1.) * uGrain * (.45 + .55 * (1. - lum)); }
  o = vec4(clamp(col, 0., 1.) * a, a);
}`;

const loc = (gl, p, n) => gl.getUniformLocation(p, n);
export const hex = (s) => { const n = parseInt(String(s).replace('#', ''), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

async function bitmap(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return createImageBitmap(await r.blob(), { premultiplyAlpha: 'premultiply' });
}

/** A painter on one canvas, or null where WebGL2 is missing. info objects are entries of data/layers.json. */
export function createPainter(canvas, { preserve = false, keep = 3, base = '' } = {}) {
  let gl = null;
  try { gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'default', preserveDrawingBuffer: preserve }); } catch { gl = null; }
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  const par = gl.getExtension('KHR_parallel_shader_compile');
  let linked = null;
  const U = {};
  function link() {
    if (linked !== null) return linked;
    linked = !!gl.getProgramParameter(prog, gl.LINK_STATUS);
    if (!linked) { if (!gl.isContextLost()) console.warn('[living] shader:', gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog)); return false; }
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uBack', 'uMid', 'uFront', 'uTitle', 'uNoise', 'uRes', 'uAt', 'uSpan', 'uT', 'uHasMid', 'uTitleA', 'uWide', 'uAlpha', 'uWipe', 'uDir', 'uGrain', 'uCam', 'uDepth', 'uLod', 'uMood', 'uTint', 'uTintA', 'uFog', 'uFx', 'uFx2', 'uFar', 'uNear', 'uFarN', 'uNearN', 'uPart', 'uLightX', 'uExpo', 'uAR', 'uVeil', 'uRim']) U[n] = loc(gl, prog, n);
    ['uBack', 'uMid', 'uFront', 'uTitle', 'uNoise'].forEach((n, i) => gl.uniform1i(U[n], i));
    // smooth value noise, tiled
    const N = 128, px = new Uint8Array(N * N); let s = 7;
    for (let i = 0; i < px.length; i++) { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; px[i] = (s >> 12) & 255; }
    const nt = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, nt);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, px);
    for (const [k, w] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  }
  /** Resolves once the shader has compiled, without holding the main thread where the browser allows it. */
  async function ready() {
    if (par) for (let i = 0; i < 200 && linked === null && !gl.isContextLost() && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR); i++) await new Promise((r) => setTimeout(r, 16));
    return !gl.isContextLost() && link();
  }

  const scenes = new Map(); // id -> { info, tex, ready }
  function texture(img, mirror) {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); // the bitmap is premultiplied already
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    const wrap = mirror ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
    for (const [k, w] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
    if (img.close) img.close();
    return t;
  }
  /** Load a series' layers (kept for the last few shown). title: load the lettering too. */
  function load(info, { title = false } = {}) {
    const key = info.id;
    let s = scenes.get(key);
    if (s && (!title || s.title)) { scenes.delete(key); scenes.set(key, s); return s.ready; }
    s = { info, tex: {}, title, ok: false };
    scenes.set(key, s);
    s.ready = (async () => {
      const files = { back: info.files.back, mid: info.files.mid, front: info.files.front, title: title ? info.files.title : null };
      const names = Object.keys(files).filter((k) => files[k]);
      const imgs = await Promise.all(names.map((k) => bitmap(base + files[k])));
      if (!(await ready())) throw new Error('no shader');
      for (let i = 0; i < names.length; i++) { // one upload a frame keeps the page smooth
        if (gl.isContextLost()) throw new Error('context lost');
        s.tex[names[i]] = texture(imgs[i], names[i] === 'back');
        if (!preserve) await new Promise((r) => setTimeout(r, 8));
      }
      s.ok = true;
      for (const [k, old] of [...scenes].sort((x, y) => (x[1].used || 0) - (y[1].used || 0))) { // the longest unseen goes; never one on screen, loading, or just asked for
        if (scenes.size <= keep) break;
        if (k === key || !old.ok || performance.now() - (old.used || 0) < 2500) continue;
        scenes.delete(k); Object.values(old.tex).forEach((t) => gl.deleteTexture(t)); old.ok = false;
      }
      return s;
    })();
    s.ready.catch(() => { if (scenes.get(key) === s) scenes.delete(key); });
    return s.ready;
  }
  const blank = () => { if (!blank.t) { blank.t = gl.createTexture(); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, blank.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); } return blank.t; };
  const flat = (list, half) => { const l = half ? list.slice(0, Math.max(1, list.length - 1)) : list; const a = new Float32Array(24); l.slice(0, 2).forEach((r, i) => a.set(r, i * 12)); return [a, Math.min(2, l.length) * 3]; };

  function clear() { gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  /**
   * Draw one scene. view: { t, at: [u, v], span: [u, v], cam: [x, y, dolly, roll], depth: [back, mid, front],
   * lod: [back, mid, front, near], alpha, wipe, dir, title, wide, light, grain, tint: [hex, amount], weather, expo, veil, back }.
   */
  function draw(s, view) {
    if (!s || !s.ok || !link() || gl.isContextLost()) return false;
    s.used = performance.now();
    const { info } = s, w = WEATHER[info.weather] || WEATHER.haze, m = view;
    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t || blank()); };
    bind(0, s.tex.back); bind(1, s.tex.mid); bind(2, m.back ? null : s.tex.front); bind(3, s.tex.title);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform2fv(U.uAt, m.at); gl.uniform2fv(U.uSpan, m.span);
    gl.uniform1f(U.uT, m.t % 4096); gl.uniform1f(U.uHasMid, s.tex.mid && !m.back ? 1 : 0);
    gl.uniform1f(U.uTitleA, s.tex.title ? (m.title || 0) : 0); gl.uniform1f(U.uWide, m.wide ? 1 : 0);
    gl.uniform1f(U.uAlpha, m.alpha ?? 1); gl.uniform1f(U.uWipe, m.wipe ?? 1); gl.uniform1f(U.uDir, m.dir || 1);
    gl.uniform1f(U.uGrain, m.grain ?? 0.035); gl.uniform4fv(U.uCam, m.cam); gl.uniform3fv(U.uDepth, m.depth); gl.uniform4fv(U.uLod, m.lod);
    gl.uniform3fv(U.uMood, hex(info.mood)); const tint = m.tint || ['#000000', 0]; gl.uniform3fv(U.uTint, hex(tint[0])); gl.uniform1f(U.uTintA, tint[1]);
    gl.uniform3fv(U.uFog, w.fog);
    gl.uniform4f(U.uFx, w.neon || 0, w.fire || 0, w.bokeh || 0, w.bands || 0);
    gl.uniform4f(U.uFx2, w.godray || 0, w.glass || 0, w.low || 0, w.light ?? 0.7);
    const [fa, fn] = flat(w.far, m.lite), [na, nn] = flat(w.near, m.lite);
    gl.uniform4fv(U.uFar, fa); gl.uniform4fv(U.uNear, na); gl.uniform1i(U.uFarN, fn); gl.uniform1i(U.uNearN, nn);
    gl.uniform1f(U.uPart, m.weather ?? 1); gl.uniform1f(U.uLightX, m.light ?? 0); gl.uniform1f(U.uExpo, m.expo ?? 1);
    gl.uniform1f(U.uAR, info.size ? info.size[0] / info.size[1] : 405 / 636); gl.uniform1f(U.uVeil, m.veil || 0); gl.uniform1f(U.uRim, info.rim ?? 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }
  return {
    gl, load, ready, clear, draw,
    lost: () => gl.isContextLost(),
    // The context goes back a moment later: a poster morph may still be photographing this canvas, and a lost one photographs white.
    destroy() { scenes.clear(); setTimeout(() => { const x = gl.getExtension('WEBGL_lose_context'); if (x && !gl.isContextLost()) x.loseContext(); canvas.width = canvas.height = 1; }, 1500); },
  };
}
