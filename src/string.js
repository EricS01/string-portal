// A plucked string: sideways offsets from the straight line between two ends,
// moved by a damped wave equation. Ends are pinned; the middle lags and rings.
const N = 48, STEP = 1 / 600;
const WAVE = 300;      // wave speed in nodes/s (about 3 Hz for the slowest wobble)
const DAMP = 4.4;      // higher = settles sooner
const SMOOTH = 50;     // kills the fine jitter first, so it settles into one clean curve

export class WaveString {
  constructor() { this.u = new Float32Array(N + 1); this.v = new Float32Array(N + 1); this.acc = 0; }
  copy(s) { this.u.set(s.u); this.v.set(s.v); }

  // Push the string sideways around position t (0..1).
  pluck(t, speed, width = 0.12) {
    for (let i = 1; i < N; i++) this.v[i] += speed * Math.exp(-(((i / N - t) / width) ** 2));
  }
  // The ends moved sideways by da and db: inertia leaves the middle behind.
  drag(da, db) {
    for (let i = 1; i < N; i++) {
      const t = i / N;
      this.u[i] -= (da * (1 - t) + db * t) * Math.sin(Math.PI * t) * 0.9;
    }
  }
  // Stretching feeds the higher wobbles, which is what makes it look elastic.
  stretch(amount, time) {
    for (let i = 1; i < N; i++) {
      const t = (i / N) * Math.PI;
      // Each shape is pushed at its own natural rate (19.6 rad/s times 1, 2, 3), so it builds up.
      this.v[i] += amount * (Math.sin(t) * Math.cos(time * 19.6) + Math.sin(2 * t) * Math.sin(time * 39.3) + 0.4 * Math.sin(3 * t) * Math.cos(time * 58.9));
    }
  }
  update(dt, limit) {
    const { u, v } = this;
    this.acc = Math.min(this.acc + dt, 0.05);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      let pu = u[0], pv = v[0];
      for (let i = 1; i < N; i++) {
        const cu = u[i], cv = v[i];
        v[i] += STEP * (WAVE * WAVE * (pu - 2 * cu + u[i + 1]) + SMOOTH * (pv - 2 * cv + v[i + 1]) - DAMP * cv);
        pu = cu; pv = cv;
      }
      for (let i = 1; i < N; i++) {
        u[i] += STEP * v[i];
        if (Math.abs(u[i]) > limit) { u[i] = Math.sign(u[i]) * limit; v[i] *= 0.5; }
      }
    }
  }
  at(t) {
    const x = Math.min(Math.max(t, 0), 1) * N, i = Math.min(Math.floor(x), N - 1);
    return this.u[i] + (this.u[i + 1] - this.u[i]) * (x - i);
  }
}
