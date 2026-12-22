/** How quickly `updateRemotes` closes in on a target, per second. */
const CHASE = 16;
/** Further than this between two packets is a respawn, not a move. In metres. */
const JUMP = 10;
/** Takes this much longer than one packet to reach it, so one that comes late does not stop the movement. */
const SLACK = 1.5;

/**
 * Positions arrive about 20 times a second, which at flying speed is a step of a metre or more. This turns them into
 * a steady path: it slides from one to the next over the time the next one takes to come, aiming ahead by as much as
 * `updateRemotes` trails behind. Give it the way to read the latest packet, and the time in seconds.
 */
export function smooth(read: () => number[] | undefined, now: () => number) {
  let last: number[] | undefined;
  let at = 0;
  let gap = 0.05;
  const from = [0, 0, 0];
  const speed = [0, 0, 0];
  let out: number[] = [];
  /** Where it is along the way from `from` to the latest packet. */
  const along = (t: number, i: number) => from[i] + speed[i] * Math.min(gap * SLACK, t - at);
  return () => {
    const s = read();
    const t = now();
    if (!s) return (last = undefined);
    const moved = !last || s[0] !== last[0] || s[1] !== last[1] || s[2] !== last[2];
    if (moved || t - at > 0.25) {
      const here = [0, 1, 2].map((i) => along(t, i));
      const far = !last || Math.hypot(s[0] - here[0], s[1] - here[1], s[2] - here[2]) > JUMP;
      // The time between packets, evened out. After standing still, the wait says nothing about it
      if (moved && t - at < 0.25) gap += (Math.min(0.15, Math.max(0.03, t - at)) - gap) * 0.2;
      for (let i = 0; i < 3; i++) {
        from[i] = far ? s[i] : here[i];
        speed[i] = (s[i] - from[i]) / (gap * SLACK);
      }
      last = [s[0], s[1], s[2]];
      at = t;
    }
    const going = t - at < gap * SLACK ? 1 / CHASE : 0;
    out = s.slice();
    for (let i = 0; i < 3; i++) out[i] = along(t, i) + speed[i] * going;
    return out;
  };
}
