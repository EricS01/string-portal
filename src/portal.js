// The whole trick as a small state machine:
// idle -> string (held between two pinches) -> locked (floating) -> open (portal) -> idle
import { WaveString } from './string.js';
import { Spin, LENS } from './spin.js';
const START_GAP = 1.9;   // pinches must meet within this many hand sizes
const MIN_LENGTH = 0.18; // shorter strings snap when you let go
// Opening uses palms only: finger poses are what tracking gets wrong most often.
const ARM_TIME = 0.22;   // a hand above and a hand below must stay put this long (seconds)
const ARM_DRIFT = 0.3;   // "put" = within this many hand sizes of where the pause began
const FORGET = 0.5;      // tracking may drop out this long without losing the pause
// Once open, two flat hands on opposite sides of the box take hold of it.
const GRIP_TIME = 0.25;  // hands must stay put this long to take hold (seconds)
const CLEAR = 1.0;       // the box edge stays this many hand sizes inside your palms, so your hands stay visible
const SLACK = 0.92;      // hands that take hold closer than that must close to this share of their distance first
const SHUT_AT = 0.4;     // squeezed below this share, it snaps shut
const TURN_DONE = 0.45;  // after a turn, hands that stop turning this long (seconds) let go of the rotation
const TURN_MIN = 0.2;    // smaller turns (radians) do not count as "a turn" yet
const DRIFT = 0.14;      // hands moving off together by this much let go of the box
const wrap = x => Math.atan2(Math.sin(x), Math.cos(x));
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);

export class Portal {
  constructor() { this.spin3 = new Spin(); this.reset(); }
  reset() {
    this.state = 'idle'; this.since = 0; this.flash = 0; this.shock = 9;
    this.a = { x: 0, y: 0 }; this.b = { x: 0, y: 0 };
    this.top = new WaveString(); this.bot = new WaveString();
    this.spin3.reset();
    this.h = [0, 0]; this.hv = [0, 0]; this.target = [0, 0];
    this.steady = 0; this.spot = null; this.away = 0; this.rest = null; this.following = false; this.grew = 0; this.lost = 0; this.events = [];
    this.grip = null; this.hold = null; this.off = 0; this.free = false; this.settled = false; this.spin = 0; this.squash = [1, 1]; this.shutting = null;
  }
  go(state) { this.state = state; this.since = 0; this.events.push(state); }

  frame() {
    const dx = this.b.x - this.a.x, dy = this.b.y - this.a.y, len = Math.hypot(dx, dy) || 1e-4;
    const ax = { x: dx / len, y: dy / len };
    return { len, ax, n: { x: -ax.y, y: ax.x } }; // n points down, since a is always on the left
  }
  local(p, f = this.frame()) {
    const x = p.x - this.a.x, y = p.y - this.a.y;
    return { t: (x * f.ax.x + y * f.ax.y) / f.len, n: x * f.n.x + y * f.n.y };
  }

  update(hands, now, dt) {
    this.events = []; this.since += dt; this.shock += dt; this.flash *= Math.exp(-5 * dt);
    const [p, q] = hands.slots, f = this.frame();
    const pinching = hands.both && p.pinched && q.pinched;

    if (this.state === 'idle') {
      const gap = hands.both ? Math.hypot(p.pinch.x - q.pinch.x, p.pinch.y - q.pinch.y) : 9;
      if (pinching && gap < START_GAP * Math.max(p.size, q.size)) {
        this.reset(); this.held = p.pinch.x <= q.pinch.x ? [0, 1] : [1, 0];
        this.a = { ...hands.slots[this.held[0]].pinch }; this.b = { ...hands.slots[this.held[1]].pinch };
        this.go('string');
      }
    } else if (this.state === 'string') {
      if (pinching) {
        this.lost = 0;
        const a = hands.slots[this.held[0]].pinch, b = hands.slots[this.held[1]].pinch;
        const side = (u, w) => (u.x - w.x) * f.n.x + (u.y - w.y) * f.n.y;
        const da = side(a, this.a), db = side(b, this.b);
        this.a = { ...a }; this.b = { ...b };
        if (a.x > b.x) { this.held.reverse(); [this.a, this.b] = [this.b, this.a]; }
        else this.top.drag(da, db);
        const rate = (this.frame().len - f.len) / dt;
        this.top.stretch(clamp(Math.abs(rate), 0, 2.5) * 7 * dt, now);
      } else if ((this.lost += dt) > 0.12) {
        if (f.len < MIN_LENGTH) this.go('idle');
        else { this.top.pluck(0.5, 0.35, 0.3); this.go('locked'); }
      }
    } else if (this.state === 'locked') {
      this.tryPull(hands, f, dt);
    } else {
      this.moveEdges(hands, f, dt);
    }

    const len = this.frame().len, limit = 0.11 * len;
    this.top.update(dt, limit); this.bot.update(dt, limit);
  }

  get armed() { return this.rest !== null; }

  // Distance of each palm from the line as [above, below], or null unless there is one on each side.
  palms(hands, f) {
    if (!hands.both) return null;
    const l = hands.slots.map(h => this.local(h.palm, f));
    if (l.some(p => p.t < 0.08 || p.t > 0.92) || l[0].n * l[1].n >= 0) return null;
    return l[0].n < 0 ? [-l[0].n, l[1].n] : [-l[1].n, l[0].n];
  }

  // Pause with a hand on each side of the string, then pull apart.
  tryPull(hands, f, dt) {
    const d = this.palms(hands, f), size = (hands.slots[0].size + hands.slots[1].size) / 2;
    if (!d) {
      if ((this.away += dt) > FORGET) { this.rest = null; this.steady = 0; this.spot = null; }
      return;
    }
    this.away = 0;
    const gap = d[0] + d[1];
    if (this.rest === null) {
      const near = Math.max(...d) < 1.8 * size + 0.06, at = hands.slots.map(h => ({ ...h.palm }));
      const moved = !this.spot || at.some((p, i) => Math.hypot(p.x - this.spot[i].x, p.y - this.spot[i].y) > ARM_DRIFT * size);
      if (moved || !near) { this.spot = at; this.steady = 0; } else this.steady += dt;
      if (this.steady > ARM_TIME) { this.rest = gap; this.top.pluck(0.5, 0.25, 0.3); } // a small shiver says "ready"
      return;
    }
    this.rest = Math.min(this.rest, gap);
    if (gap - this.rest > 0.3 * size + 0.01) { this.burst(d.map(v => clamp(v - CLEAR * size, 0.06, 0.47))); this.following = true; }
  }
  burst(target) {
    this.bot.copy(this.top); this.target = target; this.h = [0, 0]; this.hv = [0, 0];
    this.flash = 1; this.shock = 0; this.go('open');
  }

  moveEdges(hands, f, dt) {
    if (this.following) { // edges follow just inside the palms and only ever grow; they stay put once the hands stop
      const d = this.palms(hands, f), size = (hands.slots[0].size + hands.slots[1].size) / 2, was = this.target[0] + this.target[1];
      if (d) this.target = this.target.map((v, e) => clamp(Math.max(v, d[e] - CLEAR * size), 0, 0.47));
      this.grew = this.target[0] + this.target[1] > was + 0.002 ? 0 : this.grew + dt;
      if (this.grew > 0.4) this.following = false;
    } else if (this.shutting === null) {
      if (this.spin3.held) { this.hold = null; this.off = 0; this.free = true; } else this.steer(hands, dt);
    }
    // One pinched hand on the box turns it in 3D. Not while two hands hold it, or while it opens or shuts.
    const may = !this.following && this.shutting === null && !this.grip;
    if (this.spin3.update(may ? hands.slots : [], h => this.touches(h), (x, y) => [x * f.ax.x + y * f.ax.y, x * f.n.x + y * f.n.y], dt)) {
      this.top.pluck(0.5, 0.2, 0.3); this.bot.pluck(0.5, -0.2, 0.3); // same shiver as "ready"
    }
    for (const e of [0, 1]) {
      const sign = e ? 1 : -1, str = e ? this.bot : this.top, before = this.h[e];
      const k = this.following ? 700 : 170, c = this.following ? 40 : 11;
      for (let i = 0; i < 4; i++) {
        this.hv[e] += (dt / 4) * (k * (this.target[e] - this.h[e]) - c * this.hv[e]);
        this.h[e] = Math.max(this.h[e] + (dt / 4) * this.hv[e], 0);
      }
      const d = (this.h[e] - before) * sign * 0.45;
      str.drag(d, d);
    }
    const turn = this.spin * (1 - Math.exp(-22 * dt)); this.spin -= turn; this.rotate(turn);
    for (const i of [0, 1]) {
      const goal = this.shutting === i ? 0 : this.grip?.axis === i ? this.grip.scale : 1;
      this.squash[i] += (goal - this.squash[i]) * (1 - Math.exp(-(this.shutting === i ? 14 : 24) * dt));
    }
    if (this.shutting !== null && this.squash[this.shutting] < 0.03) { this.flash = 1; this.shock = 0; this.go('idle'); }
  }

  // Which way two hands sit across the box: 0 = left/right, 1 = above/below, null = not on opposite sides of it.
  across(p, q) {
    const b = this.box(), vx = q.palm.x - p.palm.x, vy = q.palm.y - p.palm.y, d = Math.hypot(vx, vy) || 1e-4;
    if (Math.hypot((p.palm.x + q.palm.x) / 2 - b.c.x, (p.palm.y + q.palm.y) / 2 - b.c.y) > 0.16) return null;
    const [rx, ry] = this.span();
    const reach = [rx * d / (Math.abs(vx * b.ax.x + vy * b.ax.y) + 1e-6), ry * d / (Math.abs(vx * b.n.x + vy * b.n.y) + 1e-6)];
    const axis = reach[0] < reach[1] ? 0 : 1, size = Math.max(p.size, q.size);
    return d / 2 > 0.6 * reach[axis] && d / 2 < reach[axis] + 2.4 * size + 0.05 ? axis : null;
  }

  // Flat hands on opposite sides: turning them turns the box, pushing them together shuts it.
  steer(hands, dt) {
    const [p, q] = hands.slots, g = this.grip;
    if (g && !hands.both) {
      g.at = null; // a hand that comes back somewhere else must not count as a turn
      if (g.scale < 0.65) this.shut(g.axis);             // hands hide each other as they meet
      else if ((g.lost += dt) > 0.25) this.release();
      return;
    }
    const axis = !g && hands.both && p.flat && q.flat ? this.across(p, q) : null;
    if (!g && axis === null) {
      // Right after opening, the hands are still at the edges. Until they have left once they can
      // squeeze but not turn, so simply lowering your arms never spins the box.
      if ((this.off += dt) > 0.25) { this.free = true; this.settled = false; this.hold = null; }
      return;
    }
    const vx = q.palm.x - p.palm.x, vy = q.palm.y - p.palm.y, gap = Math.hypot(vx, vy), angle = Math.atan2(vy, vx);
    const mx = (p.palm.x + q.palm.x) / 2, my = (p.palm.y + q.palm.y) / 2, size = Math.max(p.size, q.size);
    if (!g) {
      this.off = 0;
      if (axis === 0) this.free = true; // opening always ends above/below, so left/right means they moved on
      // Hands closing in evenly from both sides keep their hold: only drifting, tilting or spreading restarts it.
      const h = this.hold;
      if (!h || Math.hypot(mx - h.mx, my - h.my) > 0.35 * size || Math.abs(wrap(angle - h.angle)) * gap / 2 > 0.35 * size || gap - h.gap > 0.7 * size) {
        this.hold = { mx, my, angle, gap, time: 0 }; return;
      }
      if ((h.time += dt) < GRIP_TIME) return;
      const reach = this.span()[axis];
      this.grip = { axis, reach, clear: CLEAR * size, first: h.gap, rest: h.gap, scale: 1, mx, my, at: null, by: [0, 0], turned: 0, mark: 0, still: 0, lost: 0, loose: 0 };
      this.hold = null; this.top.pluck(0.5, 0.2, 0.3); this.bot.pluck(0.5, -0.2, 0.3); // same shiver as "ready"
      return;
    }
    g.lost = 0;
    const squeezing = g.scale < 0.9;
    g.loose = squeezing || (p.flat && q.flat) ? 0 : g.loose + dt;

    // How far each hand has gone around the middle. A turn needs both: one hand moving alone, or both
    // moving the same way, is not a turn.
    const now = [{ ...p.palm }, { ...q.palm }], was = g.turned;
    if (g.at) now.forEach((x, i) => {
      g.by[i] += (i ? 1 : -1) * ((x.y - g.at[i].y) * vx - (x.x - g.at[i].x) * vy) / (gap * gap / 2 + 1e-6);
    });
    g.at = now;
    const [u, w] = g.by, least = u * w > 0 ? Math.min(Math.abs(u), Math.abs(w)) : 0;
    g.turned = Math.sign(u) * Math.min(Math.abs(u + w) / 2, 1.3 * least);
    if (Math.abs(g.turned - g.mark) > 0.04) { g.mark = g.turned; g.still = 0; } else g.still += dt;
    // Turn finished: from here the hands can only squeeze, until they have left the box once.
    if (Math.abs(g.turned) > TURN_MIN && g.still > TURN_DONE) this.settled = true;

    const drifted = Math.hypot(mx - g.mx, my - g.my) > (squeezing ? 0.22 : DRIFT);
    if (g.loose > 0.2 || drifted || (!this.free && Math.abs(g.turned) > 0.4)) { this.free = true; return this.release(); }
    g.rest = Math.min(Math.max(g.rest, gap), g.first * 1.25);
    // The box starts to give while the hands are still outside it, and its edge stays inside them.
    const start = Math.min(2 * (g.reach + g.clear), SLACK * g.rest);
    const end = Math.min(2 * (SHUT_AT * g.reach + g.clear), 0.65 * start);
    g.scale = clamp(SHUT_AT + (1 - SHUT_AT) * (gap - end) / (start - end), 0, 1);
    if (this.free && !this.settled) this.spin += (g.turned - was) * clamp((g.scale - 0.7) / 0.3, 0, 1); // angles get jumpy once hands are close
    if (g.scale < SHUT_AT) this.shut(g.axis);
  }
  release() { this.grip = null; this.hold = null; this.off = 0; }
  shut(axis) { this.grip = null; this.shutting = axis; }
  rotate(by) {
    if (!by) return;
    const { c } = this.box(), k = Math.cos(by), s = Math.sin(by);
    for (const e of [this.a, this.b]) {
      const x = e.x - c.x, y = e.y - c.y; e.x = c.x + x * k - y * s; e.y = c.y + x * s + y * k;
    }
  }

  // The box in 3D: half width, half height, half depth. As deep as its shorter side, so a square becomes a cube.
  size3() {
    const x = this.frame().len / 2, y = (this.h[0] + this.h[1]) / 2;
    return [x, y, Math.min(x, y)];
  }
  // Puts points of the box (from its middle) on the stage. Facing you, the front lies exactly in the picture.
  projector() {
    const { c, ax, n } = this.box(), m = this.spin3.matrix(), deep = this.size3()[2], [sx, sy] = this.squash;
    return p => {
      const [x, y, z] = m.map(r => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]), k = LENS / (LENS + deep + z), u = x * k * sx, v = y * k * sy;
      return { x: c.x + ax.x * u + n.x * v, y: c.y + ax.y * u + n.y * v, u, v };
    };
  }
  // How far the box reaches from its middle, along its width and its height, as seen on the stage.
  span() {
    const [x, y, z] = this.size3(), put = this.projector(), all = [];
    for (const i of [-x, x]) for (const j of [-y, y]) for (const k of [-z, z]) all.push(put([i, j, k]));
    return [Math.max(0.001, ...all.map(p => Math.abs(p.u))), Math.max(0.001, ...all.map(p => Math.abs(p.v)))];
  }
  touches(h) {
    const { c, ax, n } = this.box(), [x, y] = this.span(), dx = h.pinch.x - c.x, dy = h.pinch.y - c.y, room = 0.4 * h.size;
    return Math.abs(dx * ax.x + dy * ax.y) < x + room && Math.abs(dx * n.x + dy * n.y) < y + room;
  }

  // The string before it opens.
  line(count = 96) {
    const f = this.frame();
    return Array.from({ length: count + 1 }, (_, i) => {
      const t = i / count, o = this.top.at(t);
      return { x: this.a.x + f.ax.x * f.len * t + f.n.x * o, y: this.a.y + f.ax.y * f.len * t + f.n.y * o };
    });
  }
  // The sides you can see, each as a closed outline. The long edges keep the wobble of the string.
  sides(count = 96) {
    const [x, y, z] = this.size3(), put = this.projector(), m = this.spin3.matrix(), eye = LENS + z;
    const long = (str, j, k) => Array.from({ length: count + 1 }, (_, i) => [x * (2 * i / count - 1), j + str.at(i / count), k]);
    const up = k => long(this.top, -y, k), down = k => long(this.bot, y, k).reverse();
    const all = [
      [[0, 0, -1], z, () => [...up(-z), ...down(-z)]], [[0, 0, 1], z, () => [...up(z), ...down(z)]],
      [[1, 0, 0], x, () => [[x, -y, -z], [x, -y, z], [x, y, z], [x, y, -z]]], [[-1, 0, 0], x, () => [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]]],
      [[0, -1, 0], y, () => [...up(-z), ...up(z).reverse()]], [[0, 1, 0], y, () => [...down(-z), ...down(z).reverse()]],
    ];
    // A side shows when the viewer is in front of its plane.
    return all.filter(([d, far]) => -eye * (m[2][0] * d[0] + m[2][1] * d[1] + m[2][2] * d[2]) > far + 1e-6).map(([, , points]) => points().map(put));
  }
  box() {
    const f = this.frame(), mid = (this.h[1] - this.h[0]) / 2;
    return { ...f, half: { x: Math.max((f.len / 2) * this.squash[0], 0.001), y: Math.max(((this.h[0] + this.h[1]) / 2) * this.squash[1], 0.001) },
      c: { x: (this.a.x + this.b.x) / 2 + f.n.x * mid, y: (this.a.y + this.b.y) / 2 + f.n.y * mid } };
  }
}
