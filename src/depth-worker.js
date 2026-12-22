// Runs the depth model off the main thread, so hand tracking and the string never wait for it.
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
const REVISION = '4472b7362082ad9968fee890ca0f1e5aca36b93d'; // pinned, so an update there cannot break this
const MODEL = 'onnx-community/depth-anything-v2-small';
const W = 336, H = 196; // must be multiples of 14
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
let model, Tensor, lo = null, hi = null, prev = null;
const g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });

async function load() {
  const lib = await import(LIB); Tensor = lib.Tensor;
  const { features } = (await navigator.gpu?.requestAdapter()) ?? {};
  if (!features) throw new Error('no WebGPU');
  model = await lib.AutoModelForDepthEstimation.from_pretrained(MODEL, { revision: REVISION, device: 'webgpu', dtype: features.has('shader-f16') ? 'fp16' : 'fp32' });
}
async function run(bitmap) {
  const t0 = performance.now();
  g.drawImage(bitmap, 0, 0, W, H);
  const px = g.getImageData(0, 0, W, H).data, n = W * H, x = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (px[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  const { predicted_depth: out } = await model({ pixel_values: new Tensor('float32', x, [1, 3, H, W]) });
  const raw = out.data, [h, w] = out.dims.slice(-2), d = new Float32Array(raw.length);
  // Scale to 0 (far) .. 1 (near) with slow-moving limits, or the whole scene would pulse.
  const some = Float32Array.from({ length: 2000 }, (_, i) => raw[Math.floor((i / 2000) * raw.length)]).sort();
  const a = some[20], b = some[1985], k = lo === null ? 1 : 0.08;
  lo = lo === null ? a : lo + (a - lo) * k; hi = hi === null ? b : hi + (b - hi) * k;
  for (let i = 0; i < d.length; i++) {
    const v = (raw[i] - lo) / Math.max(hi - lo, 1e-3);
    const gap = prev?.length === d.length ? v - prev[i] : 0; // calm small shimmer, follow real motion fully
    d[i] = v - gap * 0.85 * Math.exp(-((gap / 0.045) ** 2));
  }
  prev = d.slice();
  postMessage({ type: 'depth', d, w, h, bitmap, ms: performance.now() - t0 }, [d.buffer, bitmap]);
}
onmessage = async ({ data }) => {
  try { if (data.type === 'load') { await load(); postMessage({ type: 'ready' }); } else await run(data.bitmap); }
  catch (e) { postMessage({ type: 'error', message: e.message }); }
};
