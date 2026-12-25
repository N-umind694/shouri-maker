# 勝利演出メーカー

動画を入れるだけで、格闘ゲーム風の勝利演出を作れるサイト。素材はブラウザの中だけで処理し、外部に送らない。

- 公開するファイルは `public/`。ビルド不要
- `main` に反映すると Cloudflare Pages が自動で公開する
- 手元で動かすとき: `python3 -m http.server -d public 8000`

|ファイル|役割|
|---|---|
|`public/index.html`|画面|
|`public/app.js`|操作、動画の読み込み、書き出し|
|`public/render.js`|演出の描画|
|`public/seg.js`|キャラの切り抜き|
|`public/sample/`|標準のBGMと墨|
|`public/vendor/`|外部ライブラリと切り抜き用モデル（`public/LICENSES.txt` 参照）|
