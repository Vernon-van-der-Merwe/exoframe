/** How the machines of a town move: functions of the time alone, so nothing has to be kept or sent. Pure. */
import * as THREE from 'three';
import type { P } from './build.ts';

/** Sets the place, turn and size of `o` at a time. It starts each time from nought, untouched and full size. */
export type Motion = (t: number, o: THREE.Object3D) => void;

const TAU = Math.PI * 2;
export const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Goes through a list of numbers over and over: `stay` seconds at each, `go` seconds to the next. */
export function rounds(list: readonly (readonly number[])[], stay: number, go: number, late = 0) {
  return (t: number) => {
    const at = (((t + late) / (stay + go)) % list.length + list.length) % list.length, i = Math.floor(at);
    const k = ease(((at - i) * (stay + go) - stay) / go), next = list[(i + 1) % list.length];
    return list[i].map((v, n) => mix(v, next[n], k));
  };
}

/** Straight up, across and down again: where it is after a share `k` of the way. */
function hop(a: P, b: P, high: number, k: number): P {
  const y = k < 0.3 ? mix(a[1], high, ease(k / 0.3)) : k > 0.7 ? mix(high, b[1], ease((k - 0.7) / 0.3)) : high;
  const s = ease((k - 0.16) / 0.68);
  return [mix(a[0], b[0], s), y, mix(a[2], b[2], s)];
}

const STAY = 5;
/**
 * Something that flies from stop to stop at `high` and waits a little at each. `speed` is in metres a second.
 * `sag` is how far below its own middle the stops are, for one that carries a load.
 */
export function flight(stops: readonly P[], high: number, o: { speed?: number; sag?: number; late?: number } = {}) {
  const { speed = 5, sag = 0, late = 0 } = o, n = stops.length;
  const legs = stops.map((a, i) => { const b = stops[(i + 1) % n]; return (Math.hypot(b[0] - a[0], b[2] - a[2]) + Math.abs(high - a[1]) + Math.abs(high - b[1])) / speed + 4; });
  const whole = legs.reduce((s, l) => s + l + STAY, 0);
  /** Which stop it was at last, seconds since it came there, and the share of the way to the next. */
  const where = (t: number) => {
    let left = (((t + late) % whole) + whole) % whole, i = 0;
    while (left >= legs[i] + STAY) left -= legs[i++] + STAY;
    return { i, since: left, k: Math.max(0, (left - STAY) / legs[i]) };
  };
  const at = (t: number): P => { const { i, k } = where(t), p = hop(stops[i], stops[(i + 1) % n], high, k); return [p[0], p[1] + sag, p[2]]; };
  const move: Motion = (t, q) => {
    const { i, k } = where(t), p = at(t), a = stops[i], b = stops[(i + 1) % n], before = stops[(i + n - 1) % n];
    const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]), was = Math.atan2(a[0] - before[0], a[2] - before[2]);
    const far = Math.atan2(Math.sin(yaw - was), Math.cos(yaw - was));
    // Over the ground it leans into its way, and it never hangs quite still
    q.position.set(p[0], p[1] + 0.06 * Math.sin(t * 1.7 + late), p[2]);
    q.rotation.set(0.2 * Math.sin(ease((k - 0.16) / 0.68) * TAU) + 0.02 * Math.sin(t * 2.3), was + far * ease((k - 0.02) / 0.2), 0.03 * Math.sin(t * 1.3));
  };
  /** What it carries from the first stop to the second: it comes up out of the one and sinks into the other. */
  const load: Motion = (t, q) => {
    const { i, since, k } = where(t), deep = -0.5;
    const carried = i === 0 && k > 0, p = carried ? hop(stops[0], stops[1], high, k) : stops[i % 2];
    const y = i === 0 ? deep * (1 - ease((since - 0.5) / 3)) : i === 1 ? deep * ease((since - 3) / 3) : deep;
    q.position.set(p[0], p[1] + (carried ? 0 : y), p[2]);
    if (carried) q.rotation.y = 0.12 * Math.sin(t * 1.1) * Math.sin(k * Math.PI);
  };
  return { move, load, at, whole };
}

/** How a jointed arm of three parts has to bend for its hand to be `far` out and `high`, pointing at `hand` from upright. */
export function bend(shoulder: number, l1: number, l2: number, l3: number, far: number, high: number, hand: number) {
  const z = far - Math.sin(hand) * l3, y = high - Math.cos(hand) * l3 - shoulder;
  const q = Math.min(l1 + l2 - 0.01, Math.max(Math.abs(l1 - l2) + 0.01, Math.hypot(z, y))), k = q / (Math.hypot(z, y) || 1);
  const upper = Math.atan2(z, y) - Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + q * q - l2 * l2) / (2 * l1 * q))));
  return [upper, Math.atan2(z * k - Math.sin(upper) * l1, y * k - Math.cos(upper) * l1), hand];
}
