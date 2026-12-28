import * as MB from './vendor/mediabunny.min.mjs';
import { Renderer, W, H, FPS, HIT, canvas } from './render.js?v=1ee2387a';
const $ = id => document.getElementById(id), all = q => [...document.querySelectorAll(q)];
const view = $('view'), vx = view.getContext('2d'), R = new Renderer();
const layer = (src, range, o = {}) => ({ id: Math.random().toString(36).slice(2, 8), type: 'ink', src, range, on: true, x: 0, y: 0, s: 100, r: 0, o: 100, fh: false, fv: false, ...o });
const START = () => ({
  name: '', call: 'WIN', l1: '', l2: '', winner: 'left', sl: 1, sr: 0, pct: 100, dur: 8, titleEnd: 2.07,
  left: { z: 1, x: 50, y: 50 }, right: { z: 1, x: 50, y: 50 }, trimL: 0, trimR: 0, clips: null, tone: '', toneAmt: 40, tr: 'red', noise: false, noiseLen: .4, fadeLen: .6, red: 2, power: 100, shake: 100, hx: 50, hy: 50, glow: true, showUI: true, grow: 0,
  layers: [layer('ink3', 'all')], fz: 100, fx: 50, fy: 50, mo: false, volM: 100, duck: true, volB: 100, volV: 100, volE: 100, voiceAt: 0
});
let S = START(), A = { inks: {} }, B = {}, sel, tab = 't-edit', frames = [], pos = 239, playing = null, hist = [], busy = false, out = null, loadId = 0;
R.A = A; R.S = S;
const sub = { edit: 'use', text: 'name', cut: 'way' };                       // タブの中の小さな切り替え
const mode = () => tab === 't-layer' ? 'layer' : tab === 't-cut' && sub.cut === 'way' && $('d-hit').open ? 'hit' : tab;
const work = t => { $('go').textContent = t || '動画を書き出す'; };
const ja = (e, t) => /[ぁ-んァ-ン]/.test(e?.message) ? e.message : t;    // ブラウザが出す英語のエラーは、そのまま見せない
const NG = 'この動画を読み込めませんでした。SafariかChromeでこのページを開いて、もう一度選んでください';
const say = t => { $('msg').hidden = !t; $('msg').textContent = t || ''; };
// 動画を選んだあとの読み込みは、画面の真ん中に出す。null で閉じる
const pop = p => { $('pop').hidden = p === null; if (p !== null) { $('pop-n').textContent = p + '%'; $('pop-b').value = p; } };
const img = blob => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('画像を読み込めませんでした')); i.src = URL.createObjectURL(blob); });

// ---- 保存（この端末のブラウザ内） ----
const db = new Promise(ok => { try { const r = indexedDB.open('victory-maker-public', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
const idb = async (m, ...a) => { const d = await db; if (!d) return; return new Promise(ok => { try { const q = d.transaction('s', m === 'get' ? 'readonly' : 'readwrite').objectStore('s')[m](...a); q.onsuccess = () => ok(q.result); q.onerror = () => ok(); } catch { ok(); } }); };
let st; const store = () => { clearTimeout(st); st = setTimeout(() => idb('put', { S, B }, 'now'), 700); };

// ---- 変更と取り消し ----
let last = JSON.stringify(S), ht;
function changed(what = 'pic') {
  if (what === 'icon' || what === 'ui') { R.ui = null; R.win = null; } else if (what === 'pic') R.dirty();
  clearTimeout(ht); if (!drag && !hold) ht = setTimeout(commit, 350); store(); draw();
}
function commit() { const j = JSON.stringify(S); if (j !== last) { hist.push(last); if (hist.length > 60) hist.shift(); last = j; $('undo').disabled = false; } }
$('undo').onclick = async () => { commit(); if (!hist.length) return; const a = S; last = hist.pop(); S = R.S = JSON.parse(last); $('undo').disabled = !hist.length; R.dirty(); sync(); store(); if (['dur', 'trimL', 'trimR', 'clips', 'fz', 'fx', 'fy'].some(k => JSON.stringify(a[k]) !== JSON.stringify(S[k]))) { if (tab === 't-edit' && B.motion) { mark(); clipList(); bars(); goNeedle(edgeT()); } else await loadMotion(); } else if (a.mo !== S.mo) await loadSound(); draw(); };

// ---- 素材を選ぶ欄 ----
// Androidの写真選択画面から来たファイルは、中身を読めないことや、後から読めなくなることがある。画像と動画以外の種類も混ぜて別の選択画面を開かせ、選んだ直後に中身を写し取る
const DROID = /Android/.test(navigator.userAgent), ANY = DROID ? ',application/octet-stream' : '';
const GONE = 'この端末からファイルを受け取れませんでした（形式の問題ではありません）。もう一度選ぶか、「ファイル」アプリから選んでください';
const opens = b => b.slice(0, 1).arrayBuffer().then(() => true, () => false);
async function takeFile(f, tell) {
  if (!f.size) throw new Error('ファイルの中身が空です。元のファイルが再生できるか確かめて、もう一度選んでください');
  const read = async (a, b) => { for (let n = 0; ; n++) try { return await f.slice(a, b).arrayBuffer(); } catch (e) { console.warn('ファイルを読めません', n, a, e); if (n === 3) throw new Error(GONE); await new Promise(ok => setTimeout(ok, 250 << n)); } };
  if (!DROID) { await read(0, 1); return f; }
  const part = 8 << 20, got = []; for (let a = 0; a < f.size; a += part) { got.push(new Blob([await read(a, a + part)])); tell?.(Math.min(100, Math.round((a + part) / f.size * 100))); }
  return new Blob(got, { type: f.type });
}
const SRC = [['motion', '勝利モーション動画', 'video/*'], ['left', '左のアイコン', 'image/*'], ['right', '右のアイコン', 'image/*']], SND = [['bgm', 'BGM'], ['voice', '声'], ['se', '効果音']];
function srcRow(box, k, name, accept, del) {
  const d = document.createElement('div'); d.className = 'src'; d.innerHTML = `<div><b>${name}</b><span id="n-${k}"></span></div><div class="row" style="margin:0"><label class="file">選ぶ<input type="file" id="f-${k}" accept="${accept.includes('audio') ? accept : accept + ANY}"></label>${del ? `<button id="d-${k}">外す</button>` : ''}</div>`; $(box).append(d); if (del) { const v = document.createElement('div'); v.id = 'v-' + k; $(box).append(v); }
  $('f-' + k).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { if (k === 'motion') await addMotion(f); else await put(k, await takeFile(f), f.name, true); } catch (err) { console.warn(err); say(ja(err, k === 'motion' ? NG : 'このファイルは読み込めませんでした')); } };
  if (del) $('d-' + k).onclick = () => { delete B[k]; delete A[k]; balance(); sync(); stopPlay(); store(); };
}
SRC.forEach(s => srcRow(s[0] === 'motion' ? 'src-v' : 'src-i', ...s)); SND.forEach(s => srcRow('snds', ...s, 'audio/*,video/mp4,video/quicktime,.m4a,.mp3,.wav', true));

// ---- 設定項目 ----
const range = (k, name, min, max, step, unit, what, get = () => S) => ({ k, name, min, max, step, unit, what, get });
const Rs = {
  'c-clip': [range('sp', '速さ', .25, 4, .05, '倍', 'motion', () => clip())],
  'c-len': [range('len', '使う長さ', .5, 17, .1, '秒', 'len', () => len)],
  'c-split': [range('at', '分ける位置', 0, 1, .001, '', 'at', () => cutAt)],
  'c-trim': [range('trimL', '左', 0, 60, 1, 'px', 'motion'), range('trimR', '右', 0, 60, 1, 'px', 'motion')],
  'c-score': [range('sl', '左のスコア', 0, 9, 1, '', 'ui'), range('sr', '右のスコア', 0, 9, 1, '', 'ui'), range('pct', '左の勝率', 0, 100, 1, '%', 'ui')],
  'c-layer': [range('x', '横位置', -100, 100, 1, '%', 'pic', cur), range('y', '縦位置', -100, 100, 1, '%', 'pic', cur), range('s', '大きさ', 20, 300, 1, '%', 'pic', cur), range('r', '回転', -180, 180, 1, '°', 'pic', cur), range('o', '濃さ', 0, 100, 1, '%', 'pic', cur)],
  'c-tone': [range('toneAmt', '色の濃さ', 5, 100, 5, '%', 'pic')],
  'c-fade': [range('fadeLen', 'フェードの長さ', .1, 1.5, .1, '秒', 'none')],
  'c-noise': [range('noiseLen', 'ノイズの長さ', .1, 1.5, .1, '秒', 'none')],
  'c-hit': [range('red', 'コマ数', 0, 5, 1, '', 'pic'), range('power', '寄りの強さ', 0, 160, 5, '%', 'pic'), range('shake', '揺れの強さ', 0, 200, 5, '%', 'pic')],
  'c-title': [range('titleEnd', '冒頭の文字', .5, 6, .1, '秒', 'none')],
  'c-frame': [range('fz', '大きさ', 100, 300, 1, '%', 'frame'), range('x', '横の位置', -100, 100, 1, '', 'frame', () => place), range('y', '縦の位置', -100, 100, 1, '', 'frame', () => place)],
  'v-mo': [range('volM', '音量', 0, 200, 1, '%', 'snd')],
  'v-bgm': [range('volB', '音量', 0, 100, 5, '%', 'snd')],
  'v-voice': [range('volV', '音量', 0, 200, 5, '%', 'snd'), range('voiceAt', '流れ始める時間', 0, 15, .1, '秒', 'snd')],
  'v-se': [range('volE', '音量', 0, 200, 5, '%', 'snd')]
};
for (const k of ['left', 'right']) Rs['c-' + k] = [range('z', '拡大', 1, 5, .02, '倍', 'icon', () => S[k]), range('x', '横', 0, 100, .5, '%', 'icon', () => S[k]), range('y', '縦', 0, 100, .5, '%', 'icon', () => S[k])];
// 項目ごとの「元に戻す」。変えた項目の横にだけ ↺ を出し、確認してから戻す
const BASE = START(), LAYER = layer('', 'all');
const first = r => r.k === 'len' ? (srcEnd > 5.65 ? 5 : srcEnd) : r.k === 'sp' ? 1 : r.get === cur ? LAYER[r.k] : r.get() === place ? 0 : /^c-(left|right)/.test(r.el.id) ? BASE.left[r.k] : BASE[r.k];
const differs = (r, t) => r.k === 'at' || r.el.disabled ? false : r.k === 'volM' ? !S.duck : Math.abs(t[r.k] - first(r)) > (r.k === 'len' ? .04 : .001);
async function sure(text) { $('ask-i-t').textContent = text; const y = await ask('ask-i') === 'yes'; if (!y) playPart(); return y; }
async function undoOne(r) {
  if (busy) return; stopPlay(); stopSrc(); const v = first(r), to = r.k === 'volM' ? '自動の大きさ' : +v.toFixed(2) + r.unit; if (!await sure(`${r.name}を${to}に戻しますか？`)) return;
  if (r.k === 'volM') { S.duck = true; balance(); sync(); return changed('snd'); }
  const t = r.get(); if (!t) return; t[r.k] = v; r.put(); if (r.k === 'len') playPart();
}
// 分けた部分を1本につなぐ。選んでいた範囲は変えない
function joinAll(sp) { const a = Math.min(...S.clips.map(c => c.a)), b = Math.max(...S.clips.map(c => c.b)); S.clips = [newClip(a, Math.min(b, a + 17 * sp), sp)]; csel = S.clips[0].id; cutAt.at = .5; }
// 画面ごとの「この項目をリセット」。入れた動画・画像・音は消さない
const back = (...k) => k.forEach(q => { S[q] = JSON.parse(JSON.stringify(BASE[q])); });
const SEC = {
  'edit:use': ['使うところ', () => { const c = clip(), n = srcEnd > 5.65 ? 5 : srcEnd; c.a = 0; c.b = n; edited(); goNeedle(edgeT()); }],
  'edit:frame': ['画角', () => { back('fz', 'fx', 'fy'); framed(); }],
  'edit:split': ['分ける・速さ', () => { joinAll(1); edited(); showCut(); }],
  'text:name': ['名前・セリフ', () => back('name', 'call', 'l1', 'l2', 'titleEnd'), '打った文字も消えます。'],
  'text:win': ['勝敗', () => back('winner', 'sl', 'sr', 'pct')],
  'text:icon': ['アイコンの位置', () => back('left', 'right')],
  't-layer': ['墨', () => { S.layers = [layer('ink3', 'all')]; sel = S.layers[0].id; }],
  'cut:tone': ['色味', () => back('tone', 'toneAmt')],
  'cut:way': ['切り替え方', () => back('tr', 'noise', 'noiseLen', 'fadeLen', 'red', 'power', 'shake', 'hx', 'hy', 'glow')],
  't-snd': ['音量', () => { back('volB', 'volV', 'volE', 'voiceAt', 'volM', 'duck'); balance(); }],
  't-more': ['その他', () => { const t = S.trimL || S.trimR; back('showUI', 'trimL', 'trimR'); if (t) reload(); }]
};
for (const [id, [name, go, note]] of Object.entries(SEC)) {
  const b = document.createElement('button'); b.className = 'sec'; b.textContent = 'この項目をリセット';
  b.onclick = async () => { if (busy) return; stopPlay(); stopSrc(); if (!await sure(`「${name}」をリセットしますか？${note || ''}`)) return; commit(); go(); sync(); changed(); commit(); };
  if (id === 't-more') $('reset').before(b); else { const d = document.createElement('div'); d.className = 'row end'; d.append(b); (id.includes(':') ? document.querySelector(`[data-panel='${id}']`) : $(id)).append(d); }
}
$('unsplit').onclick = async () => { if (busy) return; stopPlay(); stopSrc(); if (!await sure('分ける前の状態に戻しますか？')) return; joinAll(1); edited(); showCut(); };
const cutAt = { at: .5 };
// 位置のバーは、右・下に動かすと絵も右・下に動く。中央が0
const place = { get x() { return Math.round((S.fx - 50) * 2 * Math.sign(gap[0])); }, set x(v) { S.fx = 50 + v / 2 * Math.sign(gap[0]); }, get y() { return Math.round((S.fy - 50) * 2 * Math.sign(gap[1])); }, set y(v) { S.fy = 50 + v / 2 * Math.sign(gap[1]); } };
const len = { get len() { const c = clip(); return c ? c.b - c.a : 5; }, set len(v) { len.v = v; } };
function cur() { return S.layers.find(l => l.id === sel && l.type === 'ink'); }
// 決定するまで動画は読み込まない。選んでいる間は、元の動画をそのまま再生して見せる（pend: 決定待ち）
let pend = false, job = null, picId = 0, picJob = null;
const cutKey = () => JSON.stringify([S.clips, S.fz, S.fx, S.fy, S.trimL, S.trimR]);
function decideUI() { if (!pend || tab !== 't-edit') $('tap').hidden = true; $('decide').disabled = !pend; $('decide').textContent = pend ? 'これで決定' : '決定済み'; }
function mark() { if (!S.clips) return; pend = true; R.n = S.clips.reduce((t, c) => t + nf(c), 0); $('seek').max = R.total() - 1; useText(); decideUI(); playPart(500); }
function settle() {                                              // 決定。ここで1回だけ読み込む。できたら true
  if (!pend) return Promise.resolve(true);
  return job ||= (async () => {
    stopPlay(); stopSrc(); say(''); pop(0); picId++;
    try { await Promise.race([picJob, new Promise(ok => setTimeout(ok, 1500))]); await loadMotion(); return true; } catch { return false; } finally { pop(null); job = null; }
  })();
}
async function still() {                                         // 再生用の動画から最後の1コマだけをもらい、読み込まずに結果画面を作る
  const me = vid, v = me?.v, k = cutKey(); if (!v || !S.clips) return false; if (me.key === k) return true; const t = S.clips.at(-1).b - F + F * .3;
  try { for (let i = 0; i < 4 && (v.seeking || v.readyState < 2 || Math.abs(v.currentTime - t) > .01); i++) { const p = new Promise(ok => v.addEventListener('seeked', ok, { once: true })); if (Math.abs(v.currentTime - t) > .01) v.currentTime = t; await limit(p, 3000); } } catch { return false; }
  if (k !== cutKey() || me !== vid || !pend) return false;
  const q = { displayWidth: v.videoWidth, displayHeight: v.videoHeight, draw: (x, ...a) => x.drawImage(v, ...a) }, l = canvas(), c = canvas(480, 270); paint(l.getContext('2d'), q, W, H); paint(c.getContext('2d'), q, 480, 270); R.setLast(l); frames = [c]; me.key = k; mini(); return true;
}
function seekPend(i) {                                           // 決定前でも、上のバーで好きな所を見られる
  pos = i; let k = i; if (i >= R.hit()) { still().then(ok => { if (ok && pos === i && !lp) { srcView = false; draw(); } }); return; }
  for (const c of S.clips) { const n = nf(c); if (k < n) return goNeedle(c.a + k * c.sp / FPS); k -= n; }
}
$('decide').onclick = async () => {                              // 決定したら、できあがりを音つきで1回流す
  if (busy) return; stopSrc(); primed = freshAudio(); primed.resume().catch(() => { });   // iPhoneは、押した瞬間に音の準備をしておかないと鳴らない
  if (!await settle()) { primed = null; return; } pos = 0; run(R.total());
};
let mt; function reload() { if (tab === 't-edit') { mark(); return changed('x'); } stale = true; clearTimeout(mt); mt = setTimeout(() => loadMotion().catch(() => { }), 500); changed('x'); }
for (const [box, list] of Object.entries(Rs)) for (const r of list) {
  const l = document.createElement('label'); l.className = 'r'; l.innerHTML = `<span>${r.name}</span><input type="range" id="${box}-${r.k}" min="${r.min}" max="${r.max}" step="${r.step}"><output></output><button type="button" class="back" aria-label="${r.name}を元に戻す">↺</button>`; $(box).append(l);
  r.el = l.children[1]; r.o = l.children[2]; r.back = l.children[3]; r.back.onclick = e => { e.preventDefault(); undoOne(r); };
  r.show = () => { const t = r.get(); if (!t) return; r.el.value = t[r.k]; r.o.textContent = +(+t[r.k]).toFixed(2) + r.unit; r.back.style.visibility = differs(r, t) ? 'visible' : 'hidden'; };
  r.el.oninput = () => { const t = r.get(); if (!t) return; t[r.k] = +r.el.value; r.put(); };
  r.put = () => { r.show(); if (r.what === 'motion' || r.what === 'dur') { reload(); if (r.k === 'sp') clipList(); } else if (r.what === 'len') { setLen(len.v); r.show(); } else if (r.what === 'at') showCut(); else if (r.what === 'frame') { moved = true; framed(); } else if (r.what === 'snd') volume(r.k); else changed(r.what); };
}
// 冒頭の大きい文字は A〜Z の大文字と 0〜9 だけ用意している。小文字と全角は直し、それ以外は入れない
const caps = t => t.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9 ]/g, '');
for (const [k, n, m] of [['name', '1行目（勝者の名前、英数字のみ）', 60], ['call', '2行目（英数字のみ）', 20], ['l1', 'セリフ1行目', 40], ['l2', 'セリフ2行目', 40]]) {
  const l = document.createElement('label'); l.className = 't'; l.textContent = n; const i = document.createElement('input'); i.id = 'i-' + k; i.maxLength = m; i.placeholder = { name: 'CHARACTER NAME', l1: 'セリフを入力' }[k] || ''; l.append(i); $('c-text').append(l);
  const big = k === 'name' || k === 'call', fix = () => { const v = caps(i.value); if (v === i.value) return; const p = caps(i.value.slice(0, i.selectionStart)).length; i.value = v; i.setSelectionRange(p, p); };
  if (big) { i.autocapitalize = 'characters'; i.style.textTransform = 'uppercase'; i.addEventListener('compositionend', () => { fix(); i.oninput(); }); i.onblur = fix; }
  i.oninput = e => { if (big && !e?.isComposing) fix(); S[k] = big ? caps(i.value) : i.value; fonts().then(() => changed('ui')); changed('ui'); if (k === 'name' || k === 'call') { if (pos > S.titleEnd * FPS - 8) seek(20); } else seek(R.total() - 1); };
}
const choice = (box, k, what) => all(`#${box} button[data-v]`).forEach(b => b.onclick = () => { S[k] = b.dataset.v; sync(); changed(what); });
choice('winner', 'winner', 'ui');
const TONES = [['#d8232f', '赤'], ['#f07818', 'オレンジ'], ['#f2c41d', '黄'], ['#1fa35a', '緑'], ['#19b3c7', '水色'], ['#2b5fe0', '青'], ['#8a35d6', '紫'], ['#ef3d8f', 'ピンク']];
$('tones').innerHTML = '<button data-c="">なし</button>' + TONES.map(([c, n]) => `<button data-c="${c}" aria-label="${n}" style="--c:${c}"></button>`).join('') + '<label class="file" id="tone-l">ほかの色<input type="color" id="tone-c" value="#d8232f"></label>';
const setTone = c => { S.tone = c; toEnd(); sync(); changed(); };
all('#tones button').forEach(b => b.onclick = () => setTone(b.dataset.c)); $('tone-c').oninput = e => setTone(e.target.value);
all('#tr button').forEach(b => b.onclick = () => { S.tr = b.dataset.v; sync(); changed(); peek(); });
$('noise').onchange = e => { S.noise = e.target.checked; sync(); changed(); peek(); };
for (const k of ['glow', 'showUI']) $(k).onchange = e => { S[k] = e.target.checked; changed(); };

// ---- 素材 ----
async function put(k, blob, name, user, sound) {
  const old = B[k], keep = JSON.stringify(S); B[k] = { blob, name };
  try {
    if (k === 'motion') { if (user) { stopPlay(); stopSrc(); Object.assign(S, { trimL: 0, trimR: 0, clips: null, fz: 100, fx: 50, fy: 50, mo: !!sound, duck: true }); needle = 0; } if (user) await openNew(); else await loadMotion(); if (user) { sub.edit = 'use'; show('t-edit'); say(sndErr); playPart(); } }
    else if (k === 'left' || k === 'right') { A[k] = await img(blob); if (user) { S[k] = { z: 1, x: 50, y: 50 }; seek(R.total() - 1); } changed('icon'); }
    else { A[k] = await decodeAudio(blob); balance(); }
  } catch (e) {
    B[k] = old; if (k === 'motion') { pop(null); if (user) S = R.S = JSON.parse(keep); if (old) await loadMotion().catch(() => { }); else { delete B[k]; blank(); draw(); } } sync(); throw e;
  }
  sync(); store();
}
// 音のある動画だけ、音ありか音なしかを聞いてから入れる
async function addMotion(f) {
  say(''); const name = f.name; if (DROID) pop(0); try { f = await takeFile(f, pop); } finally { if (DROID) pop(null); }
  const t = await new MB.Input({ source: new MB.BlobSource(f), formats: MB.ALL_FORMATS }).getPrimaryAudioTrack().catch(() => null);
  let a = 'off'; if (t) { stopPlay(); stopSrc(); a = await ask('ask'); if (!a) return; }
  if (a === 'on') { const c = ac(); if (c.state !== 'running') c.resume().catch(() => { }); }
  await put('motion', f, name, true, a === 'on');
}
function ask(id) { const d = $(id); if (d.open) d.close(''); d.returnValue = ''; d.showModal(); return new Promise(ok => { d.onclose = () => ok(d.returnValue); }); }   // 選んだ答え。やめたら空
all('dialog button').forEach(b => b.onclick = () => b.closest('dialog').close(b.value));
async function addInk(id, blob, name) { A.inks[id] = { img: await img(blob), name }; B[id] = { blob, name, ink: true }; R.forgetInk(id); }
const addInks = async e => {
  let id; for (const f of [...e.target.files]) try { id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); await addInk(id, await takeFile(f), f.name); } catch (err) { say(err.message); id = null; }
  if (id) useInk(id);
};
let actx; const ac = () => actx ||= new (window.AudioContext || window.webkitAudioContext)();
async function decodeAudio(blob) { try { return await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await blob.arrayBuffer()); } catch { throw new Error('この音声は読み込めませんでした。m4a、mp3、wavを使ってください'); } }

// ---- 元の動画の音：使う部分だけを、並び順と速さに合わせて1本にする ----
let sndId = 0, sndErr = '', hasSnd = false, whole = null;
async function wholeSound(t) {                                   // 音の分解機能がないブラウザ用。音だけを取り出して、ふつうの音声として読む
  if (whole?.blob === B.motion.blob) return whole;
  const codec = await t.getCodec(), o = new MB.Output({ format: codec === 'aac' || codec === 'mp3' ? new MB.Mp4OutputFormat({ fastStart: 'in-memory' }) : new MB.MkvOutputFormat(), target: new MB.BufferTarget() }), s = new MB.EncodedAudioPacketSource(codec), cfg = await t.getDecoderConfig(); o.addAudioTrack(s); await o.start();
  let t0 = null; for await (const p of new MB.EncodedPacketSink(t).packets()) { t0 ??= p.timestamp; await s.add(p.clone({ timestamp: p.timestamp - t0 }), { decoderConfig: cfg }); } await o.finalize();
  return whole = { blob: B.motion.blob, t0, buf: await new OfflineAudioContext(2, 1, 48000).decodeAudioData(o.target.buffer) };
}
async function cutSound(t, from, to) {                           // from〜to 秒の音
  if (typeof AudioDecoder === 'undefined' || !await t.canDecode()) { const w = await wholeSound(t); return { buf: w.buf, at: from - w.t0 }; }
  const got = []; for await (const b of new MB.AudioBufferSink(t).buffers(from, to)) got.push(b); if (!got.length) return null;
  const sr = got[0].buffer.sampleRate, ch = Math.min(2, got[0].buffer.numberOfChannels), t0 = got[0].timestamp, e = got.at(-1), out = new AudioBuffer({ length: Math.ceil((e.timestamp + e.duration - t0) * sr) + 1, numberOfChannels: ch, sampleRate: sr });
  for (const g of got) for (let c = 0; c < ch; c++) { const o = Math.max(0, Math.round((g.timestamp - t0) * sr)); if (o < out.length) out.copyToChannel(g.buffer.getChannelData(c).subarray(0, out.length - o), c, o); }
  return { buf: out, at: from - t0 };
}
async function loadSound(m) {
  const id = ++sndId; sndErr = ''; if (!B.motion) { delete A.mo; hasSnd = false; return; }
  try {
    const t = await new MB.Input({ source: new MB.BlobSource(B.motion.blob), formats: MB.ALL_FORMATS }).getPrimaryAudioTrack().catch(() => null); if (id !== sndId) return; hasSnd = !!t; if (!t || !S.mo) { delete A.mo; sync(); return; }
    const first = (m || await openMotion()).first, end = R.hit() / FPS, c = new OfflineAudioContext(2, Math.max(1, Math.round(end * 48000)), 48000), cs = S.clips; let T = 0;
    for (let i = 0; i < cs.length && T < end; i++) {
      const k = cs[i], len = nf(k) / FPS, g = await cutSound(t, first + k.a, first + k.b); if (id !== sndId) return;
      if (g) {
        const s = c.createBufferSource(), v = c.createGain(), stop = Math.min(end, T + len), next = cs[i + 1], prev = cs[i - 1], join = (p, q) => p && q && p.b === q.a && p.sp === q.sp; s.buffer = g.buf; s.playbackRate.value = k.sp; s.connect(v).connect(c.destination);
        if (!join(prev, k)) { v.gain.setValueAtTime(0, T); v.gain.linearRampToValueAtTime(1, T + .01); } if (!join(k, next) || stop === end) { v.gain.setValueAtTime(1, Math.max(T + .01, stop - .03)); v.gain.linearRampToValueAtTime(0, stop); }   // つなぎ目のプツッという音を防ぐ
        s.start(T + Math.max(0, -g.at) / k.sp, Math.max(0, g.at)); s.stop(stop);
      }
      T += len;
    }
    const b = await c.startRendering(); if (id !== sndId) return; A.mo = b; balance();
  } catch (e) { if (id !== sndId) return; console.warn(e); delete A.mo; S.mo = false; sndErr = 'この動画の音は読み込めなかったので、音なしで入れました。'; say(sndErr); }
  sync();
}
function loud(b, sec) {                                          // 聞こえている部分の平均の大きさ
  const n = Math.min(b.length, Math.round(sec * b.sampleRate)), w = Math.round(b.sampleRate / 10), v = []; for (let i = 0; i + w <= n; i += w) { let s = 0, k = 0; for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let j = i; j < i + w; j += 4, k++) s += d[j] * d[j]; } v.push(s / k); }
  const top = Math.max(0, ...v) * .05, a = v.filter(q => q > top); return a.length ? Math.sqrt(a.reduce((p, q) => p + q, 0) / a.length) : 0;
}
// BGMの半分の大きさを上限に、動画の音を下げる。もともと小さい音は上げない
function balance() { if (!S.duck || !A.mo) return; const m = loud(A.mo, 60), b = A.bgm ? loud(A.bgm, R.hit() / FPS) * S.volB / 100 : 0; S.volM = !m || !b ? 100 : Math.max(1, Math.min(100, Math.round(50 * b / m))); Rs['v-mo'][0].show(); live(); }
function volume(k) { if (k === 'volM') { S.duck = false; $('duck').checked = false; } if (k === 'volB') balance(); live(); Rs['v-mo'][0].show(); changed('snd'); }
function live() { for (const [k, v] of [['mo', S.volM], ['bgm', S.volB], ['voice', S.volV], ['se', S.volE]]) if (play1.g?.[k]) play1.g[k].gain.value = v / 100; }   // 再生中なら、その場で音量に反映する
all('#mo button').forEach(b => b.onclick = async () => { const v = b.dataset.v === 'on'; if (v === S.mo) return; stopPlay(); S.mo = v; sync(); changed('snd'); await loadSound(); });
$('duck').onchange = e => { S.duck = e.target.checked; balance(); Rs['v-mo'][0].show(); changed('snd'); };

async function openMotion() {
  const input = new MB.Input({ source: new MB.BlobSource(B.motion.blob), formats: MB.ALL_FORMATS }), t = await input.getPrimaryVideoTrack().catch(() => null);
  if (!t) {
    if (!await opens(B.motion.blob)) throw new Error(GONE);
    throw new Error(await input.getPrimaryAudioTrack().catch(() => null) ? 'このファイルには音しか入っていません。映像のある動画を選んでください' : '動画として読み込めませんでした。MP4かMOVを選んでください');
  }
  return { t, first: await t.getFirstTimestamp(), end: await t.computeDuration() };
}
// 動画のコマを順に取り出す。スマホでは読み取り機能が途中で止まることがあるので、
// 0 ふつうの読み取り → 1 ソフトだけの読み取り → 2 再生用の動画から1コマずつ、の順に、止まったコマから続ける
let way = { lv: 0 };
const limit = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('timeout')), ms); })]).finally(() => clearTimeout(t)); };
const FORM = 'この動画の形式は、お使いのブラウザで開けません。スマホの編集アプリなどで保存し直すか、別のブラウザで試してください';
async function* pick(m, ts) {
  const blob = B.motion.blob; if (way.blob !== blob) way = { blob, lv: await m.t.canDecode().catch(() => false) ? 0 : 2 }; const me = way; let i = 0;
  for (; me.lv < 2; me.lv++) {
    const it = new MB.VideoSampleSink(m.t, me.lv ? { hardwareAcceleration: 'prefer-software' } : {}).samplesAtTimestamps(ts.slice(i));
    try { for (;;) { const n = await limit(it.next(), 10000); if (n.done) return; i++; yield n.value; } } catch (e) { console.warn('動画の読み取りをやり直します', me.lv, i, e); } finally { it.return().catch(() => { }); }
  }
  const v = document.createElement('video'), on = k => new Promise((ok, no) => { v.addEventListener(k, ok, { once: true }); v.addEventListener('error', () => no(new Error(FORM)), { once: true }); });
  v.muted = v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(blob);
  try {
    const ready = on('loadeddata'); v.load(); await limit(ready, 15000); if (!v.videoWidth) throw new Error(FORM);   // 音だけ再生できて絵が出ない形式
    await limit(v.play(), 2000).catch(() => { }); v.pause();
    for (; i < ts.length; i++) { if (Math.abs(v.currentTime - ts[i]) > .001 || v.seeking) { const s = on('seeked'); v.currentTime = ts[i]; await limit(s, 10000); } yield { displayWidth: v.videoWidth, displayHeight: v.videoHeight, draw: (x, ...a) => x.drawImage(v, ...a), close() { } }; }
  } finally { v.pause(); URL.revokeObjectURL(v.src); v.removeAttribute('src'); v.load(); }
}
// 画角。fz は画面いっぱいを100とした大きさ、fx・fy は寄せる位置（50が中央）。はみ出さない所は黒
let gap = [1, 1], fit = 1;                                                     // 動画全体がちょうど入る大きさ
function box(iw, ih, w, h) { const sw = iw - S.trimL - S.trimR, a = w / sw, b = h / ih, k = Math.max(a, b); fit = Math.min(a, b) / k; const z = k * Math.max(fit, S.fz / 100), dw = sw * z, dh = ih * z, g = (q, o) => Math.abs(q) < o / 500 ? 0 : q; gap = [g(w - dw, w), g(h - dh, h)]; return { sw, dw, dh, x: (w - dw) * S.fx / 100, y: (h - dh) * S.fy / 100 }; }
function paint(x, s, w, h) {
  const iw = s.displayWidth, ih = s.displayHeight, b = box(iw, ih, w, h);
  if (S.fz < 100) { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); } x.imageSmoothingQuality = 'high'; s.draw(x, S.trimL, 0, b.sw, ih, b.x, b.y, b.dw, b.dh);
}
function thumb(x, s) { const k = Math.max(128 / s.displayWidth, 72 / s.displayHeight), w = s.displayWidth * k, h = s.displayHeight * k; s.draw(x, 0, 0, s.displayWidth, s.displayHeight, (128 - w) / 2, (72 - h) / 2, w, h); }
function bars() { const v = vid?.v; if (v?.videoWidth) box(v.videoWidth, v.videoHeight, W, H); const [z, x, y] = Rs['c-frame']; z.el.min = Math.floor(fit * 100); x.el.disabled = !gap[0]; y.el.disabled = !gap[1]; Rs['c-frame'].forEach(r => r.show()); $('f-all').hidden = fit > .99; }
function framed() { stopPlay(); stopSrc(); if (tab === 't-edit' && S.clips) { srcView = true; if (Math.abs(needle - edgeT()) > F) goNeedle(edgeT()); } bars(); reload(); }
function zoomTo(z) { stopSrc(); S.fz = z; S.fx = S.fy = 50; framed(); commit(); }
$('f-full').onclick = () => zoomTo(100); $('f-all').onclick = () => zoomTo(Math.floor(fit * 100));
// ---- 動画の編集：使う部分（clips）を並べたものが、演出の前半になる。a・bは元動画の秒 ----
let srcEnd = 0, needle = 0, csel, thumbs = [], vid = null, srcView = true, stripId = 0; const F = 1 / FPS;
const fitDur = () => { if (S.clips) S.dur = Math.min(20, Math.max(8, Math.ceil((S.clips.reduce((t, c) => t + nf(c), 0) + 73) / FPS * 2) / 2)); };
const nf = c => Math.max(1, Math.round((c.b - c.a) / c.sp * FPS)), clip = () => S.clips?.find(c => c.id === csel) || S.clips?.[0], room = () => R.total() - 72;
const newClip = (a, b, sp = 1) => ({ id: Math.random().toString(36).slice(2, 8), a, b, sp });
const plan = (m, n) => S.clips.flatMap(c => Array.from({ length: nf(c) }, (_, i) => m.first + Math.min(c.a + (i + .25) * c.sp / FPS, c.b - F * .5, srcEnd - .001))).slice(0, n);
async function openNew() {                                       // 選んだ直後。長さだけ調べて、読み込みは決定まで待つ
  loadId++; sndId++; stopPlay(); looping = true; $('tap').hidden = true; const m = await openMotion(); srcEnd = m.end - m.first; S.clips = [newClip(0, srcEnd > 5.65 ? 5 : srcEnd)]; csel = S.clips[0].id; fitDur(); last = JSON.stringify(S); delete A.mo; sndErr = ''; openStrip(); mark(); picId++; picJob = null;
  const v = vid.v, ok = v.readyState > 0 || await limit(new Promise((y, n) => { v.addEventListener('loadedmetadata', () => y(v.videoWidth > 0), { once: true }); v.addEventListener('error', () => y(false), { once: true }); }), 8000).catch(() => false);
  if (!ok) { pop(0); try { await loadMotion(); } finally { pop(null); } return; }   // 再生用に開けない動画は、先に読み込む
  work(); $('go').disabled = $('play').disabled = false; picJob = stripPics(m);
}
async function loadMotion() {
  if (!B.motion) return; const id = ++loadId; stale = true; clearTimeout(mt); $('go').disabled = $('play').disabled = true; work('読み込み中'); stopPlay();
  try {
    const m = await openMotion(); if (id !== loadId) return; srcEnd = m.end - m.first;
    if (!S.clips) { S.clips = [newClip(0, srcEnd > 5.65 ? 5 : srcEnd)]; fitDur(); last = JSON.stringify(S); }
    const fresh = vid?.blob !== B.motion.blob; if (fresh) openStrip();
    const n = S.clips.reduce((t, c) => t + nf(c), 0), oldN = R.n; R.n = n; const hit = R.hit(), ts = plan(m, hit), fr = []; let i = 0;
    for await (const s of pick(m, ts)) {
      if (id !== loadId) { s?.close(); return; }
      if (s) { const c = canvas(480, 270); paint(c.getContext('2d'), s, 480, 270); fr.push(c); if (i === hit - 1) { const l = canvas(); paint(l.getContext('2d'), s, W, H); R.setLast(l); } s.close(); } else if (fr.length) fr.push(fr[fr.length - 1]);
      if (++i % 5 === 0) { const p = Math.min(99, Math.round(i / hit * 100)); work(`読み込み中 ${p}%`); if (!$('pop').hidden) pop(p); }
    }
    await loadSound(m); if (id !== loadId) return; frames = fr; work(); $('seek').max = R.total() - 1; if (!vid || oldN === 0 || pos >= R.total()) pos = R.total() - 1; $('go').disabled = $('play').disabled = false; if (tab === 't-edit') clipList(); if (mode() === 'layer') sync(); stale = pend = false; delete vid.key; decideUI(); seek(pos); mini(); if (fresh || thumbs.length < 14) picJob = stripPics(m);
  } catch (e) { if (id === loadId) { stale = false; work(); say(ja(e, NG)); if (frames.length) $('go').disabled = $('play').disabled = false; } throw e; }
}
function mini() { if (!R.last || !S.clips) return; const c = canvas(); R.drawFrame(c.getContext('2d'), R.total() - 1); const x = $('fl-r').firstChild.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, 160, 90); }   // 結果画面の小さな見本
function openStrip() {                                           // 位置を探すための再生用動画
  const id = ++stripId; if (vid) { vid.v.pause(); URL.revokeObjectURL(vid.v.src); } const v = document.createElement('video'); v.playsInline = v.muted = true; v.preload = 'auto'; v.src = URL.createObjectURL(B.motion.blob); vid = { v, blob: B.motion.blob }; thumbs = [];
  v.onseeked = v.onloadeddata = () => { if (id === stripId) draw(); }; needle = Math.min(needle, srcEnd); goNeedle(needle);
}
async function stripPics(m) {                                    // 帯に並べる小さな絵。読み取りが重ならないよう、本編を読み終えてから作る
  const id = ++picId; thumbs = [];
  const N = 14, ts = Array.from({ length: N }, (_, i) => m.first + (i + .5) / N * srcEnd);
  try { for await (const s of pick(m, ts)) { if (id !== picId) { s?.close(); return; } const c = canvas(128, 72); if (s) { thumb(c.getContext('2d'), s); s.close(); } thumbs.push(c); drawStrip(); } } catch { }
  if (tab === 't-edit') clipList();
}
function goNeedle(t) { needle = Math.max(0, Math.min(srcEnd - F, Math.round(t * FPS) / FPS)); srcView = true; if (vid && !vid.on) vid.v.currentTime = needle + F * .3; drawStrip(); draw(); }
const pad = 6, sx = (t, w) => pad + t / srcEnd * (w - pad * 2);
function drawStrip() {                                           // 元動画の帯。赤い枠が、使うところ
  const c = $('strip'), w = c.clientWidth, h = 84, q = Math.min(3, devicePixelRatio || 1); if (!w || !srcEnd) return; c.width = w * q; c.height = h * q; const x = c.getContext('2d'); x.scale(q, q); x.fillStyle = '#222'; x.fillRect(0, 0, w, h);
  const X = t => sx(t, w), tw = (w - pad * 2) / 14, sw = Math.min(128, 72 * tw / 68); thumbs.forEach((t, i) => x.drawImage(t, (128 - sw) / 2, 0, sw, 72, pad + i * tw, 8, tw + .5, 68));
  x.fillStyle = 'rgba(20,16,17,.72)'; const cs = [...(S.clips || [])].sort((a, b) => a.a - b.a), s = clip(); let p = 0; for (const k of cs) { if (k.a > p) x.fillRect(X(p), 8, X(k.a) - X(p), 68); p = Math.max(p, k.b); } if (p < srcEnd) x.fillRect(X(p), 8, X(srcEnd) - X(p), 68);
  for (const k of cs) if (k !== s) { x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(X(k.a) + 1, 9, X(k.b) - X(k.a) - 2, 66); }
  if (s) { x.strokeStyle = '#e0182e'; x.lineWidth = 6; x.strokeRect(X(s.a), 5, Math.max(8, X(s.b) - X(s.a)), h - 10); if (sub.edit === 'use') { x.fillStyle = '#e0182e'; x.fillRect(edge === 'first' ? X(s.a) - 3 : X(s.b) - 11, 5, 14, h - 10); } if (sub.edit === 'use' && srcEnd - (s.b - s.a) > .05) { const m = (X(s.a) + X(s.b)) / 2; x.lineWidth = 3; x.strokeStyle = '#141011'; x.fillStyle = '#fff'; for (const d of [-1, 1]) { x.beginPath(); x.moveTo(m + d * 24, 42); x.lineTo(m + d * 7, 29); x.lineTo(m + d * 7, 55); x.closePath(); x.stroke(); x.fill(); } } }
  if (vid?.on || sub.edit === 'split') { x.fillStyle = '#fff'; x.fillRect(X(needle) - 1.5, 2, 3, h - 4); }
}
// 枠を動かす。長さは変わらない
let grip = null; const stripT = e => { const b = $('strip').getBoundingClientRect(); return (e.clientX - b.left - pad) / (b.width - pad * 2) * srcEnd; };
function moveTo(a) { const s = clip(), l = s.b - s.a; s.a = Math.max(0, Math.min(srcEnd - l, Math.round(a * FPS) / FPS)); s.b = s.a + l; goNeedle(edgeT()); useText(); }
$('strip').onpointerdown = e => { if (!srcEnd || busy) return; stopSrc(); stopPlay(); const t = stripT(e), s = clip(), m = 12 / $('strip').clientWidth * srcEnd; if (t < s.a - m || t > s.b + m) moveTo(t - (s.b - s.a) / 2); grip = t - s.a; $('strip').setPointerCapture(e.pointerId); };
$('strip').onpointermove = e => { if (grip !== null) moveTo(stripT(e) - grip); };
$('strip').onpointerup = $('strip').onpointercancel = () => { if (grip === null) return; grip = null; edited(); };
$('strip').onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d && srcEnd) { e.preventDefault(); stopSrc(); moveTo(clip().a + d * (e.shiftKey ? 1 : F)); edited(); } };
const edited = () => { fitDur(); clipList(); reload(); commit(); };
function setLen(v) { stopSrc(); const s = clip(); if (edge === 'first') { s.b = Math.min(srcEnd, s.a + v); s.a = Math.max(0, s.b - v); } else { s.a = Math.max(0, s.b - v); s.b = Math.min(srcEnd, s.a + v); } fitDur(); goNeedle(edgeT());   // 合わせている側は動かさない
  useText(); reload(); }
function useText() {                                             // 動画と結果画面が何秒ずつになるか
  const s = clip(); if (!s) return; const a = R.hit() / FPS, b = S.dur - a, t = v => (+v.toFixed(1)) + '秒'; $('fl-v').textContent = '動画 ' + t(a); $('fl-r').lastChild.textContent = '結果画面 ' + t(b); $('strip').setAttribute('aria-valuetext', `${s.a.toFixed(1)}秒から${s.b.toFixed(1)}秒`);
}
function cutT() { const s = clip(); return Math.round((s.a + (s.b - s.a) * cutAt.at) * FPS) / FPS; }
function showCut() { stopSrc(); goNeedle(cutT()); Rs['c-split'][0].o.textContent = needle.toFixed(1) + '秒'; }
all('.seg button').forEach(b => b.onclick = () => {
  sub[b.parentElement.dataset.seg] = b.dataset.p; stopPlay(); stopSrc(); sync(); if (tab === 't-cut') { toEnd(); draw(); } if (tab !== 't-edit' || !S.clips) return;
  if (sub.edit === 'split') showCut(); else { goNeedle(edgeT()); playPart(500); }
});
$('e-split').onclick = () => { stopSrc(); const c = clip(), t = cutT(); if (t <= c.a || t >= c.b) return; const n = newClip(t, c.b, c.sp); c.b = t; S.clips.splice(S.clips.indexOf(c) + 1, 0, n); csel = n.id; cutAt.at = .5; edited(); };
function clipList() {
  if (!S.clips) return; $('unsplit').hidden = S.clips.length < 2; csel = clip().id; const ol = $('clips'); ol.textContent = '';
  S.clips.forEach((c, i) => {
    const li = document.createElement('li'); li.className = c.id === csel ? 'sel' : ''; li.innerHTML = '<canvas width="128" height="72"></canvas><button class="nm"></button><button>↑</button><button>↓</button><button>削除</button>'; const [cv, nm, up, dn, del] = li.children, L = `${i + 1}つ目`;
    nm.textContent = `${c.a.toFixed(1)}〜${c.b.toFixed(1)}秒${c.sp !== 1 ? `・${c.sp}倍速` : ''}`; up.ariaLabel = L + 'を前へ'; dn.ariaLabel = L + 'を後ろへ'; del.ariaLabel = L + 'を削除'; up.disabled = !i; dn.disabled = i === S.clips.length - 1; del.disabled = S.clips.length < 2;
    const t = thumbs[Math.min(13, Math.floor((c.a + c.b) / 2 / srcEnd * 14))]; if (t) cv.getContext('2d').drawImage(t, 0, 0);
    nm.onclick = cv.onclick = () => { stopSrc(); csel = c.id; goNeedle(c.a); clipList(); }; const mv = d => { S.clips.splice(i, 1); S.clips.splice(i + d, 0, c); edited(); }; up.onclick = () => mv(-1); dn.onclick = () => mv(1);
    del.onclick = () => { S.clips.splice(i, 1); edited(); }; ol.append(li);
  });
  const l = Rs['c-len'][0]; l.el.max = Math.min(17, Math.ceil(srcEnd * 10) / 10); l.show(); Rs['c-clip'][0].show(); Rs['c-split'][0].o.textContent = cutT().toFixed(1) + '秒'; useText(); drawStrip();
}
let stale = false;                                               // 読み直しの途中
const lead = () => S.tr === 'fade' ? Math.min(R.hit(), Math.round(S.fadeLen * FPS)) : 0;
// 決定前は、選んだところを結果画面まで繰り返し見せる（音なし）。「停止」を押すまで続き、押したら「再生」まで動かない
let edge = 'last', looping = true, lp = null, lt, finger = false;   // edge: 最初と最後のどちらの場面で合わせるか
for (const [e, v] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false]]) document.addEventListener(e, () => { finger = v; }, true);
const edgeT = () => { const c = sub.edit === 'use' ? clip() : edge === 'first' ? S.clips[0] : S.clips.at(-1); return edge === 'first' ? c.a : c.b - F; };
function playPart(ms = 0) {                                      // 指が離れていれば繰り返しを始める
  clearTimeout(lt); if (!pend || !looping || tab !== 't-edit') return;
  lt = setTimeout(() => finger ? playPart(150) : startLoop(), ms);
}
const frame = () => new Promise(ok => requestAnimationFrame(ok));
async function startLoop() {
  if (!pend || !vid || busy || job || tab !== 't-edit' || document.hidden) return; stopPlay(); stopSrc(); $('tap').hidden = true; const me = lp = {}, my = vid, v = my.v; my.on = true; $('play').textContent = '停止';
  try {
    while (lp === me) {
      const hit = R.hit() - lead(), from = edge === 'last' ? Math.max(0, hit - 45) : 0; let k = 0;
      for (const c of [...S.clips]) {                            // 元の動画を、使う順に流す
        const n = nf(c), i = Math.max(from, k), e = Math.min(hit, k + n); if (i < e) {
          const t = c.a + (i - k) * c.sp / FPS, to = c.a + (e - k) * c.sp / FPS - F; const p = new Promise(ok => v.addEventListener('seeked', ok, { once: true })); v.currentTime = t; await limit(p, 4000); if (lp !== me) return;
          v.playbackRate = c.sp; await v.play(); if (lp !== me) return; srcView = true;
          while (lp === me && v.currentTime < to && !v.ended) { needle = v.currentTime; pos = Math.min(e - 1, Math.max(i, Math.round(i + (needle - t) / c.sp * FPS))); drawStrip(); paintView(); await frame(); }
          if (lp !== me) return; v.pause();
        } k += n;
      }
      if (!await still() || lp !== me) { if (lp === me) stopSrc(); return; }
      for (let j = 0; j < R.flashes(); j++) R.red(j); R.final(); if (S.showUI && !R.ui) R.buildUI();   // 重い処理を先に済ませる
      srcView = false; const p0 = performance.now(), end = Math.min(R.total(), R.hit() + 75);
      while (lp === me) { const i = hit + Math.floor((performance.now() - p0) / 1000 * FPS); if (i >= end) break; pos = i; paintView(); await frame(); }
    }
  } catch (e) { if (lp !== me) return; stopSrc(); if (e.name === 'NotAllowedError') $('tap').hidden = false; }   // 低電力モードなどで断られたら、押して再生してもらう
}
function stopSrc() { clearTimeout(lt); if (!lp) return; lp = null; $('play').textContent = '再生'; if (!vid) return; vid.on = false; vid.v.pause(); goNeedle(edgeT()); }
all('#edge button').forEach(b => b.onclick = () => { edge = b.dataset.v; stopPlay(); stopSrc(); sync(); goNeedle(edgeT()); playPart(500); });
new ResizeObserver(() => drawStrip()).observe($('strip'));
// 下へスクロールしても、上の画面のすぐ下にタブを残す（横並びの広い画面では一番上）
const wide = matchMedia('(min-width:960px)'), under = () => wide.matches || getComputedStyle($('stage')).position !== 'sticky' ? 0 : $('stage').offsetHeight, stick = () => $('tabs').style.setProperty('--st', under() + 'px');
new ResizeObserver(stick).observe($('stage')); wide.onchange = stick;
function toTop() { const y = document.querySelector('main').getBoundingClientRect().top + scrollY - under(); if (scrollY > y) scrollTo(0, y); }   // タブを替えたら、その画面の頭から見せる

// ---- プレビュー ----
let raf; function draw() { cancelAnimationFrame(raf); raf = requestAnimationFrame(paintView); }
function paintView() {
  $('time').textContent = (pos / FPS).toFixed(2) + '秒'; $('seek').value = pos;
  vx.setTransform(1, 0, 0, 1, 0, 0); if (!R.base) return;
  if (tab === 't-edit' && srcView && !playing && vid?.v.readyState >= 2) {
    const v = vid.v; paint(vx, { displayWidth: v.videoWidth, displayHeight: v.videoHeight, draw: (x, ...a) => x.drawImage(v, ...a) }, 960, 540); $('time').textContent = lp ? '音なし' : '元動画'; if (pend && !lp && S.clips && edge === 'last' && sub.edit !== 'split' && needle >= S.clips.at(-1).b - F * 1.5 && needle <= S.clips.at(-1).b) { vx.save(); vx.scale(960 / W, 540 / H); R.inks(vx); vx.restore(); } if (sub.edit === 'frame' && !moved) cross(); return;
  }
  if (lp) $('time').textContent = '音なし';
  scr ||= canvas(); const x = scr.getContext('2d'); R.drawFrame(x, pos, B.motion ? frames[Math.min(pos, frames.length - 1)] : PLAIN); vx.drawImage(scr, 0, 0, 960, 540);
  if (mode() === 'hit' && !playing) { const X = S.hx * 9.6, Y = S.hy * 5.4; for (const [c, w] of [['#fff', 6], ['#be0f22', 3]]) { vx.strokeStyle = c; vx.lineWidth = w; vx.beginPath(); vx.arc(X, Y, 18, 0, 7); vx.moveTo(X - 30, Y); vx.lineTo(X + 30, Y); vx.moveTo(X, Y - 30); vx.lineTo(X, Y + 30); vx.stroke(); } }
}
function cross() {                                               // 指で動かせることを示す十字の矢印。一度動かしたら消す
  vx.save(); vx.translate(480, 270); for (const [c, w] of [['rgba(20,16,17,.85)', 22], ['#fff', 10]]) { vx.strokeStyle = c; vx.lineWidth = w; vx.lineCap = vx.lineJoin = 'round'; vx.beginPath(); for (let i = 0; i < 4; i++) { vx.moveTo(0, 0); vx.lineTo(0, -84); vx.moveTo(-24, -60); vx.lineTo(0, -84); vx.lineTo(24, -60); vx.rotate(Math.PI / 2); } vx.stroke(); } vx.restore();
}
let scr;
function seek(i) { pos = Math.max(0, Math.min(R.total() - 1, Math.round(i))); draw(); }
$('seek').oninput = e => { $('tap').hidden = true; stopPlay(); stopSrc(); if (pend && tab === 't-edit') return seekPend(+e.target.value); srcView = false; seek(+e.target.value); };
const parts = () => [['mo', S.volM, 0], ['bgm', S.volB, 0], ['voice', S.volV, S.voiceAt], ['se', S.volE, 0]].filter(p => A[p[0]] && p[1] > 0);
function play1(c, dest, from, at) { for (const [k, v, t] of parts()) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = A[k]; g.gain.value = v / 100; s.connect(g).connect(dest); if (c === actx) (play1.g ||= {})[k] = g; const o = from - t; if (o < A[k].duration) s.start(at + Math.max(0, -o), Math.max(0, o)); (play1.on ||= []).push(s); } }
let primed = null;
function tapLoop() { looping = true; if (vid) vid.v.play().then(() => { if (!lp) vid?.v.pause(); }, () => { }); startLoop(); }   // 押した瞬間に再生の許しをもらう。低電力モードでも流れる
$('tap').onclick = tapLoop;
$('play').onclick = () => {
  if (lp) { looping = false; return stopSrc(); } if (playing) return stopPlay(); if (pend) return tapLoop();
  if (pos >= R.total() - 1) pos = 0; run(R.total());
};
function peek() { if (busy || $('play').disabled) return; stopPlay(); stopSrc(); pos = Math.max(0, R.hit() - 18 - (S.tr === 'fade' ? Math.round(S.fadeLen * FPS) : 0)); run(Math.min(R.total(), R.hit() + 66)); }   // 切り替わりの前後だけ再生
// iPhoneは、イヤホンや通話で音の出口が変わると、使い回した再生機能の音が崩れることがある。再生のたびに新しく作る
function freshAudio() { const o = actx; actx = null; const c = ac(); if (o) setTimeout(() => o.close().catch(() => { }), 200); return c; }
function limiter(c) { const l = c.createDynamicsCompressor(); l.threshold.value = -2; l.knee.value = 0; l.ratio.value = 20; l.attack.value = .001; l.release.value = .08; l.connect(c.destination); return l; }   // 重ねた音が割れないように抑える
async function run(end, quiet) {
  stopPlay(); $('res').pause();                                   // 前の音や、完成した動画の音と重ねない
  srcView = false; 
  for (let j = 0; j < R.flashes(); j++) R.red(j); R.final(); if (S.showUI && !R.ui) R.buildUI();       // 重い処理を先に済ませて、再生を止めない
  const from = pos / FPS, me = playing = {}; play1.on = []; play1.g = {}; play1.out = null; $('play').textContent = '停止';
  let c; if (!quiet) { c = primed || freshAudio(); primed = null; await Promise.race([c.resume().catch(() => { }), new Promise(ok => setTimeout(ok, 400))]); if (playing !== me) return; }   // 音の準備ができてから、絵と同時に始める
  const p0 = performance.now() + (quiet ? 0 : 60);
  if (c) { const t0 = c.currentTime + .06, out = play1.out = c.createGain(); out.gain.setValueAtTime(from > 0 ? 0 : 1, t0); if (from > 0) out.gain.linearRampToValueAtTime(1, t0 + .02); out.connect(parts().length > 1 ? limiter(c) : c.destination); play1(c, out, from, t0); }
  const step = () => { if (playing !== me) return; const t = from + Math.max(0, (performance.now() - p0) / 1000), i = Math.floor(t * FPS); if (i >= end) { pos = end - 1; stopPlay(); return draw(); } pos = i; paintView(); requestAnimationFrame(step); }; step();
};
function stopPlay() { if (!playing) return; playing = null; const o = play1.out, n = o ? o.context.currentTime : 0; if (o) { o.gain.cancelScheduledValues(n); o.gain.setTargetAtTime(0, n, .01); } (play1.on || []).forEach(s => { try { s.stop(n + .06); } catch { } }); $('play').textContent = '再生'; draw(); }

// ---- プレビュー上の操作 ----
let drag = null; const at = e => { const b = view.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * W, (e.clientY - b.top) / b.height * H]; };
const pts = new Map(); let hold = null, moved = false;
function grab() {                                                // 今の指の位置を基準にする。指が増減したときも取り直す
  const p = [...pts.values()], v = vid?.v; if (!p.length || !v?.videoWidth) { hold = null; return; }
  hold = { c: mid(p), d: p.length > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0, z: S.fz, b: box(v.videoWidth, v.videoHeight, W, H) };
}
const mid = p => [p.slice(0, 2).reduce((t, q) => t + q[0], 0) / Math.min(2, p.length), p.slice(0, 2).reduce((t, q) => t + q[1], 0) / Math.min(2, p.length)];
function pull() {
  const p = [...pts.values()], c = mid(p), v = vid.v, h = hold; if (h.d && p.length > 1) S.fz = Math.round(Math.max(Math.floor(fit * 100), Math.min(300, h.z * Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) / h.d)));
  const b = box(v.videoWidth, v.videoHeight, W, H), k = b.dw / h.b.dw, to = (o, d, w) => Math.abs(w - d) < 1 ? 50 : Math.max(0, Math.min(100, o / (w - d) * 100));
  S.fx = to(c[0] - (h.c[0] - h.b.x) * k, b.dw, W); S.fy = to(c[1] - (h.c[1] - h.b.y) * k, b.dh, H); framed();
}
view.onpointerdown = e => {
  if (tab === 't-edit') { if (!B.motion || busy || sub.edit !== 'frame') return; moved = true; stopPlay(); stopSrc(); srcView = true; draw(); pts.set(e.pointerId, at(e)); grab(); view.setPointerCapture(e.pointerId); return; }
  if (playing) return; const p = at(e);
  if (mode() === 'hit') { S.hx = Math.round(p[0] / W * 100); S.hy = Math.round(p[1] / H * 100); drag = { hit: 1 }; changed(); }
  else if (mode() === 'layer' && cur()) { if (pos < R.hit() + HIT) seek(R.total() - 1); drag = { p, x: cur().x, y: cur().y }; }
  if (drag) { view.setPointerCapture(e.pointerId); e.preventDefault(); }
};
view.onpointermove = e => { const p = at(e); if (pts.has(e.pointerId)) { pts.set(e.pointerId, p); if (hold && (hold.on ||= pts.size > 1 || Math.hypot(p[0] - hold.c[0], p[1] - hold.c[1]) > 12)) pull(); return; } if (drag?.hit) { S.hx = Math.max(0, Math.min(100, Math.round(p[0] / W * 100))); S.hy = Math.max(0, Math.min(100, Math.round(p[1] / H * 100))); changed(); } else if (drag) { const l = cur(); l.x = Math.round(drag.x + (p[0] - drag.p[0]) / W * 100); l.y = Math.round(drag.y + (p[1] - drag.p[1]) / H * 100); Rs['c-layer'].forEach(r => r.show()); changed(); } };
view.onpointerup = view.onpointercancel = e => { if (pts.delete(e.pointerId)) { const on = hold?.on; grab(); if (hold) hold.on = on; else commit(); return; } if (drag) { drag = null; commit(); } };
$('c-len-len').onchange = () => playPart();                       // 長さを変え終わったら、同じように最後まで見せる
// ---- レイヤー ----
function inkGrid() {
  const g = $('inks'); g.textContent = ''; const used = new Set(S.layers.filter(l => l.type === 'ink' && l.on).map(l => l.src));
  for (const [k, v] of Object.entries(A.inks)) { const b = document.createElement('button'), c = canvas(160, 90); c.getContext('2d').drawImage(R.ink(k, 'all'), 0, 0, 160, 90); b.append(c); b.ariaLabel = v.name; b.ariaPressed = used.has(k); b.onclick = () => useInk(k); g.append(b); }
  const f = document.createElement('label'); f.className = 'file'; f.textContent = '画像を追加'; const i = document.createElement('input'); i.type = 'file'; i.id = 'f-ink'; i.accept = 'image/*' + ANY; i.multiple = true; i.onchange = addInks; f.append(i); g.append(f);
}
function useInk(k) { let l = cur(); if (!l) { l = layer(k, 'all'); S.layers.push(l); sel = l.id; } l.src = k; l.on = true; toEnd(); sync(); changed(); }
const toEnd = () => { stopPlay(); if (pos < R.hit() + HIT) seek(R.total() - 1); };
const RN = { all: '全体', left: '左側', right: '右側', top: '上側', bottom: '下側' };
function list() {
  const ol = $('list'); ol.textContent = '';
  [...S.layers].reverse().forEach((l, k, a) => {
    const i = S.layers.indexOf(l), li = document.createElement('li'); li.className = l.id === sel ? 'sel' : '';
    const nm = (A.inks[l.src]?.name || '素材なし') + '・' + RN[l.range];
    li.innerHTML = '<input type="checkbox"><canvas width="128" height="72"></canvas><button class="nm"></button><button>↑</button><button>↓</button>'; const [c, cv, n, up, dn] = li.children;
    n.textContent = nm; c.checked = l.on; c.ariaLabel = nm + 'を表示'; up.ariaLabel = nm + 'を手前へ'; dn.ariaLabel = nm + 'を奥へ'; up.disabled = k === 0; dn.disabled = k === a.length - 1;
    const im = R.ink(l.src, l.range); if (im) cv.getContext('2d').drawImage(im, 0, 0, 128, 72);
    c.onchange = () => { l.on = c.checked; changed(); }; n.onclick = cv.onclick = () => { if (l.type === 'ink') { sel = l.id; sync(); } };
    const mv = d => { [S.layers[i], S.layers[i + d]] = [S.layers[i + d], S.layers[i]]; toEnd(); sync(); changed(); }; up.onclick = () => mv(1); dn.onclick = () => mv(-1); ol.append(li);
  });
}
$('l-src').onchange = e => { cur().src = e.target.value; sync(); changed(); }; $('l-range').onchange = e => { cur().range = e.target.value; sync(); changed(); };
$('l-fh').onclick = () => { cur().fh = !cur().fh; sync(); changed(); }; $('l-fv').onclick = () => { cur().fv = !cur().fv; sync(); changed(); };
$('l-dup').onclick = () => { const l = cur(), n = { ...l, id: layer().id }; S.layers.splice(S.layers.indexOf(l) + 1, 0, n); sel = n.id; sync(); changed(); };
$('l-del').onclick = () => { S.layers = S.layers.filter(l => l.id !== sel); sel = S.layers.find(l => l.type === 'ink')?.id; sync(); changed(); };
$('l-add').onclick = () => { const l = layer(Object.keys(A.inks)[0], 'all'); S.layers.push(l); sel = l.id; sync(); changed(); };

// ---- 画面の同期 ----
const TABS = [['t-edit', '動画'], ['t-text', '文字'], ['t-layer', '墨'], ['t-cut', '切り替え'], ['t-snd', '音'], ['t-more', 'その他']];
$('tabs').innerHTML = TABS.map(t => `<button role="tab" id="b-${t[0]}" aria-controls="${t[0]}">${t[1]}</button>`).join('');
function show(t) { if (tab !== t && !busy && !$('go').disabled) say(''); stopSrc(); tab = t; srcView = true; if (t === 't-edit' && B.motion) mini(); if (t === 't-layer' || t === 't-text' || t === 't-cut') toEnd(); sync(); draw(); }
TABS.forEach(t => $('b-' + t[0]).onclick = async () => { if (busy || (pend && t[0] !== 't-edit' && !await settle())) return; show(t[0]); toTop(); });
function sync() {
  if (!cur()) sel = S.layers.find(l => l.type === 'ink')?.id;
  TABS.forEach(t => { $(t[0]).hidden = t[0] !== tab; $('b-' + t[0]).ariaSelected = t[0] === tab; });
  Object.values(Rs).flat().forEach(r => r.show()); for (const k of ['name', 'call', 'l1', 'l2']) if ($('i-' + k).value !== S[k]) $('i-' + k).value = S[k];
  const press = (box, v) => all(`#${box} button[data-v]`).forEach(b => b.ariaPressed = b.dataset.v === v); press('winner', S.winner); press('edge', edge); $('edge').hidden = sub.edit === 'split'; press('tr', S.tr); { const own = !!S.tone && !TONES.some(t => t[0] === S.tone); all('#tones button').forEach(b => b.ariaPressed = b.dataset.c === S.tone); $('tone-l').classList.toggle('on', own); $('tone-l').style.setProperty('--c', own ? S.tone : 'transparent'); $('c-tone').hidden = !S.tone; } $('noise').checked = S.noise; $('noise').parentElement.hidden = S.tr === 'noise'; $('c-noise').hidden = !S.noise && S.tr !== 'noise'; $('c-fade').hidden = S.tr !== 'fade'; $('d-hit').hidden = S.tr === 'fade'; Rs['c-hit'][0].el.parentElement.hidden = $('glow').parentElement.hidden = S.tr === 'noise';
  $('glow').checked = S.glow; $('showUI').checked = S.showUI; for (const [k] of [...SRC, ...SND]) { $('n-' + k).textContent = B[k]?.name || 'なし'; if ($('d-' + k)) $('d-' + k).disabled = !B[k]; }
  for (const [k] of SND) $('v-' + k).hidden = !B[k];
  $('mo-n').textContent = !B.motion ? '動画を選ぶと使えます' : hasSnd ? (S.mo ? '入れる' : '入れない') : '音のない動画です'; all('#mo button').forEach(b => { b.disabled = !hasSnd; b.ariaPressed = hasSnd && (b.dataset.v === 'on') === S.mo; }); $('mo-v').hidden = !S.mo || !A.mo; $('duck').checked = S.duck;
  bars(); decideUI();
  for (const [k, v] of Object.entries(sub)) { all(`[data-seg=${k}] button`).forEach(b => b.ariaPressed = b.dataset.p === v); all(`[data-panel^='${k}:']`).forEach(p => p.hidden = p.dataset.panel !== `${k}:${v}`); } $('strip').hidden = sub.edit === 'frame';
  view.classList.toggle('grab', (tab === 't-edit' && sub.edit === 'frame' && !!B.motion) || mode() === 'hit' || (mode() === 'layer' && !!cur()));
  $('usebox').hidden = !B.motion; $('f-motion').parentElement.classList.toggle('main', !B.motion);
  if (tab === 't-edit' && S.clips && srcEnd) clipList();
  if (tab === 't-layer') { inkGrid(); list(); const l = cur(); $('ed').hidden = !l; $('l-src').textContent = ''; for (const [k, v] of Object.entries(A.inks)) $('l-src').add(new Option(v.name, k)); if (l) { $('l-src').value = l.src; $('l-range').value = l.range; $('l-fh').ariaPressed = l.fh; $('l-fv').ariaPressed = l.fv; } }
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
    const c = new OfflineAudioContext(2, Math.round(dur * 48000), 48000), lim = limiter(c); play1(c, p.length > 1 ? lim : c.destination, 0, 0); mix = await c.startRendering();
    if (!await MB.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000 }).catch(() => false)) await import('./vendor/aac-encoder-1.66.5.min.mjs').then(q => q.registerAacEncoder()).catch(e => console.warn(e));   // AACを作れないブラウザだけ、部品を読み込む
    const ac = await firstOk('canEncodeAudio', ['aac', 'opus', 'mp3', 'flac'], { numberOfChannels: 2, sampleRate: 48000 }); if (!ac) throw new Error('このブラウザは音声の書き出しに対応していません'); asrc = new MB.AudioBufferSource({ codec: ac, ...(ac === 'flac' ? {} : { bitrate: ac === 'opus' ? 192e3 : 192e3 }) }); o.addAudioTrack(asrc); if (ac !== 'aac') note = `音声の形式は${ac}。再生できないアプリがあります`;
  }
  await o.start();
  if (copy) { const cfg = await copy.getDecoderConfig(); let first = true; for await (const k of new MB.EncodedPacketSink(copy).packets()) { if (k.timestamp >= dur) break; await asrc.add(k, first ? { decoderConfig: cfg } : undefined); first = false; } } else if (mix) await asrc.add(mix);
  const m = await openMotion(), mc = canvas(), mx = mc.getContext('2d'); let i = 0;
  for await (const s of pick(m, plan(m, hit))) { if (s) { paint(mx, s, W, H); s.close(); } R.drawFrame(x, i, mc); await push(v, x, i); i++; onP(i / total); }
  for (; i < total; i++) { R.drawFrame(x, i); await push(v, x, i); onP(i / total); if (i % 4 === 0) await new Promise(r => setTimeout(r)); }
  await o.finalize(); return { blob: new Blob([o.target.buffer], { type: 'video/mp4' }), note: [`${W}×${H}・${FPS}fps・${dur}秒`, vc === 'avc' ? 'H.264' : vc, note].filter(Boolean).join('、') };
}
$('go').onclick = async () => {
  if (busy || (pend && !await settle())) return;
  busy = true; stopPlay(); $('go').disabled = $('play').disabled = true; const main = document.querySelector('main'); main.inert = true;
  try { const r = await render(p => { work(`書き出し中 ${Math.round(p * 100)}%`); }); out = r.blob; const v = $('res'); if (v.src) URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(out); $('info').textContent = `${r.note}、${(out.size / 1e6).toFixed(1)}MB`; $('save-n').hidden = !toPhotos(out); $('out').hidden = false; say(''); main.inert = false; $('out').scrollIntoView({ block: 'end' }); }
  catch (e) { say('書き出せませんでした。' + ja(e, 'もう一度押すか、SafariかChromeで開いて試してください')); console.error(e); }
  main.inert = false; busy = false; work(); $('go').disabled = $('play').disabled = false; draw();
};
async function save(name, data) {
  const d = window.claude?.use ? await window.claude.use('downloads') : null;
  try { if (d) await d.save({ filename: name, data }); else if (!window.claude) { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = name; a.click(); } else say('この表示では保存できません。ブラウザでこのページを開いてから保存してください'); } catch (e) { say('保存しませんでした。もう一度押すとやり直せます'); }
}
$('res').onplay = () => stopPlay();
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopPlay(); stopSrc(); } else playPart(300); });
// iPhoneは共有の画面から「ビデオを保存」で写真アプリへ入る。使えないときと、ほかの端末は、ふつうに保存する
const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const toPhotos = b => { try { const f = new File([b], 'victory_result.mp4', { type: 'video/mp4' }); return iOS && !window.claude && navigator.canShare?.({ files: [f] }) ? f : null; } catch { return null; } };
$('save').onclick = async () => {
  if (!out) return; $('res').pause(); const f = toPhotos(out);
  if (f) try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; console.warn(e); }   // 共有をやめたときは何もしない
  save('victory_result.mp4', out);
};
const png = c => new Promise(r => c.toBlob(r, 'image/png'));
$('s-frame').onclick = async () => { if (R.last) save('last_frame.png', await png(R.last)); };

// ---- 開始 ----
const fonts = () => Promise.race([Promise.all([document.fonts.load('700 40px "Barlow Condensed"', 'RESULT0123' + S.name), document.fonts.load('400 40px "Noto Sans JP"', '再戦キャラクターセレクトステージ対設定リプレイを見るモード勝率%0123456789' + S.l1 + S.l2 + S.name)]).catch(() => { }), new Promise(r => setTimeout(r, 6000))]);
const get = async f => { const r = await fetch('./sample/' + f); if (!r.ok) throw new Error('見本を読み込めませんでした'); return r.blob(); };
async function sample() {
  S = R.S = START(); B = {}; for (const k of Object.keys(A)) delete A[k]; A.inks = {}; R.inkCache.clear(); hist = []; needle = 0; last = JSON.stringify(S);
  const f = { bgm: ['bgm.mp4', '標準のBGM'], ink1: ['ink1.jpg', '曲線の墨'], ink2: ['ink2.jpg', '交差の墨'], ink3: ['ink3.jpg', '渦の墨'], ink4: ['ink4.jpg', '斜めの墨'], ink5: ['ink5.png', '細い墨'] };
  const g = await Promise.all(Object.entries(f).map(async ([k, [p, n]]) => [k, await get(p), n]));
  for (const [k, b, n] of g) B[k] = { blob: b, name: n, ink: k.startsWith('ink') };
}
// 動画を選ぶ前は無地の背景。文字と最後の動きだけを確認できる
const DEMO = 150, PLAIN = canvas(); { const x = PLAIN.getContext('2d'); x.fillStyle = '#4a4446'; x.fillRect(0, 0, W, H); }
function blank() {
  pend = false; picId++; if (vid) { vid.on = false; vid.v.pause(); } vid = null; thumbs = []; frames = []; srcEnd = 0; hasSnd = false; delete A.mo; whole = null; fit = 1; R.n = DEMO; R.setLast(PLAIN); $('seek').max = R.total() - 1; pos = 0; $('go').disabled = true; $('play').disabled = false; work();
}
function tidy() {                                                // 切り抜きがあった頃の保存を、今の形に直す
  delete B.mask; delete S.bg; delete S.bgColor; S.layers = S.layers.filter(l => l.type === 'ink');
  if (S.place) { const l = S.layers.find(l => l.on) || S.layers[0]; if (l) { l.range = 'all'; S.layers = [l]; } } delete S.place;
}
async function boot(reset) {
  work('読み込み中'); say(''); try {
    const old = reset ? null : await idb('get', 'now'); if (old?.S?.layers && old.B?.ink1 && old.B.motion?.name !== '見本の動画') { S = R.S = { ...START(), ...old.S }; B = old.B; tidy(); S.name = caps(S.name); S.call = caps(S.call); for (const k of ['left', 'right']) if (/^見本/.test(B[k]?.name)) delete B[k]; for (const [k, v] of [['name', 'MASTER OF DARK MECHA INMU FRIED RICE'], ['l1', 'ゴミ処理イキだ……'], ['l2', 'そのガラクタを…']]) if (S[k] === v) S[k] = ''; last = JSON.stringify(S); } else await sample();
    for (const [k, v] of Object.entries(B)) { if (!v) continue; if (v.ink) await addInk(k, v.blob, v.name); else if (k === 'left' || k === 'right') A[k] = await img(v.blob); else if (k === 'bgm' || k === 'voice' || k === 'se') A[k] = await decodeAudio(v.blob).catch(() => null); }
    await fonts(); R.n = 0; if (B.motion) await loadMotion(); else blank(); sync(); srcView = false; pos = 0; draw();
  } catch (e) { console.error(e); if (!reset) return boot(true); say(ja(e, '読み込めませんでした。ページを開き直してください')); }
}
for (const d of ['d-layer', 'd-hit']) $(d).ontoggle = () => { sync(); draw(); };
// 設定だけ戻す：入れた動画・画像・音と、打った文字は残す。「戻す」で取り消せる
async function resetSet() {
  clearTimeout(ht); commit(); const was = JSON.stringify(S), k = S; S = R.S = { ...START(), name: k.name, call: k.call, l1: k.l1, l2: k.l2, mo: k.mo }; sel = csel = undefined; needle = 0; pos = 0; R.dirty();
  try { if (B.motion) { pop(0); await loadMotion(); } hist.push(was); last = JSON.stringify(S); $('undo').disabled = false; }
  catch { S = R.S = JSON.parse(was); R.dirty(); if (B.motion) await loadMotion().catch(() => { }); }
  pop(null); srcView = true; seek(tab === 't-edit' ? 0 : R.total() - 1); if (tab === 't-edit' && S.clips) goNeedle(clip().a); sync(); store();
}
$('reset').onclick = async () => {
  if (busy) return; stopPlay(); stopSrc(); const a = await ask('ask-r'); if (!a) return; say('');
  if (a === 'set') return resetSet();
  clearTimeout(ht); clearTimeout(st); out = null; $('out').hidden = true; $('undo').disabled = true; sub.edit = 'use'; sub.text = 'name'; await idb('delete', 'now'); await boot(true); show('t-edit'); srcView = false; seek(0);
};
sync(); boot();

