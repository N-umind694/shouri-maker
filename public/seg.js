// キャラクターの切り抜き。画像は端末の外に出ない。モデル: SkyTNT anime-segmentation (ISNet, Apache-2.0) を8bit化したもの
// 端末によって確保できるメモリが違うので、大きさ(size)と上限(pages, 1=64KB)を呼び出し側が決める
let ort, session, N;
async function load(pages) {
  globalThis.ortMaxPages = pages; ort = await import('./vendor/ort.mem.min.mjs');
  const all = new Uint8Array(44176481); let got = 0;
  for (let i = 0; i < 3; i++) {
    const r = await fetch(new URL(`./vendor/cut${i}.bin`, import.meta.url)).catch(() => null); if (!r?.ok) throw new Error('NET');
    const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read().catch(() => { throw new Error('NET'); }); if (done) break; all.set(value, got); got += value.length; postMessage({ progress: got / all.length }); }
  }
  ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.wasm.wasmPaths = { wasm: new URL('./vendor/ort-wasm-simd-threaded.wasm', import.meta.url).href };
  return ort.InferenceSession.create(all, { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false });
}
onmessage = async e => {
  try {
    const { data: d, size, pages } = e.data; N = size; session ||= await load(pages); postMessage({ running: true });
    const x = new Float32Array(3 * N * N), n = N * N;
    for (let i = 0; i < n; i++) { x[i] = d[i * 4] / 255 - .485; x[n + i] = d[i * 4 + 1] / 255 - .456; x[2 * n + i] = d[i * 4 + 2] / 255 - .406; }
    const r = (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }))[session.outputNames[0]].data, m = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) { m[i * 4] = m[i * 4 + 1] = m[i * 4 + 2] = 255; m[i * 4 + 3] = r[i] * 255; }
    postMessage({ mask: m }, [m.buffer]);
  } catch (err) { postMessage({ error: String(err?.message || err) }); }
};
