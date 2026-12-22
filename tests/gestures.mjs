// Plays scripted hands through the real gesture code with added shake and dropped tracking.
// Run: node tests/gestures.mjs
import { Hands } from '../src/hands.js';
import { Portal } from '../src/portal.js';
import { Simulation } from '../src/simulation.js';

const RUNS = 60, ASPECT = 16 / 9, base = Simulation.prototype;
const noise = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7;
const degrees = p => Math.atan2(p.b.y - p.a.y, p.b.x - p.a.x) * 57.3;

function play({ shake = 0.004, drop = 0.03, change = {} }) {
  const sim = Object.assign(Object.create(base), change), hands = new Hands(), portal = new Portal();
  const at = {}; let gone = [0, 0], angle = 0, turned = 0;
  for (let t = 0, n = 0; t < 11; t += 1 / 60, n++) {
    if (n % 2 === 0) {
      gone = gone.map(g => (g > 0 ? g - 1 : Math.random() < drop ? 1 + Math.floor(Math.random() * 5) : 0));
      const seen = sim.hands(t).map(l => l.map(q => ({ x: q.x * ASPECT + noise() * shake, y: q.y + noise() * shake })));
      hands.update(seen.filter((_, i) => !gone[i]), t, 1 / 30);
    }
    portal.update(hands, t, 1 / 60);
    for (const e of portal.events) at[e] ??= t;
    if (portal.state === 'open') { turned = Math.max(turned, Math.abs(degrees(portal))); if (Math.abs(t - 9.3) < 0.01) angle = degrees(portal); }
  }
  return { at, angle, turned };
}
function check(name, options, least, test) {
  let good = 0; for (let i = 0; i < RUNS; i++) good += test(play(options)) ? 1 : 0;
  const share = good / RUNS, ok = share >= least;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${Math.round(share * 100)}% (needs ${least * 100}%)`);
  if (!ok) process.exitCode = 1;
}
const full = r => r.at.open > 4.4 && r.at.open < 5.6 && Math.abs(r.angle - 34.4) < 6 && r.at.idle > 9.6;
const start = base.keys().slice(0, 6), opened = base.keys().slice(0, 10), noGrip = () => ({ on: 0 });

check('opens, turns and shuts on cue', {}, 0.95, full);
check('same with very shaky tracking', { shake: 0.008, drop: 0.08 }, 0.85, full);
check('stays shut when arms just drop', { change: { flat: noGrip, keys: () => [...start, [4, .2, .9, .8, .9, .8], [11, .2, .9, .8, .9, .8]] } }, 0.97, r => !r.at.open);
check('does not turn or shut when arms are lowered', { change: { flat: noGrip, keys: () => [...opened, [6.4, .2, 1, .8, 1.05, .8], [11, .2, 1, .8, 1.05, .8]] } }, 0.95, r => r.at.open && !r.at.idle && r.turned < 4);
