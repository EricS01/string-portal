// The third dimension: pinch the box with one hand and drag, and it turns like a globe on a stand.
// Yaw goes all the way around. Pitch stops short of the poles, so the picture never ends up upside down.
const GRAB_TIME = 0.07;  // a pinch must last this long before it takes hold (seconds)
const GAIN = 2.6;        // how far it turns per distance dragged (radians per picture height)
const FOLLOW = 20;       // how tightly it follows the hand (higher = tighter)
const GLIDE = 1.5;       // how soon it stops after you let go (higher = sooner)
const MAX_SPEED = 7;     // radians per second
const MAX_PITCH = 1.05;  // radians
const SETTLE = 0.2;      // this close to facing you, it eases the rest of the way (radians)
export const LENS = 2.3; // distance to the viewer in picture heights; lower = stronger perspective
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);

export class Spin {
  constructor() { this.reset(); }
  reset() { this.yaw = 0; this.pitch = 0; this.vy = 0; this.vp = 0; this.hand = null; this.from = null; this.wait = 0; }
  get held() { return this.from !== null; }

  // on = may this pinch point take hold, along = turns a stage direction into box directions [x, y]
  update(slots, on, along, dt) {
    if (this.hand && !(slots.includes(this.hand) && this.hand.pinched)) { this.hand = null; this.from = null; }
    let caught = false;
    if (!this.hand) {
      const ready = slots.filter(h => h.seen && h.pinched && on(h));
      if (ready.length === 1) { this.hand = ready[0]; this.wait = 0; }
    } else if (!this.held && (this.wait += dt) >= GRAB_TIME) {
      this.from = { ...this.hand.pinch, yaw: this.yaw, pitch: this.pitch }; caught = true;
    }
    if (this.held) {
      const [x, y] = along(this.hand.pinch.x - this.from.x, this.hand.pinch.y - this.from.y);
      const pitch = clamp(this.from.pitch + y * GAIN, -MAX_PITCH, MAX_PITCH), yaw = this.from.yaw - x * GAIN;
      // A spring with just enough damping: no lag you can see, and no shake either.
      this.vy += (FOLLOW * FOLLOW * (yaw - this.yaw) - 2 * FOLLOW * this.vy) * dt;
      this.vp += (FOLLOW * FOLLOW * (pitch - this.pitch) - 2 * FOLLOW * this.vp) * dt;
    } else {
      const slow = Math.exp(-GLIDE * dt); this.vy *= slow; this.vp *= slow;
      const quarter = Math.PI / 2, dy = this.yaw - Math.round(this.yaw / quarter) * quarter;
      if (Math.hypot(this.vy, this.vp) < 0.8 && Math.abs(dy) < SETTLE && Math.abs(this.pitch) < SETTLE) {
        this.vy -= (24 * dy + 8 * this.vy) * dt; this.vp -= (24 * this.pitch + 8 * this.vp) * dt;
      }
    }
    this.vy = clamp(this.vy, -MAX_SPEED, MAX_SPEED); this.vp = clamp(this.vp, -MAX_SPEED, MAX_SPEED);
    this.yaw += this.vy * dt; this.pitch += this.vp * dt;
    if (Math.abs(this.pitch) > MAX_PITCH) { this.pitch = clamp(this.pitch, -MAX_PITCH, MAX_PITCH); this.vp = 0; }
    return caught;
  }

  // Rows of the rotation: box directions to view directions (x right, y down, z away from the viewer).
  matrix() {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = Math.cos(this.pitch), p = Math.sin(this.pitch);
    return [[c, 0, s], [p * s, k, -p * c], [-k * s, p, k * c]];
  }
}
