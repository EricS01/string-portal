// Turns raw hand landmarks into two steady hands with a pinch point, palm and velocity.
// Positions are in "stage" units: y runs 0..1 downward, x runs 0..aspect.
const PINCH_ON = 0.3, PINCH_OFF = 0.46;  // thumb-to-index gap / hand size
const HOLD = 0.25;                       // keep a lost hand this long (seconds)
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// One Euro filter: smooth when still, quick when moving.
class Smooth {
  constructor() { this.p = null; this.d = { x: 0, y: 0 }; }
  next(q, dt) {
    if (!this.p) return (this.p = { ...q });
    const a = c => 1 / (1 + 1 / (2 * Math.PI * c * dt)), ad = a(2);
    for (const k of ['x', 'y']) this.d[k] += ad * ((q[k] - this.p[k]) / dt - this.d[k]);
    const f = a(2.2 + 9 * Math.hypot(this.d.x, this.d.y));
    return (this.p = { x: this.p.x + f * (q.x - this.p.x), y: this.p.y + f * (q.y - this.p.y) });
  }
}

const fresh = () => ({ seen: false, lastSeen: -9, pinched: false, flat: false, pinch: null, palm: null, wrist: null, size: 0.1,
  vel: { x: 0, y: 0 }, fp: new Smooth(), fm: new Smooth(), raw: null });

export class Hands {
  constructor() { this.slots = [fresh(), fresh()]; }
  reset() { this.slots = [fresh(), fresh()]; }

  update(list, now, dt) {
    dt = Math.max(dt, 1 / 240);
    const found = list.slice(0, 2).map(l => ({ l, palm: l[9] }));
    const s = this.slots;
    // Match by position, not by left/right label: labels flip when hands touch.
    const cost = (h, f) => (h.palm ? dist(h.palm, f.palm) : 0.6);
    let pairs = [];
    if (found.length === 2) {
      pairs = cost(s[0], found[0]) + cost(s[1], found[1]) <= cost(s[0], found[1]) + cost(s[1], found[0])
        ? [[0, 0], [1, 1]] : [[0, 1], [1, 0]];
    } else if (found.length === 1) {
      pairs = [[cost(s[0], found[0]) <= cost(s[1], found[0]) ? 0 : 1, 0]];
    }
    for (const h of s) h.seen = false;
    for (const [i, j] of pairs) this.apply(s[i], found[j].l, now, dt);
    s.forEach((h, i) => { if (h.palm && now - h.lastSeen > HOLD) s[i] = fresh(); });
  }

  apply(h, l, now, dt) {
    h.size = Math.max(dist(l[0], l[9]), dist(l[5], l[17]) * 1.5, 0.02);
    const gap = dist(l[4], l[8]) / h.size;
    h.gap = gap;
    h.pinched = h.pinched ? gap < PINCH_OFF : gap < PINCH_ON;
    h.pinch = h.fp.next({ x: (l[4].x + l[8].x) / 2, y: (l[4].y + l[8].y) / 2 }, dt);
    // Straight = fingertips clearly further from the wrist than the middle knuckles.
    const straight = [8, 12, 16, 20].filter(i => dist(l[i], l[0]) > 1.15 * dist(l[i - 2], l[0])).length;
    h.flat = !h.pinched && straight >= (h.flat ? 2 : 3);
    const old = h.palm;
    h.palm = h.fm.next(l[9], dt);
    if (old) for (const k of ['x', 'y']) h.vel[k] += 0.6 * ((h.palm[k] - old[k]) / dt - h.vel[k]);
    h.wrist = l[0]; h.raw = l; h.seen = true; h.lastSeen = now;
  }
  get both() { return this.slots.every(h => h.palm); }
}
