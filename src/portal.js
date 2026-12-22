// The whole trick as a small state machine:
// idle -> string (held between two pinches) -> locked (floating) -> open (portal) -> idle
import { WaveString } from './string.js';
const START_GAP = 1.9;   // pinches must meet within this many hand sizes
const MIN_LENGTH = 0.18; // shorter strings snap when you let go
// Opening uses palms only: finger poses are what tracking gets wrong most often.
const ARM_TIME = 0.22;   // a hand above and a hand below must stay put this long (seconds)
const ARM_DRIFT = 0.3;   // "put" = within this many hand sizes of where the pause began
const FORGET = 0.5;      // tracking may drop out this long without losing the pause
// Once open, two flat hands on opposite sides of the box take hold of it.
const GRIP_TIME = 0.25;  // hands must stay put this long to take hold (seconds)
const SLACK = 0.8;       // hands may close to this share of their distance before the box starts to give
const SHUT_AT = 0.4;     // squeezed below this share, it snaps shut
const wrap = x => Math.atan2(Math.sin(x), Math.cos(x));
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);

export class Portal {
  constructor() { this.reset(); }
  reset() {
    this.state = 'idle'; this.since = 0; this.flash = 0; this.shock = 9;
    this.a = { x: 0, y: 0 }; this.b = { x: 0, y: 0 };
    this.top = new WaveString(); this.bot = new WaveString();
    this.h = [0, 0]; this.hv = [0, 0]; this.target = [0, 0];
    this.steady = 0; this.spot = null; this.away = 0; this.rest = null; this.following = false; this.grew = 0; this.lost = 0; this.events = [];
    this.grip = null; this.hold = null; this.off = 0; this.free = false; this.spin = 0; this.squash = [1, 1]; this.shutting = null;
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
    if (gap - this.rest > 0.3 * size + 0.01) { this.burst(d.map(v => clamp(v, 0.06, 0.47))); this.following = true; }
  }
  burst(target) {
    this.bot.copy(this.top); this.target = target; this.h = [0, 0]; this.hv = [0, 0];
    this.flash = 1; this.shock = 0; this.go('open');
  }

  moveEdges(hands, f, dt) {
    if (this.following) { // edges ride on the palms and only ever grow; they stay put once the hands stop
      const d = this.palms(hands, f), was = this.target[0] + this.target[1];
      if (d) this.target = this.target.map((v, e) => clamp(Math.max(v, d[e]), 0, 0.47));
      this.grew = this.target[0] + this.target[1] > was + 0.002 ? 0 : this.grew + dt;
      if (this.grew > 0.4) this.following = false;
    } else if (this.shutting === null) this.steer(hands, dt);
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
    const reach = [b.half.x * d / (Math.abs(vx * b.ax.x + vy * b.ax.y) + 1e-6), b.half.y * d / (Math.abs(vx * b.n.x + vy * b.n.y) + 1e-6)];
    const axis = reach[0] < reach[1] ? 0 : 1, size = Math.max(p.size, q.size);
    return d / 2 > 0.6 * reach[axis] && d / 2 < reach[axis] + 2.4 * size + 0.05 ? axis : null;
  }

  // Flat hands on opposite sides: turning them turns the box, pushing them together shuts it.
  steer(hands, dt) {
    const [p, q] = hands.slots, g = this.grip;
    if (!g) {
      const axis = hands.both && p.flat && q.flat ? this.across(p, q) : null;
      if (axis === null) {
        // Right after opening, the hands are still at the edges. Until they have left once they can
        // squeeze but not turn, so simply lowering your arms never spins the box.
        if ((this.off += dt) > 0.25) { this.free = true; this.hold = null; }
        return;
      }
      this.off = 0;
      if (axis === 0) this.free = true; // opening always ends above/below, so left/right means they moved on
      const h = this.hold, moved = !h || [p, q].some((x, i) => Math.hypot(x.palm.x - h.at[i].x, x.palm.y - h.at[i].y) > 0.35 * x.size);
      if (moved) { this.hold = { at: [{ ...p.palm }, { ...q.palm }], time: 0 }; return; }
      if ((h.time += dt) < GRIP_TIME) return;
    } else if (!hands.both) {
      if (g.scale < 0.65) this.shut(g.axis);             // hands hide each other as they meet
      else if ((g.lost += dt) > 0.4) this.release();
      return;
    }
    const vx = q.palm.x - p.palm.x, vy = q.palm.y - p.palm.y, gap = Math.hypot(vx, vy), angle = Math.atan2(vy, vx);
    const mx = (p.palm.x + q.palm.x) / 2, my = (p.palm.y + q.palm.y) / 2;
    if (!g) {
      this.grip = { axis: this.across(p, q), first: gap, rest: gap, angle, scale: 1, mx, my, turned: 0, lost: 0, loose: 0 };
      this.hold = null; this.top.pluck(0.5, 0.2, 0.3); this.bot.pluck(0.5, -0.2, 0.3); // same shiver as "ready"
      return;
    }
    g.lost = 0;
    g.loose = p.flat || q.flat || g.scale < 0.9 ? 0 : g.loose + dt;
    const turn = wrap(angle - g.angle); g.angle = angle; g.turned += turn;
    if (g.loose > 0.3 || Math.hypot(mx - g.mx, my - g.my) > 0.22 || (!this.free && Math.abs(g.turned) > 0.4)) { this.free = true; return this.release(); }
    g.rest = Math.min(Math.max(g.rest, gap), g.first * 1.25);
    g.scale = clamp(gap / (SLACK * g.rest), 0, 1);
    if (this.free) this.spin += turn * clamp((g.scale - 0.7) / 0.3, 0, 1); // angles get jumpy once hands are close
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

  // Outline as [upper edge, lower edge]: a true rectangle, apart from the wobble along those two edges.
  outline(count = 96) {
    const f = this.frame(), up = [], down = [], open = this.state === 'open';
    const [sx, sy] = open ? this.squash : [1, 1], mid = (this.h[1] - this.h[0]) / 2, tall = ((this.h[0] + this.h[1]) / 2) * sy;
    for (let i = 0; i <= count; i++) {
      const t = i / count, along = f.len * (0.5 + (t - 0.5) * sx);
      const put = (o, list) => list.push({
        x: this.a.x + f.ax.x * along + f.n.x * o, y: this.a.y + f.ax.y * along + f.n.y * o });
      put(this.top.at(t) * sy + mid - tall, up);
      put(this.bot.at(t) * sy + mid + tall, down);
    }
    return [up, down];
  }
  box() {
    const f = this.frame(), mid = (this.h[1] - this.h[0]) / 2;
    return { ...f, half: { x: Math.max((f.len / 2) * this.squash[0], 0.001), y: Math.max(((this.h[0] + this.h[1]) / 2) * this.squash[1], 0.001) },
      c: { x: (this.a.x + this.b.x) / 2 + f.n.x * mid, y: (this.a.y + this.b.y) / 2 + f.n.y * mid } };
  }
}
