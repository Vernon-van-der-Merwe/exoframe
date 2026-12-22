/**
 * Makes fighters stand out from the page. Up close that is a brush line in ink, with light on the sunny side. Further away
 * the line moves out and a pale edge of paper grows between it and the fighter, so a small figure still shows.
 */
import * as THREE from 'three';
import type { Rig } from './rig.ts';

/** Part of the page's shader. Needs its `fighters`, `noise`, `px`, `scale` and `vUv`. */
export const HALO = `
  uniform vec2 lit;

  // Red: a fighter is the nearest thing here. Green: how near they are, times red
  vec2 who(vec2 o){ return texture2D(fighters, vUv + o * px).rg; }
  float metres(vec2 m){ return exp2(9. - 9. * m.g / max(m.r, .004)); }

  // c: the inked page, plain: the same without ink, away: metres to this spot, self: whether a fighter is here
  vec3 halo(vec3 c, vec3 plain, float away, float self){
    // Looks round in three rings. What stands in front of a fighter gets no line
    float dist = self > .5 ? away : 1e3;
    vec3 most = vec3(0.), sum = most;
    vec2 o = vec2(1., 0.);
    // The brush leans away from the light, so its line is thick in the shade and thin in the sun
    vec2 lean = (texture2D(noise, vUv * vec2(5., 3.)).rg - .5) * .8 - lit * .55;
    for (int i = 0; i < 8; i++) {
      vec2 p = mat2(.924, .383, -.383, .924) * o;
      vec2 a = who((o * 1.7 - lean) * scale), b = who(p * 2.1 * scale), e = who(o * 3.4 * scale);
      vec3 m = vec3(metres(a), metres(b), metres(e));
      // Someone in front of someone else is outlined too, but not an arm in front of its own chest
      vec3 hit = vec3(a.r, b.r, e.r) * step(m * mix(mix(.92, .6, smoothstep(8., 60., away)), 1.08, self) + 1.6 * self, vec3(away));
      sum += hit;
      most = max(most, hit);
      vec3 d = mix(vec3(1e3), m, step(.3, hit));
      dist = min(dist, min(d.x, min(d.y, d.z)));
      o = mat2(.7071, .7071, -.7071, .7071) * o;
    }
    if (dist > 900.) return c;
    float mid = smoothstep(4., 10., dist), far = smoothstep(14., 30., dist);
    // Fighters far away are only a few points tall: clean, strong colours say more than lines in them
    vec3 bold = mix(vec3(dot(plain, vec3(.299, .587, .114))), plain, 1.7);
    c = mix(c, clamp(bold * 1.12, 0., 1.), self * far * .7);
    float light = self * (1. - who(lit * 2. * scale).r) * (1. - far);
    c = mix(c, min(c * 1.35 + vec3(.3, .27, .2), 1.), light);
    most = smoothstep(.15, .55, most);
    float open = max(1. - self, max(most.x, most.y));
    // Paper grows out from the body: the sum falls from about 4 at its edge to 0 a ring's width away
    vec2 from = mix(vec2(4.6), vec2(.3), vec2(mid, far));
    vec2 grown = smoothstep(from, from + 1., sum.xy);
    float paper = max(max(grown.x, grown.y), most.y * smoothstep(.7, 1., far));
    float ink = max(smoothstep(.4, 1.6, sum.x), max(most.y * mid, most.z * far));
    c = mix(c, vec3(.03, .02, .07), ink * open);
    return mix(c, vec3(1., .97, mix(.86, .7, far)), paper * open);
  }`;

/** Marks each pixel where a fighter is the nearest thing, and how near. Moves with their bones, as they do. */
export const markMaterial = (uniforms: Record<'depth' | 'px' | 'near', THREE.IUniform>) =>
  new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      void main(){
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.);
      }`,
    fragmentShader: `uniform sampler2D depth; uniform vec2 px; uniform float near;
      void main(){
        float here = 1. - gl_FragCoord.z, there = 1. - texture2D(depth, gl_FragCoord.xy * px).r;
        if (here < there * .97) discard;
        gl_FragColor = vec4(1., clamp(1. - log2(near / (here + near * .0014)) / 9., 0., 1.), 0., 1.);
      }`,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

/** The line is drawn on the page, so the coloured shell around a body stays hidden. */
export function hideShell(avatar: THREE.Object3D) {
  const { edge, rig } = avatar.userData as { edge?: THREE.Object3D; rig?: Rig };
  if (edge) edge.visible = false;
  if (rig?.pilot) hideShell(rig.pilot);
}
