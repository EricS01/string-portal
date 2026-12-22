// Draws what the hand tracking sees: 21 joints per hand, thin bones between them, and a bright dot where you pinch.
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 13, 17, 0], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const COLOR = '255,244,236'; // a slightly warm white
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);

export function drawHands(g, slots, now) {
  g.lineCap = g.lineJoin = 'round';
  for (const h of slots) {
    if (!h.raw) continue;
    const seen = clamp(1 - (now - h.lastSeen - 0.05) / 0.2, 0, 1); // fades out when tracking loses the hand
    if (!seen) continue;
    const dot = clamp(h.size * 0.026, 0.0026, 0.006); // bigger when the hand is closer
    g.strokeStyle = `rgba(${COLOR},${0.55 * seen})`; g.lineWidth = dot * 0.45;
    g.beginPath();
    for (const bone of BONES) bone.forEach((i, n) => g[n ? 'lineTo' : 'moveTo'](h.raw[i].x, h.raw[i].y));
    g.stroke();
    g.fillStyle = `rgba(${COLOR},${0.95 * seen})`; g.beginPath();
    for (const p of h.raw) { g.moveTo(p.x + dot, p.y); g.arc(p.x, p.y, dot, 0, 7); }
    g.fill();
    if (!h.pinched) continue;
    // Sits on the pinch point, which is exactly where the string is held.
    for (const [r, a] of [[5, 0.12], [3.6, 0.22], [2.4, 1]]) {
      g.fillStyle = `rgba(255,255,255,${a * seen})`; g.beginPath(); g.arc(h.pinch.x, h.pinch.y, dot * r, 0, 7); g.fill();
    }
  }
}
