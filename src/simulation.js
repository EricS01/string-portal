// Scripted hands and a stand-in picture, so the effect can be watched and tested without a camera.
// They go through the same gesture code as real hands. Add ?demo to the address to start with it.
const ease = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
const SHORT = 11, SPIN_AT = 8.6, SPIN = 6; // the spin is slotted in after the turn
export const LOOP = SHORT + SPIN;
const between = (keys, t) => { // smooth path through [time, ...values]
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const f = ease((t - keys[i][0]) / (keys[i + 1][0] - keys[i][0])); return keys[i].slice(1).map((a, j) => a + (keys[i + 1][j + 1] - a) * f);
};

export class Simulation {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1280; this.canvas.height = 720;
  }
  // Key poses: [time, left x, left y, right x, right y, thumb-index gap]; positions are 0..1 of the frame
  keys() {
    return [[0, .3, .7, .7, .7, .8], [.7, .47, .5, .53, .5, .1], [1.1, .47, .5, .53, .5, .1],
      [1.6, .14, .49, .86, .51, .1], [3, .14, .5, .86, .5, .1], [3.2, .13, .5, .87, .5, .8],
      [4, .5, .41, .5, .59, .8], [4.5, .5, .41, .5, .59, .8], [5.2, .5, .26, .5, .74, .8], [5.7, .5, .26, .5, .74, .8],
      [6.3, .1, .4, .9, .6, .8], [SHORT, .1, .4, .9, .6, .8]];
  }
  // From 6.3 s the hands are flat, either side of the box: hold, turn it, then squeeze it shut.
  flat(t) { return { on: ease((t - 5.9) / 0.4), gap: 1.15 - 0.95 * ease((t - 9.6) / 0.6), angle: 0.6 * ease((t - 7.2) / 1.1) }; }
  pose(t) {
    const k = this.keys(); let i = 0; while (i < k.length - 2 && t > k[i + 1][0]) i++;
    const f = ease((t - k[i][0]) / (k[i + 1][0] - k[i][0]));
    const v = k[i].map((a, j) => a + (k[i + 1][j] - a) * f);
    v[1] = 0.5 + (v[1] - 0.5) * 0.7; v[3] = 0.5 + (v[3] - 0.5) * 0.7; // spread for a wide frame
    return v;
  }
  // The whole show: the scripted moves, with one hand spinning the box in the middle.
  show(t) {
    if (t < SPIN_AT) return this.hands(t);
    if (t >= SPIN_AT + SPIN) return this.hands(t - SPIN);
    const k = t - SPIN_AT, [left, right] = this.hands(SPIN_AT);
    const [away] = between([[0, 0], [.7, 1], [5, 1], [5.8, 0]], k), [on] = between([[0, 0], [.5, 1], [5.2, 1], [5.8, 0]], k);
    const [x, y] = between([[0, .62, .54], [.8, .62, .54], [2, .34, .42], [2.3, .34, .42], [3, .60, .40], [3.2, .60, .40], [4.4, .40, .62], [SPIN, .40, .62]], k);
    const [gap] = between([[0, .8], [.55, .8], [.75, .1], [1.6, .1], [1.7, .8], [3, .8], [3.2, .1], [4, .1], [4.1, .8], [SPIN, .8]], k);
    const pinch = this.curl(x, y, Math.PI / 2, gap);
    return [left.map(p => ({ x: p.x, y: p.y + away })), right.map((p, i) => ({ x: p.x + (pinch[i].x - p.x) * on, y: p.y + (pinch[i].y - p.y) * on }))];
  }
  // A loosely closed hand with its pinch at x, y. a = direction from the pinch back to the wrist.
  curl(x, y, a, gap) {
    const S = 0.075, at = (back, side) => ({ x: x + ((Math.cos(a) * back - Math.sin(a) * side) * S) * 9 / 16, y: y + (Math.sin(a) * back + Math.cos(a) * side) * S });
    const l = Array.from({ length: 21 }, () => at(0.9, 0));
    l[0] = at(1.9, 0); l[4] = at(0, gap / 2); l[8] = at(0, -gap / 2); l[2] = at(1, .5); l[3] = at(.5, .45);
    l[5] = at(.95, -.3); l[6] = at(.5, -.5); l[9] = at(.9, -.05); l[12] = at(.5, .1); l[13] = at(.95, .15); l[17] = at(1.05, .35);
    // The other fingers stay loosely curled; the pinch only uses thumb and index.
    for (const [i, back, side] of [[1, 1.5, .4], [7, .2, -gap * .4 - .15], [10, .6, .02], [11, .54, .06], [14, .66, .22], [15, .6, .25], [16, .56, .27], [18, .78, .42], [19, .72, .45], [20, .68, .47]]) l[i] = at(back, side);
    return l;
  }
  hands(t) { // 21 rough landmarks per hand, in frame coordinates (0..1 each way)
    const [, lx, ly, rx, ry, gap] = this.pose(t), vertical = Math.min(1, Math.max(0, (t - 3.7) / 0.5));
    const flat = this.flat(t);
    return [[lx, ly, -1], [rx, ry, 1]].map(([x, y, s]) => {
      const a = (s < 0 ? Math.PI : 0) + vertical * (Math.PI / 2), S = 0.075, l = this.curl(x, y, a, gap);
      if (!flat.on) return l;
      const cx = 0.5 + (s * flat.gap / 2) * Math.cos(flat.angle) * 9 / 16, cy = 0.5 + (s * flat.gap / 2) * Math.sin(flat.angle);
      const up = (side, high) => ({ x: cx + side * S * 9 / 16, y: cy - high * S });
      const f = [up(0, -1), up(-s * .4, -.7), up(-s * .6, -.3), up(-s * .75, 0), up(-s * .85, .3)];
      for (const side of [-.33, -.11, .11, .33]) for (const high of [0, .5, .75, 1]) f.push(up(-side * s * -1, high));
      return l.map((p, i) => ({ x: p.x + (f[i].x - p.x) * flat.on, y: p.y + (f[i].y - p.y) * flat.on }));
    });
  }
  paint(t) {
    const c = this.canvas, g = c.getContext('2d'), w = c.width, h = c.height;
    const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#5a4a42'); bg.addColorStop(1, '#22262f');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 12; i++) { g.fillStyle = ['#e8a657', '#4f8f86', '#b5483d'][i % 3]; g.fillRect(30 + (i * 353) % 1180, 30 + (i * 157) % 480, 50, 70); }
    const sway = t > 5 ? Math.sin((t - 5) * 3.2) * 110 : 0, x = w / 2 + sway; // the body moves once the portal is open
    g.fillStyle = '#36506b'; g.beginPath(); g.ellipse(w / 2 + sway * .5, h, 220, 300, 0, 0, 7); g.fill();
    g.fillStyle = '#c99775'; g.fillRect(x - 38, h * .5, 76, 90); g.beginPath(); g.ellipse(x, h * .38, 82, 112, 0, 0, 7); g.fill();
    g.fillStyle = '#2b1d17'; g.beginPath(); g.ellipse(x, h * .27, 88, 54, 0, 0, 7); g.fill();
    for (const s of [-1, 1]) { g.beginPath(); g.arc(x + s * 30, h * .37, 8, 0, 7); g.fill(); }
    g.lineCap = 'round'; g.strokeStyle = '#d6a583';
    for (const l of this.show(t)) for (const [path, lw] of [[[0, 9], 46], [[0, 2, 3, 4], 20], [[5, 6, 8], 20], [[9, 12], 24], [[13, 16], 18], [[17, 20], 16]]) {
      g.lineWidth = lw; g.beginPath(); path.forEach((i, n) => g[n ? 'lineTo' : 'moveTo'](l[i].x * w, l[i].y * h)); g.stroke();
    }
  }
}
