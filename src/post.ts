/**
 * Turns the rendered scene into a comic page: ink lines, flat bands of colour joined by printed dots,
 * hatching in the dark, and colours that sit slightly off register.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { HALO, markMaterial } from './halo.ts';
import { noiseTexture } from './textures.ts';

const vertexShader = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, more: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...more });

const LEVELS = 5;
/** Trial looks, for pictures only. */
export const LOOK: Record<string, number> = { lookOn: 0, uInk: 0, uFold: 0, uPaint: 0, uAo: 0, uSat: 0, uBand: 0, uWear: 0, uHalo: 0, uWarm: 0, uContrast: 0, uGlow: 0, uHatch: 0, uThick: 1 };
/** Fighters are also on this layer, so the page can outline them. */
export const FIGHTERS = 1;

const COMIC = `
  varying vec2 vUv;
  uniform sampler2D src, glow, depth, noise, fighters;
  uniform vec2 px, turn;
  uniform float bloom, scale, near, time, shake, rush;
  #include <tonemapping_pars_fragment>

  // Depth is straight along any flat surface, so only real edges bend it. That holds only on whole pixels
  float d(vec2 o){ return 1. - texture2D(depth, (floor(gl_FragCoord.xy) + .5 + floor(o + .5)) * px).r; }

  float inkAt(vec2 j, float mid, float wide){
    float c = d(j) + near * .0014;
    vec2 bend = vec2(d(j + vec2(wide, 0.)) + d(j - vec2(wide, 0.)), d(j + vec2(0., wide)) + d(j - vec2(0., wide))) + near * .0028 - 2. * c;
    bend /= c;
    float most = max(bend.x, bend.y), least = min(bend.x, bend.y);
    // Outlines go on the far side only, so they never eat into the thing they surround
    float outline = smoothstep(.05, .1, most);
    float fold = smoothstep(.0022, .0042, max(most, least < -.08 ? 0. : -least) / wide) * smoothstep(75., 25., mid);
    return max(outline, fold * .85);
  }

  vec3 scene(vec2 uv){ return texture2D(src, uv).rgb; }
  float light(vec3 c){ return sqrt(min(dot(c, vec3(.299, .587, .114)), 4.)); }
  vec3 lamp(vec3 c){ float l = max(c.r, max(c.g, c.b)); return c * smoothstep(1., 2.2, l) / (1. + l * .25); }

  ${HALO}


  uniform float lookOn, uInk, uFold, uPaint, uAo, uSat, uBand, uWear, uHalo, uWarm, uContrast, uGlow, uHatch, uThick;
  uniform mat4 camWorld;
  uniform vec2 tanHalf;
  vec3 viewAt(vec2 o){
    vec2 uv = (floor(gl_FragCoord.xy) + .5 + floor(o + .5)) * px * 2. - 1.;
    return vec3(uv * tanHalf, -1.) * (near / (d(o) + near * .0014));
  }
  vec3 shorter(vec3 a, vec3 b){ return abs(a.z) < abs(b.z) ? a : b; }
  float soft(vec2 p, int c){ vec4 t = texture2D(noise, p); return c == 0 ? t.r : c == 1 ? t.g : t.b; }

  void painted(){
    float self = smoothstep(.1, .5, who(vec2(0.)).r);
    vec2 q = vUv - .5;
    float edge = dot(q, q);
    vec3 v0 = viewAt(vec2(0.));
    float away = -v0.z;
    float sky = step(500., away);
    vec3 nv = normalize(cross(shorter(viewAt(vec2(1., 0.)) - v0, v0 - viewAt(vec2(-1., 0.))), shorter(viewAt(vec2(0., 1.)) - v0, v0 - viewAt(vec2(0., -1.)))));
    vec3 P = (camWorld * vec4(v0, 1.)).xyz;
    vec3 N = normalize(mat3(camWorld) * nv);

    vec3 c = scene(vUv);
    // Corners and contact get darker, as they do in real light
    float ao = 0.;
    float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832;
    for (int i = 0; i < 28; i++) {
      float k = (float(i) + .5) / 28.;
      float a = spin + float(i) * 2.39996;
      float reach = 1.3 * sqrt(k);
      vec2 o = vec2(cos(a), sin(a)) * reach / away / tanHalf.y * .5 / px.y;
      vec3 s = viewAt(o) - v0;
      float len = length(s);
      ao += max(0., dot(s / max(len, .001), nv) - .12) * smoothstep(1.9, .5, len);
    }
    ao = clamp(1. - ao / 28. * 2.6 * uAo * (1. - sky) * smoothstep(120., 40., away) * step(.6, away), .25, 1.);
    c *= mix(vec3(ao), vec3(1.), vec3(.0, .02, .1));

    // Paint: brush marks, wear and thin drawn scratches that belong to the surface, not to the screen
    vec3 aN = abs(N);
    vec2 uv = aN.y > .7 ? P.xz : aN.x > aN.z ? P.zy : P.xy;
    uv *= mix(1., 3.2, self);
    float near1 = (1. - sky) * mix(1., .55, self) * uPaint * smoothstep(1.2, 2.5, away);
    float mids = smoothstep(90., 25., away), fine = smoothstep(32., 8., away);
    float cloudy = soft(uv * .035, 0) * .6 + soft(uv * .11 + .37, 1) * .4 - .5;
    vec2 brushUv = aN.y > .7 ? uv * vec2(.5, .09) : uv * vec2(.5, .07);
    float brush = soft(brushUv, 2) * .6 + soft(brushUv * 2.3 + .2, 0) * .4 - .5;
    c *= 1. + near1 * (cloudy * .55 + brush * .65 * mids);
    c = mix(c, c * vec3(1.18, 1.02, .8), near1 * smoothstep(.02, .22, cloudy) * .5);
    float where = smoothstep(.52, .66, soft(uv * .045 + .61, 2));
    float s1 = abs(soft(uv * vec2(.23, .035) + .13, 1) - .5), s2 = abs(soft(uv * vec2(.05, .3) + .77, 0) - .5);
    float scratch = (1. - smoothstep(.002, .012, s1)) * where + (1. - smoothstep(.002, .009, s2)) * where * .7;
    c *= 1. - near1 * fine * clamp(scratch, 0., 1.) * .6;
    // Pen strokes in corners and shade, drawn on the surface
    float dark = smoothstep(.93, .6, ao) + smoothstep(.12, .02, dot(c, vec3(.3, .59, .11))) * .5;
    float pen = abs(fract((uv.x + uv.y) * 8. + (soft(uv * .12, 1) - .5) * .7) - .5) * 2.;
    float stroke = smoothstep(.55, .3, pen) * smoothstep(.35, .55, soft(uv * .4 + .3, 2));
    c *= 1. - stroke * clamp(dark, 0., 1.) * uHatch * (1. - self) * (1. - sky) * smoothstep(30., 10., away) * .75;

    vec4 aura = texture2D(glow, vUv);
    c += aura.rgb * bloom * uGlow;
    c *= 1. - edge * .35;
    c = ACESFilmicToneMapping(c);
    c = pow(c, vec3(1. / 2.2));

    float l = dot(c, vec3(.299, .587, .114));
    float even = l * clamp(aura.a / max(light(scene(vUv)), .02), .4, 2.5);
    float x = even * 5., base = floor(x);
    float flatL = (base + smoothstep(.35, .65, x - base) + .35) / 5.;
    c *= mix(1., flatL / max(even, .03), uBand * smoothstep(1., .7, l) * (1. - sky));
    c = mix(vec3(dot(c, vec3(.299, .587, .114))), c, uSat);
    c = mix(c, c * c * (3. - 2. * c), uContrast);
    c *= mix(vec3(1.), mix(vec3(.93, .97, 1.06), vec3(1.07, 1.01, .92), smoothstep(.2, .7, l)), uWarm);
    c = max(c, vec3(.03, .028, .045));
    vec3 plain = c;

    // Ink on outlines and inner corners; outer corners are worn light instead
    float wide = max(1., floor((away < 16. ? 1.5 : 1.) * scale * uThick + .5));
    float cc = d(vec2(0.)) + near * .0014;
    vec2 bend = vec2(d(vec2(wide, 0.)) + d(vec2(-wide, 0.)), d(vec2(0., wide)) + d(vec2(0., -wide))) + near * .0028 - 2. * cc;
    bend /= cc;
    float most = max(bend.x, bend.y), least = min(bend.x, bend.y);
    float outline = smoothstep(.05, .1, most);
    float inner = smoothstep(.0022, .0045, most / wide) * smoothstep(70., 22., away);
    float outer = least < -.08 ? 0. : smoothstep(.0022, .0045, -least / wide) * smoothstep(60., 15., away);
    float broken = smoothstep(.36, .56, soft(uv * .55, 0));
    float leafy = smoothstep(.95, .6, texture2D(src, vUv).a) * (1. - sky);
    outer *= 1. - leafy * .85;
    c = mix(c, min(c * 1.7 + vec3(.1, .09, .07), 1.), outer * uWear * broken * mix(1., .7, self));
    // Leaves write a lower alpha: only their outline is drawn, not every fold, or a tree turns into a black scribble
    outline *= 1. - leafy * .8;
    inner *= 1. - leafy * .93;
    float ink = max(outline * uInk, max(inner, outer * (1. - uWear)) * uFold);
    ink *= 1. - .75 * smoothstep(.72, .95, l);
    c = mix(c, vec3(.025, .02, .035), clamp(ink, 0., 1.) * mix(1., .0, smoothstep(50., 170., away)));
    c = mix(c, halo(c, plain, away, self), uHalo);
    gl_FragColor = vec4(c, 1.);
  }

  void main(){
    if (lookOn > .5) { painted(); return; }
    float self = smoothstep(.1, .5, who(vec2(0.)).r);
    vec2 q = vUv - .5;
    float away = near / (d(vec2(0.)) + near * .0014);
    float edge = dot(q, q);

    // Misprint: grows towards the edges and when something hits. Far away it would only blur small shapes
    float slip = (.42 - .27 * smoothstep(18., 60., away) + .7 * smoothstep(.2, .5, edge) + shake * 7.) * scale * (1. - self);
    vec2 off = vec2(slip, slip * .35) * px;
    vec3 here = scene(vUv);
    vec3 c = vec3(scene(vUv + off).r, here.g, scene(vUv - off).b);
    #ifdef BARE
      // No glow to read from: a few looks around do for the lightness
      vec2 o = px * 2.;
      vec3 e = scene(vUv + vec2(o.x, -o.y)), f = scene(vUv + o), h = scene(vUv - o), i = scene(vUv + vec2(-o.x, o.y));
      float around = (light(here) + light(e) + light(f) + light(h) + light(i)) * .2;
      // Lamps shine a little on what is next to them, and keep their colour instead of turning white
      c += (lamp(e) + lamp(f) + lamp(h) + lamp(i)) * .12;
      c *= min(1., 1.6 / max(max(c.r, c.g), max(c.b, .01)));
    #else
      vec4 aura = texture2D(glow, vUv);
      float around = aura.a;
      c += aura.rgb * bloom;
    #endif
    c *= 1. - edge * .5;
    c = ACESFilmicToneMapping(c);
    c = pow(c, vec3(1. / 2.2));

    // Flat bands of light. Between two bands the lighter one arrives as growing dots, or as strokes in the dark
    float l = dot(c, vec3(.299, .587, .114));
    // Judged by the light around a pixel, not by the pixel: small marks and thin lines keep their own shape
    float even = l * clamp(around / max(light(here), .02), .4, 2.5);
    // Far walls get calmer; the sky, with nothing in front, keeps its print
    float open = step(600., away), calm = smoothstep(15., 85., away) * (1. - open);
    vec2 at = gl_FragCoord.xy / scale + turn;
    vec2 g = mat2(.707, .707, -.707, .707) * at * (6.2832 / 5.2);
    float dots = .5 + .25 * (cos(g.x) + cos(g.y));
    float strokes = .5 + .5 * cos(g.x * .85 + (texture2D(noise, at * .004).r - .5) * 5.);
    float screen = mix(strokes, dots, max(open, smoothstep(.2, .3, even)));
    float bands = 6., x = even * bands, base = floor(x);
    float next = smoothstep(.38, 1., x - base);
    float soft = .2 + .25 * calm;
    float level = base + smoothstep(screen - soft, screen + soft, next * (1. + soft * 2.) - soft);
    float flatL = (level + .42) / bands;
    // Lamps stay whole
    c *= mix(1., flatL / max(even, .02), (.8 - .3 * calm) * smoothstep(1., .7, l));
    // Bold ink colours
    float grey = dot(c, vec3(.299, .587, .114));
    c = mix(vec3(grey), c, 1.38);
    // Nothing prints pure black except the ink itself
    c = max(c, vec3(.055, .05, .12));

    vec3 plain = c;

    // Hand-drawn outline: slightly wandering, thinner far away
    vec2 wander = (texture2D(noise, vUv * vec2(5., 3.) + floor(time * 8.) * .137).rg - .5) * mix(1.8, .9, smoothstep(20., 70., away)) * scale;
    float ink = inkAt(wander, away, max(1., floor((away < 16. ? 1.5 : 1.) * scale + .5)));
    ink *= 1. - .75 * smoothstep(.72, .95, l);
    c = mix(c, vec3(.03, .02, .07), clamp(ink, 0., 1.) * mix(1., .38, smoothstep(60., 220., away)));

    c = halo(c, plain, away, self);

    // Speed lines round the edge of the page
    float a = atan(q.y, q.x * 1.6);
    float beat = floor(time * 14.);
    float ray = texture2D(noise, vec2(a * .9 + beat * .37, beat * .21)).r;
    float r = length(q * vec2(1.3, 1.));
    float line = smoothstep(.66, .74, ray) * smoothstep(.42 + ray * .22, .78, r) * rush;
    c = mix(c, vec3(1.), line * .75);

    gl_FragColor = vec4(c, 1.);
  }`;

export class Post {
  /** how fast the player is going, 0 to 1 */
  rush = 0;
  shake = 0;
  /** which way the camera points, so the printed dots turn with the world instead of sliding over it */
  yaw = 0;
  pitch = 0;

  private main: THREE.WebGLRenderTarget;
  private fighters = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RGFormat, depthBuffer: false, samples: 4 });
  private page = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  private levels = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
  private quad = new FullScreenQuad();

  /**
   * Halves the image. The first step keeps only bright parts and tames single hot pixels. Its alpha holds how light
   * the picture is around each spot, which the page uses for its bands.
   */
  private down = (first: boolean) =>
    pass(
      `varying vec2 vUv; uniform sampler2D src; uniform vec2 px;
      vec4 s(float x, float y){
        vec4 t = texture2D(src, vUv + vec2(x, y) * px);
        vec3 c = min(t.rgb, vec3(24.));
        float around = t.a;
        ${first ? 'around = sqrt(min(dot(c, vec3(.299, .587, .114)), 4.)); float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1., 2.2, l); c /= 1. + max(c.r, max(c.g, c.b)) * .25;' : ''}
        return vec4(c, around);
      }
      void main(){
        vec4 c = s(0., 0.) * .125;
        c += (s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.)) * .125;
        c += (s(-2., 0.) + s(2., 0.) + s(0., -2.) + s(0., 2.)) * .0625;
        c += (s(-2., -2.) + s(2., -2.) + s(-2., 2.) + s(2., 2.)) * .03125;
        gl_FragColor = c;
      }`,
      { src: { value: null }, px: { value: new THREE.Vector2() } },
    );
  private firstDown = this.down(true);
  private nextDown = this.down(false);
  /** Doubles the image and adds its glow to the sharper one. `blendAlpha` is how much of its lightness goes along. */
  private up = pass(
    `varying vec2 vUv; uniform sampler2D src; uniform vec2 px;
    vec4 s(float x, float y){ return texture2D(src, vUv + vec2(x, y) * px); }
    void main(){
      vec4 c = s(0., 0.) * 4. + (s(-1., 0.) + s(1., 0.) + s(0., -1.) + s(0., 1.)) * 2. + s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.);
      gl_FragColor = c / 16.;
    }`,
    { src: { value: null }, px: { value: new THREE.Vector2() } },
    { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, blendSrcAlpha: THREE.ConstantAlphaFactor, blendDstAlpha: THREE.OneMinusConstantAlphaFactor, transparent: true },
  );
  private comic = pass(COMIC, {
    src: { value: null },
    glow: { value: this.levels[0].texture },
    depth: { value: null },
    noise: { value: noiseTexture() },
    fighters: { value: this.fighters.texture },
    px: { value: new THREE.Vector2() },
    turn: { value: new THREE.Vector2() },
    bloom: { value: 0 },
    scale: { value: 1 },
    near: { value: 0.1 },
    /** where the light on fighters comes from on the page */
    lit: { value: new THREE.Vector2(0.5, 0.86) },
    time: { value: 0 },
    shake: { value: 0 },
    rush: { value: 0 },
    toneMappingExposure: { value: 1 },
    camWorld: { value: new THREE.Matrix4() },
    tanHalf: { value: new THREE.Vector2() },
    ...Object.fromEntries(Object.keys(LOOK).map((k) => [k, { value: 0 }])),
  });
  /** Softens stair-steps along ink lines and dots. */
  private smooth = pass(
    `varying vec2 vUv; uniform sampler2D page; uniform vec2 px;
    float l(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
    vec3 s(vec2 o){ return texture2D(page, vUv + o * px).rgb; }
    void main(){
      vec3 m = s(vec2(0.));
      // Between four pixels each, so small windows, stars and dots stay round instead of growing arms
      float nw = l(s(vec2(-.5, .5))), ne = l(s(vec2(.5, .5))), sw = l(s(vec2(-.5, -.5))), se = l(s(vec2(.5, -.5))), c = l(m);
      float lo = min(c, min(min(nw, ne), min(sw, se))), hi = max(c, max(max(nw, ne), max(sw, se)));
      vec2 dir = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se));
      dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * .03, .008)), -8., 8.);
      vec3 a = .5 * (s(dir * -.1667) + s(dir * .1667));
      vec3 b = a * .5 + .25 * (s(dir * -.5) + s(dir * .5));
      float lb = l(b);
      gl_FragColor = vec4(lb < lo || lb > hi ? a : b, 1.);
    }`,
    { page: { value: this.page.texture }, px: { value: new THREE.Vector2() } },
  );

  /** Marks each pixel where a fighter is the nearest thing. */
  private stencil = markMaterial({ depth: { value: null }, px: this.comic.uniforms.px, near: this.comic.uniforms.near });

  private renderer: THREE.WebGLRenderer;
  private bare: boolean;
  /** `samples` smooths the edges of shapes; 0 leaves that to the last pass. `bare` leaves out the glow and that last pass. */
  constructor(renderer: THREE.WebGLRenderer, samples: number, bare = false) {
    this.renderer = renderer;
    this.bare = bare;
    const depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthTexture });
    const u = this.comic.uniforms;
    u.src.value = this.main.texture;
    u.depth.value = this.stencil.uniforms.depth.value = depthTexture;
    u.bloom.value = bare ? 0 : 0.4;
    if (bare) this.comic.defines = { BARE: '' };
  }

  /** Size in real pixels. */
  resize(w: number, h: number) {
    this.main.setSize(w, h);
    this.page.setSize(w, h);
    this.fighters.setSize(w, h);
    this.comic.uniforms.px.value.set(1 / w, 1 / h);
    this.comic.uniforms.scale.value = Math.max(0.8, h / 720);
    this.smooth.uniforms.px.value.set(1 / w, 1 / h);
    for (const l of this.levels) l.setSize((w = Math.max(2, w >> 1)), (h = Math.max(2, h >> 1)));
  }

  private draw(mat: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget | null, to: THREE.WebGLRenderTarget | null) {
    if (from) {
      mat.uniforms.src.value = from.texture;
      mat.uniforms.px.value.set(1 / from.width, 1 / from.height);
    }
    this.quad.material = mat;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number) {
    const r = this.renderer;
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    this.comic.uniforms.near.value = camera.near;
    this.markFighters(scene, camera);
    if (!this.bare) this.glow();
    const u = this.comic.uniforms;
    // Pixels per radian at the middle of the picture, in dot units
    const reach = 360 / Math.tan((camera.fov * Math.PI) / 360);
    u.turn.value.set(-this.yaw * reach, this.pitch * reach);
    u.time.value = time;
    for (const k in LOOK) u[k].value = LOOK[k];
    u.camWorld.value.copy(camera.matrixWorld);
    const t = Math.tan((camera.fov * Math.PI) / 360);
    u.tanHalf.value.set(t * camera.aspect, t);
    u.shake.value = this.shake * this.shake;
    u.rush.value = this.rush;
    u.toneMappingExposure.value = r.toneMappingExposure;
    this.draw(this.comic, null, this.bare ? null : this.page);
    if (!this.bare) this.draw(this.smooth, null, null);
  }

  private glow() {
    const r = this.renderer;
    this.draw(this.firstDown, this.main, this.levels[0]);
    for (let i = 1; i < LEVELS; i++) this.draw(this.nextDown, this.levels[i - 1], this.levels[i]);
    const auto = r.autoClear;
    r.autoClear = false;
    for (let i = LEVELS - 1; i > 0; i--) {
      this.up.blendAlpha = i > 2 ? 0 : 0.6;
      this.draw(this.up, this.levels[i], this.levels[i - 1]);
    }
    r.autoClear = auto;
  }

  private markFighters(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { background, overrideMaterial } = scene;
    const mask = camera.layers.mask;
    scene.background = null;
    scene.overrideMaterial = this.stencil;
    scene.matrixWorldAutoUpdate = false;
    camera.layers.set(FIGHTERS);
    this.renderer.setRenderTarget(this.fighters);
    this.renderer.render(scene, camera);
    camera.layers.mask = mask;
    scene.matrixWorldAutoUpdate = true;
    scene.overrideMaterial = overrideMaterial;
    scene.background = background;
  }

  dispose() {
    this.main.depthTexture?.dispose();
    for (const t of [this.main, this.page, this.fighters, ...this.levels]) t.dispose();
    for (const m of [this.firstDown, this.nextDown, this.up, this.comic, this.smooth, this.stencil]) m.dispose();
    this.quad.dispose();
  }
}
