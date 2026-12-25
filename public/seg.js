// キャラクターの切り抜き。画像は端末の外に出ない。モデル: SkyTNT anime-segmentation (ISNet, Apache-2.0) を8bit化したもの
import * as ort from './vendor/ort.wasm.bundle.min.mjs';
const N = 1024; let session;
async function load() {
  const parts = []; let got = 0; const total = 44176889;
  for (let i = 0; i < 3; i++) {
    const r = await fetch(new URL(`./vendor/seg${i}.bin`, import.meta.url)); if (!r.ok) throw new Error('モデルを読み込めませんでした');
    const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; postMessage({ progress: got / total }); }
  }
  const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.wasm.wasmPaths = { wasm: new URL('./vendor/ort-wasm-simd-threaded.wasm', import.meta.url).href };
  return ort.InferenceSession.create(all, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
}
onmessage = async e => {
  try {
    session ||= await load(); postMessage({ running: true });
    const d = e.data, x = new Float32Array(3 * N * N), n = N * N;
    for (let i = 0; i < n; i++) { x[i] = d[i * 4] / 255 - .485; x[n + i] = d[i * 4 + 1] / 255 - .456; x[2 * n + i] = d[i * 4 + 2] / 255 - .406; }
    const r = (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }))[session.outputNames[0]].data, m = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) { m[i * 4] = m[i * 4 + 1] = m[i * 4 + 2] = 255; m[i * 4 + 3] = r[i] * 255; }
    postMessage({ mask: m }, [m.buffer]);
  } catch (err) { postMessage({ error: String(err?.message || err) }); }
};
