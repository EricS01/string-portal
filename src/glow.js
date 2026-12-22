// Color for the string: hues wander along it and the glow swells in random places.
const PALETTE = [[64, 140, 255], [140, 92, 255], [255, 70, 190], [255, 112, 72], [255, 190, 60], [60, 230, 170], [50, 210, 255]];
const STOPS = 24;
const seed = Math.random() * 1000; // a different run of colors every time the page loads

const rnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const noise = x => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return rnd(i) * (1 - s) + rnd(i + 1) * s; };
// Smooth random walk over position and time, 0..1.
const wander = (t, time, k) => (noise(seed + k + t * 2.6 + time * 0.55) + noise(seed + k + 50 - t * 1.9 + time * 0.4)) / 2;

function sample(t, time) {
  const h = ((wander(t, time, 0) * 1.7 + time * 0.03) % 1) * PALETTE.length, i = Math.floor(h), f = h - i;
  const a = PALETTE[i % PALETTE.length], b = PALETTE[(i + 1) % PALETTE.length];
  const pulse = Math.min(1, Math.max(0, (wander(t * 2, time * 2.4, 200) - 0.28) * 2.3));
  return { rgb: a.map((v, j) => v + (b[j] - v) * f), pulse };
}

const HALO = Array.from({ length: 12 }, (_, i) => [0.006 + 0.052 * (1 - i / 12) ** 1.7, 0.035 + 0.006 * i]);

// Strokes `path` with color running from point a to point b (stage units).
export function strokeGlow(g, path, a, b, time) {
  const line = g.createLinearGradient(a.x, a.y, b.x, b.y), halo = g.createLinearGradient(a.x, a.y, b.x, b.y);
  for (let i = 0; i <= STOPS; i++) {
    const { rgb, pulse } = sample(i / STOPS, time);
    halo.addColorStop(i / STOPS, `rgba(${rgb.map(Math.round)},${(0.3 + 0.7 * pulse).toFixed(3)})`);
    const lift = 0.12 + 0.33 * pulse; // the line itself brightens where the glow swells
    line.addColorStop(i / STOPS, `rgb(${rgb.map(v => Math.round(v + (255 - v) * lift))})`);
  }
  g.lineCap = 'round'; g.lineJoin = 'miter'; g.miterLimit = 1.8; // square corners stay sharp, narrow ones get no spikes
  g.strokeStyle = halo;
  for (const [w, o] of HALO) { g.globalAlpha = o; g.lineWidth = w; g.stroke(path); }
  g.globalAlpha = 1; g.strokeStyle = line; g.lineWidth = 0.0034; g.stroke(path);
}
