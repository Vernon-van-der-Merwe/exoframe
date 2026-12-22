/**
 * The game's own icons, drawn as solid shapes with cut corners. Each shape gets an ink edge, so one lying over another is
 * outlined like everything else on the page. Imports nothing, so any module can use it while loading.
 */

/** Shapes from back to front. Most sit on a 24 by 24 grid; guns are seen from the side on 40 by 20. */
const SHAPES = {
  // ---- who
  marine: ['M12 1.5L18 3.5 20.5 8.5V10.5H22.5V16.5H20.5L17 22.5H7L3.5 16.5H1.5V10.5H3.5V8.5L6 3.5ZM6 9V13.5L8 15H16L18 13.5V9ZM9 17.5V19.5H15V17.5Z'],
  kestrel: ['M2 3L10.5 9.5V15L6.5 13 7.5 16 4.5 14.5 5 11.5 2.5 10.5Z', 'M22 3L13.5 9.5V15L17.5 13 16.5 16 19.5 14.5 19 11.5 21.5 10.5Z', 'M12 4L14.5 8V16L12 22 9.5 16V8Z'],
  bastion: ['M2 2.5H7.5V6.5H9.7V2.5H14.3V6.5H16.5V2.5H22V14L12 23 2 14ZM6.5 10.5V13.5L12 18.5 17.5 13.5V10.5L12 15.2Z'],
  wraith: ['M12 1.5L19.5 8 21 16 16.5 22.5 14.5 18.5H9.5L7.5 22.5 3 16 4.5 8ZM6.5 10.5L7.5 14 11 15V13.2ZM17.5 10.5L16.5 14 13 15V13.2Z'],
  gyre: [
    'M12 2.8L18.5 5.5 21.2 12 18.5 18.5 12 21.2 5.5 18.5 2.8 12 5.5 5.5Z',
    'M22.6 4.4A12.8 5.4-35 0 1 1.4 19.6L4.8 17.4A8.9 2.5-35 0 0 19.3 7.1Z',
  ],

  // ---- guns
  carbine: ['M1 6.5H8.5L10 5.5H26V7H38.5V9.8H26V12H21.5L20 18H15.5L16.8 12H13.5L12 16H8.5L9.3 11.5 1 13Z', 'M14.5 2H22V4.5H14.5Z'],
  piercer: ['M1 7.5H9.5V5H23L25 7.5H32V11H25L23 13H16L14.5 18H10L11.3 13H7L1 14.5Z', 'M31 4.5L39.5 9.2 31 14Z', 'M12 1.5H20V4H12Z'],
  pulse: ['M1.5 5.5H11L13.5 3H24L26 5H39V8H27V10H39V13H24L22.5 14.5H17.5L16 18.5H11.5L12.7 13.5H6L1.5 10.5Z'],
  autocannon: ['M18 2.5H38V5.7H18ZM18 7.2H39.5V10.4H18ZM18 11.9H38V15.1H18Z', 'M1.5 4H7V2H21V15.5H7V12H1.5Z', 'M13.5 5.5L18 7.3 19.8 12 18 16.5 13.5 18.5 9 16.5 7.2 12 9 7.3ZM13.5 10L11.8 12 13.5 14 15.2 12Z'],
  scattergun: ['M1 7.5H9L11 5H27.5L38.5 2V15L27.5 12H20.5L19 18H14.5L15.7 12H11L1 14.5Z', 'M20 12.5H29V16H20Z'],
  shear: ['M17 7L38.5 1V4.5L17 9.2Z', 'M17 10.8L38.5 15.5V19L17 13Z', 'M17 8.9H39.5V11.3H17Z', 'M1.5 7L5 5H19V15H12L10.5 18.5H6L7.2 14 1.5 13Z'],

  // ---- what they do
  aim: ['M12 4.5A7.5 7.5 0 1 1 12 19.5 7.5 7.5 0 1 1 12 4.5ZM12 7.3A4.7 4.7 0 1 0 12 16.7 4.7 4.7 0 1 0 12 7.3Z', 'M10.7 1H13.3V7H10.7ZM10.7 17H13.3V23H10.7ZM1 10.7H7V13.3H1ZM17 10.7H23V13.3H17Z', 'M12 10.3L13.7 12 12 13.7 10.3 12Z'],
  grenade: ['M14 3L19.5 5.5 20.5 13 18 14 16.8 7.5 14 6.5Z', 'M8 2.5H14.5V7H8Z', 'M6.5 8H16L18.5 11V14H4V11Z', 'M4 15.2H18.5V18.5L15.5 22H7L4 18.5Z'],
  salvo: ['M2 11L4.7 6 7.4 11V18L9 22H.5L2 18Z', 'M16.6 11L19.3 6 22 11V18L23.5 22H15L16.6 18Z', 'M9 7L12 1.5 15 7V15L17 20H7L9 15Z'],
  siege: ['M9.5 10L14 14.5 12 20.5 9.3 17.8 2 22 6.2 14.7 3.5 12Z', 'M22.5 1.5L21.5 9 13.5 17 7 10.5 15 2.5Z'],
  overdrive: ['M14.5 1L3.5 13.5H10.5L8.5 23 20.5 9.5H13.3Z'],
  fortify: ['M1.5 20V13L5.5 5.5 12 2.5 18.5 5.5 22.5 13V20H19V13.8L16 8.3 12 6.3 8 8.3 5 13.8V20Z', 'M8 22V14.5L12 11 16 14.5V22Z'],
  slug: ['M1 6.5H7.5V9H1ZM3 10.8H7.5V13.2H3ZM1 15H7.5V17.5H1Z', 'M9 6.5H15.5L23 12 15.5 17.5H9Z'],
  cloak: ['M.5 12L6.5 5.5H17.5L23.5 12 17.5 18.5H6.5ZM12 7.8L7.8 12 12 16.2 16.2 12Z', 'M18.5 1L21 2.7 5.5 23 3 21.3Z'],
  lift: ['M12 1.5L20.5 10H15.5V16.5H8.5V10H3.5Z', 'M2 18.5H22V22H2Z'],
  weight: ['M8 8V2.5H16V8H13.2V5.3H10.8V8Z', 'M5.5 7.5H18.5L22.5 22H1.5ZM10.5 10V14H7.5L12 19 16.5 14H13.5V10Z'],
  blast: ['M12 1L14.3 7 20 3.5 17.8 9.6 23.5 12 17.8 14.4 20 20.5 14.3 17 12 23 9.7 17 4 20.5 6.2 14.4.5 12 6.2 9.6 4 3.5 9.7 7Z'],

  reload: ['M12 4.2A9 9 0 1 0 21 13.2H17.2A5.2 5.2 0 1 1 12 8V11.5L19.5 6 12 .5Z'],
  weak: ['M6.5 1.5H17.5L22 7V17L17.5 22.5H6.5L2 17V7ZM12 6A6 6 0 1 0 12 18 6 6 0 1 0 12 6Z', 'M12 8.8A3.2 3.2 0 1 1 12 15.2 3.2 3.2 0 1 1 12 8.8Z'],

  // ---- moving about
  rise: ['M12 1.5L20.5 11H15.5V14.5H8.5V11H3.5Z', 'M8.5 16H15.5L12 23Z'],
  fly: ['M1.5 3L23 12 1.5 21 7 12Z'],
  dash: ['M2 4H7.5L13.5 12 7.5 20H2L8 12Z', 'M11 4H16.5L22.5 12 16.5 20H11L17 12Z'],
  scrap: ['M2 3H11L8.5 8.5 12 12 9 17.5 9.5 21L2 14Z', 'M14 3H22V14L13 22.5 12.5 17.5 15.5 12 12 8.5Z'],
  wall: ['M2 1.5H6.5V22.5H2Z', 'M9 17.5L15 11.5 11.5 8H22V18.5L18.5 15 12.5 21Z'],
  climb: ['M14.5 10.5H22.5V22.5H14.5Z', 'M7 1.5L13.5 9H9.7V22.5H4.3V9H.5Z'],
  shelter: ['M12 1.5L22.5 10V22H15.5V14.5H8.5V22H1.5V10Z'],
  call: ['M12 16L3.5 7.5H8.5V1.5H15.5V7.5H20.5Z', 'M2 18.5H22V22H2Z'],
} as const;

export type IconName = keyof typeof SHAPES;

/** Icons for weapons and abilities, by the names in suits.ts. */
const NAMED: Record<string, IconName> = {
  Carbine: 'carbine', Piercer: 'piercer', 'Pulse repeater': 'pulse', Autocannon: 'autocannon', Scattergun: 'scattergun', 'Shear cutter': 'shear',
  Aim: 'aim', 'Frag grenade': 'grenade', 'Missile salvo': 'salvo', Overdrive: 'overdrive', 'Siege rocket': 'siege', Fortify: 'fortify',
  'Slug shot': 'slug', Cloak: 'cloak', 'Lift charge': 'lift', 'Dead weight': 'weight',
  Reload: 'reload', 'Weak spot': 'weak', 'Take off': 'rise', 'Fly fast': 'fly', Dash: 'dash', 'Scrap suit': 'scrap', 'Wall run': 'wall', 'Sprint and slide': 'dash', Climb: 'climb', Shelter: 'shelter', 'Call a suit': 'call',
};
export const iconFor = (name: string): IconName | undefined => NAMED[name];

const GUNS: IconName[] = ['carbine', 'piercer', 'pulse', 'autocannon', 'scattergun', 'shear'];

/** A new picture, as high as the class `icon` says and in the colour of the text around it. */
export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', GUNS.includes(name) ? '0 0 40 20' : '0 0 24 24');
  svg.setAttribute('class', GUNS.includes(name) ? 'icon gun' : 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = SHAPES[name].map((d) => `<path fill-rule="evenodd" d="${d}"/>`).join('');
  return svg;
}

/** A strip of printed dots that shrink from left to right, for a panel to end in. Repeats downwards. CSS `url()`. */
export function dotEdge(width: number, gap: number, color: string) {
  let d = '';
  for (let x = 0, i = 0; x < width; x += gap, i++) {
    // At first the dots touch and leave no gaps
    const r = gap * 1.02 * Math.min(1, 1.12 * (1 - x / width) ** 0.8);
    for (let y = (i % 2) * gap - gap * 2; y <= gap * 4; y += gap * 2) d += `M${x - r} ${y}a${r} ${r} 0 1 1 ${r * 2} 0a${r} ${r} 0 1 1 ${-r * 2} 0`;
  }
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${gap * 2}"><path fill="${color}" d="${d.replace(/\d+\.\d+/g, (n) => (+n).toFixed(1))}"/></svg>`)}")`;
}
