import * as MB from './vendor/mediabunny.min.mjs';
import { Renderer, W, H, FPS, HIT, canvas, cover } from './render.js';
const $ = id => document.getElementById(id), all = q => [...document.querySelectorAll(q)];
const view = $('view'), vx = view.getContext('2d'), R = new Renderer();
const layer = (src, range, o = {}) => ({ id: Math.random().toString(36).slice(2, 8), type: 'ink', src, range, on: true, x: 0, y: 0, s: 100, r: 0, o: 100, fh: false, fv: false, ...o });
const CHAR = () => ({ id: 'char', type: 'char', on: true });
const START = () => ({
  name: '', call: 'WIN', l1: '', l2: '', winner: 'left', sl: 1, sr: 0, pct: 100, dur: 8, titleEnd: 2.07,
  left: { z: 1, x: 50, y: 50 }, right: { z: 1, x: 50, y: 50 }, trimL: 0, trimR: 0, clips: null, red: 2, power: 100, shake: 100, hx: 50, hy: 50, glow: true, showUI: true, grow: 0, place: 'split',
  bg: 'frame', bgColor: '#be0f22', layers: [layer('ink3', 'left'), CHAR(), layer('ink3', 'right')], volB: 100, volV: 100, volE: 100, voiceAt: 0
});
let S = START(), A = { inks: {} }, B = {}, sel, tab = 't-edit', frames = [], pos = 239, playing = null, hist = [], fixing = false, mhist = [], busy = false, out = null, loadId = 0;
R.A = A; R.S = S;
const mode = () => tab === 't-layer' ? (fixing ? 'cut' : 'layer') : tab === 't-more' && $('d-hit').open ? 'hit' : tab;
const work = t => { $('go').textContent = t || 'MP4を書き出す'; };
const say = t => { $('msg').hidden = !t; $('msg').textContent = t || ''; };
const img = blob => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('画像を読み込めませんでした')); i.src = URL.createObjectURL(blob); });

// ---- 保存（この端末のブラウザ内） ----
const db = new Promise(ok => { try { const r = indexedDB.open('victory-maker-public', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
const idb = async (m, ...a) => { const d = await db; if (!d) return; return new Promise(ok => { try { const q = d.transaction('s', m === 'get' ? 'readonly' : 'readwrite').objectStore('s')[m](...a); q.onsuccess = () => ok(q.result); q.onerror = () => ok(); } catch { ok(); } }); };
let st; const store = () => { clearTimeout(st); st = setTimeout(() => idb('put', { S, B }, 'now'), 700); };

// ---- 変更と取り消し ----
let last = JSON.stringify(S), ht;
function changed(what = 'pic') {
  if (what === 'icon' || what === 'ui') { R.ui = null; R.win = null; } else if (what === 'pic') R.dirty(); else if (what === 'mask') { R.char = null; R.dirty(); }
  clearTimeout(ht); if (!drag) ht = setTimeout(commit, 350); store(); draw();
}
function commit() { const j = JSON.stringify(S); if (j !== last) { hist.push(last); if (hist.length > 60) hist.shift(); last = j; $('undo').disabled = false; } }
$('undo').onclick = async () => { commit(); if (!hist.length) return; const a = S; last = hist.pop(); S = R.S = JSON.parse(last); $('undo').disabled = !hist.length; R.char = null; R.dirty(); sync(); store(); if (['dur', 'trimL', 'trimR', 'clips'].some(k => JSON.stringify(a[k]) !== JSON.stringify(S[k]))) await loadMotion(); draw(); };

// ---- 設定項目 ----
const range = (k, name, min, max, step, unit, what, get = () => S) => ({ k, name, min, max, step, unit, what, get });
const Rs = {
  'c-clip': [range('sp', '速さ', .25, 4, .05, '倍', 'motion', () => clip())],
  'c-len': [range('len', '使う長さ', .5, 17, .1, '秒', 'len', () => len)],
  'c-split': [range('at', '分ける位置', 0, 1, .001, '', 'at', () => cutAt)],
  'c-trim': [range('trimL', '左', 0, 60, 1, 'px', 'motion'), range('trimR', '右', 0, 60, 1, 'px', 'motion')],
  'c-score': [range('sl', '左のスコア', 0, 9, 1, '', 'ui'), range('sr', '右のスコア', 0, 9, 1, '', 'ui'), range('pct', '左の勝率', 0, 100, 1, '%', 'ui')],
  'c-layer': [range('x', '横位置', -100, 100, 1, '%', 'pic', cur), range('y', '縦位置', -100, 100, 1, '%', 'pic', cur), range('s', '大きさ', 20, 300, 1, '%', 'pic', cur), range('r', '回転', -180, 180, 1, '°', 'pic', cur), range('o', '濃さ', 0, 100, 1, '%', 'pic', cur)],
  'c-hit': [range('red', '赤黒のコマ数', 0, 5, 1, '', 'pic'), range('power', '寄りの強さ', 0, 160, 5, '%', 'pic'), range('shake', '揺れの強さ', 0, 200, 5, '%', 'pic'), range('titleEnd', '冒頭の文字', .5, 6, .1, '秒', 'none')],
  'c-snd': [range('volB', 'BGMの音量', 0, 100, 5, '%', 'snd'), range('volV', '声の音量', 0, 200, 5, '%', 'snd'), range('voiceAt', '声の開始', 0, 15, .1, '秒', 'snd'), range('volE', '効果音の音量', 0, 200, 5, '%', 'snd')]
};
for (const k of ['left', 'right']) Rs['c-' + k] = [range('z', '拡大', 1, 5, .02, '倍', 'icon', () => S[k]), range('x', '横', 0, 100, .5, '%', 'icon', () => S[k]), range('y', '縦', 0, 100, .5, '%', 'icon', () => S[k])];
const cutAt = { at: .5 };
const len = { get len() { const c = clip(); return c ? c.b - c.a : 5; }, set len(v) { len.v = v; } };
function cur() { return S.layers.find(l => l.id === sel && l.type === 'ink'); }
let mt; function reload() { clearTimeout(mt); mt = setTimeout(() => loadMotion().catch(() => { }), 500); changed('x'); }
for (const [box, list] of Object.entries(Rs)) for (const r of list) {
  const l = document.createElement('label'); l.className = 'r'; l.innerHTML = `<span>${r.name}</span><input type="range" id="${box}-${r.k}" min="${r.min}" max="${r.max}" step="${r.step}"><output></output>`; $(box).append(l);
  r.el = l.children[1]; r.o = l.children[2];
  r.show = () => { const t = r.get(); if (!t) return; r.el.value = t[r.k]; r.o.textContent = +(+t[r.k]).toFixed(2) + r.unit; };
  r.el.oninput = () => { const t = r.get(); if (!t) return; t[r.k] = +r.el.value; r.show(); if (r.what === 'motion' || r.what === 'dur') { reload(); if (r.k === 'sp') clipList(); } else if (r.what === 'len') setLen(len.v); else if (r.what === 'at') showCut(); else changed(r.what); };
}
for (const [k, n, m] of [['name', '1行目（勝者の名前）', 60], ['call', '2行目', 20], ['l1', 'セリフ1行目', 40], ['l2', 'セリフ2行目', 40]]) {
  const l = document.createElement('label'); l.className = 't'; l.textContent = n; const i = document.createElement('input'); i.id = 'i-' + k; i.maxLength = m; i.placeholder = { name: 'CHARACTER NAME', l1: 'セリフを入力' }[k] || ''; l.append(i); $('c-text').append(l);
  i.oninput = () => { S[k] = i.value; fonts().then(() => changed('ui')); changed('ui'); if (k === 'name' || k === 'call') { if (pos > S.titleEnd * FPS - 8) seek(20); } else seek(R.total() - 1); };
}
const choice = (box, k, what) => all(`#${box} button[data-v]`).forEach(b => b.onclick = () => { S[k] = b.dataset.v; sync(); changed(what); });
choice('winner', 'winner', 'ui'); choice('bg', 'bg', 'pic');
$('bgColor').oninput = e => { S.bgColor = e.target.value; S.bg = 'color'; sync(); changed(); };
for (const k of ['glow', 'showUI']) $(k).onchange = e => { S[k] = e.target.checked; changed(); };

// ---- 素材 ----
const SRC = [['motion', '勝利モーション動画', 'video/*'], ['left', '左のアイコン', 'image/*'], ['right', '右のアイコン', 'image/*']], SND = [['bgm', 'BGM'], ['voice', '声'], ['se', '効果音']];
function srcRow(box, k, name, accept, del) {
  const d = document.createElement('div'); d.className = 'src'; d.innerHTML = `<div><b>${name}</b><span id="n-${k}"></span></div><div class="row" style="margin:0"><label class="file">選ぶ<input type="file" id="f-${k}" accept="${accept}"></label>${del ? `<button id="d-${k}">外す</button>` : ''}</div>`; $(box).append(d);
  $('f-' + k).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { await put(k, f, f.name, true); } catch (err) { say(err.message); } };
  if (del) $('d-' + k).onclick = () => { delete B[k]; delete A[k]; sync(); stopPlay(); store(); };
}
SRC.forEach(s => srcRow(s[0] === 'motion' ? 'src-v' : 'src-i', ...s)); SND.forEach(s => srcRow('snds', ...s, 'audio/*,video/mp4,video/quicktime,.m4a,.mp3,.wav', true));
async function put(k, blob, name, user) {
  const old = B[k]; B[k] = { blob, name };
  try {
    if (k === 'motion') { if (user) { S.trimL = S.trimR = 0; S.clips = null; B.mask = null; masks.clear(); maskKey = null; R.setMask(null); mhist = []; needle = 0; fixing = false; } await loadMotion(); if (user) { show('t-edit'); say(''); playPart(); } }
    else if (k === 'left' || k === 'right') { A[k] = await img(blob); if (user) { S[k] = { z: 1, x: 50, y: 50 }; seek(R.total() - 1); } changed('icon'); }
    else A[k] = await decodeAudio(blob);
  } catch (e) { B[k] = old; if (k === 'motion' && !old) { delete B[k]; blank(); sync(); draw(); } throw e; }
  sync(); store();
}
async function addInk(id, blob, name) { A.inks[id] = { img: await img(blob), name }; B[id] = { blob, name, ink: true }; R.forgetInk(id); }
const addInks = async e => {
  let id; for (const f of [...e.target.files]) try { id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); await addInk(id, f, f.name); } catch (err) { say(err.message); id = null; }
  if (id) useInk(id);
};
let actx; const ac = () => actx ||= new (window.AudioContext || window.webkitAudioContext)();
async function decodeAudio(blob) { try { return await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await blob.arrayBuffer()); } catch { throw new Error('この音声は読み込めませんでした。m4a、mp3、wavを使ってください'); } }

async function openMotion() {
  const input = new MB.Input({ source: new MB.BlobSource(B.motion.blob), formats: MB.ALL_FORMATS }), t = await input.getPrimaryVideoTrack().catch(() => null);
  if (!t) throw new Error('動画として読み込めませんでした。MP4かMOVを選んでください'); if (!await t.canDecode()) throw new Error('この動画の形式は、お使いのブラウザで開けません。H.264のMP4を使ってください');
  return { t, first: await t.getFirstTimestamp(), end: await t.computeDuration() };
}
function paint(x, s, w, h) {                                     // 左右を削り、16:9に合わせて中央を使う
  const iw = s.displayWidth, ih = s.displayHeight; let sx = S.trimL, sw = iw - S.trimL - S.trimR, sh = ih, sy = 0;
  if (sw / sh > W / H) { const k = sh * W / H; sx += (sw - k) / 2; sw = k; } else { const k = sw * H / W; sy = (sh - k) / 2; sh = k; }
  x.imageSmoothingQuality = 'high'; s.draw(x, sx, sy, sw, sh, 0, 0, w, h);
}
// ---- 動画の編集：使う部分（clips）を並べたものが、演出の前半になる。a・bは元動画の秒 ----
let srcEnd = 0, needle = 0, csel, thumbs = [], vid = null, srcView = true, stripId = 0; const masks = new Map(), F = 1 / FPS;
const fitDur = () => { if (S.clips) S.dur = Math.min(20, Math.max(8, Math.ceil((S.clips.reduce((t, c) => t + nf(c), 0) + 73) / FPS * 2) / 2)); };
const nf = c => Math.max(1, Math.round((c.b - c.a) / c.sp * FPS)), clip = () => S.clips?.find(c => c.id === csel) || S.clips?.[0], room = () => R.total() - 72;
const newClip = (a, b, sp = 1) => ({ id: Math.random().toString(36).slice(2, 8), a, b, sp });
const plan = (m, n) => S.clips.flatMap(c => Array.from({ length: nf(c) }, (_, i) => m.first + Math.min(c.a + (i + .25) * c.sp / FPS, c.b - F * .5, srcEnd - .001))).slice(0, n);
async function loadMotion() {
  if (!B.motion) return; const id = ++loadId; $('go').disabled = $('play').disabled = true; work('読み込み中'); stopPlay();
  try {
    const m = await openMotion(); if (id !== loadId) return; srcEnd = m.end - m.first;
    if (!S.clips) { S.clips = [newClip(0, srcEnd > 5.65 ? 5 : srcEnd)]; fitDur(); last = JSON.stringify(S); }
    if (vid?.blob !== B.motion.blob) openStrip(m);
    const n = S.clips.reduce((t, c) => t + nf(c), 0), oldN = R.n; R.n = n; const hit = R.hit(), ts = plan(m, hit), sink = new MB.VideoSampleSink(m.t), fr = []; let i = 0;
    for await (const s of sink.samplesAtTimestamps(ts)) {
      if (id !== loadId) { s?.close(); return; }
      if (s) { const c = canvas(480, 270); paint(c.getContext('2d'), s, 480, 270); fr.push(c); if (i === hit - 1) { const l = canvas(); paint(l.getContext('2d'), s, W, H); R.setLast(l); } s.close(); } else if (fr.length) fr.push(fr[fr.length - 1]);
      if (++i % 15 === 0) work(`読み込み中 ${Math.round(i / hit * 100)}%`);
    }
    // 最後のコマが変わると、前の切り抜きは形が合わない。コマごとに覚えておき、合うものだけ使う
    const key = [Math.round((ts[hit - 1] - m.first) * FPS), S.trimL, S.trimR].join(); let note = '';
    if (B.mask && R.mask && !B.mask.key) { B.mask.key = key; masks.set(key, R.mask); }
    if (key !== maskKey || (B.mask && B.mask.key !== key)) { const k = masks.get(key) || null; maskKey = key; if (R.mask !== k) { const had = R.mask; R.mask = k; mhist = []; $('mundo').disabled = true; saveMask(); if (had && !k) note = ''; } }
    frames = fr; work(); cutState(); if (tab === 't-layer') autoCut(); $('seek').max = R.total() - 1; if (!vid || oldN === 0 || pos >= R.total()) pos = R.total() - 1; $('go').disabled = $('play').disabled = false; if (tab === 't-edit') clipList(); if (mode() === 'layer') sync(); seek(pos);
  } catch (e) { if (id === loadId) { work(); say(e.message); if (frames.length) $('go').disabled = $('play').disabled = false; } throw e; }
}
let maskKey;
async function openStrip(m) {                                    // 帯に並べる小さな絵と、位置を探すための再生用動画
  const id = ++stripId; if (vid) { vid.v.pause(); URL.revokeObjectURL(vid.v.src); } const v = document.createElement('video'); v.playsInline = v.muted = true; v.preload = 'auto'; v.src = URL.createObjectURL(B.motion.blob); vid = { v, blob: B.motion.blob }; thumbs = [];
  v.onseeked = v.onloadeddata = () => { if (id === stripId) draw(); }; v.onended = () => stopSrc(); needle = Math.min(needle, srcEnd); goNeedle(needle);
  const N = 14, ts = Array.from({ length: N }, (_, i) => m.first + (i + .5) / N * srcEnd);
  try { for await (const s of new MB.VideoSampleSink(m.t).samplesAtTimestamps(ts)) { if (id !== stripId) { s?.close(); return; } const c = canvas(128, 72); if (s) { paint(c.getContext('2d'), s, 128, 72); s.close(); } thumbs.push(c); drawStrip(); } } catch { }
  if (tab === 't-edit') clipList();
}
function goNeedle(t) { needle = Math.max(0, Math.min(srcEnd - F, Math.round(t * FPS) / FPS)); srcView = true; if (vid && !vid.on) vid.v.currentTime = needle + F * .3; drawStrip(); draw(); }
const pad = 6, sx = (t, w) => pad + t / srcEnd * (w - pad * 2);
function drawStrip() {                                           // 元動画の帯。赤い枠が、使うところ
  const c = $('strip'), w = c.clientWidth, h = 84, q = Math.min(3, devicePixelRatio || 1); if (!w || !srcEnd) return; c.width = w * q; c.height = h * q; const x = c.getContext('2d'); x.scale(q, q); x.fillStyle = '#222'; x.fillRect(0, 0, w, h);
  const X = t => sx(t, w), tw = (w - pad * 2) / 14, sw = Math.min(128, 72 * tw / 68); thumbs.forEach((t, i) => x.drawImage(t, (128 - sw) / 2, 0, sw, 72, pad + i * tw, 8, tw + .5, 68));
  x.fillStyle = 'rgba(20,16,17,.72)'; const cs = [...(S.clips || [])].sort((a, b) => a.a - b.a), s = clip(); let p = 0; for (const k of cs) { if (k.a > p) x.fillRect(X(p), 8, X(k.a) - X(p), 68); p = Math.max(p, k.b); } if (p < srcEnd) x.fillRect(X(p), 8, X(srcEnd) - X(p), 68);
  for (const k of cs) if (k !== s) { x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(X(k.a) + 1, 9, X(k.b) - X(k.a) - 2, 66); }
  if (s) { x.strokeStyle = '#e0182e'; x.lineWidth = 6; x.strokeRect(X(s.a), 5, Math.max(8, X(s.b) - X(s.a)), h - 10); }
  if (vid?.on || $('d-split').open) { x.fillStyle = '#fff'; x.fillRect(X(needle) - 1.5, 2, 3, h - 4); }
}
// 枠を動かす。長さは変わらない
let grip = null; const stripT = e => { const b = $('strip').getBoundingClientRect(); return (e.clientX - b.left - pad) / (b.width - pad * 2) * srcEnd; };
function moveTo(a) { const s = clip(), l = s.b - s.a; s.a = Math.max(0, Math.min(srcEnd - l, Math.round(a * FPS) / FPS)); s.b = s.a + l; goNeedle(s.a); useText(); }
$('strip').onpointerdown = e => { if (!srcEnd || busy) return; stopSrc(); stopPlay(); const t = stripT(e), s = clip(), m = 12 / $('strip').clientWidth * srcEnd; if (t < s.a - m || t > s.b + m) moveTo(t - (s.b - s.a) / 2); grip = t - s.a; $('strip').setPointerCapture(e.pointerId); };
$('strip').onpointermove = e => { if (grip !== null) moveTo(stripT(e) - grip); };
$('strip').onpointerup = $('strip').onpointercancel = () => { if (grip === null) return; grip = null; edited(); playPart(); };
$('strip').onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d && srcEnd) { e.preventDefault(); stopSrc(); moveTo(clip().a + d * (e.shiftKey ? 1 : F)); edited(); } };
const edited = () => { fitDur(); clipList(); reload(); commit(); };
function setLen(v) { stopSrc(); const s = clip(); s.b = Math.min(srcEnd, s.a + v); s.a = Math.max(0, s.b - v); fitDur(); goNeedle(s.b - F); useText(); reload(); }
function useText() { const s = clip(); if (!s) return; const l = s.b - s.a, free = srcEnd - l > .05; $('use').textContent = `${s.a.toFixed(1)}秒 〜 ${s.b.toFixed(1)}秒 を使います`; $('how').textContent = free ? `赤い枠を左右に動かしてください。${+l.toFixed(1)}秒のまま動きます。` : '動画が短いので全部使っています。下の「使う長さ」を短くすると、枠を動かせます。'; $('strip').setAttribute('aria-valuetext', $('use').textContent); }
function cutT() { const s = clip(); return Math.round((s.a + (s.b - s.a) * cutAt.at) * FPS) / FPS; }
function showCut() { stopSrc(); goNeedle(cutT()); Rs['c-split'][0].o.textContent = needle.toFixed(1) + '秒'; }
$('d-split').ontoggle = () => { if ($('d-split').open) showCut(); else drawStrip(); };
$('e-split').onclick = () => { stopSrc(); const c = clip(), t = cutT(); if (t <= c.a || t >= c.b) return; const n = newClip(t, c.b, c.sp); c.b = t; S.clips.splice(S.clips.indexOf(c) + 1, 0, n); csel = n.id; cutAt.at = .5; edited(); };
function clipList() {
  if (!S.clips) return; csel = clip().id; const ol = $('clips'); ol.textContent = '';
  S.clips.forEach((c, i) => {
    const li = document.createElement('li'); li.className = c.id === csel ? 'sel' : ''; li.innerHTML = '<canvas width="128" height="72"></canvas><button class="nm"></button><button>↑</button><button>↓</button><button>削除</button>'; const [cv, nm, up, dn, del] = li.children, L = `${i + 1}つ目`;
    nm.textContent = `${c.a.toFixed(1)}〜${c.b.toFixed(1)}秒${c.sp !== 1 ? `・${c.sp}倍速` : ''}`; up.ariaLabel = L + 'を前へ'; dn.ariaLabel = L + 'を後ろへ'; del.ariaLabel = L + 'を削除'; up.disabled = !i; dn.disabled = i === S.clips.length - 1; del.disabled = S.clips.length < 2;
    const t = thumbs[Math.min(13, Math.floor((c.a + c.b) / 2 / srcEnd * 14))]; if (t) cv.getContext('2d').drawImage(t, 0, 0);
    nm.onclick = cv.onclick = () => { stopSrc(); csel = c.id; goNeedle(c.a); clipList(); }; const mv = d => { S.clips.splice(i, 1); S.clips.splice(i + d, 0, c); edited(); }; up.onclick = () => mv(-1); dn.onclick = () => mv(1);
    del.onclick = () => { S.clips.splice(i, 1); edited(); }; ol.append(li);
  });
  const l = Rs['c-len'][0]; l.el.max = Math.min(17, Math.ceil(srcEnd * 10) / 10); l.show(); Rs['c-clip'][0].show(); Rs['c-split'][0].o.textContent = cutT().toFixed(1) + '秒'; useText(); drawStrip();
}
function playPart() {                                            // 指を離したら、選んだところを1回見せて最後の絵で止める
  if (!vid || !S.clips) return; const s = clip(), me = vid; srcView = true; me.v.currentTime = s.a; me.v.playbackRate = s.sp; me.on = true; me.v.play().catch(() => stopSrc());
  const step = () => { if (!me.on || me !== vid) return; if (me.v.currentTime >= s.b - F) return stopSrc(s.b - F); needle = Math.max(s.a, me.v.currentTime); drawStrip(); paintView(); requestAnimationFrame(step); }; requestAnimationFrame(step);
}
function stopSrc(t) { if (!vid?.on) return; vid.on = false; vid.v.pause(); goNeedle(t ?? vid.v.currentTime); }
new ResizeObserver(() => drawStrip()).observe($('strip'));

// ---- プレビュー ----
let raf; function draw() { cancelAnimationFrame(raf); raf = requestAnimationFrame(paintView); }
function paintView() {
  $('time').textContent = (pos / FPS).toFixed(2) + '秒'; $('seek').value = pos;
  vx.setTransform(1, 0, 0, 1, 0, 0); if (!R.base) return;
  if (tab === 't-edit' && srcView && !playing && vid?.v.readyState >= 2) {
    const v = vid.v; paint(vx, { displayWidth: v.videoWidth, displayHeight: v.videoHeight, draw: (x, ...a) => x.drawImage(v, ...a) }, 960, 540); $('time').textContent = '元動画'; return;
  }
  if (mode() === 'cut' && !playing) {
    vx.fillStyle = '#17b45c'; vx.fillRect(0, 0, 960, 540); const c = R.mask ? (stroke ? quick() : R.getChar()) : R.base; vx.drawImage(c, 0, 0, 960, 540); return;
  }
  scr ||= canvas(); const x = scr.getContext('2d'); R.drawFrame(x, pos, B.motion ? frames[Math.min(pos, frames.length - 1)] : pos < R.hit() ? demo(pos) : null); vx.drawImage(scr, 0, 0, 960, 540);
  if (mode() === 'hit' && !playing) { const X = S.hx * 9.6, Y = S.hy * 5.4; for (const [c, w] of [['#fff', 6], ['#be0f22', 3]]) { vx.strokeStyle = c; vx.lineWidth = w; vx.beginPath(); vx.arc(X, Y, 18, 0, 7); vx.moveTo(X - 30, Y); vx.lineTo(X + 30, Y); vx.moveTo(X, Y - 30); vx.lineTo(X, Y + 30); vx.stroke(); } }
}
let scr, qk; function quick() { qk ||= canvas(); const x = qk.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(R.mask, 0, 0); x.globalCompositeOperation = 'source-in'; x.drawImage(R.base, 0, 0); return qk; }
function seek(i) { pos = Math.max(0, Math.min(R.total() - 1, Math.round(i))); draw(); }
$('seek').oninput = e => { stopPlay(); stopSrc(); srcView = false; seek(+e.target.value); };
const parts = () => [['bgm', S.volB, 0], ['voice', S.volV, S.voiceAt], ['se', S.volE, 0]].filter(p => A[p[0]] && p[1] > 0);
function play1(c, dest, from, at) { for (const [k, v, t] of parts()) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = A[k]; g.gain.value = v / 100; s.connect(g).connect(dest); const o = from - t; if (o < A[k].duration) s.start(at + Math.max(0, -o), Math.max(0, o)); (play1.on ||= []).push(s); } }
$('play').onclick = async () => {
  stopSrc(); if (playing) return stopPlay(); srcView = false; if (pos >= R.total() - 1) pos = 0; const c = ac(); if (c.state !== 'running') c.resume().catch(() => {});
  for (let j = 0; j < S.red; j++) R.red(j); R.final(); if (S.showUI && !R.ui) R.buildUI();       // 重い処理を先に済ませて、再生を止めない
  const from = pos / FPS, t0 = c.currentTime + .06, p0 = performance.now() + 60, me = playing = {}; play1.on = []; play1(c, c.destination, from, t0); $('play').textContent = '停止';
  const step = () => { if (playing !== me) return; const t = from + Math.max(0, (performance.now() - p0) / 1000), i = Math.floor(t * FPS); if (i >= R.total()) { pos = R.total() - 1; stopPlay(); return draw(); } pos = i; paintView(); requestAnimationFrame(step); }; step();
};
function stopPlay() { if (!playing) return; playing = null; (play1.on || []).forEach(s => { try { s.stop(); } catch { } }); $('play').textContent = '再生'; draw(); }

// ---- プレビュー上の操作 ----
let stroke = null, drag = null, adding = false, moved = false; const at = e => { const b = view.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * W, (e.clientY - b.top) / b.height * H]; };
const sharpMask = () => R.mask.getContext('2d');
function dab(a, b) { const x = sharpMask(); x.globalCompositeOperation = adding ? 'source-over' : 'destination-out'; x.strokeStyle = '#fff'; x.lineWidth = 60; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(...a); x.lineTo(b[0] + .01, b[1]); x.stroke(); x.globalCompositeOperation = 'source-over'; }
function fill([X, Y]) {                                          // 押した所とつながった、似た色の範囲をまとめて消す・戻す
  const w = 800, h = 450, c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(R.base, 0, 0, w, h); const p = x.getImageData(0, 0, w, h).data;
  x.clearRect(0, 0, w, h); x.drawImage(R.mask, 0, 0, w, h); const m = x.getImageData(0, 0, w, h).data, on = new Uint8Array(w * h), i0 = Math.min(h - 1, Math.max(0, Y >> 1)) * w + Math.min(w - 1, Math.max(0, X >> 1)), st = [i0], s = [0, 0, 0]; let n = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const j = (i0 + dy * w + dx) * 4; if (j >= 0 && j < p.length) { n++; for (let k = 0; k < 3; k++) s[k] += p[j + k]; } } for (let k = 0; k < 3; k++) s[k] /= n;
  const ok = i => (m[i * 4 + 3] < 72) === adding && Math.abs(p[i * 4] - s[0]) + Math.abs(p[i * 4 + 1] - s[1]) + Math.abs(p[i * 4 + 2] - s[2]) < 95; on[i0] = 1;
  while (st.length) { const i = st.pop(), a = i % w; for (const j of [a ? i - 1 : -1, a < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !on[j] && ok(j)) { on[j] = 1; st.push(j); } }
  const d = x.createImageData(w, h); for (let i = 0; i < w * h; i++) if (on[i]) d.data[i * 4 + 3] = 255; x.putImageData(d, 0, 0);
  const y = R.mask.getContext('2d'); y.globalCompositeOperation = adding ? 'source-over' : 'destination-out'; for (const [a, b] of [[0, 0], [-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, 2], [-2, 2], [2, -2]]) y.drawImage(c, a, b, W, H); y.globalCompositeOperation = 'source-over';   // 網点や縁の残りも少し広げて取る
}
const copyMask = () => { const c = canvas(); c.getContext('2d').drawImage(R.mask, 0, 0); return c; };
view.onpointerdown = e => {
  if (playing) return; const p = at(e);
  if (mode() === 'cut' && R.mask) { mhist.push(copyMask()); if (mhist.length > 8) mhist.shift(); $('mundo').disabled = false; adding = R.mask.getContext('2d').getImageData(Math.max(0, Math.min(W - 1, p[0])), Math.max(0, Math.min(H - 1, p[1])), 1, 1).data[3] < 72; stroke = p; moved = false; }
  else if (mode() === 'hit') { S.hx = Math.round(p[0] / W * 100); S.hy = Math.round(p[1] / H * 100); drag = { hit: 1 }; changed(); }
  else if (mode() === 'layer' && cur()) { if (pos < R.hit() + HIT) seek(R.total() - 1); drag = { p, x: cur().x, y: cur().y }; }
  if (stroke || drag) { view.setPointerCapture(e.pointerId); e.preventDefault(); }
};
view.onpointermove = e => { const p = at(e); if (stroke) { if (!moved && Math.hypot(p[0] - stroke[0], p[1] - stroke[1]) < 40) return; moved = true; dab(stroke, p); stroke = p; draw(); } else if (drag?.hit) { S.hx = Math.max(0, Math.min(100, Math.round(p[0] / W * 100))); S.hy = Math.max(0, Math.min(100, Math.round(p[1] / H * 100))); changed(); } else if (drag) { const l = cur(); l.x = Math.round(drag.x + (p[0] - drag.p[0]) / W * 100); l.y = Math.round(drag.y + (p[1] - drag.p[1]) / H * 100); Rs['c-layer'].forEach(r => r.show()); changed(); } };
view.onpointerup = view.onpointercancel = () => { if (stroke) { if (!moved) fill(stroke); stroke = null; saveMask(); } if (drag) { drag = null; commit(); } };
function setMask(c) { R.setMask(c); saveMask(); }
function saveMask() { if (R.mask) masks.set(maskKey, R.mask); R.char = null; R.dirty(); draw(); R.mask ? R.mask.toBlob(b => { B.mask = { blob: b, key: maskKey }; store(); }) : (B.mask = null, store()); }
$('mundo').onclick = () => { const m = mhist.pop(); if (m) setMask(m); $('mundo').disabled = !mhist.length; };
$('fix').onclick = () => { fixing = true; stopPlay(); sync(); draw(); }; $('fixend').onclick = () => { fixing = false; toEnd(); sync(); draw(); };

// ---- 自動切り抜き ----
const flag = v => { try { return v === undefined ? localStorage.getItem('cutting') : v ? localStorage.setItem('cutting', '1') : localStorage.removeItem('cutting'); } catch { return null; } };
function cutState(t) {
  const ok = !!R.mask && !!B.motion; $('auto').hidden = ok || !B.motion || cutting; $('fix').hidden = !ok || fixing; $('fixp').hidden = !fixing;
  if (!cutting) $('auton').textContent = t || (ok ? 'できています。' : B.motion ? cutNote || 'これから自動で切り抜きます。' : '動画を選ぶと、自動で切り抜きます。');
}
let worker, cutting = false, cutNote = '';
const needCut = () => B.motion && R.base && !R.mask && !cutting && !busy && !$('go').disabled;
function autoCut() { if (!needCut() || cutNote) return; if (flag()) { cutNote = '前回、切り抜きの途中で止まりました。もう一度試すときは下を押してください。'; return cutState(); } cut(); }
$('auto').onclick = () => { cutNote = ''; cut(); };
function plug(d, n) {                                            // キャラの内側に開いた小さな穴を埋める
  const seen = new Uint8Array(n * n), hole = i => d[i * 4 + 3] < 90;
  for (let i = 0; i < n * n; i++) {
    if (seen[i] || !hole(i)) continue; const r = [i]; let out = false; seen[i] = 1;
    for (let k = 0; k < r.length; k++) { const j = r[k], a = j % n; if (!a || a === n - 1 || j < n || j >= n * n - n) { out = true; } for (const q of [a ? j - 1 : -1, a < n - 1 ? j + 1 : -1, j - n, j + n]) if (q >= 0 && q < n * n && !seen[q] && hole(q)) { seen[q] = 1; r.push(q); } }
    if (!out && r.length < n * n * .012) for (const j of r) { d[j * 4 + 3] = 255; for (const q of [j - 1, j + 1, j - n, j + n, j - 2, j + 2, j - 2 * n, j + 2 * n]) if (d[q * 4 + 3] !== undefined) d[q * 4 + 3] = Math.max(d[q * 4 + 3], 200); }
  }
}
async function cut() {                                           // 最後の絵からキャラを抜く。終わるまで待てるよう、結果を返す
  if (!needCut()) return; cutting = busy = true; cutNote = ''; flag(1); $('go').disabled = $('play').disabled = true; $('auton').textContent = '準備しています'; cutState(); const key = maskKey; let err;
  const c = canvas(1024, 1024), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(R.last, 0, 0, 1024, 1024);
  try {
    const data = await new Promise((ok, no) => {
      worker ||= new Worker(new URL('./seg.js', import.meta.url), { type: 'module' }); worker.onerror = () => { worker = null; no(new Error('起動できませんでした')); };
      worker.onmessage = ({ data: d }) => { if (d.progress) { const p = Math.round(d.progress * 100); $('auton').textContent = `準備しています ${p}%（最初の1回だけ）`; work(`準備中 ${p}%`); } if (d.running) { $('auton').textContent = '切り抜いています。少しお待ちください'; work('切り抜き中'); } if (d.error) no(new Error(d.error)); if (d.mask) ok(d.mask); };
      worker.postMessage(x.getImageData(0, 0, 1024, 1024).data);
    });
    if (key === maskKey) { plug(data, 1024); x.putImageData(new ImageData(data, 1024, 1024), 0, 0); const m = canvas(), y = m.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, W, H); S.layers.find(l => l.type === 'char').on = true; mhist = []; $('mundo').disabled = true; setMask(m); }
  } catch (e) { console.error(e); err = cutNote = 'この端末では自動で切り抜けませんでした。墨はすべてキャラの前に出ます。'; }
  cutting = busy = false; flag(0); $('go').disabled = $('play').disabled = false; work(); cutState(); sync(); draw(); if (key !== maskKey && !err) autoCut();
}
$('f-mask').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const c = cover(await img(f)), d = c.getContext('2d').getImageData(0, 0, W, H).data; let t = 0; for (let i = 3; i < d.length; i += 400) if (d[i] < 128) t++; if (!t) throw new Error('透明な部分がない画像です。背景が透明なPNGを選んでください'); if (R.mask) { mhist.push(copyMask()); $('mundo').disabled = false; } setMask(c); cutState(); say(''); } catch (err) { say(err.message); } };

// ---- レイヤー ----
function arrange(p, to) {
  S.place = p;
  const inks = S.layers.filter(l => l.type === 'ink'), b = cur() || inks[0], src = to || b?.src || Object.keys(A.inks)[0], base = b ? { x: b.x, y: b.y, s: b.s, r: b.r, o: b.o, fh: b.fh, fv: b.fv } : {}, L = r => layer(src, r, base);
  const flip = b?.fh, l = flip ? 'right' : 'left', r = flip ? 'left' : 'right';
  S.layers = { split: () => [L(l), CHAR(), L(r)], split2: () => [L(r), CHAR(), L(l)], back: () => [L('all'), CHAR()], front: () => [CHAR(), L('all')] }[p](); sel = S.layers.find(x => x.type === 'ink').id;
}
function inkGrid() {
  const g = $('inks'); g.textContent = ''; const used = new Set(S.layers.filter(l => l.type === 'ink' && l.on).map(l => l.src));
  for (const [k, v] of Object.entries(A.inks)) { const b = document.createElement('button'), c = canvas(160, 90); c.getContext('2d').drawImage(R.ink(k, 'all'), 0, 0, 160, 90); b.append(c); b.ariaLabel = v.name; b.ariaPressed = used.has(k); b.onclick = () => useInk(k); g.append(b); }
  const f = document.createElement('label'); f.className = 'file'; f.textContent = '画像を追加'; const i = document.createElement('input'); i.type = 'file'; i.id = 'f-ink'; i.accept = 'image/*'; i.multiple = true; i.onchange = addInks; f.append(i); g.append(f);
}
function useInk(k) { if (S.place) arrange(S.place, k); else { const l = cur(); if (l) l.src = k; } toEnd(); sync(); changed(); }
all('[data-p]').forEach(b => b.onclick = () => { arrange(b.dataset.p); toEnd(); sync(); changed(); });
const toEnd = () => { stopPlay(); if (pos < R.hit() + HIT) seek(R.total() - 1); };
const RN = { all: '全体', left: '左側', right: '右側', top: '上側', bottom: '下側' };
function list() {
  const ol = $('list'); ol.textContent = '';
  [...S.layers].reverse().forEach((l, k, a) => {
    const i = S.layers.indexOf(l), li = document.createElement('li'); li.className = l.id === sel ? 'sel' : '';
    const nm = l.type === 'char' ? 'キャラクター' : (A.inks[l.src]?.name || '素材なし') + '・' + RN[l.range];
    li.innerHTML = '<input type="checkbox"><canvas width="128" height="72"></canvas><button class="nm"></button><button>↑</button><button>↓</button>'; const [c, cv, n, up, dn] = li.children;
    n.textContent = nm; c.checked = l.on; c.ariaLabel = nm + 'を表示'; up.ariaLabel = nm + 'を手前へ'; dn.ariaLabel = nm + 'を奥へ'; up.disabled = k === 0; dn.disabled = k === a.length - 1; n.disabled = l.type === 'char'; if (n.disabled) n.style.opacity = 1;
    const im = l.type === 'char' ? R.getChar() : R.ink(l.src, l.range); if (im) cv.getContext('2d').drawImage(im, 0, 0, 128, 72);
    c.onchange = () => { l.on = c.checked; changed(); }; n.onclick = cv.onclick = () => { if (l.type === 'ink') { sel = l.id; sync(); } };
    const mv = d => { S.place = null; [S.layers[i], S.layers[i + d]] = [S.layers[i + d], S.layers[i]]; toEnd(); sync(); changed(); }; up.onclick = () => mv(1); dn.onclick = () => mv(-1); ol.append(li);
  });
}
$('l-src').onchange = e => { S.place = null; cur().src = e.target.value; sync(); changed(); }; $('l-range').onchange = e => { S.place = null; cur().range = e.target.value; sync(); changed(); };
$('l-fh').onclick = () => { cur().fh = !cur().fh; sync(); changed(); }; $('l-fv').onclick = () => { cur().fv = !cur().fv; sync(); changed(); };
$('l-dup').onclick = () => { S.place = null; const l = cur(), n = { ...l, id: layer().id }; S.layers.splice(S.layers.indexOf(l) + 1, 0, n); sel = n.id; sync(); changed(); };
$('l-del').onclick = () => { S.place = null; S.layers = S.layers.filter(l => l.id !== sel); sel = S.layers.find(l => l.type === 'ink')?.id; sync(); changed(); };
$('l-add').onclick = () => { S.place = null; const l = layer(Object.keys(A.inks)[0], 'all'); S.layers.push(l); sel = l.id; sync(); changed(); };

// ---- 画面の同期 ----
const TABS = [['t-edit', '動画'], ['t-text', '文字'], ['t-layer', '墨'], ['t-more', 'その他']];
$('tabs').innerHTML = TABS.map(t => `<button role="tab" id="b-${t[0]}" aria-controls="${t[0]}">${t[1]}</button>`).join('');
function show(t) { if (tab !== t && !busy && !$('go').disabled) say(''); stopSrc(); tab = t; srcView = true; fixing = false; if (t === 't-layer' || t === 't-text') toEnd(); sync(); draw(); if (t === 't-layer') autoCut(); }
TABS.forEach(t => $('b-' + t[0]).onclick = () => show(t[0]));
function sync() {
  if (!cur()) sel = S.layers.find(l => l.type === 'ink')?.id;
  TABS.forEach(t => { $(t[0]).hidden = t[0] !== tab; $('b-' + t[0]).ariaSelected = t[0] === tab; });
  Object.values(Rs).flat().forEach(r => r.show()); for (const k of ['name', 'call', 'l1', 'l2']) if ($('i-' + k).value !== S[k]) $('i-' + k).value = S[k];
  const press = (box, v) => all(`#${box} button[data-v]`).forEach(b => b.ariaPressed = b.dataset.v === v); press('winner', S.winner); press('bg', S.bg);
  $('bgColor').value = S.bgColor; $('glow').checked = S.glow; $('showUI').checked = S.showUI; for (const [k] of [...SRC, ...SND]) { $('n-' + k).textContent = B[k]?.name || 'なし'; if ($('d-' + k)) $('d-' + k).disabled = !B[k]; }
  view.classList.toggle('grab', mode() === 'cut' || mode() === 'hit' || (mode() === 'layer' && !!cur()));
  $('usebox').hidden = !B.motion; $('f-motion').parentElement.classList.toggle('main', !B.motion);
  if (tab === 't-edit' && S.clips && srcEnd) clipList();
  all('[data-p]').forEach(b => b.ariaPressed = b.dataset.p === S.place);
  if (tab === 't-layer') { if (!busy) cutState(); inkGrid(); list(); const l = cur(); $('ed').hidden = !l; $('l-src').textContent = ''; for (const [k, v] of Object.entries(A.inks)) $('l-src').add(new Option(v.name, k)); if (l) { $('l-src').value = l.src; $('l-range').value = l.range; $('l-fh').ariaPressed = l.fh; $('l-fv').ariaPressed = l.fv; } }
}

// ---- 書き出し ----
async function firstOk(kind, list, opt) { for (const c of list) try { if (await MB[kind](c, opt)) return c; } catch { } return null; }
// どのアプリでも同じ色で見えるよう、動画の標準形式（BT.709・限定レンジ）へ変換してから渡す
let yuv = true; const buf = new Uint8Array(W * H * 1.5);
function toFrame(x, i) {
  const o = { timestamp: Math.round(i / FPS * 1e6), duration: Math.round(1e6 / FPS) };
  if (yuv) try {
    const p = new Uint32Array(x.getImageData(0, 0, W, H).data.buffer), U = W * H, V = U + U / 4;
    for (let y = 0, k = 0, c = 0; y < H; y += 2) for (let X = 0; X < W; X += 2, c++) {
      let R = 0, G = 0, B = 0; k = y * W + X;
      for (const j of [k, k + 1, k + W, k + W + 1]) { const v = p[j], a = v & 255, b = v >> 8 & 255, d = v >> 16 & 255; buf[j] = 16.5 + .18259 * a + .61423 * b + .06201 * d; R += a; G += b; B += d; }
      buf[U + c] = 128.5 + (-.10064 * R - .33857 * G + .43922 * B) / 4; buf[V + c] = 128.5 + (.43922 * R - .39894 * G - .04027 * B) / 4;
    }
    return new VideoFrame(buf, { format: 'I420', codedWidth: W, codedHeight: H, ...o, colorSpace: { matrix: 'bt709', primaries: 'bt709', transfer: 'bt709', fullRange: false } });
  } catch { yuv = false; }
  return new VideoFrame(x.canvas, o);
}
async function push(v, x, i) { const s = new MB.VideoSample(toFrame(x, i)); await v.add(s); s.close(); }
async function render(onP) {
  await fonts(); const total = R.total(), hit = R.hit(), dur = total / FPS, cv = canvas(), x = cv.getContext('2d', { alpha: false, willReadFrequently: true });
  const vc = await firstOk('canEncodeVideo', ['avc', 'hevc', 'vp9', 'av1'], { width: W, height: H, bitrate: 14e6 }); if (!vc) throw new Error('このブラウザは動画の書き出しに対応していません。最新のChrome、Edge、Safariを使ってください');
  const o = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new MB.BufferTarget() }), v = new MB.VideoSampleSource({ codec: vc, bitrate: 14e6, keyFrameInterval: 1 }); o.addVideoTrack(v, { frameRate: FPS });
  const p = parts(); let copy, asrc, mix, note = '';
  if (p.length === 1 && p[0][0] === 'bgm' && S.volB === 100) { const t = await new MB.Input({ source: new MB.BlobSource(B.bgm.blob), formats: MB.ALL_FORMATS }).getPrimaryAudioTrack().catch(() => null); if (t && await t.getCodec() === 'aac') copy = t; }
  if (copy) { asrc = new MB.EncodedAudioPacketSource('aac'); o.addAudioTrack(asrc); note = '音は元データのまま'; }
  else if (p.length) {
    const c = new OfflineAudioContext(2, Math.round(dur * 48000), 48000), lim = c.createDynamicsCompressor(); lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .001; lim.release.value = .08; lim.connect(c.destination); play1(c, p.length > 1 ? lim : c.destination, 0, 0); mix = await c.startRendering();
    const ac = await firstOk('canEncodeAudio', ['aac', 'opus', 'mp3', 'flac'], { numberOfChannels: 2, sampleRate: 48000 }); if (!ac) throw new Error('このブラウザは音声の書き出しに対応していません'); asrc = new MB.AudioBufferSource({ codec: ac, ...(ac === 'flac' ? {} : { bitrate: ac === 'opus' ? 192e3 : 192e3 }) }); o.addAudioTrack(asrc); if (ac !== 'aac') note = `音声の形式は${ac}。再生できないアプリがあります`;
  }
  await o.start();
  if (copy) { const cfg = await copy.getDecoderConfig(); let first = true; for await (const k of new MB.EncodedPacketSink(copy).packets()) { if (k.timestamp >= dur) break; await asrc.add(k, first ? { decoderConfig: cfg } : undefined); first = false; } } else if (mix) await asrc.add(mix);
  const m = await openMotion(), sink = new MB.VideoSampleSink(m.t), mc = canvas(), mx = mc.getContext('2d'); let i = 0;
  for await (const s of sink.samplesAtTimestamps(plan(m, hit))) { if (s) { paint(mx, s, W, H); s.close(); } R.drawFrame(x, i, mc); await push(v, x, i); i++; onP(i / total); }
  for (; i < total; i++) { R.drawFrame(x, i); await push(v, x, i); onP(i / total); if (i % 4 === 0) await new Promise(r => setTimeout(r)); }
  await o.finalize(); return { blob: new Blob([o.target.buffer], { type: 'video/mp4' }), note: [`${W}×${H}・${FPS}fps・${dur}秒`, vc === 'avc' ? 'H.264' : vc, note].filter(Boolean).join('、') };
}
$('go').onclick = async () => {
  if (busy) return; if (needCut() && !cutNote && !flag() && S.layers.findIndex(l => l.type === 'ink' && l.on) < S.layers.findIndex(l => l.type === 'char')) await cut();
  busy = true; stopPlay(); $('go').disabled = $('play').disabled = true; const main = document.querySelector('main'); main.inert = true;
  try { const r = await render(p => { work(`書き出し中 ${Math.round(p * 100)}%`); }); out = r.blob; const v = $('res'); if (v.src) URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(out); $('info').textContent = `${r.note}、${(out.size / 1e6).toFixed(1)}MB`; $('out').hidden = false; say(''); main.inert = false; $('out').scrollIntoView({ block: 'end' }); }
  catch (e) { say('書き出せませんでした: ' + e.message); console.error(e); }
  main.inert = false; busy = false; work(); $('go').disabled = $('play').disabled = false; draw();
};
async function save(name, data) {
  const d = window.claude?.use ? await window.claude.use('downloads') : null;
  try { if (d) await d.save({ filename: name, data }); else if (!window.claude) { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = name; a.click(); } else say('この表示では保存できません。ブラウザでこのページを開いてから保存してください'); } catch (e) { say('保存しませんでした。もう一度押すとやり直せます'); }
}
$('save').onclick = () => out && save('victory_result.mp4', out);
const png = c => new Promise(r => c.toBlob(r, 'image/png'));
$('s-char').onclick = async () => { const c = R.getChar(); if (!c) return say('先に切り抜きをしてください'); save('character.png', await png(c)); }; $('s-frame').onclick = async () => { if (R.last) save('last_frame.png', await png(R.last)); };

// ---- 開始 ----
const fonts = () => Promise.race([Promise.all([document.fonts.load('700 40px "Barlow Condensed"', 'RESULT0123' + S.name), document.fonts.load('400 40px "Noto Sans JP"', '再戦キャラクターセレクトステージ対設定リプレイを見るモード勝率%0123456789' + S.l1 + S.l2 + S.name)]).catch(() => { }), new Promise(r => setTimeout(r, 6000))]);
const get = async f => { const r = await fetch('./sample/' + f); if (!r.ok) throw new Error('見本を読み込めませんでした'); return r.blob(); };
async function sample() {
  S = R.S = START(); B = {}; for (const k of Object.keys(A)) delete A[k]; A.inks = {}; R.inkCache.clear(); hist = []; mhist = []; masks.clear(); maskKey = null; needle = 0; last = JSON.stringify(S);
  const f = { bgm: ['bgm.mp4', '標準のBGM'], ink1: ['ink1.jpg', '曲線の墨'], ink2: ['ink2.jpg', '交差の墨'], ink3: ['ink3.jpg', '渦の墨'], ink4: ['ink4.jpg', '斜めの墨'], ink5: ['ink5.png', '細い墨'] };
  const g = await Promise.all(Object.entries(f).map(async ([k, [p, n]]) => [k, await get(p), n]));
  for (const [k, b, n] of g) B[k] = { blob: b, name: n, ink: k.startsWith('ink') };
}
// 動画を選ぶ前に流す、仮の人影。場面が3回変わり、最後に手前へ迫る
const DEMO = 150, SCENES = [[0, 32, '#ece4d6', [.30, 2.5], [.36, 2.7]], [32, 78, '#be0f22', [.68, .72], [.64, .8]], [78, 122, '#be0f22', [.66, 1.5], [.58, 1.75]], [122, 150, '#ece4d6', [.52, 1.25], [.36, 2.05]]];
function person(x, cx, k) {
  const g = H * .28 * k, y = H * (.30 + .10 * k); x.save(); x.translate(W * cx, y); x.scale(g / 100, g / 100); x.beginPath(); x.ellipse(0, 0, 44, 54, 0, 0, 7); x.fill();
  x.beginPath(); x.moveTo(-17, 40); x.lineTo(-19, 66); x.quadraticCurveTo(-88, 76, -98, 128); x.lineTo(-112, 420); x.lineTo(112, 420); x.lineTo(98, 128); x.quadraticCurveTo(88, 76, 19, 66); x.lineTo(17, 40); x.fill(); x.restore();
}
let demoC; function demo(i, only) {
  const c = only || i >= DEMO - 1 ? canvas() : demoC ||= canvas(), x = c.getContext('2d'), s = SCENES.find(s => i < s[1]) || SCENES[3], t = Math.min(1, (i - s[0]) / (s[1] - 1 - s[0])), e = s === SCENES[3] ? t ** 4 : t, m = k => s[3][k] + (s[4][k] - s[3][k]) * e;
  if (!only) { x.fillStyle = s[2]; x.fillRect(0, 0, W, H); if (s[2] !== '#be0f22') { x.fillStyle = '#2b2728'; x.beginPath(); x.moveTo(0, 0); x.lineTo(W, 0); x.lineTo(W, H * .52); x.lineTo(0, H * .1); x.fill(); } }
  x.fillStyle = only ? '#fff' : '#5d5558'; person(x, m(0), m(1)); if (only || i >= DEMO - 1) return c;
  x.fillStyle = '#fff'; x.strokeStyle = '#2b2728'; x.lineWidth = 10; x.lineJoin = 'round'; x.textAlign = 'center'; x.font = '700 46px "Noto Sans JP", sans-serif'; x.strokeText('ここに動画が入ります', W / 2, 90); x.fillText('ここに動画が入ります', W / 2, 90); return c;
}
function blank() {
  if (vid) { vid.on = false; vid.v.pause(); } vid = null; thumbs = []; frames = []; srcEnd = 0; maskKey = null; R.n = DEMO; R.setLast(demo(DEMO - 1)); R.setMask(demo(DEMO - 1, true)); $('seek').max = R.total() - 1; pos = R.total() - 1; $('go').disabled = true; $('play').disabled = false; work();
}
async function boot(reset) {
  work('読み込み中'); say(''); try {
    const old = reset ? null : await idb('get', 'now'); if (old?.S?.layers && old.B?.ink1 && old.B.motion?.name !== '見本の動画') { S = R.S = { ...START(), place: null, ...old.S }; B = old.B; for (const k of ['left', 'right']) if (/^見本/.test(B[k]?.name)) delete B[k]; for (const [k, v] of [['name', 'MASTER OF DARK MECHA INMU FRIED RICE'], ['l1', 'ゴミ処理イキだ……'], ['l2', 'そのガラクタを…']]) if (S[k] === v) S[k] = ''; last = JSON.stringify(S); } else await sample();
    for (const [k, v] of Object.entries(B)) { if (!v) continue; if (v.ink) await addInk(k, v.blob, v.name); else if (k === 'left' || k === 'right') A[k] = await img(v.blob); else if (k === 'bgm' || k === 'voice' || k === 'se') A[k] = await decodeAudio(v.blob).catch(() => null); }
    R.setMask(B.mask ? cover(await img(B.mask.blob)) : null); masks.clear(); maskKey = B.mask?.key; if (maskKey) masks.set(maskKey, R.mask); await fonts(); R.n = 0; if (B.motion) await loadMotion(); else blank(); sync(); srcView = false; draw();
  } catch (e) { console.error(e); if (!reset) return boot(true); say(e.message); }
}
for (const d of ['d-layer', 'd-hit']) $(d).ontoggle = () => { sync(); draw(); };
$('reset').onclick = async () => { await idb('delete', 'now'); boot(true); };
sync(); boot();

