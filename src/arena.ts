/** Draws the loaded map: clad surfaces, light strips, the power core and the sky beyond the walls. */
import * as THREE from 'three';
import { boxes, boxesNear, current, type Box } from './world.ts';
import { bakeLight, type Face, type Lamp } from './bake.ts';
import { buildSky, free, lift, type Look, type Sky } from './sky.ts';
import { floorPaint, pasted, signs } from './signs.ts';
import type { Coat } from './maps/kit.ts';
import { brushTexture, noiseTexture, painted, seeded, sheetOf, type Kind, type Sheet } from './textures.ts';

export interface Arena {
  group: THREE.Group;
  sky: Sky;
  update: (time: number) => void;
  dispose: () => void;
}

type Surface = Face & {
  kind: Kind;
  color: THREE.Color;
  whole: boolean;
  scale: number;
  /** second colour: of the band along the foot, the frames and the kerb. `band` is how high it goes, in metres */
  trim: THREE.Color;
  band: number;
};

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const neg = (v: THREE.Vector3) => v.clone().negate();

/** The six sides of a box, as [normal, along, up]. */
const SIDES: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
  [X, neg(Z), Y],
  [neg(X), Z, Y],
  [Z, X, Y],
  [neg(Z), neg(X), Y],
  [Y, X, neg(Z)],
  [neg(Y), X, Z],
];

function side(b: Box, i: number) {
  const [n, u, v] = SIDES[i];
  const o = new THREE.Vector3();
  const size = new THREE.Vector3().subVectors(b.max, b.min);
  for (const k of ['x', 'y', 'z'] as const) o[k] = n[k] > 0 || u[k] < 0 || v[k] < 0 ? b.max[k] : b.min[k];
  return { o, u, v, n, w: Math.abs(u.dot(size)), h: Math.abs(v.dot(size)) };
}

const inside = (p: THREE.Vector3, skip?: Box) =>
  p.y < 0 || boxesNear(p).some((b) => b !== skip && p.x > b.min.x && p.x < b.max.x && p.y > b.min.y && p.y < b.max.y && p.z > b.min.z && p.z < b.max.z);

/**
 * Brush, wear and drawn shade, for every surface. `lay` is a place on the surface in metres, up being up, so all of it
 * stays where it is. It comes from textures that melt into their middle tone far away: nothing crawls.
 */
const PAINTED = `
  {
    vec4 near_ = texture2D(brush, lay * .19), wide_ = texture2D(brush, lay.yx * .043 + .37);
    stroke = near_.r - .5;
    float tone = stroke * 1.05 + (wide_.r - .5) * 1.15;
    vec2 e = min(vFace.xy, vFace.zw - vFace.xy);
    float rimD = min(e.x, e.y), px = max(fwidth(lay.x) + fwidth(lay.y), 1e-4) * .5;
    // The band along the foot, with the edge a brush leaves
    float w = max(.014, px * .8), at = vFace.y - vTrim.w - stroke * .07;
    float band = smoothstep(w, -w, at) * step(.01, vTrim.w);
    diffuseColor.rgb = mix(diffuseColor.rgb, vTrim.rgb * (.3 + 1.1 * dot(sampledDiffuseColor.rgb, vec3(.33))), band);
    diffuseColor.rgb *= 1. - .6 * smoothstep(w * 2.2, w * .8, abs(at)) * step(.01, vTrim.w);
    // Paint flakes off along edges first, and leaves a dark lip
    // Read at a slant, so the chips along a post never repeat
    float worn = texture2D(brush, mat2(.39, .26, -.26, .39) * lay + .11).g + .17 * smoothstep(.22, .0, rimD) * step(.6, min(vFace.z, vFace.w)) + (wide_.g - .5) * .35 - .085;
    float lip = smoothstep(.64, .67, worn), bare = smoothstep(.685, .715, worn);
    vec3 under = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .59, .11))), UNDER, .55);
    diffuseColor.rgb *= 1. - .45 * lip * (1. - bare) * WORN;
    diffuseColor.rgb = mix(diffuseColor.rgb, under, bare * .75 * WORN);
    // Lights lean warm, darks lean cool
    diffuseColor.rgb *= (1. + tone * .85) * mix(vec3(.9, .97, 1.06), vec3(1.07, 1.01, .92), smoothstep(-.28, .28, tone));
    // Water and dirt that ran down
    float ran = texture2D(brush, lay * vec2(.31, .125) + .6).a * upright;
    diffuseColor.rgb *= 1. - .5 * ran * smoothstep(.4, .62, wide_.a + .42);
    // Shade in the corners, the same as in the baked light, with pen strokes where it is deepest
    float nook = texture2D(aoMap, vAoMapUv).r;
    diffuseColor.rgb *= mix(vec3(.62, .64, .7), vec3(1.), smoothstep(.12, .82, nook));
    float dim = smoothstep(.66, .34, nook + stroke * .25) * smoothstep(.02, .006, px);
    if (dim > 0.) diffuseColor.rgb *= 1. - .5 * dim * textureLod(brush, lay * .55, log2(max(px * .55 * float(textureSize(brush, 0).x), 1.))).b;
  }`;

/** A frame round every wall: posts at its ends and a rail along its top, so walls end in something and doors have jambs. */
const FRAME = `
  {
    vec2 side = vec2(min(vFace.x, vFace.z - vFace.x), vFace.w - vFace.y);
    float px = max(fwidth(vSpot.x) + fwidth(vSpot.y) + fwidth(vSpot.z), 1e-4) * .6;
    float seen = smoothstep(.09, .03, px) * step(1.4, vFace.z) * step(1.9, vFace.w) * upright;
    float post = step(side.x, .2), rail = step(side.y, .3);
    float w = max(.018, px * .8);
    float line = max(smoothstep(w, w * .4, abs(side.x - .2)) * (1. - rail), smoothstep(w, w * .4, abs(side.y - .3)));
    diffuseColor.rgb *= mix(1., 1.1, post * (1. - rail) * seen);
    diffuseColor.rgb = mix(diffuseColor.rgb, vTrim.rgb * (.6 + .5 * dot(sampledDiffuseColor.rgb, vec3(.6))), rail * seen * RAIL);
    diffuseColor.rgb *= 1. - .8 * line * seen;
  }`;

/** Paint on the ground, and a kerb round everything higher. */
const GROUND = `
  {
    // Roofs and floors end in a pale kerb; the ground carries painted lanes
    if (vSpot.y < .02) {
      // Rain stands in the low places
      pool = smoothstep(.0, .035, texture2D(cloud, vSpot.xz * .021 + .13).g * .7 + texture2D(cloud, vSpot.xz * .083).r * .3 - 1. + wet * .62);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.3, .32, .36), pool);
      // Two looks beside the spot and a dry brush: the map is coarse, and its steps would show along every slanted lane
      vec2 at = (vSpot.xz + (blotch.rg - .5) * .12) / (HALF * 2.) + .5;
      vec3 p = .5 * (texture2D(paint, at + vec2(.0005, .0003)) + texture2D(paint, at - vec2(.0005, .0003))).rgb;
      p.rg += .04;
      float w = max(fwidth(p.r) * .7, .06), v = max(fwidth(p.g) * .7, .06);
      float worn = .55 + .45 * smoothstep(.3, .5, blotch.b);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .62, .76), smoothstep(.5 - w, .5 + w, p.r) * worn * .5);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95, .56, .12), smoothstep(.5 - v, .5 + v, p.g) * worn * .7);
    } else {
      // Stone takes only some of the colour of what it covers, so a roof never outshines whoever stands on it
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3, .59, .11))) * vec3(1.08, 1., .96), STONE);
      vec2 e = min(vFace.xy, vFace.zw - vFace.xy);
      float d = min(e.x, e.y), px = max(fwidth(vSpot.x) + fwidth(vSpot.z), 1e-4) * .6, w = max(.014, px * .7);
      float seen = smoothstep(.12, .04, px);
      diffuseColor.rgb = mix(diffuseColor.rgb, vTrim.rgb * 1.1, step(d, .22) * seen * KERB);
      diffuseColor.rgb *= 1. + .22 * step(d, .22) * seen * (1. - KERB);
      diffuseColor.rgb *= 1. - .75 * smoothstep(w, w * .4, abs(d - .22)) * seen;
    }
  }`;

const FINISH: Partial<Record<Kind, string>> = {
  wall: FRAME,
  concrete: FRAME,
  ribs: FRAME,
  facade: FRAME,
  brick: `
  {
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3, .59, .11))), .12);
    // Stone along the top
    float top = vFace.w - vFace.y, px = max(fwidth(vSpot.x) + fwidth(vSpot.y) + fwidth(vSpot.z), 1e-4) * .6;
    float seen = step(1.9, vFace.w) * step(1.2, vFace.z) * upright;
    float w = max(.012, px * .7);
    float line = smoothstep(w, w * .4, abs(top - .25)) * smoothstep(.09, .03, px);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.45))) * vec3(1.15, 1.02, .92) + .02, step(top, .25) * seen * .75);
    diffuseColor.rgb *= 1. - .7 * line * seen;
  }`,
  deck: GROUND,
  paving: GROUND,
};

/** Some windows are lit, each in its own way; the glass of the rest stays dark. */
const WINDOWS = `
  {
    float glass = texelRoughness.r;
    vec2 room = floor(vec2(vMapUv.x * 4., vMapUv.y));
    float block = floor(vSpot.x * .02 + 50.) + floor(vSpot.z * .02 + 50.) * 7.;
    float luck = fract(sin(dot(room, vec2(12.99, 78.23)) + block * 3.7) * 4375.85);
    float mood = fract(luck * 57.3);
    float on = step(1. - windows.x, luck) * windows.y;
    // A blind drawn part of the way down
    float up = fract(vMapUv.y), blind = step(up, .82 - .38 * fract(luck * 191.7));
    vec3 tint = mood < .55 ? vec3(1., .62, .26) : mood < .85 ? vec3(.35, .75, 1.) : vColor.rgb * 2.4 + vec3(.25, .1, .35);
    totalEmissiveRadiance += tint * glass * on * mix(.32, 1.15, blind);
    totalEmissiveRadiance += vec3(.03, .05, .09) * glass * step(on, 0.);
  }`;

/** What shows where paint has come off, and how readily it does. */
const UNDER: Partial<Record<Kind, [string, number]>> = { concrete: ['.34, .33, .31', 0.6], brick: ['.3, .24, .2', 0.5], paving: ['.2, .2, .21', 0.35], facade: ['.36, .34, .32', 0.6], deck: ['.4, .41, .42', 0.6] };

/** Paints a tiled sheet: brush and wear, rounded edges, dirt near the floor and large-scale colour changes. */
function clad(kind: Kind, light: { lightMap: THREE.Texture; aoMap: THREE.Texture }, paint: THREE.Texture, half: number, look: Look) {
  const [under, worn] = UNDER[kind] ?? ['.38, .4, .43', 1];
  const sheet: Sheet = sheetOf(kind);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: sheet.map,
    normalMap: sheet.normalMap,
    roughnessMap: sheet.orm,
    metalnessMap: sheet.orm,
    roughness: 1,
    metalness: 1,
    ...light,
    aoMapIntensity: 0.75,
    lightMapIntensity: 1.35,
  });
  mat.onBeforeCompile = (s) => {
    s.uniforms.cloud = { value: noiseTexture() };
    s.uniforms.paint = { value: paint };
    s.uniforms.brush = { value: brushTexture() };
    s.uniforms.windows = { value: new THREE.Vector2(...(look.windows ?? [0.22, 0.8])) };
    s.uniforms.wet = { value: look.wet ?? 0 };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 face, trim; varying vec4 vFace, vTrim; varying vec3 vSpot; varying vec2 lay;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = face; vTrim = trim; vSpot = position; lay = abs(normal.y) > .5 ? position.xz : vec2(position.x + position.z, position.y);');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vFace, vTrim; varying vec3 vSpot; varying vec2 lay; uniform sampler2D cloud, paint, brush; uniform vec2 windows; uniform float wet;
        float stroke = 0., pool = 0.;
        const vec3 UNDER = vec3(${under}); const float WORN = ${worn.toFixed(2)}, RAIL = ${look.coats ? '.85' : '.0'}, KERB = ${look.coats ? '.7' : '.0'};
        const float BEVEL = .05;
        vec2 bevel() {
          vec2 lo = 1. - smoothstep(0., BEVEL, vFace.xy), hi = 1. - smoothstep(0., BEVEL, vFace.zw - vFace.xy);
          return (hi - lo) * (1. - smoothstep(.15, .9, fwidth(vFace.xy) / BEVEL));
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 blotch = texture2D(cloud, (vSpot.xz + vSpot.y * vec2(.7, .4)) * .031).rgb;
        diffuseColor.rgb *= .92 + .16 * blotch.r;
        float upright = 1. - abs(normalize(cross(dFdx(vSpot), dFdy(vSpot))).y);
        diffuseColor.rgb *= mix(1., .7 + .3 * smoothstep(0., .9, vSpot.y + (blotch.g - .5) * .5), upright);
        vec2 rim = abs(bevel());
        ${FINISH[kind] ?? ''}
        ${PAINTED}
        // Outer edges are worn light, in pieces
        diffuseColor.rgb *= 1. + 1.1 * max(rim.x, rim.y) * smoothstep(-.12, .1, stroke + blotch.b - .5);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2. - 1.;
        mapN.xy = (mapN.xy + stroke * vec2(.16, .22)) * (1. - pool) + bevel();
        normal = normalize(tbn * mapN);`,
      )
      // Painted things do not shine; puddles do, and show the lamps next to them
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(max(roughnessFactor, .62), .16, pool);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= .35 * (1. - pool);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${kind === 'facade' ? WINDOWS : ''}
        if (pool > 0.) totalEmissiveRadiance += texture2D(lightMap, vLightMapUv).rgb * pool * .1;`);
    if (kind === 'deck' || kind === 'paving') s.fragmentShader = s.fragmentShader.replace('HALF', half.toFixed(1)).replace('STONE', kind === 'paving' ? '.38' : '0.');
  };
  mat.customProgramCacheKey = () => `clad ${kind} ${half} ${!!look.coats}`;
  return mat;
}

const isEdge = (b: Box, half: number) => b.max.x > half + 0.5 || b.min.x < -half - 0.5 || b.max.z > half + 0.5 || b.min.z < -half - 0.5;
/** One step of a stair. */
const isStep = (b: Box) => {
  const [x, z] = [b.max.x - b.min.x, b.max.z - b.min.z];
  return Math.abs(Math.min(x, z) - 1) < 0.01 && Math.max(x, z) >= 1.6 && b.max.y - b.min.y < 14;
};
/** The piece of wall over a door or a window: free below, with wall on both sides. */
function isLintel(b: Box) {
  const [x, z] = [b.max.x - b.min.x, b.max.z - b.min.z];
  if (b.min.y < 1.9 || Math.min(x, z) > 1 || Math.max(x, z) > 13) return false;
  const p = new THREE.Vector3().addVectors(b.min, b.max).multiplyScalar(0.5).setY(b.min.y - 0.3);
  if (inside(p, b)) return false;
  const k = x > z ? 'x' : 'z';
  return [b.min[k] - 0.15, b.max[k] + 0.15].every((at) => inside(p.clone().setComponent(k === 'x' ? 0 : 2, at), b));
}

/** Gives boxes that touch and belong together the same number, so a building is painted as one. */
function buildings() {
  const of = boxes.map((_, i) => i);
  const root = (i: number): number => (of[i] === i ? i : (of[i] = root(of[i])));
  const near = 0.05;
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    for (let j = 0; j < i; j++) {
      const b = boxes[j];
      if (a.glow !== b.glow || a.min.x > b.max.x + near || b.min.x > a.max.x + near || a.min.z > b.max.z + near || b.min.z > a.max.z + near || a.min.y > b.max.y + near || b.min.y > a.max.y + near) continue;
      of[root(i)] = root(j);
    }
  }
  return boxes.map((_, i) => root(i));
}

/** Splits every box into the flat pieces you can see. */
function surfaces(look: Look, half: number) {
  const out: Surface[] = [];
  const size = half * 2 + 4;
  const street = look.coats ? new THREE.Color(look.floor) : lift(look.floor, 0.09, 0.8);
  out.push({
    o: new THREE.Vector3(-size / 2, 0, size / 2), u: X, v: neg(Z), n: Y, w: size, h: size,
    light: [0, 0, 1, 1], kind: look.clad || look.coats ? 'paving' : 'deck', color: street, whole: false, scale: 1, trim: street, band: 0,
  });
  const house = buildings();
  /** Which coat a building has, worked out from where it stands. */
  const coatOf = (b: Box, i: number): Coat | undefined => {
    if (isEdge(b, half)) return look.bounds?.[b.min.x > 0 || b.min.z > 0 ? 0 : 1];
    const coats = look.coats?.[(b as Box & { far?: boolean }).far ? 1 : 0];
    const list = coats?.[b.color] ?? coats?.[b.glow];
    const { min } = boxes[house[i]];
    return list?.[Math.abs(Math.round(min.x * 0.37) * 7 + Math.round(min.z * 0.29) * 3) % list.length];
  };
  for (const [index, b] of boxes.entries()) {
    const size = new THREE.Vector3().subVectors(b.max, b.min);
    const step = isStep(b);
    const crate = !step && Math.max(size.x, size.z) <= 2.6 && size.y <= 1.5 && b.min.y === 0;
    const coat = coatOf(b, index);
    // Parts of a building differ a little in tone, by their colour on the map
    const color = coat
      ? new THREE.Color(coat[0]).multiplyScalar(0.9 + ((b.color >> 3) % 5) * 0.05)
      : lift(b.color, crate ? 0.17 : 0.13, 0.9).lerp(lift(b.glow, 0.1, 0.25), 0.22);
    const trim = step ? new THREE.Color(0xd8a03a) : coat ? new THREE.Color(coat[1]) : lift(b.glow, 0.16, 0.35);
    const edge = isEdge(b, half);
    const passage = b.glow === 0x3ddc84;
    const ground: Kind = look.clad ? 'paving' : 'deck';
    const block = !edge && size.y >= 9 && Math.min(size.x, size.z) >= 4.5;
    const kind: Kind = look.clad?.[b.color] ?? (block && coat?.[2] !== 'ribs' ? 'facade' : coat?.[2]) ?? (passage ? 'ribs' : 'wall');
    const band = edge ? 3 : step || crate || size.y < 3.5 || kind === 'facade' || !coat || (b.min.y > 0.5 && size.y < 8) || isLintel(b) ? 0 : 1.1;
    for (let i = 0; i < 6; i++) {
      const f = side(b, i);
      const mid = f.o.clone().addScaledVector(f.u, f.w / 2).addScaledVector(f.v, f.h / 2).addScaledVector(f.n, 0.05);
      if (mid.y < 0 || Math.abs(mid.x) > half + 0.5 && f.n.x || Math.abs(mid.z) > half + 0.5 && f.n.z) continue;
      out.push({ ...f, light: [0, 0, 1, 1], kind: crate ? 'crate' : i === 4 && (step || Math.min(f.w, f.h) > 1.5) ? ground : i > 3 ? (kind === 'brick' || kind === 'concrete' ? kind : 'wall') : kind, color, whole: crate, scale: edge ? 2 : 1, trim, band: i < 4 ? band : 0 });
    }
  }
  return out;
}

function meshes(faces: Surface[], mats: (kind: Kind) => THREE.Material) {
  const rnd = seeded(3);
  return [...new Set(faces.map((f) => f.kind))].map((kind) => {
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const uv1: number[] = [];
    const col: number[] = [];
    const face: number[] = [];
    const trim: number[] = [];
    const idx: number[] = [];
    for (const f of faces) {
      if (f.kind !== kind) continue;
      const k = pos.length / 3;
      // Sheets are four metres wide; stretch slightly so seams land on the edges
      const units = (m: number) => (f.whole ? 1 : (m < 0.8 ? m : Math.max(1, Math.round(m / f.scale))) / 4);
      const [tu, tv] = [units(f.w), units(f.h)];
      // Upright sheets start at the foot of the wall, so neighbours line up
      const flat = f.n.y !== 0;
      const [ou, ov] = f.whole ? [0, 0] : flat ? [Math.floor(rnd() * 2) / 2, Math.floor(rnd() * 2) / 2] : [Math.round(f.o.dot(f.u)) / 4, 0];
      const p = new THREE.Vector3();
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        p.copy(f.o).addScaledVector(f.u, a * f.w).addScaledVector(f.v, b * f.h);
        pos.push(p.x, p.y, p.z);
        nor.push(f.n.x, f.n.y, f.n.z);
        uv.push(ou + a * tu, ov + b * tv);
        uv1.push(f.light[0] + a * f.light[2], f.light[1] + b * f.light[3]);
        col.push(f.color.r, f.color.g, f.color.b);
        face.push(a * f.w, b * f.h, f.w, f.h);
        trim.push(f.trim.r, f.trim.g, f.trim.b, f.band);
      }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('face', new THREE.Float32BufferAttribute(face, 4));
    g.setAttribute('trim', new THREE.Float32BufferAttribute(trim, 4));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mats(kind));
    m.receiveShadow = true;
    return m;
  });
}

/** Gathers light strips into one mesh, and the lamps that light the walls around them. */
class Strips {
  lamps: Lamp[] = [];
  private pos: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  /** from the middle of a strip to this corner's side; nothing for what is not a strip of light */
  private side: number[] = [];

  quad(o: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, n: THREE.Vector3, w: number, h: number, c: THREE.Color, off = 0.012, thin = false) {
    const k = this.pos.length / 3;
    const p = new THREE.Vector3();
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      p.copy(o).addScaledVector(u, a * w).addScaledVector(v, b * h).addScaledVector(n, off);
      this.pos.push(p.x, p.y, p.z);
      this.col.push(c.r, c.g, c.b);
      const to = thin ? (b - 0.5) * h : 0;
      this.side.push(v.x * to, v.y * to, v.z * to);
    }
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  /** A strip in a dark recess, broken wherever something covers it. */
  line(o: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, n: THREE.Vector3, len: number, thick: number, c: THREE.Color, power = 1) {
    const step = 0.5;
    const n0 = Math.max(1, Math.round(len / step));
    const open: boolean[] = [];
    const p = new THREE.Vector3();
    for (let i = 0; i < n0; i++) {
      p.copy(o).addScaledVector(u, ((i + 0.5) / n0) * len).addScaledVector(n, 0.08);
      open.push(!inside(p));
    }
    const s = new THREE.Vector3();
    for (let i = 0; i < n0; ) {
      if (!open[i]) {
        i++;
        continue;
      }
      let j = i;
      while (j < n0 && open[j]) j++;
      const at = (i / n0) * len;
      const run = ((j - i) / n0) * len;
      s.copy(o).addScaledVector(u, at);
      this.quad(s.clone().addScaledVector(v, -thick * 1.6).addScaledVector(u, -0.05), u, v, n, run + 0.1, thick * 3.2, DARK, 0.008);
      this.quad(s.clone().addScaledVector(v, -thick / 2), u, v, n, run, thick, c.clone().multiplyScalar(3.4), 0.014, true);
      const bulbs = Math.max(1, Math.round(run / 1.4));
      for (let b = 0; b < bulbs; b++) {
        this.lamps.push({
          p: s.clone().addScaledVector(u, ((b + 0.5) / bulbs) * run).addScaledVector(n, 0.12),
          n,
          color: c.clone().multiplyScalar((run / bulbs) * 2.4 * power),
          reach: 7,
        });
      }
      i = j;
    }
  }

  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('side', new THREE.Float32BufferAttribute(this.side, 3));
    g.setIndex(this.idx);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const tall = { value: 720 };
    // A strip far away is thinner than a pixel and would break up into dashes: it is drawn wide enough to stay whole, and as much dimmer
    mat.onBeforeCompile = (s) => {
      s.uniforms.tall = tall;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 side; uniform float tall;')
        .replace('#include <project_vertex>', `
          float half_ = length(side);
          if (half_ > 0.) {
            float least = 1.5 * -(modelViewMatrix * vec4(transformed, 1.)).z / (projectionMatrix[1][1] * tall);
            if (least > half_) {
              transformed += side * (least / half_ - 1.);
              vColor.rgb *= mix(1., half_ / least, .75);
            }
          }
          #include <project_vertex>`);
    };
    const m = new THREE.Mesh(g, mat);
    m.onBeforeRender = (r) => void (tall.value = r.getRenderTarget()?.height ?? r.domElement.height);
    return m;
  }
}

const DARK = new THREE.Color(0.012, 0.014, 0.018);

/**
 * Every light has a reason: over doors in the colour of the building, under roofs to see by, along high bridges and rings,
 * and up the masts one steers by. A map's look can ask for a share of plain edges to be lit as well.
 */
function dress(half: number, look: Look) {
  const s = new Strips();
  const rnd = seeded(71);
  const warmth = new THREE.Color(0xffd9a8);
  for (const b of boxes) {
    const size = new THREE.Vector3().subVectors(b.max, b.min);
    const glow = new THREE.Color(b.glow);
    const edge = isEdge(b, half);
    const crate = Math.max(size.x, size.z) <= 2.6 && size.y <= 1.5;
    const door = !edge && isLintel(b);
    const plain = rnd() < (look.strips ?? 0);
    for (let i = 0; i < 4; i++) {
      const f = side(b, i);
      const at = (a: number, y: number) => f.o.clone().addScaledVector(f.u, a).setY(b.min.y + y);
      if (door) {
        // A lamp over the door, on both sides of it
        if (f.w < 1.2) continue;
        const long = Math.min(f.w * 0.5, 2.4);
        s.line(at((f.w - long) / 2, Math.min(0.35, size.y / 2)), f.u, f.v, f.n, long, 0.085, glow.clone().lerp(warmth, 0.4), 2.2 / Math.max(1, long * 0.6));
      } else if (!edge && size.y < 0.8 && b.min.y >= 14 && f.w > 3) {
        s.line(at(0.25, size.y / 2), f.u, f.v, f.n, f.w - 0.5, 0.07, glow, 0.7);
      } else if (!edge && size.y > f.w * 3 && b.max.y > 24) {
        const from = Math.max(0.8, size.y * 0.55);
        s.line(at(f.w / 2, from), f.v, neg(f.u), f.n, size.y - from - 0.8, 0.07, glow, 0.8);
      } else if (!plain) {
        continue;
      } else if (edge) {
        const c = lift(b.glow, 0.05, 0.9);
        if (f.w < half) continue;
        for (const y of [size.y * 0.3, size.y - 0.35]) for (let a = 1; a < f.w - 2; a += 8) s.line(at(a + 0.6, y), f.u, f.v, f.n, 6.4, 0.08, c, 1.6);
      } else if (crate) {
        if (f.w > 1) s.line(at(f.w * 0.12, 0.06), f.u, f.v, f.n, f.w * 0.76, 0.035, glow, 0.35);
      } else if (f.w < 0.75) {
        // Wall ends stay plain
      } else if (size.y < 0.8) {
        s.line(at(0.25, size.y / 2), f.u, f.v, f.n, f.w - 0.5, 0.09, glow);
      } else if (size.y > f.w * 3) {
        s.line(at(f.w / 2, 0.8), f.v, neg(f.u), f.n, size.y - 1.6, 0.07, glow, 0.8);
      } else {
        s.line(at(0.2, size.y - 0.2), f.u, f.v, f.n, f.w - 0.4, 0.05, glow, 0.8);
      }
    }
    // Ceiling lights under anything big enough to shelter beneath
    if (b.min.y > 2 && size.x > 3 && size.z > 3 && !edge) {
      const f = side(b, 5);
      const c = glow.clone().lerp(warmth, 0.72);
      // Short tubes in a row, along the longer side
      const [u, v, long, wide] = f.w > f.h ? [f.u, f.v, f.w, f.h] : [f.v, f.u, f.h, f.w];
      const n = Math.max(1, Math.round(long / 5));
      for (const k of wide > 9 ? [0.25, 0.75] : [0.5]) {
        for (let a = 0; a < n; a++) s.line(f.o.clone().addScaledVector(u, ((a + 0.5) / n) * long - 0.8).addScaledVector(v, wide * k), u, v, f.n, 1.6, 0.13, c, 2.6 + wide * 0.12);
      }
    }
  }
  const { core } = current;
  const warm = new THREE.Color(look.core);
  // The core washes the ground around it
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 0]]) {
    s.lamps.push({ p: new THREE.Vector3(core.x + x * core.half * 0.75, core.floor + 3.2, core.z + z * core.half * 0.75), n: neg(Y), color: warm.clone().multiplyScalar(14), reach: 11 });
  }
  return s;
}

/** Large painted numbers on the outer walls, so players can tell the four sides apart. */
function wallNumbers(half: number, look: Look) {
  const tint = `#${new THREE.Color(look.core).getHexString()}`;
  return SIDES.slice(0, 4).map(([n, u], i) => {
    const map = painted(512, 256, (g) => {
      g.fillStyle = '#dfe8f4';
      g.font = '900 210px Arial Black, Arial, sans-serif';
      g.textBaseline = 'middle';
      g.fillText(`0${i + 1}`, 10, 134);
      g.fillStyle = tint;
      for (let k = 0; k < 5; k++) {
        g.beginPath();
        g.moveTo(330 + k * 34, 200);
        g.lineTo(350 + k * 34, 200);
        g.lineTo(376 + k * 34, 60);
        g.lineTo(356 + k * 34, 60);
        g.fill();
      }
      // Chip the paint
      const rnd = seeded(40 + i);
      g.globalCompositeOperation = 'destination-out';
      for (let k = 0; k < 420; k++) {
        g.globalAlpha = rnd();
        g.fillRect(rnd() * 512, rnd() * 256, 1 + rnd() * 9, 1 + rnd() * 3);
      }
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(11, 5.5), new THREE.MeshStandardMaterial({ map, transparent: true, opacity: 0.55, roughness: 0.8, depthWrite: false }));
    m.position.copy(n).multiplyScalar(-half + 0.03).setY(8.2);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, Y, n));
    m.receiveShadow = true;
    return m;
  });
}

/** The power core: a marked floor, a floating reactor and a light shaft you can see from anywhere. */
function powerCore(look: Look) {
  const { core } = current;
  const color = new THREE.Color(look.core);
  const time = { value: 0 };
  const g = new THREE.Group();
  g.position.set(core.x, 0, core.z);
  const glow = (geo: THREE.BufferGeometry, y: number, fragment: string) => {
    const m = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { time, color: { value: color }, noise: { value: noiseTexture() } },
        vertexShader: `varying vec2 p; varying vec3 n, e; void main(){ p = uv; vec4 v = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); e = normalize(-v.xyz); gl_Position = projectionMatrix * v; }`,
        fragmentShader: `varying vec2 p; varying vec3 n, e; uniform float time; uniform vec3 color; uniform sampler2D noise;
          void main(){ float a = 0.; ${fragment} gl_FragColor = vec4(color * a, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`,
      }),
    );
    m.position.y = y;
    m.renderOrder = 2;
    g.add(m);
    return m;
  };
  // Floor: a border where charging stops, corner brackets, and pulses running inward
  const half = core.half * 0.925;
  glow(
    new THREE.PlaneGeometry(half * 2, half * 2).rotateX(-Math.PI / 2),
    core.floor + 0.03,
    `vec2 q = (p * 2. - 1.) * ${half.toFixed(2)}; vec2 b = abs(q);
     float d = ${half.toFixed(2)} - max(b.x, b.y), corner = step(${(half * 0.62).toFixed(2)}, min(b.x, b.y));
     a += smoothstep(.09, .06, abs(d - .1)) * (.35 + corner * .9);
     a += smoothstep(.2, .16, abs(d - .42)) * corner * .8;
     float wave = fract(max(b.x, b.y) * .22 + time * .45);
     a += pow(wave, 8.) * .5 * smoothstep(0., 1.5, d);
     a += .03 + .07 * smoothstep(1.6, 0., d);
     vec2 c = abs(fract(q * 1.) - .5); a += smoothstep(.46, .5, max(c.x, c.y)) * .06;`,
  );
  // The reactor floats above whatever stands in the middle
  let top = core.floor;
  for (const b of boxes) if (core.x > b.min.x && core.x < b.max.x && core.z > b.min.z && core.z < b.max.z && b.max.y < core.floor + 8) top = Math.max(top, b.max.y);
  const y = top > core.floor ? top + 1.9 : Math.max(top + 4.6, core.top + 1);
  const heart = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.7) }));
  heart.position.y = y;
  heart.scale.y = 1.6;
  g.add(heart);
  const metal = new THREE.MeshStandardMaterial({ color: 0x8b93a1, metalness: 0.9, roughness: 0.28, emissive: color, emissiveIntensity: 0.12 });
  const hoops = [1.15, 1.5].map((r) => {
    const h = new THREE.Mesh(new THREE.TorusGeometry(r, 0.075, 6, 40), metal);
    h.position.y = y;
    h.castShadow = true;
    g.add(h);
    return h;
  });
  const column = (r: number, from: number, to: number, strength: number) =>
    glow(
      new THREE.CylinderGeometry(r, r, to - from, 24, 1, true),
      (from + to) / 2,
      `float edge = abs(dot(normalize(n), normalize(e)));
       float flow = texture2D(noise, vec2(p.x * 2., p.y * 1.2 - time * .22)).r * .6 + texture2D(noise, vec2(p.x * 5., p.y * 3. - time * .5)).g * .4;
       a = pow(edge, 2.5) * (.35 + flow) * ${strength.toFixed(2)} * smoothstep(0., .04, p.y) * pow(max(0., 1. - p.y), 1.3);`,
    );
  column(0.95, y - 1.7, y + 46, 0.34);
  column(0.3, y - 1.7, y + 46, 0.7);
  return {
    g,
    update(t: number) {
      time.value = t;
      heart.rotation.y = t * 1.4;
      heart.position.y = y + Math.sin(t * 1.7) * 0.1;
      hoops[0].rotation.set(t * 0.9, t * 0.5, 0);
      hoops[1].rotation.set(1.2 - t * 0.55, 0, t * 0.7);
    },
  };
}

/** Dust drifting in the light. Wraps around so it is everywhere without many points. */
function dust(half: number, look: Look) {
  const rnd = seeded(9);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 350 * 3 }, () => rnd()), 3));
  const time = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { time, color: { value: new THREE.Color(look.core).lerp(new THREE.Color(0xbfe0ff), 0.6) } },
    vertexShader: `uniform float time; varying float a;
      void main(){
        vec3 box = vec3(30., 16., 30.);
        vec3 p = position * box + vec3(sin(time * .2 + position.y * 40.), time * .12, cos(time * .17 + position.x * 40.));
        p = mod(p - cameraPosition + box * .5, box) - box * .5 + cameraPosition;
        vec4 v = viewMatrix * vec4(p, 1.);
        a = smoothstep(1., 3., -v.z) * smoothstep(15., 8., -v.z) * step(.1, p.y) * step(max(abs(p.x), abs(p.z)), ${half.toFixed(1)});
        gl_PointSize = clamp(20. / -v.z, 1., 3.);
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `uniform vec3 color; varying float a;
      void main(){ gl_FragColor = vec4(color * a * .16 * smoothstep(.5, .1, length(gl_PointCoord - .5)), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Points(g, mat);
  m.frustumCulled = false;
  return { m, time };
}

export function buildArena(renderer: THREE.WebGLRenderer, detail = 1): Arena {
  const { half, look } = current;
  const group = new THREE.Group();
  const faces = surfaces(look, half);
  const strips = dress(half, look);
  const light = bakeLight(faces, boxes, strips.lamps, half, detail);
  const paint = floorPaint(half);
  group.add(...meshes(faces, (kind) => clad(kind, light, paint, half, look)), strips.mesh(), ...wallNumbers(half, look));
  const ads = signs(half, inside);
  if (ads) group.add(ads);
  const papers = pasted(half, inside);
  if (papers) group.add(papers);

  // Plain boxes cast the shadows; the clad surfaces only receive them
  const solid = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), boxes.length);
  const m = new THREE.Matrix4();
  const size = new THREE.Vector3();
  const mid = new THREE.Vector3();
  boxes.forEach((b, i) => {
    size.subVectors(b.max, b.min);
    mid.addVectors(b.min, b.max).multiplyScalar(0.5);
    solid.setMatrixAt(i, m.compose(mid, new THREE.Quaternion(), size));
  });
  solid.castShadow = true;
  solid.frustumCulled = false;
  group.add(solid);

  const core = powerCore(look);
  const motes = dust(half, look);
  group.add(core.g, motes.m);
  current.decorate?.(group);
  const sky = buildSky(renderer, look, half);
  group.add(sky.group);

  const shared = new Set([noiseTexture(), brushTexture(), ...faces.flatMap((f) => Object.values(sheetOf(f.kind)) as THREE.Texture[])]);
  return {
    group,
    sky,
    update(time) {
      core.update(time);
      motes.time.value = time;
    },
    dispose() {
      group.removeFromParent();
      sky.group.removeFromParent();
      free(group, shared);
      paint.dispose();
      sky.dispose();
    },
  };
}
