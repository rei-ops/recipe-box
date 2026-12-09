// レシピ取り込み用の Cloudflare Worker
//   GET /recipe?url=<レシピページ>  → 解析済みレシピ (JSON)
//   GET /img?url=<画像URL>          → 画像そのもの (アプリ側で縮小して端末に保存)
//   GET /line-stickers?author=<番号> → LINE STORE の作者のスタンプ一覧 (JSON)
//   GET /line-stickers?ids=<番号,番号> → スタンプの番号から1つずつ（タイトルは LINE の画像置き場から）
//   GET /suzuri?user=<ショップID>     → SUZURI のデザイン一覧 (JSON・SUZURI_TOKEN が必要)
// 生の HTML は返さないので、汎用プロキシとしては使えない。

import { parseRecipe } from './parse.js';
import { handleLine, handleLineIds, handleSuzuri } from './shops.js';

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const MAX_HTML = 4 * 1024 * 1024;
const MAX_IMG = 8 * 1024 * 1024;

function allowedOrigin(req, env) {
  const origin = req.headers.get('Origin') || '';
  const list = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!list.length) return '*';
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return list.includes(origin) ? origin : '';
}

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin || 'null',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Vary': 'Origin',
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(origin) },
  });
}

function targetUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') ||
      /^(10|127|0)\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      /^169\.254\./.test(h) || h.includes(':')) return null;
  return u;
}

async function readLimited(res, limit) {
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); break; }
    chunks.push(value);
  }
  const buf = new Uint8Array(Math.min(size, limit));
  let off = 0;
  for (const c of chunks) { buf.set(c.subarray(0, buf.length - off), off); off += c.byteLength; if (off >= buf.length) break; }
  return buf;
}

function decodeHtml(buf, contentType) {
  let charset = (contentType.match(/charset=([\w-]+)/i) || [])[1];
  if (!charset) {
    const head = new TextDecoder('latin1').decode(buf.subarray(0, 4096));
    charset = (head.match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1];
  }
  try { return new TextDecoder(charset || 'utf-8').decode(buf); }
  catch { return new TextDecoder('utf-8').decode(buf); }
}

async function handleRecipe(url, origin) {
  const res = await fetch(url.href, {
    headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'ja,en;q=0.8' },
    redirect: 'follow',
    cf: { cacheTtl: 3600 },
  });
  if (!res.ok) return json({ error: `ページを開けませんでした (${res.status})` }, 502, origin);
  const ct = res.headers.get('Content-Type') || '';
  if (!/html|xml/i.test(ct)) return json({ error: 'レシピのページではないようです' }, 422, origin);
  const html = decodeHtml(await readLimited(res, MAX_HTML), ct);
  return json(parseRecipe(html, res.url || url.href), 200, origin);
}

async function handleImage(url, origin) {
  const res = await fetch(url.href, {
    headers: { 'User-Agent': UA, 'Accept': 'image/webp,image/jpeg,image/png,image/*;q=0.5', 'Referer': url.origin + '/' },
    cf: { cacheTtl: 86400 },
  });
  const ct = res.headers.get('Content-Type') || '';
  if (!res.ok || !ct.startsWith('image/')) return json({ error: '画像を取得できませんでした' }, 502, origin);
  const buf = await readLimited(res, MAX_IMG);
  return new Response(buf, { headers: { 'Content-Type': ct, 'Cache-Control': 'public, max-age=86400', ...cors(origin) } });
}

export default {
  async fetch(req, env) {
    const origin = allowedOrigin(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (req.method !== 'GET') return json({ error: 'GET only' }, 405, origin);
    if (!origin) return json({ error: 'forbidden' }, 403, origin);

    const { pathname, searchParams } = new URL(req.url);
    // 作品の一覧（URL ではなく、作者の番号・ショップのIDを受けとる）
    try {
      const j = (body, status) => json(body, status, origin);
      // ?ids=1,2,3 のときはスタンプの番号から1つずつ（作者ページが読めないとき用）
      if (pathname === '/line-stickers') return searchParams.get('ids') ? await handleLineIds(searchParams.get('ids'), j) : await handleLine(searchParams.get('author'), j);
      if (pathname === '/suzuri') return await handleSuzuri(searchParams.get('user'), env, j);
    } catch (e) {
      return json({ error: '読み込みに失敗しました' }, 502, origin);
    }
    const target = targetUrl(searchParams.get('url') || '');
    if (pathname === '/' ) return json({ ok: true }, 200, origin);
    if (!target) return json({ error: 'URL が正しくありません' }, 400, origin);
    try {
      if (pathname === '/recipe') return await handleRecipe(target, origin);
      if (pathname === '/img') return await handleImage(target, origin);
    } catch (e) {
      return json({ error: '読み込みに失敗しました' }, 502, origin);
    }
    return json({ error: 'not found' }, 404, origin);
  },
};
