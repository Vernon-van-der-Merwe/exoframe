/**
 * The last step of every picture: a little light around lamps, warm lights and cool shade, and ink lines round shapes.
 * Paint, wear and shading belong to the surfaces themselves (textures.ts, arena.ts, armour.ts), so nothing here may
 * depend on where on the screen a pixel is: it would slide over everything that moves.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { HALO, markMaterial } from './halo.ts';

const vertexShader = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, more: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...more });

const LEVELS = 4;
/** Fighters are also on this layer, so the page can outline them. */
export const FIGHTERS = 1;

const PAGE = `
  varying vec2 vUv;
  uniform sampler2D src, glow, depth, fighters;
  uniform vec2 px;
  uniform float bloom, scale, near, time, rush;
  #include <tonemapping_pars_fragment>

  // Depth is straight along any flat surface, so only real edges bend it. That holds only on whole pixels
  float d(vec2 o){ return 1. - texture2D(depth, (floor(gl_FragCoord.xy) + .5 + o) * px).r; }

  /** Outline and folds, looking so many whole pixels round. Outlines go on the far side only, so they never eat into the thing they surround. */
  vec2 inkAt(float c, float wide){
    vec2 bend = vec2(d(vec2(wide, 0.)) + d(vec2(-wide, 0.)), d(vec2(0., wide)) + d(vec2(0., -wide))) + near * .0028 - 2. * c;
    bend /= c;
    float most = max(bend.x, bend.y), least = min(bend.x, bend.y);
    return vec2(smoothstep(.05, .1, most), smoothstep(.0022, .0045, max(most, least < -.08 ? 0. : -least * .6) / wide));
  }

  ${HALO}

  void main(){
    float self = smoothstep(.1, .5, who(vec2(0.)).r);
    vec2 q = vUv - .5;
    float edge = dot(q, q);
    float c0 = d(vec2(0.)) + near * .0014, away = near / c0;

    vec4 drawn = texture2D(src, vUv);
    vec3 c = drawn.rgb;
    // Leaves write an alpha of a half, everything else solid writes 1
    float leafy = smoothstep(.95, .6, drawn.a) * step(away, 500.);
    #ifndef BARE
      c += texture2D(glow, vUv).rgb * bloom;
    #endif
    c *= 1. - edge * .3;
    // Lamps keep their colour instead of turning white
    float top = max(c.r, max(c.g, c.b));
    c *= mix(1., 2.4 / max(top, .01), smoothstep(1.6, 4., top));
    c = ACESFilmicToneMapping(c);
    c = pow(c, vec3(1. / 2.2));

    // Strong tones, warm where it is light and cool where it is dark
    float l = dot(c, vec3(.299, .587, .114));
    c = mix(vec3(l), c, 1.14);
    c = mix(c, c * c * (3. - 2. * c), .3);
    c *= mix(vec3(.93, .98, 1.07), vec3(1.05, 1.005, .94), smoothstep(.15, .7, l));
    // Only ink is black
    c = max(c, vec3(.032, .03, .046));
    vec3 plain = c;

    // Thick lines up close that ease into thin ones, never in one step
    float w = max(1., mix(2.5, 1., smoothstep(5., 45., away)) * scale), wide = floor(w);
    vec2 lines = inkAt(c0, wide + 1.);
    // Most of a picture has no line: only where there is one, a narrower look decides how thick it is
    if (lines.x + lines.y > 0.) lines = mix(inkAt(c0, wide), lines, w - wide);
    // Hardly any ink between leaves, or a tree turns into a black scribble
    lines *= 1. - leafy * vec2(.8, .93);
    float ink = max(lines.x, lines.y * .8 * smoothstep(60., 18., away));
    ink *= 1. - .6 * smoothstep(.75, .97, l);
    c = mix(c, vec3(.035, .024, .04), ink * mix(1., .25, smoothstep(50., 200., away)));

    c = halo(c, plain, away, self);

    #ifndef BARE
      // At full speed pale strokes run outwards along the rim of the view
      if (rush > .01) {
        float a = atan(q.y, q.x * 1.6) * 28.65, lane = floor(a), r = length(q * vec2(1.3, 1.));
        float luck = fract(sin(lane * 91.7) * 4375.85), run = fract(r * 1.4 - time * (1.6 + luck) + luck * 7.);
        float line = smoothstep(.5, .1, abs(fract(a) - .5)) * step(.72, luck) * smoothstep(0., .5, run) * smoothstep(1., .8, run) * smoothstep(.5, .8, r);
        c = mix(c, vec3(.95, .93, .88), line * rush * .3);
      }
    #endif

    gl_FragColor = vec4(c, 1.);
  }`;

export class Post {
  /** how fast the player is going, 0 to 1 */
  rush = 0;
  /** how far lamps shine around them; each map has its own */
  bloom = 0.12;

  private main: THREE.WebGLRenderTarget;
  private fighters = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RGFormat, depthBuffer: false, samples: 4 });
  private page = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  private levels = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
  private quad = new FullScreenQuad();

  /** Halves the image. The first step keeps only bright parts and tames single hot pixels. */
  private down = (first: boolean) =>
    pass(
      `varying vec2 vUv; uniform sampler2D src; uniform vec2 px;
      vec3 s(float x, float y){
        vec3 c = min(texture2D(src, vUv + vec2(x, y) * px).rgb, vec3(24.));
        ${first ? 'float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1., 2.2, l) / (1. + l * .25);' : ''}
        return c;
      }
      void main(){
        vec3 c = s(0., 0.) * .125;
        c += (s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.)) * .125;
        c += (s(-2., 0.) + s(2., 0.) + s(0., -2.) + s(0., 2.)) * .0625;
        c += (s(-2., -2.) + s(2., -2.) + s(-2., 2.) + s(2., 2.)) * .03125;
        gl_FragColor = vec4(c, 1.);
      }`,
      { src: { value: null }, px: { value: new THREE.Vector2() } },
    );
  private firstDown = this.down(true);
  private nextDown = this.down(false);
  /** Doubles the image and adds its glow to the sharper one. */
  private up = pass(
    `varying vec2 vUv; uniform sampler2D src; uniform vec2 px;
    vec4 s(float x, float y){ return texture2D(src, vUv + vec2(x, y) * px); }
    void main(){
      vec4 c = s(0., 0.) * 4. + (s(-1., 0.) + s(1., 0.) + s(0., -1.) + s(0., 1.)) * 2. + s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.);
      gl_FragColor = c / 16.;
    }`,
    { src: { value: null }, px: { value: new THREE.Vector2() } },
    { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true },
  );
  private ink = pass(PAGE, {
    src: { value: null },
    glow: { value: this.levels[0].texture },
    depth: { value: null },
    fighters: { value: this.fighters.texture },
    px: { value: new THREE.Vector2() },
    bloom: { value: 0 },
    scale: { value: 1 },
    near: { value: 0.1 },
    /** where the light on fighters comes from on the page */
    lit: { value: new THREE.Vector2(0.5, 0.86) },
    time: { value: 0 },
    rush: { value: 0 },
    toneMappingExposure: { value: 1 },
  });
  /** Softens stair-steps along ink lines. */
  private smooth = pass(
    `varying vec2 vUv; uniform sampler2D page; uniform vec2 px;
    float l(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
    vec3 s(vec2 o){ return texture2D(page, vUv + o * px).rgb; }
    void main(){
      vec3 m = s(vec2(0.));
      // Between four pixels each, so small windows and stars stay round instead of growing arms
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
  private stencil = markMaterial({ depth: { value: null }, px: this.ink.uniforms.px, near: this.ink.uniforms.near });

  private renderer: THREE.WebGLRenderer;
  private bare: boolean;
  /** `samples` smooths the edges of shapes; 0 leaves that to the last pass. `bare` leaves out the glow and that last pass. */
  constructor(renderer: THREE.WebGLRenderer, samples: number, bare = false) {
    this.renderer = renderer;
    this.bare = bare;
    const depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthTexture });
    const u = this.ink.uniforms;
    u.src.value = this.main.texture;
    u.depth.value = this.stencil.uniforms.depth.value = depthTexture;
    if (bare) this.ink.defines = { BARE: '' };
  }

  /** Size in real pixels. */
  resize(w: number, h: number) {
    this.main.setSize(w, h);
    this.page.setSize(w, h);
    this.fighters.setSize(w, h);
    this.ink.uniforms.px.value.set(1 / w, 1 / h);
    this.ink.uniforms.scale.value = Math.max(0.8, h / 720);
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

  /** Has the card build everything the scene needs at once. Drawing alone would have it build one thing after another. */
  prepare(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.renderer.setRenderTarget(this.main);
    this.renderer.compile(scene, camera);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number) {
    const r = this.renderer;
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    this.ink.uniforms.near.value = camera.near;
    this.markFighters(scene, camera);
    if (!this.bare) this.glow();
    const u = this.ink.uniforms;
    u.time.value = time;
    u.bloom.value = this.bloom;
    u.rush.value = this.rush;
    u.toneMappingExposure.value = r.toneMappingExposure;
    this.draw(this.ink, null, this.bare ? null : this.page);
    if (!this.bare) this.draw(this.smooth, null, null);
  }

  private glow() {
    const r = this.renderer;
    this.draw(this.firstDown, this.main, this.levels[0]);
    for (let i = 1; i < LEVELS; i++) this.draw(this.nextDown, this.levels[i - 1], this.levels[i]);
    const auto = r.autoClear;
    r.autoClear = false;
    for (let i = LEVELS - 1; i > 0; i--) {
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
    for (const m of [this.firstDown, this.nextDown, this.up, this.ink, this.smooth, this.stencil]) m.dispose();
    this.quad.dispose();
  }
}
