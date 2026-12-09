// 作品の一覧を取り出す（ギャラリーへの自動取りこみ用）
//   GET /line-stickers?author=<作者の番号>  → LINE STORE の作者ページから、スタンプの一覧
//   GET /suzuri?user=<ショップのID>         → SUZURI の公式 API から、デザインごとの一覧
// どちらも「タイトル・画像・ページのURL」などの JSON だけを返す（生の HTML は返さない）

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
// LINE STORE はスマホ向けだと別の作り（36件ずつ後から読みこむ）になるので、パソコン向けのページを読む
const UA_PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

// HTML の文字の印（&amp; など）をもとの文字にもどす
function unescapeHtml(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

/* ---------- LINE STORE ----------
   作者ページ https://store.line.me/stickershop/author/<番号>/ja?page=<n> は1ページに36件。
   各スタンプは <li class="mdCMN02Li" data-test="author-item"> の中に
   <a href="/stickershop/product/<番号>/ja"> と <p class="mdCMN05Ttl" data-test="item-name">タイトル</p> がある */
export function parseLineAuthor(html) {
  const items = [];
  const re = /<li[^>]*data-test="author-item"[^>]*>([\s\S]*?)<\/li>/g;
  let m;
  while ((m = re.exec(html))) {
    const block = m[1];
    const id = (block.match(/\/stickershop\/product\/(\d+)\//) || [])[1];
    if (!id) continue;
    const title = unescapeHtml(((block.match(/data-test="item-name"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || '').replace(/<[^>]+>/g, '').trim());
    items.push({
      id: `line-${id}`,
      kind: 'LINEスタンプ',
      title: title || `スタンプ ${id}`,
      img: `https://stickershop.line-scdn.net/stickershop/v1/product/${id}/LINEStorePC/main.png`,
      url: `https://store.line.me/stickershop/product/${id}/ja`,
    });
  }
  const total = +((html.match(/data-test="author-name"[\s\S]*?<span>([\d,]+)\s*件<\/span>/) || [])[1] || '0').replace(/,/g, '');
  return { items, total };
}

/* スタンプの番号から、1つずつ情報を読む（作者ページが読めないとき用）
   LINE の画像置き場（stickershop.line-scdn.net）にある productInfo.meta（JSON）にタイトルがある。画像置き場は国で断られない */
export async function handleLineIds(idsText, json) {
  const ids = [...new Set(String(idsText || '').split(',').map(x => x.trim()).filter(x => /^\d{1,12}$/.test(x)))].slice(0, 100);
  if (!ids.length) return json({ error: 'スタンプの番号が正しくありません' }, 400);
  const items = await Promise.all(ids.map(async id => {
    let title = '';
    try {
      const r = await fetch(`https://stickershop.line-scdn.net/stickershop/v1/product/${id}/android/productInfo.meta`, { cf: { cacheTtl: 86400 } });
      if (r.ok) { const m = await r.json(); title = m.title?.ja || m.title?.en || Object.values(m.title || {})[0] || ''; }
    } catch {}
    return {
      id: `line-${id}`, kind: 'LINEスタンプ', title: title || `スタンプ ${id}`,
      img: `https://stickershop.line-scdn.net/stickershop/v1/product/${id}/LINEStorePC/main.png`,
      url: `https://store.line.me/stickershop/product/${id}/ja`,
    };
  }));
  return json({ items, total: items.length }, 200);
}

export async function handleLine(author, json) {
  if (!/^\d{1,12}$/.test(author || '')) return json({ error: '作者の番号が正しくありません' }, 400);
  const out = [];
  let total = 0;
  for (let page = 1; page <= 15; page++) { // 36件×15ページ＝540件まで
    const res = await fetch(`https://store.line.me/stickershop/author/${author}/ja?page=${page}`, {
      headers: { 'User-Agent': UA_PC, 'Accept': 'text/html', 'Accept-Language': 'ja' },
      cf: { cacheTtl: 1800 },
    });
    // 日本向けのスタンプの作者ページは、日本の外から読むと 404（ない）になる。読み取りサーバーは日本の外とみなされることがある
    if (res.status === 404 && page === 1) return json({ error: 'LINE STORE が作者のページを見せてくれませんでした（日本の外からの読みこみを断っているようです）。スタンプのページのURLを貼る方法をためしてください', geo: true }, 404);
    if (!res.ok) break;
    const r = parseLineAuthor(await res.text());
    if (page === 1) total = r.total;
    const fresh = r.items.filter(it => !out.some(o => o.id === it.id));
    out.push(...fresh);
    if (!fresh.length || r.items.length < 36 || (total && out.length >= total)) break;
  }
  return json({ items: out, total: total || out.length }, 200);
}

/* ---------- SUZURI ----------
   公式 API（https://suzuri.jp/api/v1/products?userName=...）はアクセストークンが必要。
   トークンは Worker の秘密の値 SUZURI_TOKEN に入れておく（npx wrangler secret put SUZURI_TOKEN）。
   グッズ（Tシャツ・ステッカー…）ごとに1件ずつ返ってくるので、デザイン（material）ごとにまとめ、goods にグッズを並べる */
export function groupSuzuri(products) {
  const byMat = new Map();
  for (const p of products || []) {
    const mat = p.material || {};
    const key = mat.id != null ? `m${mat.id}` : `p${p.id}`;
    const itemName = (p.item && (p.item.humanizeName || p.item.name)) || '';
    const g = byMat.get(key) || {
      id: `suzuri-${key}`,
      kind: 'SUZURI',
      title: mat.title || p.title || 'SUZURI のアイテム',
      img: p.sampleImageUrl || p.imageUrl || mat.textureUrl || '',
      url: p.sampleUrl || p.url || '',
      date: (mat.createdAt || p.createdAt || '').slice(0, 10),
      goods: [],
    };
    // グッズ（コップ・Tシャツ…）を1つずつ：名前・画像・ページ・値段（税こみ。わからなければ null）
    if (!g.goods.some(x => x.id === `suzuri-p${p.id}`)) g.goods.push({
      id: `suzuri-p${p.id}`,
      name: itemName || p.title || 'グッズ',
      img: p.sampleImageUrl || p.imageUrl || '',
      url: p.sampleUrl || p.url || '',
      price: p.priceWithTax ?? p.price ?? null,
    });
    if (!g.img) g.img = p.sampleImageUrl || p.imageUrl || '';
    if (!g.url) g.url = p.sampleUrl || p.url || '';
    byMat.set(key, g);
  }
  return [...byMat.values()];
}

export async function handleSuzuri(user, env, json) {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(user || '')) return json({ error: 'ショップのIDが正しくありません' }, 400);
  if (!env.SUZURI_TOKEN) return json({ error: 'SUZURI のアクセストークンが、読み取りサーバーに設定されていません' }, 501);
  const all = [];
  for (let offset = 0; offset < 1000; offset += 30) { // 30件ずつ、1000件まで
    // SUZURI の API は1回に30件まで（それより多くたのむと 400 で断られる）
    const res = await fetch(`https://suzuri.jp/api/v1/products?userName=${encodeURIComponent(user)}&limit=30&offset=${offset}`, {
      headers: { 'Authorization': `Bearer ${env.SUZURI_TOKEN}`, 'Accept': 'application/json', 'User-Agent': UA },
      cf: { cacheTtl: 1800 },
    });
    if (res.status === 401) return json({ error: 'SUZURI のアクセストークンが正しくないようです' }, 502);
    if (!res.ok) { if (!all.length) return json({ error: `SUZURI から読みこめませんでした (${res.status})` }, 502); break; }
    const d = await res.json();
    const list = d.products || [];
    all.push(...list);
    if (list.length < 30 || d.meta?.hasNext === false) break;
  }
  return json({ items: groupSuzuri(all), count: all.length }, 200);
}
