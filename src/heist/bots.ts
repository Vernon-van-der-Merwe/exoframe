/**
 * Computer players for both sides. They know what they saw and heard and what the game tells everybody on their side, and
 * nothing else: the same `sees` and `heard` as for people. Pure. The host runs them.
 */
import * as THREE from 'three';
import { clear } from './light.ts';
import { heist } from './map.ts';
import { newWant, yawTo, type Want } from './move.ts';
import { buildNav, findWay, nodeAt, WALLS, type Nav, type Price, type Step } from './nav.ts';
import { BOTS, GADGETS, GUARD, SCAN, TRAP, VAULT } from './numbers.ts';
import { exitsOpen, guardsOf, heard, sees, spiesOf, tallOf, type Noise } from './rules.ts';
import type { Game, News } from './game.ts';

/** Somewhere an enemy was, as far as somebody knows. */
interface Clue {
  at: THREE.Vector3;
  /** when, by the game's clock, and how sure */
  t: number;
  seen: boolean;
}
type Lead = Clue & { taken: number };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const dir = new THREE.Vector3();
const flat = (p: THREE.Vector3, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);

let navs: { spy: Nav; guard: Nav } | undefined;
export const navOf = (side: 'spy' | 'guard') => (navs ??= { spy: buildNav('spy'), guard: buildNav('guard') })[side];

type Doing = 'go' | 'work' | 'hide' | 'flee' | 'stalk' | 'patrol' | 'check' | 'look' | 'fight';

class Brain {
  readonly want: Want = newWant();
  doing: Doing = 'go';
  path: Step[] = [];
  at = 0;
  goal = -1;
  /** seconds until it thinks again, and how long it has been doing this */
  think = 0;
  since = 0;
  /** where it was a moment ago, to notice when it does not get on */
  mark = new THREE.Vector3();
  stuck = 0;
  /** keeps presses from repeating every step */
  press = 0;
  look = 0;
  tilt = 0;
  /** guards: how sure they are of each spy, 0 to 1, and how long they have been aiming */
  sure = [0, 0, 0, 0];
  aim = 0;
  sweep = 0;
  /** spies: which vault they are after, and how they like to play this round */
  vault = 0;
  bold = 0.5;
  hp = 100;
  tried = 0;
  /** how long it has kept still on a wall */
  cling = 0;
}

export class HeistBots {
  level = 1;
  brains = [0, 1, 2, 3].map(() => new Brain());
  /** what each side knows of the other: seats of enemies, and places where something was */
  private seen = new Map<number, Clue>();
  /** what guards have to look into, the newest last, and who went */
  private clues: Lead[] = [];
  private visited = heist.vaults.map(() => 0);
  /** where guards were seen or heard by spies */
  private guards = new Map<number, Clue>();
  private game: Game;
  private rnd: () => number;
  /** for tests: how often somebody got stuck, and where */
  stuck = 0;
  stuckAt: string[] = [];

  constructor(game: Game, rnd: () => number = Math.random) {
    this.game = game;
    this.rnd = rnd;
  }

  reset() {
    this.brains = [0, 1, 2, 3].map(() => new Brain());
    this.seen.clear();
    this.guards.clear();
    this.clues = [];
    this.visited = heist.vaults.map(() => -this.rnd() * 20);
    const [p, q] = spiesOf(this.game.round);
    // Sometimes both go for the same vault, mostly they split up
    const first = Math.floor(this.rnd() * 3);
    this.brains[p].vault = first;
    this.brains[q].vault = this.rnd() < 0.3 ? first : (first + 1 + Math.floor(this.rnd() * 2)) % 3;
    for (const s of [p, q]) this.brains[s].bold = this.rnd();
  }

  // ---- what they get to know

  hear(n: Noise) {
    const { game } = this;
    const { round: r } = game;
    if (r.phase !== 'play') return;
    const guards = guardsOf(r);
    const ofGuard = n.by >= 0 && guards.includes(n.by);
    const { hearing } = BOTS[this.level];
    if (ofGuard) {
      if (n.kind === 'trap' || n.kind === 'reload') return;
      for (const s of spiesOf(r)) {
        if (!r.seats[s].bot || !game.active(s) || n.by < 0) continue;
        const k = heard(game.fighters[s].pos, n);
        if (k > 0.05) this.learn(this.guards, n.by, n.at, false, (1 - k) * 3);
      }
      return;
    }
    for (const g of guards) {
      if (!r.seats[g].bot || !game.active(g)) continue;
      const k = heard(game.fighters[g].pos, n) * hearing;
      if (k < 0.12) continue;
      // The fainter, the less they know where from
      this.report(this.near(n.at, (1 - Math.min(1, k)) * 4), false);
    }
  }
  news(k: News, n: number) {
    if (k === 'round') return this.reset();
    const { round: r } = this.game;
    const bots = guardsOf(r).some((g) => r.seats[g].bot);
    if (!bots) return;
    if (k === 'alarm' || k === 'opened') this.report(a.set(...heist.vaults[n].at).clone(), k === 'alarm');
    if (k === 'trapped') this.report(a.set(...r.trips.at).clone(), true);
    if (k === 'grabbed') this.report(this.game.fighters[n].pos.clone(), true);
  }
  private near = (p: THREE.Vector3, off: number) => new THREE.Vector3(p.x + (this.rnd() * 2 - 1) * off, p.y, p.z + (this.rnd() * 2 - 1) * off);
  private learn(into: Map<number, Clue>, who: number, at: THREE.Vector3, seen: boolean, off: number) {
    const old = into.get(who);
    if (!seen && old?.seen && this.game.time - old.t < 0.4) return;
    into.set(who, { at: this.near(at, off), t: this.game.time, seen });
  }
  /** Something for the guards to look into. What was seen counts for more than what was heard. */
  private report(at: THREE.Vector3, seen: boolean) {
    const now = this.game.time;
    this.clues = this.clues.filter((c) => now - c.t < 9);
    const same = this.clues.find((c) => c.at.distanceTo(at) < 5);
    if (same) return void (seen || !same.seen || now - same.t > 5 ? Object.assign(same, { at, t: now, seen: seen || same.seen }) : 0);
    this.clues.push({ at, t: now, seen, taken: -1 });
    if (this.clues.length > 4) this.clues.shift();
    for (const g of guardsOf(this.game.round)) this.brains[g].think = Math.min(this.brains[g].think, 0.15 + this.rnd() * 0.25);
  }

  // ---- moving along

  private go(seat: number, goals: number[], price?: Price) {
    const { game } = this;
    const m = this.brains[seat];
    const nav = navOf(game.spy(seat) ? 'spy' : 'guard');
    const from = nodeAt(nav, game.fighters[seat].pos);
    const way = findWay(nav, from, goals, price);
    m.path = way ?? [];
    // The first place is where they are, unless that is the way into a gap they stand beside
    const [p, q] = m.path.map((s) => nav.nodes[s.node]);
    m.at = q && (p.tight || q.tight) && flat(game.fighters[seat].pos, p) > 0.2 ? 0 : Math.min(1, m.path.length - 1);
    m.goal = m.path.length ? m.path[m.path.length - 1].node : -1;
    return !!way;
  }
  /** Follows the path for a step. Returns true at its end. */
  private follow(seat: number, dt: number) {
    const { game } = this;
    const m = this.brains[seat];
    const { want } = m;
    const f = game.fighters[seat];
    const step = m.path[m.at];
    if (!step) return true;
    const spy = game.spy(seat);
    const n = navOf(spy ? 'spy' : 'guard').nodes[step.node];
    const away = flat(f.pos, n);
    dir.set(n.x - f.pos.x, 0, n.z - f.pos.z);
    if (away > 0.05) dir.divideScalar(away);
    m.press -= dt;
    const press = () => m.press <= 0 && ((m.press = 0.35), true);
    if (f.how === 'climb') {
      const dy = n.y - f.pos.y;
      const pipe = heist.pipes[f.on];
      const y = Math.max(pipe.at[1], Math.min(pipe.top, n.y));
      if (step.go !== 'pipe') want.use = press();
      else if (Math.abs(y - f.pos.y) > 0.3 || (n.y <= pipe.at[1] + 0.05 && f.pos.y > pipe.at[1] + 0.02)) want.ahead = Math.sign(dy) || -1;
      else want.wish.copy(dir), (want.use = press());
    } else if (f.how === 'hide') {
      want.yaw = yawTo(dir.x, dir.z);
      want.use = press();
    } else if (f.how === 'wall') {
      // Straight on up, and off it when that was not the way
      if (step.go === 'wall') want.wish.set(WALLS[step.on][0], 0, WALLS[step.on][1]);
      else want.slide = press();
    } else if (f.how === 'hang') want.slide = press();
    else if (f.how === 'foot') {
      // Gaps are narrow: go to the middle of the way in first
      const narrow = spy && [m.at, m.at + 1].some((i) => m.path[i] && navOf('spy').nodes[m.path[i].node].tight);
      if (away < (narrow ? 0.16 : 0.34) && Math.abs(f.pos.y - n.y) < 0.7) {
        m.at++;
        if (m.at >= m.path.length) return true;
      } else if (step.go === 'pipe' || step.go === 'locker') {
        const [x, , z] = step.go === 'pipe' ? heist.pipes[step.on].at : heist.lockers[step.on].at;
        want.use = press();
        want.wish.set(x - f.pos.x, 0, z - f.pos.z).normalize().multiplyScalar(0.5);
      } else if (step.go === 'wall' && f.pos.y < n.y - 0.5) {
        // At a run, as people do. In the air it goes on pushing
        const from = m.at && navOf('spy').nodes[m.path[m.at - 1].node];
        const [dx, dz] = WALLS[step.on];
        const aside = from ? (dx ? from.z - f.pos.z : from.x - f.pos.x) : 0;
        want.wish.set(dx || aside, 0, dz || aside).normalize();
        want.run = want.grip = true;
      } else {
        // On the way down there is nothing to steer, or it would catch the edge again
        if (f.vel.y < -0.5 && step.go === 'drop' && away < 0.7) return want.wish.set(-f.vel.x, 0, -f.vel.z).multiplyScalar(0.2).clampLength(0, 0.5), (want.low = true), false;
        // Slower on the last bit before a corner in a crawl way, so as not to miss it
        want.wish.copy(dir).multiplyScalar(Math.min(1, 0.35 + away * 1.4));
        // Right above the place and still not falling: on a little further, over the edge
        const last = m.at && navOf(spy ? 'spy' : 'guard').nodes[m.path[m.at - 1].node];
        if (step.go === 'drop' && last && away < 0.4 && f.pos.y - n.y > 0.6) want.wish.set(n.x - last.x, 0, n.z - last.z).normalize().multiplyScalar(0.6);
        if (step.go === 'climb') want.jump = press();
      }
    }
    // Down before a gap, and up again only once through
    if (spy && f.how !== 'wall' && !want.grip && [m.at - 1, m.at, m.at + 1].some((i) => m.path[i] && navOf('spy').nodes[m.path[i].node].tight)) want.low = true;
    // Not getting on: another way
    m.stuck += dt;
    if (f.pos.distanceTo(m.mark) > 0.35) m.mark.copy(f.pos), (m.stuck = 0);
    else if (m.stuck > (f.how === 'foot' ? 1.2 : 2.5)) {
      this.stuck++;
      this.stuckAt.push(`${game.spy(seat) ? 'spy' : 'guard'} ${f.pos.toArray().map((v) => +(Math.round(v * 5) / 5).toFixed(1))} ${f.how} ${step.go} to ${[n.x, n.y, n.z].map((v) => v.toFixed(1))}`);
      m.stuck = 0;
      m.think = 0;
      m.path = [];
      m.goal = -1;
      want.jump = spy;
    }
    return false;
  }

  /** Decides what this fighter does for the next `dt` and does it, except for moving, which is `want`. */
  step(seat: number, dt: number): Want {
    const m = this.brains[seat];
    const { want } = m;
    const f = this.game.fighters[seat];
    Object.assign(want, { ahead: 0, run: false, low: false, jump: false, use: false, slide: false, grip: false, yaw: f.look });
    want.wish.set(0, 0, 0);
    if (this.game.round.phase !== 'play' || !this.game.active(seat)) return (m.think = 0), (m.path = []), (m.look = f.look), want;
    m.think -= dt;
    m.since += dt;
    this.game.spy(seat) ? this.spy(seat, dt) : this.guard(seat, dt);
    return want;
  }

  // ---- guards

  private guard(seat: number, dt: number) {
    const { game } = this;
    const { round: r } = game;
    const m = this.brains[seat];
    const f = game.fighters[seat];
    const { want } = m;
    const skill = BOTS[this.level];
    const kit = game.kits[seat];

    // ---- eyes
    let target = -1;
    for (const s of spiesOf(r)) {
      const g = game.fighters[s];
      let k = game.active(s) ? sees(f, g, game.clouds) : 0;
      const away = f.pos.distanceTo(g.pos);
      // Someone on their own back they cannot see
      if (r.grab?.by === s && r.grab.on === seat) k = 0;
      if (k > 0.05) m.sure[s] = Math.min(1.3, m.sure[s] + (dt * k * (away < 7 ? 1.5 : away < 16 ? 1 : 0.65)) / skill.notice);
      else m.sure[s] = Math.max(0, m.sure[s] - dt * 0.35);
      if (k > 0.05 && m.sure[s] >= 1) {
        this.learn(this.seen, s, g.pos, true, 0);
        this.report(g.pos.clone(), true);
        if (target < 0 || away < f.pos.distanceTo(game.fighters[target].pos)) target = s;
      } else if (k > 0.05 && m.sure[s] > 0.45 && m.doing === 'patrol') {
        // Was that something?
        this.report(g.pos.clone(), false);
      }
    }

    if (target >= 0) {
      const g = game.fighters[target];
      if (m.doing !== 'fight') (m.doing = 'fight'), (m.since = 0), (m.aim = 0);
      const away = flat(f.pos, g.pos);
      const eye = game.eye(seat, a);
      b.copy(g.pos).setY(g.pos.y + tallOf(g) * 0.55);
      m.look = yawTo(b.x - eye.x, b.z - eye.z);
      m.tilt = Math.atan2(b.y - eye.y, away);
      const off = Math.abs(wrap(m.look - f.look));
      m.aim = off < 0.12 ? m.aim + dt : Math.max(0, m.aim - dt);
      // Closer, but not into arm's reach
      if (away > 9) {
        if (m.think <= 0) (m.think = 0.5), this.go(seat, [nodeAt(navOf('guard'), g.pos)]);
        this.follow(seat, dt);
        want.run = away > 18;
      }
      if (m.aim > skill.aim && kit.wait <= 0 && kit.reload <= 0) {
        const wild = skill.miss * (1 + Math.min(1.5, g.vel.length() / 5)) * (0.6 + this.rnd());
        const t = this.rnd() * Math.PI * 2;
        game.fire(seat, m.look + Math.cos(t) * wild, m.tilt + Math.sin(t) * wild, this.rnd);
        m.aim = skill.aim * 0.35;
      }
      return this.turn(seat, dt, 5.5);
    }
    if (kit.mag <= 1 && kit.reload <= 0 && m.doing !== 'fight') game.reload(seat);
    if (m.doing === 'fight') (m.doing = 'patrol'), (m.think = 0);

    // ---- what to do
    const mate = seat ^ 1;
    const clue = this.lead(seat);
    if (clue && m.doing !== 'check' && m.doing !== 'look' && m.think <= 0) {
      const mine = f.pos.distanceTo(clue.at);
      const apart = this.clues.length > 1;
      const his = r.seats[mate].bot && game.active(mate) ? game.fighters[mate].pos.distanceTo(clue.at) : Infinity;
      // One goes, unless it is for sure or both are close
      if (apart || clue.taken === seat || mine <= his || clue.taken < 0 && his === Infinity || (clue.seen && mine < 26)) {
        const at = nodeAt(navOf('guard'), clue.at, 6);
        if (at >= 0 && this.go(seat, this.around('guard', at, 1.5))) {
          m.doing = 'check';
          m.since = 0;
          clue.taken = seat;
        }
      }
      m.think = 0.4;
    }
    if (m.doing === 'check') {
      // Something newer
      if (clue && m.think <= 0) {
        m.think = 0.7;
        const at = nodeAt(navOf('guard'), clue.at, 6);
        if (at >= 0 && m.goal >= 0) {
          const g = navOf('guard').nodes[m.goal];
          clue.taken = seat;
          if (Math.hypot(g.x - clue.at.x, g.z - clue.at.z) > 4 || Math.abs(g.y - clue.at.y) > 3) this.go(seat, this.around('guard', at, 1.5));
        }
      }
      const there = this.follow(seat, dt);
      const goal = navOf('guard').nodes[m.goal];
      const away = goal ? flat(f.pos, goal) : 0;
      want.run = away > 7;
      this.gaze(seat, dt, away < 5);
      if (clue && away < 9) m.tilt = this.above(seat, clue) ?? m.tilt;
      if (away < SCAN.reach * 0.7 && kit.scan <= 0 && this.rnd() < dt * 1.2) game.scan(seat);
      if (there || !m.path.length || m.since > 14) (m.doing = 'look'), (m.since = 0), (m.sweep = f.look);
      if (kit.reload <= 0 && kit.mag < 3) game.reload(seat);
      return this.turn(seat, dt, 4);
    }
    if (m.doing === 'look') {
      // Looks all round, bangs on lockers close by, and on crawl ways when it heard something up there
      m.look = m.sweep + Math.sin(m.since * 1.5) * 2.4;
      m.tilt = this.above(seat, clue) ?? 0.1 + Math.sin(m.since * 2.3) * 0.22;
      const locker = game.lockerAhead(f);
      if (locker >= 0 && this.rnd() < dt * 0.9) game.smash(seat);
      const mark = game.marks[game.marks.length - 1];
      if (mark && game.marks.length && mark.t > SCAN.shown - 0.3) this.report(mark.at.clone(), true), (m.doing = 'patrol'), (m.think = 0);
      if (clue && clue.at.y - f.pos.y > 2.5 && clue.at.y - f.pos.y < 5 && this.rnd() < dt * 0.7) game.smash(seat);
      if (m.since > 4.4) {
        m.doing = 'patrol';
        m.think = 0;
        this.clues = this.clues.filter((c) => c.taken !== seat);
      }
      return this.turn(seat, dt, 3.2);
    }

    // ---- rounds of the vaults, or of the exits once the seeds are out
    if (m.goal < 0 || m.think <= 0 && !m.path.length) this.patrol(seat);
    if (this.follow(seat, dt)) {
      const i = m.vault;
      if (i < 3) this.visited[i] = game.time;
      if (kit.trap <= 0 && r.traps.filter((t) => t.by === seat).length < TRAP.most && this.rnd() < 0.7) game.trap(seat);
      m.path = [];
      m.goal = -1;
      m.doing = 'look';
      m.since = 1.6 + this.rnd() * 1.4;
      m.sweep = f.look;
    }
    want.run = exitsOpen(r);
    this.gaze(seat, dt, false);
    this.turn(seat, dt, 3.6);
  }
  /** What this guard looks into: what it went for already, or else what is close and sure. */
  private lead(seat: number) {
    const { game } = this;
    // Up or down a floor is a long way round by the stairs
    const far = (c: Lead, s = seat) => {
      const at = game.fighters[s].pos;
      return Math.hypot(at.x - c.at.x, at.z - c.at.z) + Math.abs(at.y - c.at.y) * 3 - (c.seen ? 12 : 0) - (c.taken === s ? 6 : 0);
    };
    const mate = seat ^ 1;
    const list = this.clues.filter((c) => game.time - c.t < 9);
    if (list.length < 2 || !game.round.seats[mate].bot || !game.active(mate)) return list.sort((p, q) => far(p) - far(q))[0];
    // Two places and two guards: each takes one, the way that makes for the shortest walks
    let best: Lead | undefined;
    let least = Infinity;
    for (const p of list) for (const q of list) if (p !== q && far(p) + far(q, mate) < least) (least = far(p) + far(q, mate)), (best = p);
    return best;
  }
  private patrol(seat: number) {
    const { game } = this;
    const m = this.brains[seat];
    const nav = navOf('guard');
    const f = game.fighters[seat];
    const mate = game.fighters[seat ^ 1];
    m.doing = 'patrol';
    m.think = 1;
    if (exitsOpen(game.round)) {
      const e = heist.exits.map(({ at }) => ({ at, k: Math.hypot(at[0] - mate.pos.x, at[2] - mate.pos.z) * (0.6 + this.rnd()) - Math.hypot(at[0] - f.pos.x, at[2] - f.pos.z) * 0.6 })).sort((p, q) => q.k - p.k)[0];
      m.vault = 3;
      return void this.go(seat, this.around('guard', nodeAt(nav, a.set(...e.at)), 3));
    }
    const rate = (i: number) => {
      const at = heist.vaults[i].at;
      if (game.round.vaults[i] >= 1) return -1e3;
      // One that was tried before is tried again
      return game.round.vaults[i] * 25 + (game.time - this.visited[i]) * (0.8 + this.rnd() * 0.5) + (game.active(seat ^ 1) ? Math.min(20, a.set(...at).distanceTo(mate.pos)) * 1.2 : 0) - a.set(...at).distanceTo(f.pos) * 0.25;
    };
    const left = [0, 1, 2].filter((k) => game.round.vaults[k] < 1);
    let i = [0, 1, 2].sort((p, q) => rate(q) - rate(p))[0];
    let r = 4;
    if (left.length === 2 && game.active(seat ^ 1)) {
      // One each from here on, but not rooted to the spot
      const way = (p: THREE.Vector3, k: number) => a.set(...heist.vaults[k].at).distanceTo(p);
      const [p, q] = left;
      const straight = way(f.pos, p) + way(mate.pos, q) < way(f.pos, q) + way(mate.pos, p);
      i = straight ? p : q;
      r = this.rnd() < 0.45 ? 12 : 5;
    }
    m.vault = i;
    // Not always the same way: some places cost more this time
    const salt = Math.floor(this.rnd() * 97);
    this.go(seat, this.around('guard', nodeAt(nav, a.set(...heist.vaults[i].at)), r), (n) => ((Math.floor(n.x / 6) * 7 + Math.floor(n.z / 6) * 13 + Math.floor(n.y / 5) * 5 + salt) % 5) * 0.35);
  }
  /** Places people can stand within some metres of another, in sight of it. */
  private around(side: 'spy' | 'guard', at: number, r: number) {
    const nav = navOf(side);
    const c = nav.nodes[at];
    if (!c) return [];
    const list = nav.nodes.map((_, i) => i).filter((i) => {
      const n = nav.nodes[i];
      const d = Math.hypot(n.x - c.x, n.z - c.z);
      return Math.abs(n.y - c.y) < 1.6 && d <= r && d >= r * 0.4 && n.edges.length > 0;
    });
    return list.length ? list : [at];
  }
  /** Looks where it goes, and to the sides now and then. */
  private gaze(seat: number, dt: number, wary: boolean) {
    const m = this.brains[seat];
    const f = this.game.fighters[seat];
    m.sweep += dt;
    const speed = Math.hypot(f.vel.x, f.vel.z);
    const next = m.path[Math.min(m.at + 2, m.path.length - 1)];
    const n = next && navOf('guard').nodes[next.node];
    if (n && flat(f.pos, n) > 0.4) m.look = yawTo(n.x - f.pos.x, n.z - f.pos.z);
    else if (speed > 1) m.look = yawTo(f.vel.x, f.vel.z);
    m.look += Math.sin(m.sweep * (wary ? 2.6 : 1.1) + seat) * (wary ? 0.75 : 0.45);
    // Up the walls now and then
    m.tilt = Math.sin(m.sweep * 0.9 + seat * 2) > (wary ? 0.35 : 0.7) ? 0.28 : -0.06;
  }
  /** How far up something is that they are after, when it is up a wall or a pipe. */
  private above(seat: number, clue?: Lead) {
    const f = this.game.fighters[seat];
    const up = clue ? clue.at.y - f.pos.y : 0;
    return clue && up > 1.4 ? Math.min(0.95, Math.atan2(up + 0.7 - GUARD.eye, Math.max(1, flat(f.pos, clue.at)))) : undefined;
  }
  private turn(seat: number, dt: number, rate: number) {
    const m = this.brains[seat];
    const f = this.game.fighters[seat];
    const d = wrap(m.look - f.look);
    f.look = f.yaw = wrap(f.look + Math.sign(d) * Math.min(Math.abs(d), rate * dt));
    f.pitch += Math.sign(m.tilt - f.pitch) * Math.min(Math.abs(m.tilt - f.pitch), rate * 0.7 * dt);
  }

  // ---- spies

  private spy(seat: number, dt: number) {
    const { game } = this;
    const { round: r } = game;
    const m = this.brains[seat];
    const f = game.fighters[seat];
    const { want } = m;
    const skill = BOTS[this.level];
    const care = skill.care * (r.left < 60 ? 0.6 : 1);
    if (f.how === 'over' || f.how === 'hold') return;

    // ---- eyes: guards and their torches show from far away
    let danger: { at: THREE.Vector3; away: number; t: number; faces: boolean; seat: number } | undefined;
    for (const g of guardsOf(r)) {
      if (!game.active(g)) {
        this.guards.delete(g);
        continue;
      }
      const q = game.fighters[g];
      const eye = game.eye(seat, a);
      if (q.pos.distanceTo(f.pos) < skill.sight && clear(eye, b.copy(q.pos).setY(q.pos.y + 1.6))) this.learn(this.guards, g, q.pos, true, 0);
      const c = this.guards.get(g);
      if (!c || game.time - c.t > 5) continue;
      const away = c.at.distanceTo(f.pos) + Math.abs(c.at.y - f.pos.y);
      const faces = c.seen && Math.abs(wrap(yawTo(f.pos.x - q.pos.x, f.pos.z - q.pos.z) - q.look)) < 1;
      if (!danger || away < danger.away) danger = { at: c.at, away, t: c.t, faces, seat: g };
    }
    const hurt = r.seats[seat].hp < m.hp;
    m.hp = r.seats[seat].hp;
    // Being looked at in good light by someone close is as good as being seen
    const spotted = hurt || (!!danger && danger.faces && danger.away < 20 && f.shown > 0.42);

    // ---- a back in reach
    const victim = game.victim(seat);
    if (victim >= 0 && (r.vaults[m.vault] < 0.8 || m.doing !== 'work') && this.rnd() < dt * 9) return void game.grab(seat);

    const nav = navOf('spy');
    const price: Price = (n, e) => {
      let c = game.light.near(a.set(n.x, n.y + 0.9, n.z)) * 5 * care * (n.duct ? 0 : 1) + (n.duct ? 0.7 : n.tight ? 0.5 : 0) + (e.go === 'drop' ? 0.8 : 0);
      for (const g of this.guards.values()) {
        const d = Math.hypot(n.x - g.at.x, n.z - g.at.z) + Math.abs(n.y - g.at.y) * 1.6;
        if (d < 9 && game.time - g.t < 5) c += (9 - d) * 1.6 * care * (n.duct ? 0.35 : 1);
      }
      return c;
    };

    if (spotted && m.doing !== 'flee') {
      m.doing = 'flee';
      m.since = 0;
      if (danger && r.seats[seat].gear.smoke && danger.away < 14 && this.rnd() < 0.75) {
        dir.subVectors(danger.at, f.pos).setY(0).normalize();
        game.throw(seat, 'smoke', dir.setY(-0.15).multiplyScalar(0.35));
      }
      this.away(seat, danger?.at, price);
    }
    if (m.doing === 'flee') {
      want.run = true;
      const there = this.follow(seat, dt);
      if (there || !m.path.length) {
        if (spotted) this.away(seat, danger?.at, price);
        else (m.doing = 'hide'), (m.since = 0);
      }
      if (m.since > 7) (m.doing = 'go'), (m.think = 0);
      f.look = f.yaw;
      return;
    }

    // ---- lie low until steps go away
    const near = !!danger && danger.away < 9.5;
    if (m.doing === 'hide') {
      want.low = true;
      this.follow(seat, dt);
      if ((!near && m.since > 1.2) || m.since > 6 + 5 * care) (m.doing = 'go'), (m.think = 0), (m.tried = game.time);
      else if (danger && m.since > 3 && r.seats[seat].gear.noise && this.rnd() < dt * 0.35) {
        // Somewhere else, please
        dir.subVectors(f.pos, danger.at).setY(0).normalize();
        game.throw(seat, 'noise', dir.set(dir.z, 0.35, -dir.x).normalize());
      }
      return;
    }

    // ---- creep up on someone who stands with their back this way
    if (danger && this.guards.get(danger.seat)?.seen && m.doing !== 'stalk' && danger.away < 5 + m.bold * 6 && !danger.faces && m.bold > 0.35 && Math.abs(danger.at.y - f.pos.y) < 1 && this.rnd() < dt * (0.4 + m.bold)) {
      m.doing = 'stalk';
      m.since = 0;
      m.think = 0;
    }
    if (m.doing === 'stalk') {
      const q = danger && game.fighters[danger.seat];
      if (!danger || !q || danger.faces || m.since > 7 || danger.away > 13 || Math.abs(danger.at.y - f.pos.y) > 1.5) (m.doing = danger?.faces ? 'hide' : 'go'), (m.since = 0), (m.think = 0), danger?.faces && this.away(seat, danger.at, price, 9);
      else {
        a.set(danger.at.x + Math.sin(q.look) * 0.9, danger.at.y, danger.at.z + Math.cos(q.look) * 0.9);
        const still = q.vel.length() < 1;
        want.low = still || danger.away > 6;
        want.run = !still && danger.away < 6;
        if (danger.away < 3.2 && clear(b.copy(f.pos).setY(f.pos.y + 0.6), dir.copy(a).setY(a.y + 0.6))) want.wish.copy(a).sub(f.pos).setY(0).clampLength(0, 1);
        else {
          if (m.think <= 0) (m.think = 0.5), this.go(seat, [nodeAt(nav, a)]);
          this.follow(seat, dt);
        }
        f.look = f.yaw;
        return;
      }
    }

    // ---- to work
    const open = exitsOpen(r);
    if (!open && r.vaults[m.vault] >= 1) {
      const left = [0, 1, 2].filter((i) => r.vaults[i] < 1);
      const other = this.brains[seat ^ 1];
      m.vault = left.find((i) => i !== other.vault || r.vaults[i] > 0.3) ?? left[0];
      m.think = 0;
      m.path = [];
    }
    const v = heist.vaults[m.vault].at;
    const at = Math.hypot(v[0] - f.pos.x, v[2] - f.pos.z) < VAULT.reach - 0.25 && Math.abs(v[1] - f.pos.y) < 0.8;
    if (!open && at && f.how === 'foot') {
      m.doing = 'work';
      want.low = true;
      if (near && danger!.away < 7.5 + care * 1.5 && r.vaults[m.vault] < 0.85 && (danger!.faces || !this.guards.get(danger!.seat)?.seen)) {
        m.doing = 'hide';
        m.since = 0;
        this.away(seat, danger!.at, price, 8);
      }
      return;
    }
    m.doing = 'go';
    if (m.think <= 0 || !m.path.length) {
      m.think = 1.6 + this.rnd() * 0.8;
      if (open) this.go(seat, heist.exits.map((e) => nodeAt(nav, a.set(...e.at))), price);
      else this.go(seat, this.work(m.vault), price);
    }
    this.follow(seat, dt);
    if (near && danger!.away < 7 && game.time - m.tried > 4 && danger!.faces) {
      m.doing = 'hide';
      m.since = 0;
      this.away(seat, danger!.at, price, 8);
    }
    // Quick where nobody is, quiet where somebody might be
    const quiet = near && !(open && r.left < 40);
    want.run = !quiet && (!danger || danger.away > 15) && Math.max(Math.abs(f.pos.x), Math.abs(f.pos.z)) > 17 || (r.left < 45 && !near) || (open && !near);
    want.low ||= quiet && danger!.away < 8 && !want.grip;
    if (f.how === 'wall') {
      // Up quickly where nobody hears it. With someone right below, flat against the wall and still
      want.run = !danger || danger.away > 12;
      if (danger && danger.away < 7 && (m.cling += dt) < 2.5) want.wish.set(0, 0, 0), (m.stuck = 0);
    } else m.cling = Math.max(0, m.cling - dt * 0.3);
    if (want.grip) want.run = true;
    this.darken(seat, dt);
    f.look = f.yaw;
  }
  /** Where to crouch at a vault: the darkest places in reach first. */
  private work(i: number) {
    const [x, y, z] = heist.vaults[i].at;
    const nav = navOf('spy');
    const all = nav.nodes.map((_, k) => k).filter((k) => {
      const n = nav.nodes[k];
      return Math.abs(n.y - y) < 0.3 && Math.hypot(n.x - x, n.z - z) < VAULT.reach - 0.35 && n.edges.length;
    });
    const lit = (k: number) => this.game.light.near(a.set(nav.nodes[k].x, y + 0.8, nav.nodes[k].z));
    return all.sort((p, q) => lit(p) - lit(q)).slice(0, 2);
  }
  /** Runs or creeps to a dark place out of somebody's sight. */
  private away(seat: number, from: THREE.Vector3 | undefined, price: Price, reach = 16) {
    const { game } = this;
    const nav = navOf('spy');
    const f = game.fighters[seat];
    let best = -1;
    let most = -Infinity;
    for (let i = 0; i < 60; i++) {
      const k = Math.floor(this.rnd() * nav.nodes.length);
      const n = nav.nodes[k];
      const d = Math.hypot(n.x - f.pos.x, n.z - f.pos.z) + Math.abs(n.y - f.pos.y) * 1.5;
      if (d > reach || d < 1.5 || !n.edges.length) continue;
      let score = -game.light.near(a.set(n.x, n.y + 0.8, n.z)) * 8 - d * 0.3 + (n.duct ? 3 : 0);
      if (from) {
        score += Math.min(12, Math.hypot(n.x - from.x, n.z - from.z)) * 0.7;
        if (!clear(b.copy(from).setY(from.y + GUARD.eye), a)) score += 7;
      }
      if (score > most) (most = score), (best = k);
    }
    if (best >= 0) this.go(seat, [best], price);
  }
  /** Puts out the lamp that lights the way to work, when there is a clear shot at it. */
  private darken(seat: number, dt: number) {
    const { game } = this;
    const r = game.round;
    const m = this.brains[seat];
    const f = game.fighters[seat];
    if (!r.seats[seat].gear.dart || exitsOpen(r) || this.rnd() > dt * 2 || f.how !== 'foot') return;
    const v = heist.vaults[m.vault].at;
    if (Math.hypot(v[0] - f.pos.x, v[2] - f.pos.z) > 13 || Math.abs(v[1] - f.pos.y) > 1.5) return;
    const from = game.eye(seat, new THREE.Vector3());
    for (const [i, l] of heist.lamps.entries()) {
      if (game.light.out.has(i) || Math.hypot(l.at[0] - v[0], l.at[1] - v[1] - 2, l.at[2] - v[2]) > 5) continue;
      const at = new THREE.Vector3(...l.at);
      if (from.distanceTo(at) > GADGETS.dart.range || !clear(from, at)) continue;
      return void game.dart(seat, from, at.sub(from).normalize());
    }
  }
}
