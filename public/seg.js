// キャラクターの切り抜き。画像は端末の外に出ない。モデル: SkyTNT anime-segmentation (ISNet, Apache-2.0) を軽量化したもの
// 動画を選んだ時点で {warm} を受けて準備を始め、{data, size} が来たらすぐ計算する
const PACKED = 25102542, RAW = 44176481; let ort, ready;
async function load({ pages, threads }) {
  globalThis.ortMaxPages = pages; const lib = import('./vendor/ort.mem.min.mjs');
  const wasm = fetch(new URL('./vendor/ortwasm.bin', import.meta.url)).then(r => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()).catch(() => null); let got = 0;
  const parts = [0, 1].map(i => fetch(new URL(`./vendor/lite${i}.bin`, import.meta.url)).catch(() => null)), net = () => new Error('NET');
  const packed = new ReadableStream({ async start(c) {
    for (const p of parts) { const r = await p; if (!r?.ok) return c.error(net()); const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read().catch(() => ({ bad: 1 })) ; if (done) break; if (!value) return c.error(net()); c.enqueue(value); got += value.length; postMessage({ progress: got / PACKED }); } } c.close();
  } });
  const all = new Uint8Array(RAW), rd = packed.pipeThrough(new DecompressionStream('gzip')).getReader(); let o = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; all.set(value, o); o += value.length; }
  ort = await lib; Object.assign(ort.env.wasm, { numThreads: self.crossOriginIsolated ? Math.max(1, Math.min(threads, navigator.hardwareConcurrency || 1)) : 1, proxy: false, initTimeout: 12000, wasmBinary: await wasm }); if (!ort.env.wasm.wasmBinary) throw net();
  return ort.InferenceSession.create(all, { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false });
}
onmessage = async e => {
  const m = e.data; ready ||= load(m); if (m.warm) return void ready.catch(() => { });
  try {
    const session = await ready, N = m.size, d = m.data; postMessage({ running: true });
    const x = new Float32Array(3 * N * N), n = N * N;
    for (let i = 0; i < n; i++) { x[i] = d[i * 4] / 255 - .485; x[n + i] = d[i * 4 + 1] / 255 - .456; x[2 * n + i] = d[i * 4 + 2] / 255 - .406; }
    const r = (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }))[session.outputNames[0]].data, a = new Uint8ClampedArray(n * 4); let sum = 0;
    for (let i = 0; i < n; i++) { a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = 255; a[i * 4 + 3] = r[i] * 255; if (r[i] > .3) sum++; }
    postMessage({ mask: a, area: sum / n, threads: ort.env.wasm.numThreads }, [a.buffer]);
  } catch (err) { postMessage({ error: String(err?.message || err) }); }
};
