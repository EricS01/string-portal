// The strip under the video. Every number here is measured live; nothing is decoration.
const SECONDS = 8, RATE = 60;
const COLOR = { idle: '#4a4d52', string: '#f2efe6', locked: '#7fb4ff', open: '#ff9d4d' };
const NAME = { idle: 'WAITING', string: 'STRING', locked: 'LOCKED', open: 'OPEN' };
const $ = id => document.getElementById(id);
const pad = (n, w = 2) => String(Math.floor(n)).padStart(w, '0');

export class Readout {
  constructor() { this.cv = $('trace'); this.g = this.cv.getContext('2d'); this.reset(); }
  reset() { this.time = 0; this.frames = 0; this.fps = 0; this.window = []; this.log = []; this.acc = 0; }

  // newFrame: a new camera picture arrived in this step
  update({ dt, newFrame, trackMs, depthMs, face, portal, hands }) {
    this.time += dt;
    if (newFrame) { this.frames++; this.window.push(this.time); }
    while (this.window.length && this.window[0] <= this.time - 1 + 1e-4) this.window.shift();
    this.acc += dt;
    while (this.acc >= 1 / RATE) { // string height at a quarter of its length, where every wobble shows
      this.acc -= 1 / RATE;
      this.log.push([portal.state === 'idle' ? 0 : portal.top.at(0.25), portal.state]);
      if (this.log.length > SECONDS * RATE) this.log.shift();
    }
    const t = this.time;
    $('tc').textContent = `${pad(t / 60)}:${pad(t % 60)}:${pad((t % 1) * 100)}`;
    $('frame').textContent = pad(this.frames, 5);
    $('fps').textContent = this.window.length;
    $('track').textContent = trackMs === null ? 'sim' : `${trackMs.toFixed(1)} ms`;
    $('depth').textContent = depthMs === null ? (trackMs === null ? 'sim' : '–') : `${depthMs.toFixed(0)} ms`;
    $('mode').textContent = NAME[portal.state]; $('mode').style.background = COLOR[portal.state];
    $('face').textContent = face ? '468 pts' : '–';
    const seen = hands.slots.filter(h => h.seen).sort((a, b) => a.palm.x - b.palm.x);
    $('hands').textContent = `${seen.length}/2`;
    ['pa', 'pb'].forEach((id, i) => { // bar fills as thumb and index close
      const h = seen[i], el = $(id);
      el.style.transform = `scaleX(${h ? Math.min(1, Math.max(0, 1.15 - h.gap)) : 0})`;
      el.style.background = h?.pinched ? '#7dff9a' : '#8b8f96';
    });
    this.draw();
  }

  draw() {
    const { cv, g, log } = this, k = devicePixelRatio, w = Math.round(cv.clientWidth * k), h = Math.round(cv.clientHeight * k);
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    g.clearRect(0, 0, w, h);
    const total = SECONDS * RATE, x = i => ((total - log.length + i) / total) * w, mid = h * 0.45;
    g.fillStyle = '#2a2c30';
    for (let s = 1; s < SECONDS; s++) g.fillRect((s / SECONDS) * w, 0, k, h);
    g.lineWidth = 1.5 * k; g.lineJoin = 'round';
    for (let i = 0; i < log.length;) {
      const state = log[i][1], from = i;
      while (i < log.length && log[i][1] === state) i++;
      g.strokeStyle = g.fillStyle = COLOR[state];
      g.fillRect(x(from), h - 3 * k, x(i) - x(from) + 1, 3 * k);
      g.beginPath();
      for (let j = from; j < i; j++) g.lineTo(x(j), mid + Math.max(-1, Math.min(1, log[j][0] / 0.06)) * h * 0.38);
      g.stroke();
    }
  }
}
