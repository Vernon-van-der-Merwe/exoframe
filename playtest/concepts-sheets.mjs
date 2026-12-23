// Labelled plans and sheets from the pictures concepts.mjs took:  node playtest/concepts-sheets.mjs [folder]
import { readFileSync } from 'node:fs';
import { open } from './lib.mjs';
import { PLANS } from './concepts/plans.mjs';
const folder = process.argv[2] ?? 'shots/concepts';
const pic = (name) => `data:image/png;base64,${readFileSync(`${folder}/${name}.png`).toString('base64')}`;
const C = { core: '#ffc93c', mech: '#ff8a3c', foot: '#ffffff', wall: '#ff5fb0', inside: '#5fe0d0', pad: '#ffe95c', perch: '#7db8ff' };
const css = `*{box-sizing:border-box;margin:0}body{background:#16211d;color:#f4efe2;font:22px/1.35 'Segoe UI',sans-serif}h1{font-size:46px;line-height:1.1}h2{font-size:26px}small{font-size:19px;color:#b9c8bd}figure{position:relative;overflow:hidden}figure img{display:block;width:100%}figcaption{position:absolute;left:0;bottom:0;background:#16211dd9;padding:5px 14px;font-size:21px}`;

// The plan picture is taken from 640 m up and shows 164 m of ground from top to bottom
const M = 1080 / 164;
const at = ([x, z, y = 0]) => { const k = (M * 640) / (640 - y); return [540 + x * k, 540 + z * k]; };
const turned = ([x, z, y]) => [-x, -z, y];
const path = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + at(p).map((n) => n.toFixed(1))).join(' ');
const both = (f) => f((p) => p) + f(turned);
const tag = ([x, y], text, size = 17, color = '#fff') => `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="600" text-anchor="middle" dominant-baseline="central" stroke="#0d1512" stroke-width="5" paint-order="stroke">${text}</text>`;

function drawing(p) {
  let s = '';
  const [core, r] = p.core;
  const wet = 'fill="#2f9fc4" fill-opacity=".55"';
  if (p.water === 'ring') s += `<path fill-rule="evenodd" ${wet} d="${[26.5, 18.5].map((q) => `M${540 - q * M},540 a${q * M},${q * M} 0 1 0 ${2 * q * M},0 a${q * M},${q * M} 0 1 0 ${-2 * q * M},0`).join(' ')}"/>`;
  else for (const [x, z, w, h] of p.water ?? []) for (const a of [x, -x - w]) s += `<rect x="${540 + a * M}" y="${540 + z * M}" width="${w * M}" height="${h * M}" ${wet}/>`;
  if (p.sky.circle) s += `<circle cx="540" cy="540" r="${p.sky.circle * M}" fill="url(#air)" stroke="${C.perch}" stroke-width="2.5" stroke-dasharray="4 9"/>`;
  else { const [x, z, w, h] = p.sky.rect; const one = (a, b) => `<rect x="${540 + a * M}" y="${540 + b * M}" width="${w * M}" height="${h * M}" fill="url(#air)" stroke="${C.perch}" stroke-width="2.5" stroke-dasharray="4 9"/>`; s += one(x, z) + (p.sky.both ? one(-x - w, -z - h) : ''); }
  s += both((t) => p.inside.map(([x, z, w, h, y, name]) => { const [a, b] = at(t([x, z, y])), [c, d] = at(t([x + w, z + h, y])); return `<rect x="${Math.min(a, c)}" y="${Math.min(b, d)}" width="${Math.abs(c - a)}" height="${Math.abs(d - b)}" rx="3" fill="${C.inside}66" stroke="${C.inside}" stroke-width="3"/>`; }).join(''));
  s += both((t) => p.mech.map((l) => `<path d="${path(l.map(t))}" fill="none" stroke="${C.mech}" stroke-width="13" stroke-opacity=".82" stroke-linejoin="round" stroke-linecap="round"/>`).join(''));
  s += both((t) => p.foot.map((l) => `<path d="${path(l.map(t))}" fill="none" stroke="#0d1512" stroke-width="6" stroke-opacity=".6"/><path d="${path(l.map(t))}" fill="none" stroke="${C.foot}" stroke-width="3.6" stroke-dasharray="10 6"/>`).join(''));
  s += both((t) => p.wall.map((l) => `<path d="${path(l.map(t))}" fill="none" stroke="${C.wall}" stroke-width="6"/>`).join(''));
  s += `<circle cx="540" cy="540" r="${(r * M * 640) / (640 - core[2])}" fill="${C.core}77" stroke="${C.core}" stroke-width="5"/>`;
  s += both((t) => p.pads.map(([a, b]) => { const [x, y] = at(t(a)), [u, v] = at(t(b)), mx = (x + u) / 2 + (v - y) * 0.22, my = (y + v) / 2 - (u - x) * 0.22; return `<path d="M${x},${y} Q${mx},${my} ${u},${v}" fill="none" stroke="#0d1512" stroke-width="7"/><path d="M${x},${y} Q${mx},${my} ${u},${v}" fill="none" stroke="${C.pad}" stroke-width="3.6" marker-end="url(#tip)"/><circle cx="${x}" cy="${y}" r="10" fill="#0d1512" stroke="${C.pad}" stroke-width="4.5"/>`; }).join(''));
  s += both((t) => p.perch.map((q) => { const [x, y] = at(t(q)); return `<path d="M${x},${y - 13} L${x + 12},${y + 9} L${x - 12},${y + 9} Z" fill="${C.perch}" stroke="#0d1512" stroke-width="2.5"/>`; }).join(''));
  s += both((t) => p.inside.filter((i) => i[5]).map(([x, z, w, h, y, name]) => tag(at(t([x + w / 2, z + h / 2, y])), name, 16, '#d8fff8')).join(''));
  s += both((t) => p.high.map((q) => { const [x, y] = at(t(q)); return `<rect x="${x - 26}" y="${y - 14}" width="52" height="28" rx="14" fill="#0d1512d9"/><text x="${x}" y="${y + 1}" fill="#fff" font-size="17" font-weight="600" text-anchor="middle" dominant-baseline="central">${q[2]} m</text>`; }).join(''));
  s += tag([540, 540], 'CORE', 22);
  return `<svg width="1080" height="1080" style="position:absolute;inset:0"><defs><marker id="tip" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 Z" fill="${C.pad}" stroke="#0d1512"/></marker><pattern id="air" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0,0 V14" stroke="${C.perch}" stroke-width="2" stroke-opacity=".28"/></pattern></defs>${s}</svg>`;
}

function cut(c) {
  const w = 760, k = w / (-2 * c.from), h = c.tall ?? 204, base = c.floor === undefined ? h - 20 : h - 8, X = (x) => (x - c.from) * k, Y = (y) => base - y * k;
  const ground = `M0,${h} ` + c.ground.map(([x, y]) => `L${X(x)},${Y(y)}`).join(' ') + ` L${w},${h} Z`;
  return `<svg width="${w}" height="${h + 6}" style="display:block"><path d="${ground}" fill="#4d6b4a" stroke="#9fc48f" stroke-width="2.5"/><g transform="translate(${X(0)},${Y(0)}) scale(${k},${-k})"><path d="${c.shape}" fill="none" stroke="#d9a262" stroke-width=".7" stroke-linejoin="round"/></g><circle cx="${X(c.core[0])}" cy="${Y(c.core[1]) - 6}" r="8" fill="${C.core}"/>${c.marks.map(([x, y]) => `<text x="${X(x)}" y="${Y(y) - 12}" fill="#fff" font-size="17" text-anchor="middle">${y} m</text>`).join('')}<g fill="#ff8a3c">${c.marks.slice(-1).map(([x, y]) => `<rect x="${X(x) + 24}" y="${Y(y) - 4.4 * k}" width="${2.4 * k}" height="${4.4 * k}" rx="2"/>`).join('')}</g></svg>`;
}

const key = [
  [`<circle cx="22" cy="14" r="10" fill="${C.core}77" stroke="${C.core}" stroke-width="4"/>`, 'Core, the place to hold'],
  [`<path d="M3,14 H41" stroke="${C.mech}" stroke-width="11" stroke-linecap="round"/>`, 'Wide ways, mechs and people'],
  [`<path d="M2,14 H42" stroke="#fff" stroke-width="3.6" stroke-dasharray="9 5"/>`, 'Ways for people: stairs, paths, bridges'],
  [`<path d="M2,14 H42" stroke="${C.wall}" stroke-width="6"/>`, 'Walls to run along or climb'],
  [`<rect x="6" y="3" width="32" height="22" rx="3" fill="${C.inside}66" stroke="${C.inside}" stroke-width="3"/>`, 'Inside places, people only'],
  [`<circle cx="9" cy="17" r="6" fill="#0d1512" stroke="${C.pad}" stroke-width="3.5"/><path d="M15,13 Q26,2 40,12" fill="none" stroke="${C.pad}" stroke-width="3.5"/>`, 'Launch pads and where they throw you'],
  [`<path d="M22,3 L34,25 L10,25 Z" fill="${C.perch}"/>`, 'High places for flyers to land'],
  [`<rect x="4" y="3" width="36" height="22" fill="none" stroke="${C.perch}" stroke-width="2.5" stroke-dasharray="4 5"/>`, 'Open air to fly in'],
].map(([d, t]) => `<div style="display:flex;gap:14px;align-items:center;height:38px"><svg width="44" height="28">${d}</svg>${t}</div>`).join('');

const plan = (name) => { const p = PLANS[name]; return `<style>${css}</style><div style="display:flex;width:1920px;height:1080px"><div style="position:relative;width:1080px;height:1080px;overflow:hidden"><img src="${pic(name + '-plan')}" style="position:absolute;left:-420px;filter:saturate(.5) brightness(.6)">${drawing(p)}</div><div style="width:840px;padding:34px 40px;display:flex;flex-direction:column;gap:20px"><h1>${p.title}: the plan</h1><p>${p.line}</p><div>${key}</div><div><h2>How it plays</h2>${p.fight.map((f) => `<p>· ${f}</p>`).join('')}</div><div style="margin-top:auto"><small>${p.cut.name}. The orange block is as tall as a mech.</small>${cut(p.cut)}<small>144 m from side to side. Turn it half round and it is the same, so no side is better off.</small></div></div></div>`; };

const VIEWS = {
  valley: [['above', 'From above'], ['foot', 'On foot, from the market'], ['mech', 'A mech and a person at the hall'], ['lane', 'The terrace street'], ['inside', 'Inside the hall, at the core']],
  crater: [['above', 'From above'], ['foot', 'On foot, at the bridge'], ['mech', 'A mech and a person on the ring street'], ['street', 'Water wheel and arch'], ['lane', 'From the first ring']],
  ridge: [['above', 'From above'], ['foot', 'On foot, up the village street'], ['mech', 'A mech, a person and a flyer at the core'], ['shelf', 'The vault under the summit'], ['meadow', 'From the meadow below']],
};
const fig = (name, v, label, w) => `<figure style="width:${w}px"><img src="${pic(`${name}-${v}`)}"><figcaption>${label}</figcaption></figure>`;
const one = (name) => { const p = PLANS[name], v = VIEWS[name]; return `<style>${css}</style><div style="width:1920px;padding-bottom:1px"><div style="padding:24px 30px"><h1>${p.title}</h1><p>${p.line} <small>Name ideas: ${p.names}</small></p></div><div style="display:flex;gap:6px">${fig(name, ...v[0], 1278)}<div style="display:grid;gap:6px;align-content:start">${fig(name, ...v[1], 636)}${fig(name, ...v[2], 636)}</div></div><div style="display:flex;gap:6px;margin-top:6px">${fig(name, ...v[3], 636)}${fig(name, ...v[4], 636)}${fig(name, 'plan-labelled', 'The plan', 636)}</div></div>`; };
const TABLE = {
  valley: [['Light', 'Clear morning'], ['Fight', 'Up and down two slopes'], ['Closest to', 'A village street fight'], ['Rock', 'Stone columns, straight walls'], ['To build', 'Easiest']],
  crater: [['Light', 'Golden afternoon'], ['Fight', 'Round and round a ring'], ['Closest to', 'A chase'], ['Rock', 'Clay and stone in curves'], ['To build', 'Hardest: needs round walls']],
  ridge: [['Light', 'Dusk'], ['Fight', 'Storm the hill'], ['Closest to', 'A siege'], ['Rock', 'Big stone blocks, straight walls'], ['To build', 'Middle: long drops']],
};
const all = () => `<style>${css} td{padding:3px 0;vertical-align:top}td:first-child{color:#b9c8bd;width:150px}</style><div style="width:2880px;display:grid;grid-template-columns:repeat(3,956px);gap:6px">${Object.keys(PLANS).map((n) => `<div><div style="padding:24px 26px;height:200px"><h1>${PLANS[n].title}</h1><p>${PLANS[n].line}</p><small>Name ideas: ${PLANS[n].names}</small></div><div style="display:grid;gap:6px">${VIEWS[n].slice(0, 3).map(([v, l]) => fig(n, v, l, 956)).join('')}${fig(n, 'plan-labelled', 'The plan', 956)}</div><table style="margin:20px 26px 28px;font-size:25px">${TABLE[n].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table></div>`).join('')}</div>`;

const p = await open({ width: 1920, height: 1080 });
async function shoot(html, file, width, height = 1080) {
  const tab = await p.context().browser().newPage();
  await tab.setViewportSize({ width, height });
  await tab.setContent(html);
  await tab.screenshot({ path: `${folder}/${file}.png`, fullPage: true });
  await tab.close();
  console.log(file);
}
try {
  for (const n of Object.keys(PLANS)) await shoot(plan(n), `${n}-plan-labelled`, 1920);
  for (const n of Object.keys(PLANS)) await shoot(one(n), `sheet-${n}`, 1920, 400);
  await shoot(all(), 'sheet-all', 2880, 400);
} catch (e) { console.log('FAILED', e.message.slice(0, 800)); process.exitCode = 1; }
await p.quit();
