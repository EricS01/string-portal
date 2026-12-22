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

// Hands resting just outside the box, with the scripted opening before them. `move` places both palms.
const ease = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
function scripted(move, shake = 0.004) {
  const sim = Object.create(base), hands = new Hands(), portal = new Portal(), log = [];
  sim.flat = t => ({ ...base.flat(t), gap: 1.15, angle: 0 });
  for (let t = 0, n = 0; t < 11; t += 1 / 60, n++) {
    const m = move(t);
    if (n % 2 === 0) hands.update(sim.hands(t).map((l, i) => l.map(q => ({ x: q.x * ASPECT + m[i][0] + noise() * shake, y: q.y + m[i][1] + noise() * shake }))), t, 1 / 30);
    portal.update(hands, t, 1 / 60);
    log.push({ t, state: portal.state, angle: degrees(portal), squash: portal.squash[0], edge: portal.box().half.x,
      hand: hands.both ? Math.abs(hands.slots[0].palm.x - hands.slots[1].palm.x) / 2 : 0, size: hands.slots[0].size });
  }
  return { log, at: t => log.find(e => e.t >= t) };
}
const turn = t => { const a = 0.5 * ease((t - 7.2) / 0.8), r = 0.575, x = r * (1 - Math.cos(a)), y = r * Math.sin(a); return [[x, -y], [-x, y]]; };
const after = (from, dl, dr) => t => { const k = ease((t - from) / 0.7); return turn(t).map(([x, y], i) => { const d = i ? dr : dl; return [x + d[0] * k, y + d[1] * k]; }); };
const inward = amount => t => { const d = amount(t); return [[d, 0], [-d, 0]]; };
function run(name, least, move, test) {
  let good = 0; for (let i = 0; i < RUNS; i++) good += test(scripted(move)) ? 1 : 0;
  const ok = good / RUNS >= least;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${Math.round((good / RUNS) * 100)}% (needs ${least * 100}%)`);
  if (!ok) process.exitCode = 1;
}
const stays = most => r => r.at(8.4).angle > 24 && Math.abs(r.log.at(-1).angle - r.at(8.4).angle) < most && r.log.at(-1).state === 'open';
run('box stays put when one hand drops after a turn', 0.95, after(8.7, [0, 0], [0, 0.4]), stays(3));
run('box stays put when hands swing back after a turn', 0.95, after(8.7, [0, 0.35], [0, -0.35]), stays(3));
run('one hand dropping right after a turn barely moves it', 0.95, after(8.1, [0, 0], [0, 0.4]), stays(10));
run('starts to close with hands still outside, edge inside the hands', 0.95, inward(t => 0.42 * ease((t - 7.5) / 1.5)), r => {
  const c = r.log.filter(e => e.t > 7.5 && e.state === 'open' && e.squash < 0.95 && e.squash > 0.5);
  return c.length > 5 && c.every(e => e.hand > e.edge) && c[0].hand > 0.48 && r.log.at(-1).state === 'idle';
});
run('reopens when hands pull apart again', 0.95, inward(t => 0.2 * (ease((t - 7.5) / 0.8) - ease((t - 8.8) / 0.8))), r =>
  Math.min(...r.log.filter(e => e.t > 7.5).map(e => e.squash)) < 0.85 && r.log.at(-1).squash > 0.95 && r.log.at(-1).state === 'open');
run('closes when hands come in from far away without pausing', 0.95, inward(t => -0.2 * ease((t - 5.9) / 0.4) + 0.62 * ease((t - 7.5) / 2)), r => {
  const c = r.log.filter(e => e.t > 7.5 && e.state === 'open' && e.squash < 0.95 && e.squash > 0.5);
  return c.length > 5 && c.every(e => e.hand > e.edge) && r.log.at(-1).state === 'idle';
});
