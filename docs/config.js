// URL 読み取りサーバー (Cloudflare Worker) の URL。デプロイ後に書き換える。
// ローカル開発中は test/dev-server.mjs が 8787 番で動く。
window.RB_API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
  ? 'http://localhost:8787'
  : 'https://recipe-box-api.reidev.workers.dev';
