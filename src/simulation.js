// Scripted hands and a stand-in picture, so the effect can be watched and tested without a camera.
// They go through the same gesture code as real hands. Add ?demo to the address to start with it.
const ease = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
export const LOOP = 11;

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
      [6.3, .1, .4, .9, .6, .8], [LOOP, .1, .4, .9, .6, .8]];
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
  hands(t) { // 21 rough landmarks per hand, in frame coordinates (0..1 each way)
    const [, lx, ly, rx, ry, gap] = this.pose(t), vertical = Math.min(1, Math.max(0, (t - 3.7) / 0.5));
    const flat = this.flat(t);
    return [[lx, ly, -1], [rx, ry, 1]].map(([x, y, s]) => {
      const a = (s < 0 ? Math.PI : 0) + vertical * (Math.PI / 2), S = 0.075; // direction from pinch back to wrist
      const at = (back, side) => ({ x: x + ((Math.cos(a) * back - Math.sin(a) * side) * S) * 9 / 16, y: y + (Math.sin(a) * back + Math.cos(a) * side) * S });
      const l = Array.from({ length: 21 }, () => at(0.9, 0));
      l[0] = at(1.9, 0); l[4] = at(0, gap / 2); l[8] = at(0, -gap / 2); l[2] = at(1, .5); l[3] = at(.5, .45);
      l[5] = at(.95, -.3); l[6] = at(.5, -.5); l[9] = at(.9, -.05); l[12] = at(.5, .1); l[13] = at(.95, .15); l[17] = at(1.05, .35);
      // The other fingers stay loosely curled; the pinch only uses thumb and index.
      for (const [i, back, side] of [[1, 1.5, .4], [7, .2, -gap * .4 - .15], [10, .6, .02], [11, .54, .06], [14, .66, .22], [15, .6, .25], [16, .56, .27], [18, .78, .42], [19, .72, .45], [20, .68, .47]]) l[i] = at(back, side);
      if (!flat.on) return l;
      const cx = 0.5 + (s * flat.gap / 2) * Math.cos(flat.angle) * 9 / 16, cy = 0.5 + (s * flat.gap / 2) * Math.sin(flat.angle);
      const up = (side, high) => ({ x: cx + side * S * 9 / 16, y: cy - high * S });
      const f = [up(0, -1), up(-s * .4, -.7), up(-s * .6, -.3), up(-s * .75, 0), up(-s * .85, .3)];
      for (const side of [-.33, -.11, .11, .33]) for (const high of [0, .5, .75, 1]) f.push(up(-side * s * -1, high));
      return l.map((p, i) => ({ x: p.x + (f[i].x - p.x) * flat.on, y: p.y + (f[i].y - p.y) * flat.on }));
    });
  }
  // Matching stand-in depth: 0 = far, 1 = near.
  depth(t) {
    const w = 196, h = 112;
    this.dg ??= Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
    const g = this.dg, sway = t > 5 ? Math.sin((t - 5) * 3.2) * 110 / 1280 * w : 0;
    g.fillStyle = 'rgb(35,35,35)'; g.fillRect(0, 0, w, h);
    const ball = (x, y, rx, ry, lo, hi) => {
      g.save(); g.translate(x, y); g.scale(rx, ry); const f = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (let i = 0; i <= 8; i++) { const v = Math.round(lo + (hi - lo) * Math.sqrt(1 - (i / 8) ** 2)); f.addColorStop(i / 8, `rgb(${v},${v},${v})`); }
      g.fillStyle = f; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
    };
    ball(w / 2 + sway / 2, h, 34, 47, 150, 195); ball(w / 2 + sway, h * .55, 6, 12, 150, 180); ball(w / 2 + sway, h * .36, 13, 19, 160, 215);
    for (const l of this.hands(t)) ball(l[9].x * w, l[9].y * h, 6, 9, 205, 245);
    const px = g.getImageData(0, 0, w, h).data, d = new Float32Array(w * h);
    for (let i = 0; i < d.length; i++) d[i] = px[i * 4] / 255;
    return { d, w, h };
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
    for (const l of this.hands(t)) for (const [path, lw] of [[[0, 9], 46], [[0, 2, 3, 4], 20], [[5, 6, 8], 20], [[9, 12], 24], [[13, 16], 18], [[17, 20], 16]]) {
      g.lineWidth = lw; g.beginPath(); path.forEach((i, n) => g[n ? 'lineTo' : 'moveTo'](l[i].x * w, l[i].y * h)); g.stroke();
    }
  }
}
