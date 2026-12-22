import { Hands } from './hands.js';
import { Portal } from './portal.js';
import { Stage } from './stage.js';
import { strokeGlow } from './glow.js';
import { Readout } from './readout.js';
import { Simulation, LOOP } from './simulation.js';

const MEDIAPIPE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const $ = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const stage = new Stage($('out')), hands = new Hands(), portal = new Portal(), readout = new Readout();
const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
let mirror = true, debug = false, sim = null, tracker = null;
let running = false, clock = 0, last = 0, fresh = false, frameAt = 0, recorder = null, trackMs = 0;
let depth = null, depthBusy = false, depthMs = null, faceTracker = null, face = null, depthNote = '';
const LABEL = { idle: 'Pinch both hands together', string: 'Pull apart, then let go', locked: 'Hold one hand above the string and one below', open: 'Flat hands on both sides: turn it, or squeeze it shut' };

const toStage = (l, mir) => l.map(p => ({ x: (mir ? 1 - p.x : p.x) * stage.asp, y: p.y }));

function drawLines() {
  const g = stage.fx, m = stage.mask, live = portal.state !== 'idle';
  stage.begin(g); stage.begin(m);
  if (live) {
    const [up, down] = portal.outline(), open = portal.state === 'open';
    const path = new Path2D(); up.forEach((p, i) => path[i ? 'lineTo' : 'moveTo'](p.x, p.y));
    if (open) { [...down].reverse().forEach(p => path.lineTo(p.x, p.y)); path.closePath(); }
    if (open) { m.fillStyle = '#fff'; m.fill(path); }
    strokeGlow(g, path, portal.a, portal.b, clock);
  }
  if (debug) for (const h of hands.slots) if (h.raw) {
    g.fillStyle = h.pinched ? '#7dff9a' : '#ff8a70';
    for (const p of h.raw) { g.beginPath(); g.arc(p.x, p.y, 0.005, 0, 7); g.fill(); }
  }
}

function step(dt) {
  clock += dt;
  let mir = mirror, newFrame = false;
  if (sim) {
    const t = clock % LOOP; if (t < dt) { portal.reset(); hands.reset(); }
    mir = false; sim.paint(t); if ((newFrame = sim.odd = !sim.odd)) { // 30 pictures a second, like a webcam
      stage.upload(0, sim.canvas); const z = sim.depth(t); stage.digital.set({ ...z, picture: sim.canvas, face: null, mirror: false });
    }
    hands.update(sim.hands(t).map(l => toStage(l, false)), clock, dt);
  } else {
    if (video.readyState < 2) return;
    stage.resize(video.videoWidth, video.videoHeight);
    // Track and show the same frame, so the string stays glued to the fingertips.
    if (fresh) {
      fresh = false; newFrame = true;
      const t0 = performance.now(), found = tracker.detectForVideo(video, t0);
      trackMs += 0.1 * (performance.now() - t0 - trackMs);
      stage.upload(0, video); if (portal.state !== 'idle') askDepth();
      hands.update(found.landmarks.map(l => toStage(l, mir)), clock, clock - frameAt); frameAt = clock;
    }
  }
  portal.update(hands, clock, dt);
  const box = portal.box(), open = portal.state === 'open';
  drawLines();
  stage.draw({ box, open: open ? Math.min(1, portal.since * 3) : 0, since: portal.since, shock: portal.shock, flash: portal.flash, mirror: mir });
  readout.update({ dt, newFrame, trackMs: sim ? null : trackMs, depthMs: sim ? null : depthMs, face: stage.digital.hasFace, portal, hands });
  const label = portal.state === 'locked' && portal.armed ? 'Ready: pull your hands apart' : LABEL[portal.state];
  if ($('state').textContent !== label) $('state').textContent = label;
  if ($('note').textContent !== depthNote) $('note').textContent = depthNote;
}

// Fires once per real camera frame, so nothing is tracked or counted twice.
const onFrame = () => { fresh = true; video.requestVideoFrameCallback(onFrame); };
video.requestVideoFrameCallback(onFrame);

function loop(now) {
  if (!running) return;
  requestAnimationFrame(loop);
  const dt = Math.min((now - last) / 1000, 0.05); last = now; if (dt > 0) step(dt);
}
function play() { $('start').hidden = true; readout.reset(); portal.reset(); hands.reset(); if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); } }

// Depth runs beside the video: one picture at a time, and the next only when the last is done.
function loadDepth() {
  if (depth) return Promise.resolve();
  return new Promise(done => {
    depth = new Worker(new URL('./depth-worker.js', import.meta.url), { type: 'module' });
    const fail = why => { depthBusy = true; depthNote = `The digital view is off (${why}). Use a recent Chrome.`; done(); };
    depth.onerror = () => fail('the depth model did not load');
    depth.onmessage = ({ data }) => {
      if (data.type === 'ready') return done();
      if (data.type === 'error') return fail(data.message);
      if (!sim) stage.digital.set({ d: data.d, w: data.w, h: data.h, picture: data.bitmap, face, mirror });
      data.bitmap.close(); depthMs = data.ms; depthBusy = false;
    };
    depth.postMessage({ type: 'load' });
  });
}
async function askDepth() {
  if (depthBusy || !depth) return;
  depthBusy = true;
  face = faceTracker.detectForVideo(video, performance.now()).faceLandmarks[0] ?? null; // same instant as the picture below
  const bitmap = await createImageBitmap(video, { resizeWidth: 960, resizeHeight: Math.round(960 / stage.asp) });
  depth.postMessage({ type: 'run', bitmap }, [bitmap]);
}

async function loadTracker() {
  if (tracker) return;
  $('msg').textContent = 'Loading hand tracking…';
  const { FilesetResolver, HandLandmarker, FaceLandmarker } = await import(`${MEDIAPIPE}/vision_bundle.mjs`);
  const files = await FilesetResolver.forVisionTasks(`${MEDIAPIPE}/wasm`);
  faceTracker = await FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: FACE_MODEL, delegate: 'GPU' }, runningMode: 'VIDEO', numFaces: 1 });
  tracker = await HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: './models/hand_landmarker.task', delegate: 'GPU' },
    runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4 });
}
async function startCamera() {
  try {
    await loadTracker(); $('msg').textContent = 'Loading the depth model. This takes a minute the first time…'; await loadDepth(); $('msg').textContent = 'Waiting for the camera…';
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
    await video.play(); sim = null; mirror = true; play();
  } catch (e) { $('start').hidden = false; $('msg').textContent = e.name === 'NotAllowedError' ? 'Camera access is blocked. Allow it for this page, then press Start camera again.' : e.name === 'NotFoundError' ? 'No camera found. Plug one in and try again.' : e.name === 'NotReadableError' ? 'Another app is using your camera. Close it and try again.' : `Could not start: ${e.message}. Check your internet connection and reload.`; }
}
async function startFile(url) {
  try {
    await loadTracker(); $('msg').textContent = 'Loading the depth model. This takes a minute the first time…'; await loadDepth(); video.srcObject = null; video.src = url; video.loop = true; await video.play();
    sim = null; mirror = false; play();
  } catch (e) { $('start').hidden = false; $('msg').textContent = `Could not play that video: ${e.message}`; }
}
function startSim() { sim = new Simulation(); stage.resize(1280, 720); clock = 0; play(); }

function record() {
  if (recorder) { recorder.stop(); return; }
  const type = ['video/mp4;codecs=avc1.640033', 'video/mp4', 'video/webm;codecs=vp9'].find(t => MediaRecorder.isTypeSupported(t));
  const parts = []; recorder = new MediaRecorder($('out').captureStream(30), { mimeType: type, videoBitsPerSecond: 20e6 });
  recorder.ondataavailable = e => parts.push(e.data);
  recorder.onstop = () => {
    recorder = null; $('rec').style.display = 'none';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type }));
    a.download = `string-portal-${Date.now()}.${type.includes('mp4') ? 'mp4' : 'webm'}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  };
  recorder.start(); $('rec').style.display = 'block';
}

addEventListener('keydown', e => {
  if (e.repeat || e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (k === 'r') { portal.reset(); }
  if (k === 'm') { mirror = !mirror; portal.reset(); }
  if (k === 't') document.body.classList.toggle('bare');
  if (k === 'd') debug = !debug;
  if (k === 'h') document.body.classList.toggle('clean');
  if (k === 'v' && running) record();
});
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) startFile(URL.createObjectURL(f)); });
if (matchMedia('(pointer: coarse)').matches) $('msg').textContent = 'This is made for a laptop or desktop with a webcam. It may not work on a phone.';
else if (!navigator.gpu) $('msg').textContent = 'This browser cannot show the inside of the portal. Use the latest Chrome or Edge.';
$('cam').onclick = startCamera; $('demo').onclick = () => startSim();
if (query.has('demo')) startSim();

// For testing: jump the simulation to a moment and freeze there.
window.stringPortal = { portal, hands, startFile, get trackMs() { return trackMs; }, get depthMs() { return depthMs; }, stage,
  seek(t) { running = false; startSim(); running = false; const log = []; while (clock < t) { step(1 / 60); if (portal.events.length) log.push([+clock.toFixed(2), ...portal.events]); } return log; } };
