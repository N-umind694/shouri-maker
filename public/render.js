// 勝利演出の描画。画面の全コマは drawFrame(ctx, i) が作る。プレビューと書き出しで同じものを使う。
export const W = 1600, H = 900, FPS = 30;
const ZOOM = [1.30, 1.24, 1.17, 1.12, 1.085, 1.06, 1.04, 1.025, 1.012, 1.004];
const BURST = [1.50, 1.38, 1.26, 1.16, 1.09, 1.04, 1.01, 1, 1, 1];
const SHAKE = [[.5, 0], [1, .8], [-1, -.9], [.9, -.7], [-.8, .8], [.7, .6], [-.6, -.6], [.5, .4], [-.3, -.3], [0, 0]];
export const HIT = ZOOM.length;
const u = v => v * W / 910;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const BAR = '"Barlow Condensed", sans-serif', JP = '"Noto Sans JP", "Hiragino Sans", "Noto Sans CJK JP", sans-serif';

export function canvas(w = W, h = H) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const ctxOf = (c, read) => c.getContext('2d', read ? { willReadFrequently: true } : undefined);
export function cover(img, w = W, h = H, box) {
  const c = canvas(w, h), x = ctxOf(c), iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  let sw = Math.min(iw, ih * w / h), sh = sw * h / w, sx = (iw - sw) / 2, sy = (ih - sh) / 2;
  if (box) { sw /= box.z; sh /= box.z; sx = clamp(iw * box.x / 100 - sw / 2, 0, iw - sw); sy = clamp(ih * box.y / 100 - sh / 2, 0, ih - sh); }
  x.imageSmoothingQuality = 'high'; x.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  return c;
}
// ctx.filter が使えない iPhone でも動くよう、ぼかしは自前で行う（箱ぼかし3回）
function blurPlane(a, w, h, r) {
  if (r < 1) return a;
  let s = Float32Array.from(a), t = new Float32Array(a.length); const k = 1 / (2 * r + 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      const o = y * w; let v = s[o] * (r + 1); for (let i = 1; i <= r; i++) v += s[o + Math.min(i, w - 1)];
      for (let x = 0; x < w; x++) { t[o + x] = v * k; v += s[o + Math.min(x + r + 1, w - 1)] - s[o + Math.max(x - r, 0)]; }
    }
    for (let x = 0; x < w; x++) {
      let v = t[x] * (r + 1); for (let i = 1; i <= r; i++) v += t[Math.min(i, h - 1) * w + x];
      for (let y = 0; y < h; y++) { s[y * w + x] = v * k; v += t[Math.min(y + r + 1, h - 1) * w + x] - t[Math.max(y - r, 0) * w + x]; }
    }
  }
  return s;
}
function blurCanvas(src, sigma, q = 4) {
  const w = Math.round(src.width / q), h = Math.round(src.height / q), c = canvas(w, h), x = ctxOf(c, true);
  x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h), n = w * h, r = Math.max(1, Math.round(sigma / q));
  for (let k = 0; k < 4; k++) {
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = k < 3 ? d.data[i * 4 + k] * d.data[i * 4 + 3] / 255 : d.data[i * 4 + 3];
    const b = blurPlane(a, w, h, r); if (k < 3) for (let i = 0; i < n; i++) d.data[i * 4 + k] = b[i]; else for (let i = 0; i < n; i++) d.data[i * 4 + 3] = b[i];
  }
  for (let i = 0; i < n; i++) { const a = d.data[i * 4 + 3]; if (a && a < 255) for (let k = 0; k < 3; k++) d.data[i * 4 + k] = d.data[i * 4 + k] * 255 / a; }
  x.putImageData(d, 0, 0);
  const o = canvas(src.width, src.height), y = ctxOf(o); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, o.width, o.height); return o;
}

// ---- 筆素材：白い紙を透明にする ----
export function keyInk(img) {
  const c = cover(img), x = ctxOf(c, true), d = x.getImageData(0, 0, W, H), p = d.data;
  let clear = 0; for (let i = 3; i < p.length; i += 64) if (p[i] < 250) clear++;
  if (clear > p.length / 64 * .02) return c;                    // もともと透過なら、そのまま使う
  for (let i = 0; i < p.length; i += 4) {
    const a = clamp((250 - Math.min(p[i], p[i + 1], p[i + 2])) / 200, 0, 1);   // 紙の白がどれだけ混ざっているか
    if (a <= 0) { p[i + 3] = 0; continue; }
    for (let k = 0; k < 3; k++) p[i + k] = clamp((p[i + k] - 255 * (1 - a)) / Math.max(a, .08), 0, 255);
    p[i + 3] = a * 255;
  }
  x.putImageData(d, 0, 0); return c;
}
// 筆のかたまりごとに左右上下へ振り分ける。線の途中では切らない
export function splitInk(ink, range) {
  if (range === 'all') return ink;
  const q = 8, w = W / q, h = Math.floor(H / q), s = canvas(w, h), x = ctxOf(s, true); x.drawImage(ink, 0, 0, w, h);
  const a = x.getImageData(0, 0, w, h).data, on = new Uint8Array(w * h), lab = new Int32Array(w * h), side = [0];
  for (let i = 0; i < w * h; i++) on[i] = a[i * 4 + 3] > 70 ? 1 : 0;
  const horiz = range === 'left' || range === 'right', first = range === 'left' || range === 'top';
  for (let i = 0; i < w * h; i++) {
    if (!on[i] || lab[i]) continue;
    const id = side.length, st = [i]; lab[i] = id; let m = 0, n = 0;
    while (st.length) {
      const j = st.pop(), px = j % w, py = (j - px) / w; m += horiz ? px / w : py / h; n++;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = px + dx, Y = py + dy, k = Y * w + X;
        if (X >= 0 && Y >= 0 && X < w && Y < h && on[k] && !lab[k]) { lab[k] = id; st.push(k); }
      }
    }
    side.push(m / n < .5 === first ? 1 : 0);
  }
  const mk = x.createImageData(w, h);                            // 薄い端は最寄りのかたまりに合わせる
  for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) {
    let id = lab[y * w + X];
    for (let r = 1; !id && r <= 5; r++) for (let t = -r; t <= r && !id; t++) for (const [dx, dy] of [[t, -r], [t, r], [-r, t], [r, t]]) {
      const Y = y + dy, Z = X + dx; if (Z >= 0 && Y >= 0 && Z < w && Y < h && lab[Y * w + Z]) { id = lab[Y * w + Z]; break; }
    }
    mk.data[(y * w + X) * 4 + 3] = (id ? side[id] : ((horiz ? X / w : y / h) < .5) === first) ? 255 : 0;
  }
  x.putImageData(mk, 0, 0);
  const o = canvas(), y = ctxOf(o); y.drawImage(ink, 0, 0); y.globalCompositeOperation = 'destination-in'; y.drawImage(s, 0, 0, W, H); return o;
}

// ---- 冒頭の角ばった文字 ----
const G = { A: '0a 01 10 60 6a 4a 46 26 2a/22 42 44 24', B: '00 50 61 64 55 66 69 5a 0a/22 42 44 24/26 46 48 28', C: '01 10 50 61 63 43 42 22 28 48 47 67 69 5a 1a 09', D: '00 40 62 68 4a 0a/22 42 48 28', E: '00 60 62 22 24 54 56 26 28 68 6a 0a', F: '00 60 62 22 24 54 56 26 2a 0a', G: '01 10 50 61 63 43 42 22 28 48 46 36 34 64 6a 1a 09', H: '00 20 24 44 40 60 6a 4a 46 26 2a 0a', I: '00 20 2a 0a', J: '40 60 69 5a 1a 09 07 27 28 48', K: '00 20 24 40 60 35 6a 4a 26 2a 0a', L: '00 20 28 68 6a 0a', M: '00 20 44 60 80 8a 6a 64 48 24 2a 0a', N: '00 20 45 40 60 6a 4a 25 2a 0a', O: '01 10 50 61 69 5a 1a 09/22 42 48 28', P: '00 50 61 65 56 26 2a 0a/22 42 44 24', Q: '01 10 50 61 68 7a 5a 49 19 08/22 42 47 27', R: '00 50 61 65 46 6a 4a 26 2a 0a/22 42 44 24', S: '09 07 27 28 48 46 16 05 01 10 50 61 63 43 42 22 24 54 65 69 5a 1a', T: '00 60 62 42 4a 2a 22 02', U: '00 20 28 48 40 60 69 5a 1a 09', V: '00 20 36 40 60 4a 2a', W: '00 20 36 40 60 76 80 a0 8a 6a 55 4a 2a', X: '00 20 33 40 60 45 6a 4a 37 2a 0a 25', Y: '00 20 34 40 60 46 4a 2a 26', Z: '00 60 62 28 68 6a 0a 08 42 02' };
// 数字は本人が用意した素材（WIN_Digits_v2）の輪郭。高さを100とした x,y
const D = { 0: '10,0 0,10 0,90 10,100 50,100 60,90 60,10 50,0/20,20 40,20 40,80 20,80', 1: '16.2,0 0,16 0,26 13.6,26.2 13.6,100 33.5,100 33.6,0', 2: '10,0 0,10 0,30 20,30 20,20 40,20 40,40 10,40 0,50 0,100 60,100 60,80 20,80 20,60 50,60 60,50 60,10 50,0', 3: '0,0 0,20 40,20 40,40 10,40 10,60 40,60 40,80 0,80 0,100 50,100 60,90 60,60 50,50 60,40 60,10 50,0', 4: '37.6,0 0,59.5 0,77.9 40,78 40,100 59.4,100 59.6,78.1 70.5,77.9 70.5,59.6 59.5,59.4 59.5,0/40,28.1 40,59.4 20.3,59.6', 5: '0,0 0,60 40,60 40,80 0,80 0,100 50,100 60,90 60,50 50,40 20,40 20,20 60,20 60,0', 6: '10,0 0,10 0,90 10,100 50,100 60,90 60,50 50,40 20,40 20,20 60,20 60,0/20,60 40,60 40,80 20,80', 7: '0,0 0,20 39,20 14.6,100 35.5,100 60,20 60,0', 8: '10,0 0,10 0,40 10,50 0,60 0,90 10,100 50,100 60,90 60,60 50,50 60,40 60,10 50,0/20,60 40,60 40,80 20,80/20,20 40,20 40,40 20,40', 9: '10,0 0,10 0,50 10,60 40,60 40,80 0,80 0,100 50,100 60,90 60,10 50,0/20,20 40,20 40,40 20,40' };
// 数字がからむ組み合わせで、斜めの形どうしの間が空いて見えるものだけ詰める量
const KERN = {}; for (const [k, v] of Object.entries({ 4: 'Y1', 5: 'X1', 7: 'K1 X4 4V 4W 4X', 8: '41', 9: 'F4 Q1 Q4 Q7', 10: '4T 47', 11: 'K4 V4 W4 4Y 74', 13: 'L1', 14: 'L7 7J', 18: 'Y4', 19: 'T4' })) v.split(' ').forEach(p => { KERN[p] = +k; });
function banner(name, call) {
  const mask = canvas(), m = ctxOf(mask); m.imageSmoothingQuality = 'high';
  for (const [t, top, limit, height] of [[name.trim(), 294, 808, 62], [call.trim(), 385, 720, 85]]) {
    if (!t) continue;
    const l = canvas(Math.max(1, t.length) * 130 + 10, 101), x = ctxOf(l); let X = 0; x.fillStyle = '#fffefd';
    let prev = '';
    for (const c of t) {
      if (c === ' ' || c === '　') { X += 36; prev = ''; continue; }
      X -= KERN[prev + c] || 0; prev = c;
      let width;
      if (G[c] || D[c]) {
        (G[c] || D[c]).split('/').forEach((part, j) => {
          const pts = part.split(' ').map(a => a.includes(',') ? a.split(',').map(Number) : [parseInt(a[0], 16) * 10, parseInt(a[1], 16) * 10]);
          if (!j) width = Math.max(...pts.map(p => p[0]));
          x.globalCompositeOperation = j ? 'destination-out' : 'source-over'; x.beginPath(); pts.forEach(p => x.lineTo(X + p[0], p[1])); x.closePath(); x.fill();
        }); x.globalCompositeOperation = 'source-over';
      } else {
        x.font = c > '~' ? `100px ${JP}` : `700 100px ${BAR}`; const b = x.measureText(c), gw = b.actualBoundingBoxLeft + b.actualBoundingBoxRight, gh = b.actualBoundingBoxAscent + b.actualBoundingBoxDescent;
        const h = '.-·'.includes(c) ? 19 : 100; width = Math.min(105, gw * h / gh) || 30;
        x.save(); x.translate(X, c === '-' ? 40 : 100 - h); x.scale(width / gw, h / gh); x.fillText(c, b.actualBoundingBoxLeft, b.actualBoundingBoxAscent); x.restore();
      }
      X += width + 13;
    }
    const lw = X - 13; let h = height * H / 512, w = Math.min(limit * W / 910, lw * h / (t === 'WIN' ? 119 : 110)); h = Math.min(h, w * 175 / lw);
    m.drawImage(l, 0, 0, lw, 101, (W - w) / 2, (top + height) * H / 512 - h, w, h);
  }
  const o = canvas(), x = ctxOf(o); x.shadowOffsetY = 5;
  for (const b of [20, 6]) { x.shadowColor = 'rgba(0,0,0,.78)'; x.shadowBlur = b; x.drawImage(mask, 0, 0); }
  x.shadowColor = 'transparent'; x.drawImage(mask, 0, 0); return o;
}

function txt(x, X, Y, t, n, o = {}) {
  let k = Math.round(u(n)); const fam = o.jp ? JP : BAR, wt = o.jp ? 400 : 700;
  do x.font = `${wt} ${k}px ${fam}`; while (x.measureText(t).width > u(o.limit || 800) && --k > 9);
  const b = x.measureText(t); x.textAlign = o.mid ? 'center' : 'left'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round';
  const y = u(Y) + ((b.fontBoundingBoxAscent ?? k * .9) - (b.fontBoundingBoxDescent ?? k * .25)) / 2;
  if (o.stroke) { x.lineWidth = o.stroke * 2; x.strokeStyle = o.sc || '#161017'; x.strokeText(t, u(X), y); }
  x.fillStyle = o.color || '#fff'; x.fillText(t, u(X), y);
}
const rect = (x, l, t, r, b) => x.rect(u(l), u(t), u(r - l), u(b - t));
const line = (x, a, b, c, d, col) => { x.strokeStyle = col; x.lineWidth = 2; x.beginPath(); x.moveTo(u(a), u(b)); x.lineTo(u(c), u(d)); x.stroke(); };
function poly(x, pts, fill) { x.beginPath(); pts.forEach(p => x.lineTo(u(p[0]), u(p[1]))); x.closePath(); x.fillStyle = fill; x.fill(); }

export class Renderer {
  constructor() { this.S = null; this.A = {}; this.last = null; this.n = 0; this.inkCache = new Map(); this.dirty(); }
  dirty() { this.done = null; this.inv = null; this.reds = []; this.ui = null; this.win = null; }
  setLast(c) {                                                   // 動画の最後のコマ。輪郭を軽く補正して結果画面の土台にする
    this.last = c; this.dirty(); this.base = null; if (!c) return;
    const o = canvas(), x = ctxOf(o, true); x.drawImage(c, 0, 0); const d = x.getImageData(0, 0, W, H), p = d.data, b = ctxOf(blurCanvas(c, 2, 2), true).getImageData(0, 0, W, H).data;
    for (let i = 0; i < p.length; i += 4) for (let k = 0; k < 3; k++) p[i + k] = p[i + k] * 1.3 - b[i + k] * .3;
    x.putImageData(d, 0, 0); this.base = o;
  }
  toned() {                                                      // 結果画面の色味。明るさは変えず、色だけをイメージカラーへ少し寄せる
    const { tone, toneAmt } = this.S; if (!tone || !toneAmt) return this.base;
    if (this.tn?.b === this.base && this.tn.k === tone + toneAmt) return this.tn.c;
    const c = canvas(), x = ctxOf(c, true); x.drawImage(this.base, 0, 0); const d = x.getImageData(0, 0, W, H), p = d.data, v = [1, 3, 5].map(i => parseInt(tone.slice(i, i + 2), 16)), m = .299 * v[0] + .587 * v[1] + .114 * v[2], k = toneAmt / 100 * .6, [r, g, b] = v.map(n => (n - m) * k);
    for (let i = 0; i < p.length; i += 4) {
      const R = p[i], G = p[i + 1], B = p[i + 2], hi = Math.max(R, G, B), l = (.299 * R + .587 * G + .114 * B) / 255, a = Math.min(1, l * 2.2) * (1 - .45 * l) * (hi ? 1 - .75 * (hi - Math.min(R, G, B)) / hi : 1);   // 色の濃い所（光る目など）と黒には弱くかける
      p[i] = R + r * a; p[i + 1] = G + g * a; p[i + 2] = B + b * a;
    }
    x.putImageData(d, 0, 0); this.tn = { b: this.base, k: tone + toneAmt, c }; return c;
  }
  ink(src, range) {
    const img = this.A.inks[src]; if (!img) return null;
    const k = src + '|' + range; if (!this.inkCache.has(k)) { const a = src + '|all'; if (!this.inkCache.has(a)) this.inkCache.set(a, keyInk(img.img)); if (range !== 'all') this.inkCache.set(k, splitInk(this.inkCache.get(a), range)); }
    return this.inkCache.get(k);
  }
  forgetInk(src) { for (const k of [...this.inkCache.keys()]) if (k.startsWith(src + '|')) this.inkCache.delete(k); this.dirty(); }
  // 背景→レイヤーを下から順に重ねる
  stack(x, z = 1, sx = 0, sy = 0, burst = 1, only) {
    const S = this.S, cx = S.hx / 100 * W, cy = S.hy / 100 * H, k = .45 * S.shake / 100;
    const tx = clamp(cx * (1 - z) + sx * k * (z - 1) * W, W * (1 - z), 0), ty = clamp(cy * (1 - z) + sy * k * (z - 1) * H, H * (1 - z), 0);
    x.save(); x.imageSmoothingQuality = 'high'; x.setTransform(z, 0, 0, z, tx, ty);
    if (this.base) x.drawImage(this.toned(), 0, 0);
    if (!only) this.inks(x, burst);
    x.restore();
  }
  inks(x, burst = 1) {                                           // 墨のレイヤーを下から順に重ねる
    const S = this.S, cx = S.hx / 100 * W, cy = S.hy / 100 * H;
    for (const l of S.layers) {
      if (!l.on) continue;
      const im = this.ink(l.src, l.range); if (!im) continue;
      x.save(); x.globalAlpha = l.o / 100;
      x.translate(cx, cy); x.scale(burst, burst); x.translate(-cx, -cy);
      x.translate(W / 2 + l.x / 100 * W, H / 2 + l.y / 100 * H); x.rotate(l.r * Math.PI / 180); x.scale(l.s / 100 * (l.fh ? -1 : 1), l.s / 100 * (l.fv ? -1 : 1));
      x.drawImage(im, -W / 2, -H / 2); x.restore();
    }
  }
  final() { if (!this.done) { this.done = canvas(); this.stack(ctxOf(this.done, true)); } return this.done; }
  impact(j) { const p = this.S.power / 100; return [1 + (ZOOM[j] - 1) * p, ...SHAKE[j], 1 + (BURST[j] - 1) * p]; }
  // 切り替えの種類（S.tr）: red 赤黒 / mono 白黒 / both 赤黒と白黒を交互 / fade フェード / noise ノイズ
  flashes() { const S = this.S; return S.tr === 'fade' || S.tr === 'noise' ? 0 : Math.min(HIT, S.tr === 'both' ? S.red * 2 : S.red); }
  bright() {                                                     // 明るい絵の白黒は明暗を逆にして、画面が真っ白に光らないようにする
    if (this.inv === null) { const c = canvas(64, 36), x = ctxOf(c, true); x.drawImage(this.final(), 0, 0, 64, 36); const p = x.getImageData(0, 0, 64, 36).data; let n = 0; for (let i = 0; i < p.length; i += 4) if (.299 * p[i] + .587 * p[i + 1] + .114 * p[i + 2] > 95) n++; this.inv = n > 64 * 36 * .5; }
    return this.inv;
  }
  red(j) {                                                       // 2色だけの打撃コマ
    if (this.reds[j]) return this.reds[j];
    const mono = this.S.tr === 'mono' || (this.S.tr === 'both' && j % 2 === 1), inv = mono && this.bright(), D = mono ? [12, 12, 13] : [14, 0, 5], K = mono ? [224, 224, 222] : [186, 14, 31];
    const o = canvas(), x = ctxOf(o, true), a = this.impact(j), S = this.S; this.stack(x, ...a);
    const c = canvas(), y = ctxOf(c, true); this.stack(y, a[0], a[1], a[2], 1, true);
    const d = x.getImageData(0, 0, W, H), p = d.data, q = y.getImageData(0, 0, W, H).data, n = W * H, g = new Float32Array(n);
    for (let i = 0; i < n; i++) g[i] = .299 * p[i * 4] + .587 * p[i * 4 + 1] + .114 * p[i * 4 + 2];
    const f = blurPlane(g, W, H, 12), m = canvas(), z = ctxOf(m, true), cx = S.hx / 100 * W, cy = S.hy / 100 * H;
    let s = 7 + j * 31; const rnd = (l, h) => { s = (s * 16807) % 2147483647; return l + (h - l) * s / 2147483647; };
    for (let i = 0; i < 70; i++) {                               // 中心へ向かう集中線
      const t = i / 70 * 2 * Math.PI + rnd(-.04, .04), w = rnd(.006, .022), r = rnd(620, 900); z.beginPath(); z.moveTo(cx + r * Math.cos(t), cy + r * Math.sin(t));
      for (const e of [-w, w]) z.lineTo(cx + 2200 * Math.cos(t + e), cy + 2200 * Math.sin(t + e)); z.fill();
    }
    const L = z.getImageData(0, 0, W, H).data;
    for (let i = 0; i < n; i++) {
      const k = i * 4, R = p[k], Gg = p[k + 1], B = p[k + 2];
      let t = clamp((g[i] - 70) / 50, 0, 1); if (g[i] > 38) t = Math.max(t, .85 * clamp((g[i] - f[i] - 14) / 14, 0, 1));
      const ln = L[k + 3] / 255; t = inv ? Math.max(1 - t, ln) : t * (1 - ln);
      let e = 0; if (S.glow && Math.abs(q[k] - R) + Math.abs(q[k + 1] - Gg) + Math.abs(q[k + 2] - B) < 24) {
        const hi = Math.max(R, Gg, B), lo = Math.min(R, Gg, B); if (!(hi === R && Gg < R * .55)) e = clamp((hi - (mono ? 205 : 165)) / 40, 0, 1) * clamp(((hi - lo) / Math.max(hi, 1) - .42) / .12, 0, 1);
      }
      p[k] = (D[0] + K[0] * t) * (1 - e) + R * e; p[k + 1] = (D[1] + K[1] * t) * (1 - e) + Gg * e; p[k + 2] = (D[2] + K[2] * t) * (1 - e) + B * e;
    }
    x.putImageData(d, 0, 0); return this.reds[j] = o;
  }
  buildUI() {
    const S = this.S, bg = this.final(), soft = blurCanvas(bg, 9), panel = (l, t, r, b) => {
      const m = canvas(), x = ctxOf(m); x.beginPath(); rect(x, l, t, r, b); x.fill(); const o = canvas(), y = ctxOf(o);
      y.drawImage(soft, 0, 0); y.fillStyle = 'rgba(16,9,19,.69)'; y.fillRect(0, 0, W, H); y.globalCompositeOperation = 'destination-in'; y.drawImage(blurCanvas(m, 7, 2), 0, 0); y.globalCompositeOperation = 'source-over'; return o;
    };
    const glow = (x, blur, col, draw) => { x.save(); x.shadowColor = col; x.shadowBlur = blur; draw(); x.restore(); draw(); };
    const title = canvas(); { const x = ctxOf(title), t = canvas(), y = ctxOf(t); [...'RESULT'].forEach((c, i) => txt(y, 31 + i * 25, 44, c, 69 * 910 / W, { mid: 1, color: '#491658', stroke: 2, sc: '#ffbaff' })); glow(x, 22, '#a200ff', () => x.drawImage(t, 0, 0)); }
    const menu = panel(-20, 282, 214, 455); { const x = ctxOf(menu); for (const y of [282, 455]) line(x, 0, y, 213, y, '#b16d95');
      glow(x, 16, '#ffb4df', () => { x.beginPath(); rect(x, -5, 293, 210, 314); x.fillStyle = '#81204a'; x.fill(); x.strokeStyle = '#ffb4df'; x.lineWidth = 2; x.stroke(); });
      txt(x, 21, 269, 'PLAYER1', 18, { stroke: 1 }); ['再戦', 'キャラクターセレクト', 'ステージセレクト', '対戦設定', 'リプレイを見る', 'モードセレクト'].forEach((t, k) => txt(x, 23, 302 + 26 * k, t, 11, { jp: 1, color: k ? k === 4 ? '#877c80' : '#ddd6da' : '#fff' }));
      x.strokeStyle = '#9d8994'; x.lineWidth = 2; x.beginPath(); x.arc(u(11), u(407), u(4.5), 0, 7); x.stroke(); line(x, 7.8, 403.8, 14.2, 410.2, '#9d8994'); }
    const bar = panel(269, 383, 636, 456); { const x = ctxOf(bar); for (const y of [383, 456]) line(x, 276, y, 631, y, '#baabb5'); x.beginPath(); rect(x, 311, 384, 592, 427); x.fillStyle = '#231b22'; x.fill();
      for (const [X, key, tx] of [[338, 'left', 405], [518, 'right', 501]]) {
        const won = key === S.winner, w = Math.round(u(51)), h = Math.round(u(41)), im = this.A[key];
        if (!im) { x.fillStyle = '#4a4446'; x.fillRect(u(X), u(385), w, h); }   // 透過素材の透明な所は、下の帯がそのまま見える
        if (im) { const c = cover(im, w, h, S[key]); if (!won) { const y = ctxOf(c, true), d = y.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const g = (.299 * d.data[i] + .587 * d.data[i + 1] + .114 * d.data[i + 2]) / 255; [7 + 172 * g, 7 + 168 * g, 10 + 157 * g].forEach((v, k) => d.data[i + k] = v); } y.putImageData(d, 0, 0); } x.drawImage(c, u(X), u(385)); }
        txt(x, tx, 405, won ? 'WIN' : 'LOSE', 19, { mid: 1, limit: 31, color: won ? '#ffe4ee' : '#999497' });
      }
      poly(x, [[316, 401], [330, 401], [337, 411], [323, 411]], '#6f188e'); txt(x, 326, 405, '1', 9, { mid: 1 }); txt(x, 454, 405, `${S.sl} - ${S.sr}`, 19, { mid: 1, limit: 52 });
      const pts = [[365, 437], [544, 437], [541, 444], [368, 444]]; glow(x, 16, '#ffd4e6', () => { poly(x, pts, '#453987'); x.strokeStyle = '#ffd4e6'; x.lineWidth = 2; x.stroke(); if (S.pct > 0) { x.beginPath(); rect(x, 368, 438, 368 + 173 * S.pct / 100, 443); x.fillStyle = '#ae165c'; x.fill(); } });
      for (const [X, t] of [[347, S.pct + '%'], [454, '勝率'], [556, 100 - S.pct + '%']]) txt(x, X, 439, t, 10, { jp: 1, mid: 1, stroke: 1 }); }
    const quote = canvas(); { const ls = S.l1 || S.l2 ? [S.l1, S.l2].filter(Boolean) : ['セリフを入力'], w = Math.max(176, Math.min(490, 15 * Math.max(0, ...ls.map(t => t.length)))), X = Math.min(334, 455 - w / 2), m = canvas(), y = ctxOf(m);
      if (ls.length) { y.beginPath(); rect(y, X - 16, 455, X + w + 14, 502); y.fillStyle = 'rgba(9,5,10,.63)'; y.fill(); const x = ctxOf(quote); x.drawImage(blurCanvas(m, 13), 0, 0); ls.forEach((t, k) => txt(x, X, 467 + 21 * k, t, 15, { jp: 1, stroke: 2, limit: w })); } }
    this.ui = [[title, 0, -36, 0], [menu, 1, -220, 0], [bar, 6, 0, 54], [quote, 14, 0, 8]];
  }
  total() { return Math.round(this.S.dur * FPS); }
  hit() { return Math.min(this.n, this.total() - 72); }          // 切り替えの後に、結果を読む時間を残す
  // ノイズ。色ずれ、横ずれ、走査線、砂嵐を重ねる。コマ番号から決めるので、何度再生しても同じ絵になる
  noiseAt(k) { const S = this.S; if (S.tr !== 'noise' && !S.noise) return 0; if (k < 0) return [.9, .65, .45, .25][-k - 1] || 0; const n = Math.max(2, Math.round(S.noiseLen * FPS)); return k < n ? 1 - .85 * k / n : 0; }
  glitch(x, k, a) {
    let s = 9001 + (k + 10) * 7919; const rnd = (l, h) => { s = (s * 16807) % 2147483647; return l + (h - l) * s / 2147483647; };
    const [c, t] = this.tmp ||= [canvas(), canvas()], y = ctxOf(c), z = ctxOf(t), put = (g, img, ...q) => { g.globalCompositeOperation = 'copy'; g.drawImage(img, ...q); g.globalCompositeOperation = 'source-over'; };
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; put(y, x.canvas, 0, 0);
    const d = Math.round(26 * a * rnd(.5, 1)); x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    for (const [col, o] of [['#f00', -d], ['#0ff', d]]) { put(z, c, 0, 0); z.globalCompositeOperation = 'multiply'; z.fillStyle = col; z.fillRect(0, 0, W, H); z.globalCompositeOperation = 'source-over'; x.globalCompositeOperation = 'lighter'; x.drawImage(t, o, 0); } x.globalCompositeOperation = 'source-over';
    put(y, x.canvas, 0, 0); const other = k < 0 ? this.final() : this.last;
    for (let n = Math.round(5 + 15 * a); n--;) {                 // 帯ごとの横ずれ。切り替わりの前後だけ、もう片方の絵も混ぜる
      const h = Math.round(rnd(6, rnd(20, 130))), Y = Math.round(rnd(0, H - h)), o = Math.round(rnd(-230, 230) * a), im = other && k > -3 && k < 4 && rnd(0, 1) < .35 ? other : c;
      x.drawImage(im, 0, Y, W, h, o, Y, W, h); x.drawImage(im, 0, Y, W, h, o > 0 ? o - W : o + W, Y, W, h);
    }
    const g = this.grain ||= (() => { const c = canvas(256, 144), x = ctxOf(c), d = x.createImageData(256, 144); let s = 77; for (let i = 0; i < d.data.length; i += 4) { s = (s * 16807) % 2147483647; d.data[i] = d.data[i + 1] = d.data[i + 2] = s % 200; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); return c; })();
    x.imageSmoothingEnabled = false; x.globalAlpha = .22 * a; x.drawImage(g, rnd(0, 90) | 0, rnd(0, 50) | 0, 160, 90, 0, 0, W, H);
    for (let n = Math.round(4 * a); n--;) { const h = rnd(8, 46), Y = rnd(0, H - h); x.globalAlpha = .75; x.drawImage(g, 0, rnd(0, 120) | 0, 256, 4, 0, Y, W, h); }
    x.imageSmoothingEnabled = true; x.globalAlpha = .28 * a; x.fillStyle = '#000'; for (let Y = 0; Y < H; Y += 6) x.fillRect(0, Y, W, 2); x.globalAlpha = 1;
  }
  drawFrame(x, i, motion) { this.scene(x, i, motion); const k = i - this.hit(), a = this.noiseAt(k); if (a > 0) this.glitch(x, k, a); }
  // VictoryKit と同じフェード。動画を動かしたまま、左下から右上へ最後の絵を重ねる
  wipe(x, f) {
    const w = 160, h = 90, [m, t] = this.wp ||= [canvas(w, h), canvas()], y = ctxOf(m), z = ctxOf(t), d = y.createImageData(w, h);
    for (let Y = 0, k = 3; Y < h; Y++) for (let X = 0; X < w; X++, k += 4) { const a = clamp(1.55 * f - .55 * (.65 * X / w + .35 * (1 - Y / h)), 0, 1); d.data[k] = 255 * a * a * (3 - 2 * a); }
    y.putImageData(d, 0, 0); z.globalCompositeOperation = 'copy'; z.drawImage(this.final(), 0, 0); z.globalCompositeOperation = 'destination-in'; z.imageSmoothingQuality = 'high'; z.drawImage(m, 0, 0, W, H); x.drawImage(t, 0, 0);
  }
  scene(x, i, motion) {
    const n = this.hit(), S = this.S; x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1;
    if (i < n) {
      if (motion) x.drawImage(motion, 0, 0, W, H); else { x.fillStyle = '#111'; x.fillRect(0, 0, W, H); }
      const t = i / FPS, f = Math.min(1, Math.max(0, (t - .08) / .15), Math.max(0, (S.titleEnd - t) / .16));
      if (f > 0) { this.win ||= banner(S.name.trim() || 'CHARACTER NAME', S.call); x.globalAlpha = f; x.drawImage(this.win, 0, u(15 * (1 - f))); x.globalAlpha = 1; }
      const F = S.tr === 'fade' ? Math.min(n, Math.round(S.fadeLen * FPS)) : 0; if (F && i >= n - F && this.base) this.wipe(x, (i - n + F) / F);
      return;
    }
    const j = i - n;
    if (j < this.flashes()) return void x.drawImage(this.red(j), 0, 0);
    const fade = S.tr === 'fade', from = fade ? -3 : HIT;
    if (!fade && j < HIT && S.power > 0) return this.stack(x, ...this.impact(j));
    x.drawImage(this.final(), 0, 0); if (!S.showUI) return; if (!this.ui) this.buildUI();
    for (const [c, delay, dx, dy] of this.ui) {
      const f = clamp((j - from - 3 - delay) / 6, 0, 1); if (!f) continue;
      x.globalAlpha = Math.min(1, f * 1.7); x.drawImage(c, u(dx * (1 - f) ** 3), u(dy * (1 - f) ** 3)); x.globalAlpha = 1;
    }
  }
}
