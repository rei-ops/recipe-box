# レシピ帳

URL を貼るだけでレシピ (材料・作り方・写真) を保存できる、スマホ向けの Web アプリです。
保存数の上限はなく、データは端末の中 (IndexedDB) だけに保存されます。

## 構成

| フォルダ | 中身 | 置き場所 |
| --- | --- | --- |
| `docs/` | アプリ本体 (HTML/CSS/JS, PWA) | GitHub Pages |
| `worker/` | レシピページを読み取る API | Cloudflare Workers (無料枠) |
| `test/` | ローカル確認用サーバー、実サイトでの取り込みテスト | — |
| `tools/` | アイコン生成スクリプト | — |

ブラウザは他のサイトの中身を直接読めないため、Worker がページを取得し、
schema.org の Recipe データ (JSON-LD) などから材料と手順を取り出して返します。
生の HTML は返さないので、汎用のプロキシとしては使えません。

## ローカルで動かす

```
node test/dev-server.mjs
```

- アプリ: http://localhost:8080
- API: http://localhost:8787

実サイトで取り込みを試す: `node test/live.mjs <レシピのURL>`

## デプロイ

1. Worker
   ```
   cd worker
   npm install
   npx wrangler login
   npx wrangler deploy --var ALLOWED_ORIGINS:https://<GitHubユーザー名>.github.io
   ```
   表示された `https://recipe-box-api.<サブドメイン>.workers.dev` を控える。
2. `docs/config.js` の URL を 1 の URL に書き換える。
3. GitHub に push し、リポジトリの Settings → Pages で `main` ブランチの `/docs` を公開する。

## 対応サイトについて

レシピの構造化データ (JSON-LD) を載せているサイトなら、ほぼそのまま取り込めます
(デリッシュキッチン、クラシル、キッコーマン、味の素パーク、オレンジページ、レタスクラブなどで確認)。

動画: クラシルと YouTube はアプリ内で再生でき、クラシルは手順ごとの場面から再生できます。
デリッシュキッチンなど直接再生できないサイトは「元のページで動画を見る」ボタンになります。
クックパッドは会員以外には一部しか表示されないため、見えている部分だけを取り込みます。
読み取れなかった部分は、アプリの「編集」から書き足せます。
