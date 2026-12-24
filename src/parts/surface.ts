/**
 * What arenas built by hand are made of. Every pattern is painted once by the graphics card into one stack of sheets, so
 * the whole town is a single material and a handful of draw calls, however many things stand in it.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { noiseTexture, seeded } from '../textures.ts';
import type { Build, Bucket, Kind, Part } from './build.ts';
import { KINDS, SPRIGS } from './build.ts';

/** Metres one sheet covers, how it takes light, and how strongly its relief shows. */
const MADE: Record<Kind, { size: number; metal?: number; bump?: number; moss?: number }> = {
  plaster: { size: 4, bump: 0.6 }, wood: { size: 2.24 }, deck: { size: 3.2 }, earth: { size: 4.2 }, ceramic: { size: 2.4, bump: 0.7 }, tile: { size: 3.2 },
  copper: { size: 4.4, metal: 0.45 }, solar: { size: 2.6, metal: 0.25 }, cloth: { size: 2.4, bump: 0.4 }, stone: { size: 3.6, bump: 1.3 }, metal: { size: 2.6, metal: 0.25 },
  soil: { size: 3.2, bump: 1.6 }, bush: { size: 2, bump: 2 }, layers: { size: 9.6, bump: 3.4, moss: 0.5 }, rock: { size: 5.4, bump: 2, moss: 0.5 }, shingle: { size: 3.68, bump: 1.2 },
  turf: { size: 3.2, bump: 1.4 }, pane: { size: 1 }, screen: { size: 1 }, drawers: { size: 2.48 }, glow: { size: 1 }, slab: { size: 4.5, bump: 1.4, moss: 0.25 }, water: { size: 8, bump: 0.5 },
  cast: { size: 4.8, moss: 0.3 }, grille: { size: 1.2, metal: 0.3 }, algae: { size: 3 },
};

/**
 * One function per material. `u` runs from 0 to 1 over a sheet, and everything repeats at its edges. Each sets the tone
 * `c` (1 leaves the colour as it is), `own` (how much of `c` is a colour of its own), height, roughness and light.
 */
const PAINT: Record<Kind, string> = {
  plaster: `
    float n = tx(u).r * .6 + tx(u * 3.).g * .4, mend = smoothstep(.6, .63, tx(u * 2. + .3).b);
    c *= .84 + .3 * n + .07 * mend; h = tx(u * 7.).r * .12 + mend * .1;
    float crack = smoothstep(.012, .0, abs(tx(u * 2. + .7).r - .5)) * smoothstep(.5, .62, tx(u * 3. + .1).g);
    c *= 1. - .35 * crack; c *= 1. - .16 * smoothstep(.55, .75, tx(vec2(u.x * 9., u.y)).r); r = .9;`,
  wood: `
    float y = u.y * 16., id = mod(floor(y), 16.), k = hash(vec2(id, 3.)), g = tx(vec2(u.x + k, u.y * 12. + k * 7.)).r, end = ln(u.x + k, .0025);
    c *= (.7 + .52 * g) * (.86 + .24 * k); float seam = max(ln(y, .045), end); c *= 1. - .5 * seam; h = .5 + g * .25 - seam * .5; r = .74;`,
  deck: `
    float y = u.y * 10., id = mod(floor(y), 10.), k = hash(vec2(id, 7.)), g = tx(vec2(u.x + k, u.y * 9. + k * 5.)).r, x = u.x + k, end = ln(x, .003), seam = max(ln(y, .05), end);
    // Old boards go silver; the ones replaced this year are still honey coloured
    float fresh = step(.8, k); c *= (.76 + .45 * g) * (.86 + .22 * k); c = mix(c, vec3(.72, .69, .62) * (.7 + .5 * g), .3 * (1. - fresh)); own = .3 * (1. - fresh);
    c *= mix(vec3(1.), vec3(1.25, 1.05, .8), fresh);
    vec2 nail = vec2((fract(x + .5) - .5) * 3.2, (fract(y) - .5) * .32); nail.x = abs(nail.x) - .07; nail.y = abs(nail.y) - .09;
    c *= 1. - .6 * smoothstep(.016, .008, length(nail)); c *= 1. - .72 * seam; h = .5 + .2 * g - .6 * seam; r = .82;`,
  earth: `
    float y = u.y * 10. + (tx(vec2(u.x, u.y)).r - .5) * 2.2, b = mod(floor(y), 10.), f = fract(y), t = mix(hash(vec2(b, 11.)), hash(vec2(mod(b + 1., 10.), 11.)), smoothstep(.75, 1., f));
    c = mix(c, vec3(1.3, 1.22, 1.08), smoothstep(.55, .75, t)); c = mix(c, vec3(.72, .56, .5), smoothstep(.32, .15, t));
    c *= .82 + .36 * tx(u * vec2(3., 8.)).b; float seam = ln(u.y * 3., .008); c *= 1. - .35 * seam; h = tx(u * 9.).g * .5 + t * .2 - seam * .4; r = .95;`,
  ceramic: `
    vec2 g = u * vec2(2., 4.); g.x += .5 * mod(floor(g.y), 2.); vec2 id = mod(floor(g), vec2(2., 4.)); float seam = max(ln(g.x, .008), ln(g.y, .016));
    c *= .92 + .12 * hash(id) + .06 * (tx(u * 2.).r - .5); c *= 1. - .42 * seam; float chip = smoothstep(.7, .74, tx(u * 6.).g) * step(.5, tx(u * 2. + .4).r);
    c *= 1. - .3 * chip; h = .5 - seam * .5 - chip * .2; r = .34 + .4 * chip;`,
  tile: `
    vec2 g = u * 8., id = mod(floor(g), 8.), f = fract(g) - .5; float k = hash(id), turn = mod(id.x + id.y, 2.);
    float ring = smoothstep(.07, .04, abs(length(vec2(abs(f.x), abs(f.y)) - .5) - .42)); float seam = max(ln(g.x, .028), ln(g.y, .028));
    c *= .78 + .4 * k; c = mix(c, vec3(.82, .77, .64), ring * .6 + turn * .0); own = ring * .6; c *= 1. - .5 * seam; h = .5 - seam * .5; r = .28;`,
  copper: `
    float v = tx(vec2(u.x * 2., u.y)).r * .6 + tx(u * 4.).g * .4, green = smoothstep(.42, .6, v), seam = ln(u.x * 4., .012);
    c *= .8 + .4 * tx(u * 5.).b; c = mix(c, vec3(.17, .47, .4) * (.8 + .5 * tx(u * 3.).r), green * .85); own = green * .85; c *= 1. - .5 * seam; h = .5 + seam * .4 + v * .1; r = mix(.42, .72, green);`,
  solar: `
    vec2 g = u * 5.; float seam = max(ln(u.x, .012), ln(u.y, .012)), fine = max(ln(g.x, .022), ln(g.y, .022));
    c *= .78 + .5 * hash(mod(floor(g), 5.)); c = mix(c, vec3(.3, .46, .66), .5 * fine); own = .5 * fine; c = mix(c, vec3(.8, .76, .64), seam); own = max(own, seam); h = .4 + seam * .5; r = mix(.2, .55, seam);`,
  cloth: `
    float s = smoothstep(.0, .02, abs(u.x - .5) - .25), seam = ln(u.y * 2., .008); c = mix(c, vec3(.86, .8, .68), s); own = s; c *= .88 + .2 * tx(u * vec2(2., 1.)).r; c *= .94 + .1 * step(.5, fract(u.y * 90.));
    // Mended with whatever was there
    vec2 p = abs(u - vec2(.27, .62)) - vec2(.09, .07); float patch_ = step(max(p.x, p.y), 0.); c = mix(c, vec3(.55, .3, .2), patch_ * .8); own = max(own * (1. - patch_), patch_ * .8);
    c *= 1. - .3 * seam; h = .5 - seam * .3 + patch_ * .1; r = .92;`,
  stone: `
    float row = mod(floor(u.y * 4.), 4.), x = u.x * 2. + hash(vec2(row, 5.)) + .12 * sin(u.x * 6.2832 + row), id = mod(floor(x), 2.); float k = hash(vec2(id, row)), n = tx(u * 2.).g;
    float j = max(ln(x, .012 + .012 * n), ln(u.y * 4., .024 + .02 * n)); c *= (.8 + .28 * k) * (.84 + .3 * n); c = mix(c, vec3(.2, .24, .1) * (.7 + .6 * n), j * .75); own = j * .75; h = .5 + .2 * k + .25 * tx(u * 6.).r - j * .7; r = .88;`,
  metal: `
    vec2 g = u * 2., id = mod(floor(g), 2.), f = fract(g); float k = hash(id + 3.), seam = max(ln(g.x, .01), ln(g.y, .01)); c *= (.88 + .2 * tx(u * 2.).r) * (.94 + .1 * k);
    // One plate came from something else, and rust runs from the bolts
    float other = step(.5, id.x) * step(.5, id.y); c = mix(c, vec3(.5, .27, .14) * (.8 + .4 * tx(u * 4.).g), other * .0);
    vec2 b = abs(f - .5) - .42; float bolt = smoothstep(.022, .014, length(b)); float rust = smoothstep(.6, .7, tx(vec2(u.x * 8., u.y * 1.)).r) * smoothstep(.45, .6, tx(u * 2. + .2).b);
    c = mix(c, vec3(.36, .17, .08), rust * .55); own = rust * .55; float worn = smoothstep(.62, .66, tx(u * 6. + .5).g); c = mix(c, vec3(.42, .42, .42), worn * .5); own = max(own, worn * .5);
    c *= 1. - .55 * seam; c *= 1. - .3 * smoothstep(.034, .022, length(b)) * (1. - bolt); h = .5 - seam * .5 + bolt * .4 - worn * .06; r = mix(.55, .85, rust);`,
  soil: `
    float n = tx(u * 5.).g; c *= .55 + .75 * n; float fur = abs(fract(u.y * 4.) - .5) * 2.; c *= .75 + .35 * fur; h = fur * .5 + n * .5; r = 1.;`,
  bush: `
    vec3 a = leaves(u * 10., 10., .62), b = leaves(u * 14. + .5, 14., .6); float t = a.x > .0 ? a.x : b.x * .72;
    c *= .34 + .78 * t; h = max(a.y, b.y * .7); r = .9;`,
  layers: `
    // Beds of stone of unequal thickness, cracked across, no two blocks the same shade
    float w = (tx(u).r - .5) * 1.1, y = u.y * 9. + w + .55 * sin(u.y * 6.2832 * 2.); float b = mod(floor(y), 9.), up = fract(y), thin = hash(vec2(b, 4.));
    float n = 2. + floor(thin * 3.), x = u.x * n + thin * 7. + (tx(vec2(u.y * 3., u.x)).g - .5) * .12, id = mod(floor(x), n), k = hash(vec2(id, b)), rag = tx(u * 5.).b, fine = tx(u * vec2(7., 11.)).r;
    float bed = ln(y, .012 + .03 * rag), split = ln(x, .008) * step(.3, k);
    c *= (.8 + .3 * k) * (.72 + .5 * tx(u * vec2(2., 3.)).r) * (.86 + .28 * fine); c = mix(c, c * vec3(1.14, .94, .78), smoothstep(.5, .66, tx(u * 2. + .5).r) * .8);
    c *= 1. - .3 * smoothstep(.34, .0, up); c *= 1. - .62 * bed - .5 * split; h = .4 + .3 * k + .22 * up + .2 * rag - .55 * bed - .4 * split; r = .93;`,
  rock: `
    float k = tx(vec2(u.x * 3., u.y)).r, crack = ln(u.y * 2. + tx(u).g * .4, .01) * step(.45, tx(u * 2.).b); c *= .76 + .42 * k; c *= .88 + .24 * tx(u * 5.).g; c *= 1. - .5 * crack; h = k * .6 + tx(u * 6.).r * .3 - crack * .4; r = .92;`,
  shingle: `
    vec2 g = u * vec2(8., 10.); g.x += .5 * mod(floor(g.y), 2.); vec2 id = mod(floor(g), vec2(8., 10.)), f = fract(g); float k = hash(id), tail = length(vec2(f.x - .5, max(0., .5 - f.y)));
    float gap = smoothstep(.4, .5, tail); c *= .74 + .44 * k; c = mix(c, vec3(1.3, 1.12, .9), step(.9, k) * .6); c *= .9 + .2 * tx(u * vec2(9., 3.)).r; c *= 1. - .6 * gap; c *= 1. - .25 * f.y; h = (1. - f.y) * .7 - gap * .5; r = .74;`,
  turf: `
    vec3 a = blades(u * vec2(16., 9.), vec2(16., 9.)), b = blades(u * vec2(22., 13.) + .5, vec2(22., 13.)); float t = max(a.x, b.x * .8); float big = tx(u).g;
    c *= (.55 + .55 * t) * (.86 + .28 * big); vec2 g = u * 9., id = mod(floor(g), 9.); float k = hash(id + 9.); float dot_ = smoothstep(.12, .08, length(fract(g) - .5 - .3 * (vec2(hash(id), hash(id.yx + 4.)) - .5))) * step(.9, k);
    c = mix(c, k > .95 ? vec3(.8, .75, .6) : vec3(.72, .5, .12), dot_ * .8); own = dot_ * .8; h = t * .7; r = 1.;`,
  pane: `
    // A whole window: frame, cross bars, a curtain drawn back and things on the sill
    vec2 e = min(u, 1. - u); float frame = 1. - smoothstep(.055, .065, min(e.x, e.y)), bar = max(smoothstep(.026, .018, abs(u.x - .5)), smoothstep(.022, .015, abs(u.y - .62))); float wood_ = max(frame, bar);
    float cur = smoothstep(.02, .0, u.x - .27 - .1 * smoothstep(.2, 1., u.y)) + smoothstep(-.02, .0, u.x - .8 + .06 * smoothstep(.3, 1., u.y)); cur = min(cur, 1.);
    float thing = step(length((u - vec2(.42, .15)) * vec2(1., .8)), .07) + step(abs(u.x - .63), .04) * step(u.y, .24) + step(abs(u.x - .7), .02) * step(u.y, .31);
    c *= .62 + .55 * smoothstep(1., .3, length(u - vec2(.5, .72)) * 1.3); c = mix(c, vec3(.62, .4, .28) * (.8 + .3 * sin(u.x * 70.)), cur * .55); own = cur * .55; c *= 1. - .75 * min(thing, 1.); lit = 1.;
    c = mix(c, vec3(.3, .19, .1) * (.8 + .4 * tx(u).r), wood_); own = max(own * (1. - wood_), wood_); lit *= 1. - wood_; h = .3 + wood_ * .6; r = mix(.18, .7, wood_);`,
  screen: `
    float row = floor(u.y * 9.), k = hash(vec2(row, 2.)), bar = step(.08, u.x) * step(u.x, .16 + .7 * k) * step(.3, fract(u.y * 9.)) * step(fract(u.y * 9.), .72); vec2 e = min(u, 1. - u); float rim = step(min(e.x, e.y), .035);
    float gone = step(.93, hash(vec2(row, 8.))); c = mix(vec3(.03, .07, .08), vec3(1.), bar * (1. - gone)); own = 1. - bar * (1. - gone); lit = (.25 + .75 * bar) * (1. - rim); c = mix(c, vec3(.1), rim); own = max(own, rim); r = .3; h = .5 + rim * .4;`,
  drawers: `
    vec2 g = u * vec2(4., 5.), id = mod(floor(g), vec2(4., 5.)), f = fract(g); float k = hash(id), j = hash(id.yx + 7.); vec2 e = min(f, 1. - f) * vec2(.62, .5); float gap = 1. - smoothstep(.018, .028, min(e.x, e.y));
    c = (k < .33 ? vec3(.8, .73, .6) : k < .66 ? vec3(.72, .62, .46) : vec3(.66, .7, .58)) * (.85 + .3 * tx(u * vec2(1., 6.)).r); own = 1.;
    vec2 p = abs(f - vec2(.5, .72)) - vec2(.2, .1); if (max(p.x, p.y) < 0.) { c = vec3(1.); own = 0.; if (j > .5) { c = j > .75 ? vec3(.12, .3, .34) : vec3(.18, .36, .12); own = 1.; } }
    p = abs(f - vec2(.5, .33)) - vec2(.11, .045); if (max(p.x, p.y) < 0.) { c = vec3(.55, .32, .12); own = 1.; }
    if (j < .07) c *= .16; c *= 1. - .85 * gap; h = .7 - gap * .7; r = .62;`,
  glow: `lit = 1.; r = .6;`,
  slab: `
    float row = mod(floor(u.y * 4.), 4.), x = u.x * 3. + hash(vec2(row, 5.)) + .16 * sin(u.x * 6.2832 + row * 2.), id = mod(floor(x), 3.); float k = hash(vec2(id, row + 2.)), n = tx(u * 2.).g, m_ = tx(u * 3. + .2).b;
    float j = max(ln(x, .02 + .02 * m_), ln(u.y * 4., .024 + .024 * m_)); c *= (.8 + .3 * k) * (.82 + .34 * n); c = mix(c, mix(vec3(.26, .2, .14), vec3(.17, .25, .07), smoothstep(.45, .6, m_)), j * .8); own = j * .8; h = .5 + .25 * k + .2 * tx(u * 7.).r - .7 * j; r = .9;`,
  water: `
    float a = tx(u * 2.).r, b = tx(u * 3. + .3).g, k = smoothstep(.06, .012, abs(a - b)); c *= .7 + .55 * tx(u).b; c = mix(c, vec3(.6, .85, .8), k * .55); own = k * .55; h = a * .6 + b * .4; r = .12;`,
  cast: `
    // Grey stone cast long ago between boards, with rust from the iron inside it
    float y = u.y * 12., b = hash(vec2(mod(floor(y), 12.), 3.)), g = tx(vec2(u.x * 2. + b, u.y * 9.)).r, joint = max(ln(u.x * 2., .006), ln(u.y * 2., .006)); c *= (.82 + .2 * b) * (.8 + .36 * g);
    float ran = smoothstep(.56, .74, tx(vec2(u.x * 7., u.y)).g) * smoothstep(.4, .6, tx(u + .3).r); c = mix(c, vec3(.3, .16, .09), ran * .4); own = ran * .4; vec2 f = abs(fract(u * 4.) - .5) - .25; float hole = smoothstep(.03, .02, length(f));
    c *= 1. - .6 * hole - .5 * joint; c *= 1. - .3 * ln(y, .03); h = .5 + .15 * g + .1 * b - hole * .5 - joint * .5; r = .92;`,
  grille: `
    float s = fract(u.y * 10.); vec2 e = min(u, 1. - u); float rim = step(min(e.x, e.y), .06), slot = smoothstep(.45, .6, s) * (1. - rim); c *= .85 + .3 * tx(u * 2.).r; c *= 1. - .85 * slot; c *= 1. - .4 * smoothstep(.07, .06, min(e.x, e.y)) * step(.05, min(e.x, e.y)); h = .8 - slot * .7; r = .6;`,
  algae: `
    float b = tx(vec2(u.x * 2., u.y)).r; c *= .55 + .8 * b; c += vec3(.4, .5, .1) * smoothstep(.64, .7, tx(u * 6.).g); lit = .5; r = .2; h = b * .3;`,
};

const SHEET = `
  varying vec2 vUv; uniform sampler2D cloud; uniform int kind; uniform float texel, bump; uniform bool relief;
  vec3 tx(vec2 p){ return textureLod(cloud, p, 0.).rgb; }
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float ln(float x, float w){ return smoothstep(w * 1.7, w * .6, abs(fract(x - .5) - .5)); }
  // Overlapping leaves, each with a light and a dark half: tone and height
  vec3 leaves(vec2 p, float n, float wide){
    vec2 at = floor(p); float best = -1.; vec3 o = vec3(0.);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 id = mod(at + vec2(float(i), float(j)), n); float k = hash(id), a = hash(id.yx + 3.) * 6.2832; vec2 q = p - at - vec2(float(i), float(j)) - .5 - .5 * (vec2(k, hash(id + 5.)) - .5);
      q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q; float s = abs(q.y) - wide * .42 * (1. - pow(abs(q.x) / .8, 2.));
      if (s < 0. && k > best) { best = k; o = vec3(.42 + .42 * k + .16 * step(0., q.y) - .25 * smoothstep(.03, .0, abs(q.y)) - .2 * smoothstep(-.05, .0, s), .4 + .6 * k + s * .6, 1.); }
    }
    return o;
  }
  vec3 blades(vec2 p, vec2 n){
    vec2 at = floor(p); float best = 0.;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 id = mod(at + vec2(float(i), float(j)), n); float k = hash(id), lean = hash(id + 8.) - .5; vec2 q = p - at - vec2(float(i), float(j)) - .5 - .4 * (vec2(k, hash(id.yx)) - .5);
      q.x -= lean * q.y; float s = 1. - smoothstep(.08, .16, abs(q.x) + .1 * smoothstep(-.6, .7, q.y)); s *= smoothstep(.75, .6, abs(q.y)); best = max(best, s * (.45 + .55 * k) * (.7 + .4 * q.y + .3));
    }
    return vec3(best);
  }
  void paint(vec2 u, out vec3 c, out float own, out float h, out float r, out float lit){
    c = vec3(1.); own = 0.; h = .5; r = .8; lit = 0.;
    ${KINDS.map((k, i) => `${i ? 'else ' : ''}if (kind == ${i}) {${PAINT[k]}\n}`).join('\n')}
    c = max(c, 0.);
  }
  void main(){
    vec3 c; float own, h, r, lit; paint(vUv, c, own, h, r, lit);
    if (!relief) { gl_FragColor = vec4(sqrt(clamp(mix(c * .5, c, own), 0., 1.)), own); return; }
    vec3 c2; float o2, hx, hy, r2, l2; paint(vUv + vec2(texel, 0.), c2, o2, hx, r2, l2); paint(vUv + vec2(0., texel), c2, o2, hy, r2, l2);
    vec2 n = clamp((h - vec2(hx, hy)) * bump * 2., -1., 1.); gl_FragColor = vec4(n * .5 + .5, r, lit);
  }`;

export interface Sheets { tone: THREE.WebGLArrayRenderTarget; relief: THREE.WebGLArrayRenderTarget; dispose: () => void }

/** Paints all patterns. The card does it in a moment, so nothing is kept from one arena to the next. */
export function paintSheets(renderer: THREE.WebGLRenderer, size: number): Sheets {
  const target = () => new THREE.WebGLArrayRenderTarget(size, size, KINDS.length, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4 });
  const [tone, relief] = [target(), target()];
  const mat = new THREE.ShaderMaterial({
    uniforms: { cloud: { value: noiseTexture() }, kind: { value: 0 }, texel: { value: 1 / size }, bump: { value: 1 }, relief: { value: false } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: SHEET, depthTest: false, depthWrite: false,
  });
  const quad = new FullScreenQuad(mat), was = renderer.getRenderTarget();
  for (const [t, second] of [[tone, false], [relief, true]] as const) KINDS.forEach((k, i) => {
    mat.uniforms.kind.value = i;
    mat.uniforms.bump.value = (MADE[k].bump ?? 1) * (size / 512);
    mat.uniforms.relief.value = second;
    renderer.setRenderTarget(t, i);
    quad.render(renderer);
  });
  renderer.setRenderTarget(was);
  mat.dispose();
  quad.dispose();
  return { tone, relief, dispose() { tone.dispose(); relief.dispose(); } };
}

// ---- how much open air there is around every place

export interface Solid { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }
/** Room around a place (red) and sky above it (green), for every metre of an arena. Corners and insides are shaded from this. */
export function openAir(solids: Solid[], half: number, high: number) {
  const n = Math.ceil(half * 2) + 4, tall = Math.ceil(high) + 4, from = -n / 2, full = new Float32Array(n * n * tall), sky = new Float32Array(n * n * tall).fill(1);
  const at = (x: number, y: number, z: number) => (z * tall + y) * n + x;
  const clamp = (v: number, top: number) => Math.max(0, Math.min(top, v));
  for (const { min, max } of solids) {
    const [x0, x1, z0, z1, y0, y1] = [clamp(min.x - from, n), clamp(max.x - from, n), clamp(min.z - from, n), clamp(max.z - from, n), clamp(min.y + 1, tall), clamp(max.y + 1, tall)];
    for (let z = Math.floor(z0); z < z1; z++) for (let x = Math.floor(x0); x < x1; x++) {
      const flat = (Math.min(x + 1, x1) - Math.max(x, x0)) * (Math.min(z + 1, z1) - Math.max(z, z0));
      for (let y = Math.floor(y0); y < y1; y++) full[at(x, y, z)] = Math.min(1, full[at(x, y, z)] + flat * (Math.min(y + 1, y1) - Math.max(y, y0)));
      // Thin roofs count in full: it is dark under them all the same
      for (let y = 0; y < Math.floor(y0 + 0.5); y++) sky[at(x, y, z)] *= 1 - flat * Math.exp(-(y0 - y) / 9);
    }
  }
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) full[at(x, 0, z)] = 1;
  const blur = (a: Float32Array, step: number, count: number) => {
    const out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) {
      const k = Math.floor(i / step) % count, l = k > 0 ? a[i - step] : a[i], r = k < count - 1 ? a[i + step] : a[i];
      out[i] = a[i] * 0.4 + (l + r) * 0.3;
    }
    return out;
  };
  let room: Float32Array = full, above: Float32Array = sky;
  for (let i = 0; i < 2; i++) { room = blur(blur(blur(room, 1, n), n, tall), n * tall, n); above = blur(blur(above, 1, n), n * tall, n); }
  const data = new Uint8Array(room.length * 2);
  for (let i = 0; i < room.length; i++) { data[i * 2] = 255 * Math.max(0, 1 - room[i]); data[i * 2 + 1] = 255 * above[i]; }
  const t = new THREE.Data3DTexture(data, n, tall, n);
  t.format = THREE.RGFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return { texture: t, from: new THREE.Vector3(from, -1, from), size: new THREE.Vector3(n, tall, n) };
}
export type Air = ReturnType<typeof openAir>;

// ---- materials

export interface Mood {
  /** how bright windows and lamps are */
  lamp?: number;
  /** how much moss and grass grows on flat rock */
  moss?: number;
  /** colour that light takes on inside, and how much of it there is */
  inside?: [color: number, power: number];
}
/** What all materials of one arena share. */
export interface Shop { sheets: Sheets; air: Air; mood: Mood; time: { value: number } }

const AIR = `
  uniform highp sampler3D openAir; uniform vec3 airFrom, airSize, inside; varying vec3 vSpot;
  vec2 airAt(vec3 p){ return texture(openAir, (p - airFrom) / airSize).rg; }`;
/** Shade where things meet, and the warm light that lamps leave inside. */
const SHADE = `
  {
    vec2 a = airAt(vSpot + faced * .8);
    float open_ = smoothstep(.12, .72, a.r), under_ = 1. - a.g;
    reflectedLight.indirectDiffuse *= mix(.4, 1., open_) * mix(1., .45, under_);
    reflectedLight.indirectSpecular *= open_ * mix(1., .3, under_);
    reflectedLight.directDiffuse *= mix(.82, 1., open_);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * inside * under_ * mix(.35, 1., open_);
  }`;

function lit(s: THREE.WebGLProgramParametersWithUniforms, shop: Shop) {
  const [c, power] = shop.mood.inside ?? [0xffd2a0, 0.5];
  Object.assign(s.uniforms, {
    openAir: { value: shop.air.texture }, airFrom: { value: shop.air.from }, airSize: { value: shop.air.size }, inside: { value: new THREE.Color(c).multiplyScalar(power) },
    tones: { value: shop.sheets.tone.texture }, reliefs: { value: shop.sheets.relief.texture }, cloud: { value: noiseTexture() }, time: shop.time,
    made: { value: KINDS.map((k) => new THREE.Vector4(1 / MADE[k].size, MADE[k].metal ?? 0, (MADE[k].moss ?? 0) * (shop.mood.moss ?? 1), k === 'glow' ? 2.2 : k === 'screen' ? 1.1 : k === 'pane' ? (shop.mood.lamp ?? 0.4) : 0.4)) },
  });
}
const READ = `
  uniform mediump sampler2DArray tones, reliefs; uniform sampler2D cloud; uniform vec4 made[${KINDS.length}];
  vec3 laid(vec3 tint, vec4 t){ vec3 c = t.rgb * t.rgb; return mix(tint * c * 2., c, t.a); }
  /** Bends the way a surface faces by the relief of its sheet. */
  vec3 bent(vec3 N, vec3 p, vec2 at, vec2 n, float turn){
    vec3 q0 = dFdx(p), q1 = dFdy(p); vec2 s0 = dFdx(at), s1 = dFdy(at);
    vec3 q1p = cross(q1, N), q0p = cross(N, q0), T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
    float d = max(dot(T, T), dot(B, B)), k = d == 0. ? 0. : inversesqrt(d);
    return normalize(T * (n.x * k * turn) + B * (n.y * k * turn) + N);
  }`;

/** The one material for everything solid. */
function solid(shop: Shop) {
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, envMapIntensity: 0.8 });
  mat.onBeforeCompile = (s) => {
    lit(s, shop);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 m; attribute vec4 paint; varying vec2 vAt; varying vec3 vTint, vSpot, vFaced; flat varying int vKind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvAt = m; vTint = paint.rgb * paint.rgb; vKind = int(paint.a * 255. + .5); vSpot = position; vFaced = normal;`)
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n#ifdef USE_SKINNING\nvSpot = transformed; vFaced = objectNormal;\n#endif');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vAt; varying vec3 vTint, vFaced; flat varying int vKind; ${AIR} ${READ}`)
      .replace('#include <color_fragment>', `
        vec4 made_ = made[vKind]; vec3 sheetAt = vec3(vAt * made_.x, float(vKind));
        vec4 tone_ = texture(tones, sheetAt), relief_ = texture(reliefs, sheetAt);
        vec3 faced = normalize(vFaced) * (gl_FrontFacing ? 1. : -1.);
        vec3 big = texture2D(cloud, vSpot.xz * .021 + vSpot.y * vec2(.013, .017)).rgb;
        diffuseColor.rgb = laid(vTint, tone_) * (.82 + .36 * big.r);
        if (made_.z > 0.) { float moss = smoothstep(.62, .5, big.g) * smoothstep(.5, .8, faced.y) * made_.z; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .28, .07) * (.5 + tone_.r), moss); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = relief_.b;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = made_.y * (1. - tone_.a);')
      .replace('#include <normal_fragment_maps>', 'normal = bent(normal, -vViewPosition, vAt, relief_.rg * 2. - 1., faceDirection);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * relief_.a * made_.w;')
      .replace('#include <aomap_fragment>', SHADE);
  };
  return mat;
}

/** Lawn, paths and paving on the flat floor, from a picture of the arena seen from above: red grass, green soil, blue slabs. */
export interface Ground { gravel: number; slab: number; grass: number; draw: (g: CanvasRenderingContext2D) => void }
export function groundMesh(shop: Shop, look: Ground, half: number, sharp: number) {
  const size = half * 2, can = document.createElement('canvas');
  can.width = can.height = sharp;
  const g = can.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, sharp, sharp);
  g.translate(sharp / 2, sharp / 2);
  g.scale(sharp / size, sharp / size);
  g.lineCap = g.lineJoin = 'round';
  look.draw(g);
  const mask = new THREE.CanvasTexture(can);
  mask.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.6 });
  const col = (h: number) => { const k = new THREE.Color(h); return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})`; };
  const sheet = (k: Kind) => `texture(tones, vec3(vSpot.xz * ${(1 / MADE[k].size).toFixed(5)}, ${KINDS.indexOf(k)}.))`;
  mat.onBeforeCompile = (s) => {
    lit(s, shop);
    s.uniforms.mask = { value: mask };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D mask; ${AIR} ${READ}`)
      .replace('#include <color_fragment>', `
        vec3 faced = vec3(0., 1., 0.), big = texture2D(cloud, vSpot.xz * .013).rgb, mid = texture2D(cloud, vSpot.xz * .11).rgb;
        vec2 at = vec2(vSpot.x, -vSpot.z) / ${size.toFixed(1)} + .5; vec3 k = texture2D(mask, at + (mid.rg - .5) * ${(0.7 / size).toFixed(6)}).rgb, hard = texture2D(mask, at).rgb;
        vec4 lawnT = ${sheet('turf')}, slabT = ${sheet('slab')};
        vec3 c = ${col(look.gravel)} * (.78 + .24 * mid.g + .2 * texture2D(cloud, vSpot.xz * .43).b);
        c = mix(c, laid(${col(look.slab)}, slabT), smoothstep(.45, .55, hard.b));
        c = mix(c, vec3(.16, .095, .05) * (.6 + .8 * mid.b), smoothstep(.45, .55, k.g));
        float lawn = smoothstep(.4, .6, k.r + (lawnT.r - .5) * .35);
        c = mix(c, laid(${col(look.grass)}, lawnT) * mix(vec3(.82, .92, .74), vec3(1.16, 1.06, .84), smoothstep(.35, .65, big.r * .6 + mid.g * .4)), lawn);
        c *= 1. - .3 * smoothstep(.0, .45, k.r) * (1. - lawn) * step(hard.b, .5);
        diffuseColor.rgb = c;`)
      .replace('#include <aomap_fragment>', SHADE);
  };
  mat.customProgramCacheKey = () => `ground ${size} ${look.gravel} ${look.slab} ${look.grass}`;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size + 1, size + 1).rotateX(-Math.PI / 2), mat);
  m.receiveShadow = true;
  return { mesh: m, mask };
}

/** Eight sprigs side by side. Red: how light; green: how much it keeps the colour of leaves instead of the one it was given. */
function sprigSheet(size: number) {
  const can = document.createElement('canvas'), cell = size / 4, rnd = seeded(23);
  can.width = size;
  can.height = size / 2;
  const g = can.getContext('2d')!;
  const paint = (light: number, green = 0) => `rgb(${Math.round(255 * Math.max(0, Math.min(1, light)))},${Math.round(255 * green)},0)`;
  /** One pointed leaf from x, y, `long` in the direction a; one half lighter than the other. */
  const leaf = (x: number, y: number, a: number, long: number, wide: number, light: number, green = 0) => {
    const [c, s] = [Math.cos(a), Math.sin(a)], at = (u: number, v: number): [number, number] => [x + c * u * long - s * v * wide, y + s * u * long + c * v * wide];
    for (const [side, l] of [[1, light], [-1, light * 0.8]]) {
      g.fillStyle = paint(l, green);
      g.beginPath();
      g.moveTo(...at(0, 0));
      g.quadraticCurveTo(...at(0.45, side * 1.05), ...at(1, 0));
      g.fill();
    }
  };
  const stalk = (pts: [number, number][], w: number, light: number, green = 0) => { g.strokeStyle = paint(light, green); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const draw: Record<string, () => void> = {
    spray() { for (let i = 0; i < 34; i++) { const r = 0.4 * (1 - i / 38), a = i * 2.39996, q = r * (0.55 + 0.45 * rnd()); leaf(0.5 + Math.cos(a) * q, 0.5 + Math.sin(a) * q, a + (rnd() - 0.5) * 1.2, 0.17 + 0.05 * rnd(), 0.065, 0.5 + 0.45 * (i / 34) + (rnd() - 0.5) * 0.2); } },
    fine() { for (let i = 0; i < 80; i++) { const r = 0.43 * Math.sqrt(1 - i / 84), a = i * 2.39996, q = r * (0.6 + 0.4 * rnd()); leaf(0.5 + Math.cos(a) * q, 0.5 + Math.sin(a) * q, a + (rnd() - 0.5) * 1.6, 0.1 + 0.03 * rnd(), 0.03, 0.45 + 0.5 * (i / 80) + (rnd() - 0.5) * 0.25); } },
    frond() { stalk([[0.5, 0], [0.5, 0.98]], 0.02, 0.6); for (let i = 0; i < 22; i++) { const t = 0.03 + (i / 22) * 0.93, l = 0.46 * Math.sin(0.5 + t * 2.3); for (const s of [-1, 1]) leaf(0.5, t, Math.PI / 2 - s * 1.0, l, 0.03, 0.6 + 0.35 * rnd()); } },
    tuft() { for (let i = 0; i < 30; i++) { const x = 0.12 + 0.76 * rnd(), l = 0.45 + 0.5 * rnd() * (1 - Math.abs(x - 0.5)); leaf(x, 0, Math.PI / 2 - (x - 0.5) * 1.1 - (rnd() - 0.5) * 0.5, l, 0.03 + 0.014 * rnd(), 0.5 + 0.5 * rnd()); } },
    bloom() {
      for (let i = 0; i < 26; i++) { const a = i * 2.39996, q = 0.4 * Math.sqrt(rnd()); leaf(0.5 + Math.cos(a) * q, 0.5 + Math.sin(a) * q, a, 0.14, 0.05, 0.35 + 0.35 * rnd(), 1); }
      for (let i = 0; i < 9; i++) { const a = i * 2.39996 + 0.4, q = 0.1 + 0.25 * Math.sqrt(i / 9), [x, y] = [0.5 + Math.cos(a) * q, 0.5 + Math.sin(a) * q]; for (let k = 0; k < 5; k++) leaf(x, y, (k / 5) * 6.283 + i, 0.085, 0.045, 0.85 + 0.15 * rnd()); g.fillStyle = paint(0.35); g.beginPath(); g.arc(x, y, 0.018, 0, 7); g.fill(); }
    },
    vine() { for (let s = 0; s < 6; s++) { const x = 0.12 + s * 0.152, l = 0.55 + 0.42 * rnd(), ph = rnd() * 6, at = (t: number): [number, number] => [x + Math.sin(t * 7 + ph) * 0.03, 1 - t * l]; stalk([0, 0.25, 0.5, 0.75, 1].map(at), 0.01, 0.35); for (let i = 0; i < 13; i++) { const [px, py] = at(i / 12); leaf(px, py, -Math.PI / 2 + (i % 2 ? 1 : -1) * (0.7 + rnd() * 0.5), 0.12 * (1 - 0.35 * (i / 12)), 0.045, 0.5 + 0.45 * rnd()); } } },
    rosette() { for (let i = 0; i < 30; i++) { const x = 0.16 + 0.68 * (((i * 7) % 30) / 29), up = 0.55 + 0.4 * rnd(); leaf(x, 0.02, Math.PI / 2 - (rnd() - 0.5) * 2.1, up, 0.13, 0.45 + 0.5 * (i / 30)); } },
    reed() { for (let i = 0; i < 16; i++) { const x = 0.1 + 0.8 * rnd(), l = 0.7 + 0.28 * rnd(), lean = (rnd() - 0.5) * 0.16; stalk([[x, 0], [x + lean, l]], 0.012, 0.55 + 0.3 * rnd(), 0.6); for (let k = 0; k < 7; k++) for (const s of [-1, 1]) leaf(x + lean * (1 - k * 0.03), l - k * 0.035, Math.PI / 2 + s * 0.45, 0.06, 0.02, 0.8 + 0.2 * rnd()); } },
  };
  SPRIGS.forEach((k, i) => {
    g.save();
    g.beginPath();
    g.rect((i % 4) * cell, Math.floor(i / 4) * cell, cell, cell);
    g.clip();
    g.translate((i % 4) * cell, (Math.floor(i / 4) + 1) * cell);
    g.scale(cell, -cell);
    draw[k]();
    g.restore();
  });
  // Clear pixels take the colour of their neighbours in the smaller copies of the sheet, so give them a middle tone
  const d = g.getImageData(0, 0, can.width, can.height);
  for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 8) { d.data[i] = 150; d.data[i + 1] = 0; }
  const t = new THREE.DataTexture(new Uint8Array(d.data.buffer), can.width, can.height);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Leaves: cards with a painted sprig, lit as part of the plant they belong to. Same place, size and number on every machine. */
function sprigs(shop: Shop, sheet: THREE.Texture) {
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    lit(s, shop);
    s.uniforms.sheet = { value: sheet };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 m; attribute vec4 paint; uniform float time; varying vec2 vAt; varying vec3 vTint, vSpot, vFaced;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float kind_ = floor(paint.a * 255. + .5); vAt = (vec2(mod(kind_, 4.), floor(kind_ / 4.)) + vec2(m.x, 1. - m.y) * .98 + .01) * vec2(.25, .5); vTint = paint.rgb * paint.rgb; vFaced = normal; vSpot = position;
        // A light wind
        transformed.xz += (m.y - .2) * .07 * vec2(sin(time * 1.3 + position.x * .5 + position.z * .3), cos(time * 1.1 + position.z * .6));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D sheet; varying vec2 vAt; varying vec3 vTint, vFaced; ${AIR} ${READ}`)
      .replace('#include <color_fragment>', `
        vec4 drawn = texture2D(sheet, vAt); vec2 px = fwidth(vAt) * vec2(textureSize(sheet, 0));
        // Far away a sprig melts into a soft patch: keep as much of it as there was
        if (drawn.a * (1. + .22 * log2(max(1., max(px.x, px.y)))) < .5) discard;
        vec3 faced = normalize(vFaced);
        diffuseColor.rgb = mix(vTint, vec3(.13, .24, .06), drawn.g) * (.25 + 1.15 * drawn.r * drawn.r);`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <aomap_fragment>', SHADE)
      // The ink reads this and goes easy on leaves, or a tree would turn into a black scribble
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = .5;');
  };
  return mat;
}

/** Glass and falling water. */
function clear(shop: Shop) {
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, roughness: 0.08, metalness: 0, envMapIntensity: 0.9 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.cloud = { value: noiseTexture() };
    s.uniforms.time = shop.time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 m; attribute vec4 paint; varying vec2 vAt; varying vec3 vTint, vSpot; varying float vFall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = m; vTint = paint.rgb * paint.rgb; vFall = paint.a * 255.; vSpot = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D cloud; uniform float time; varying vec2 vAt; varying vec3 vTint, vSpot; varying float vFall;')
      .replace('#include <color_fragment>', `
        float roughK = .08; diffuseColor.rgb = vTint;
        if (vFall > .5) {
          float s = texture2D(cloud, vec2(vAt.x * .55, vAt.y * .018 + time * .11)).r * .6 + texture2D(cloud, vec2(vAt.x * 1.7, vAt.y * .04 + time * .19)).g * .4;
          diffuseColor.rgb = mix(vTint, vec3(.92, .98, .96), smoothstep(.42, .62, s)); diffuseColor.a = smoothstep(.33, .55, s) * .8 + .08; roughK = .4;
        } else {
          float r = texture2D(cloud, vSpot.xy * .03 + vSpot.z * .021).r, q = fract((vSpot.x + vSpot.y * 1.4 + vSpot.z * .7) * .055 + r * .15);
          diffuseColor.a = .12 + .16 * smoothstep(.52, .56, q) * smoothstep(.74, .7, q);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughK;');
  };
  return mat;
}

const geometry = (b: Bucket) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(b.nor, (v) => Math.round(v * 127)), 3, true));
  g.setAttribute('m', new THREE.Float32BufferAttribute(b.m, 2));
  g.setAttribute('paint', new THREE.BufferAttribute(Uint8Array.from(b.paint, (v, i) => (i % 4 === 3 ? v : Math.round(v * 255))), 4, true));
  if (b.piece) {
    g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint16Array.from(b.piece.flatMap((n) => [n, 0, 0, 0])), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(Uint8Array.from(b.piece.flatMap(() => [255, 0, 0, 0])), 4, true));
  }
  g.setIndex(b.idx);
  g.computeBoundingSphere();
  return g;
};

/** The meshes for everything that was built. */
export function meshes(b: Build, shop: Shop, sprigSize = 2048) {
  const sheet = sprigSheet(sprigSize), group = new THREE.Group();
  const mats: Record<Part, THREE.Material> = { solid: solid(shop), small: solid(shop), clear: clear(shop), sprigs: sprigs(shop, sheet), moving: solid(shop) };
  // Everything that moves is one mesh whose pieces hang on bones of their own
  const bones = b.pieces.map(() => Object.assign(new THREE.Bone(), { matrixAutoUpdate: false })), places = bones.map((o) => o.matrixWorld);
  const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  mats.small = mats.solid;
  for (const part of Object.keys(b.parts) as Part[]) for (const list of b.parts[part]) {
    if (!list?.idx.length) continue;
    const moves = part === 'moving', m = moves ? new THREE.SkinnedMesh(geometry(list), mats[part]) : new THREE.Mesh(geometry(list), mats[part]);
    if (m instanceof THREE.SkinnedMesh) m.bind(skeleton, new THREE.Matrix4());
    m.frustumCulled = !moves;
    m.castShadow = part === 'solid' || moves;
    m.receiveShadow = part !== 'clear';
    if (part === 'clear') m.renderOrder = 3;
    group.add(m);
  }
  b.pose(0, places);
  return { group, move: (t: number) => void b.pose(t, places), dispose() { skeleton.dispose(); for (const o of group.children) (o as THREE.Mesh).geometry.dispose(); for (const m of Object.values(mats)) m.dispose(); sheet.dispose(); } };
}
