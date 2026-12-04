// HTML からレシピ情報を取り出す。
// 1. schema.org の Recipe (JSON-LD) を優先
// 2. microdata (itemprop="recipeIngredient" など) を補助的に
// 3. 何もなければ OGP (タイトル・画像・説明) だけ返す

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  hellip: '…', mdash: '—', ndash: '–', times: '×', frac12: '½', frac14: '¼', frac34: '¾',
};

export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(code); } catch { return m; }
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function clean(s) {
  if (s == null) return '';
  return decodeEntities(String(s).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))
    .replace(/[ \t 　]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

function types(o) {
  const t = o && o['@type'];
  return (Array.isArray(t) ? t : [t]).filter(Boolean).map(String);
}

function findRecipe(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return null;
  if (Array.isArray(node)) {
    for (const n of node) { const r = findRecipe(n, depth + 1); if (r) return r; }
    return null;
  }
  if (types(node).some(t => /(^|\/)Recipe$/i.test(t))) return node;
  for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) {
    if (node[key]) { const r = findRecipe(node[key], depth + 1); if (r) return r; }
  }
  return null;
}

function parseJsonLoose(text) {
  const t = text.trim().replace(/^<!--/, '').replace(/-->$/, '').replace(/^\/\*<!\[CDATA\[\*\//, '').replace(/\/\*\]\]>\*\/$/, '');
  try { return JSON.parse(t); } catch {}
  // 改行コードなど制御文字が文字列中に混ざっている壊れた JSON への対処
  try { return JSON.parse(t.replace(/[\u0000-\u001f]+/g, ' ')); } catch {}
  return null;
}

function imageUrl(img) {
  if (!img) return '';
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) {
    for (const i of img) { const u = imageUrl(i); if (u) return u; }
    return '';
  }
  return img.url || img.contentUrl || img['@id'] || '';
}

function asList(v) {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

// 手順の文章と、手順ごとの動画の再生位置 (秒, なければ null) を返す
function instructions(v) {
  const steps = [];
  const times = [];
  const push = (t, sec = null) => { steps.push(t); times.push(sec); };
  const walk = (x, depth = 0) => {
    if (x == null || depth > 5) return;
    if (typeof x === 'string') {
      // 1つの文字列にまとめられている場合は改行や番号で分割
      clean(x).split(/\n+|\s(?=\d{1,2}[.．、)](?!\d))/).map(s => s.replace(/^\d{1,2}[.．、)]\s*/, '').trim())
        .filter(Boolean).forEach(s => push(s));
      return;
    }
    if (Array.isArray(x)) { x.forEach(i => walk(i, depth + 1)); return; }
    if (typeof x === 'object') {
      if (types(x).some(t => /HowToSection/i.test(t)) || x.itemListElement) {
        if (x.name) push('■ ' + clean(x.name));
        walk(x.itemListElement, depth + 1);
        return;
      }
      const t = clean(x.text || x.name || x.description || '');
      const clip = Array.isArray(x.video) ? x.video[0] : x.video;
      const sec = clip && Number.isFinite(+clip.startOffset) ? +clip.startOffset : null;
      if (t) push(t, sec);
    }
  };
  walk(v);
  return { steps, times };
}

// ISO 8601 の期間 (PT1H30M など) を分に
export function isoMinutes(v) {
  if (!v || typeof v !== 'string') return 0;
  const m = v.match(/^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+)S)?)?$/i);
  if (!m) return 0;
  return Math.round((+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) + (+m[4] || 0) / 60);
}

function yieldText(v) {
  const list = asList(v).map(x => clean(typeof x === 'object' ? x.value ?? x.name ?? '' : x)).filter(Boolean);
  if (!list.length) return '';
  // ["4", "4人分"] のような重複は長い方を採用
  const y = list.sort((a, b) => b.length - a.length)[0];
  // "4" や "4(servings)" は "4人分" に
  const n = y.match(/^(\d+(?:[~〜～-]\d+)?)\s*(?:\(?(?:servings?|人前|people)\)?)?$/i);
  return n ? `${n[1]}人分` : y;
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decodeEntities(m[2] ?? m[3] ?? m[4] ?? '') : '';
}

function meta(html, keys) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const key of keys) {
    for (const t of tags) {
      const k = (attr(t, 'property') || attr(t, 'name') || attr(t, 'itemprop')).toLowerCase();
      if (k === key) { const c = attr(t, 'content'); if (c) return c.trim(); }
    }
  }
  return '';
}

function microdata(html, prop) {
  const out = [];
  const re = new RegExp(`<([a-z0-9]+)\\b[^>]*itemprop\\s*=\\s*["'][^"']*\\b${prop}\\b[^"']*["'][^>]*>([\\s\\S]*?)</\\1>`, 'gi');
  let m;
  while ((m = re.exec(html)) && out.length < 200) {
    const t = clean(m[2]);
    if (t) out.push(t);
  }
  return out;
}

function absolute(u, base) {
  if (!u) return '';
  try { return new URL(u, base).href; } catch { return ''; }
}

const YT = /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?(?:.*&)?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/;
export const youtubeId = u => (String(u || '').match(YT) || [])[1] || '';

function ogVideo(html) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  const out = { url: '', type: '' };
  for (const t of tags) {
    const k = (attr(t, 'property') || attr(t, 'name')).toLowerCase();
    const c = attr(t, 'content').trim();
    if (!c) continue;
    if (!out.url && /^(og:video(:secure_url|:url)?|twitter:player)$/.test(k)) out.url = c;
    if (!out.type && k === 'og:video:type') out.type = c.toLowerCase();
  }
  return out;
}

// 再生できる動画を探す。
//   youtube: 埋め込みで再生 / mp4: そのまま再生 / link: 元のページで見る
function videoInfo(html, r, pageUrl, og) {
  const vids = asList(r.video).filter(v => v && typeof v === 'object' && !types(v).some(t => /Clip/i.test(t)));
  const cands = [pageUrl, og.url, ...vids.flatMap(v => [v.embedUrl, v.contentUrl, v.url])].filter(Boolean).map(u => absolute(u, pageUrl));
  for (const u of cands) {
    const id = youtubeId(u);
    if (id) return { type: 'youtube', src: id };
  }
  for (const u of cands) {
    if (/^https:\/\/[^?#]+\.mp4(\?|#|$)/i.test(u) || (u === absolute(og.url, pageUrl) && og.type === 'video/mp4' && u.startsWith('https://'))) {
      return { type: 'mp4', src: u };
    }
  }
  // 動画はあるが直接再生できない (デリッシュキッチンなど)
  const hasVideo = vids.length > 0 || og.url ||
    asList(r.recipeInstructions).some(s => s && typeof s === 'object' && /video/i.test(String(s.url || ''))) ||
    /レシピ動画/.test(String(r.name || '') + String(r.description || ''));
  return hasVideo ? { type: 'link', src: pageUrl } : null;
}

// YouTube の説明欄 (省略されていない全文)
function youtubeDescription(html, pageUrl) {
  if (!youtubeId(pageUrl)) return '';
  const m = html.match(/"shortDescription":("(?:[^"\\]|\\.)*")/);
  if (!m) return '';
  try { return JSON.parse(m[1]).trim().slice(0, 5000); } catch { return ''; }
}

export function parseRecipe(html, pageUrl) {
  let recipe = null;
  const scripts = html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi);
  for (const s of scripts) {
    const data = parseJsonLoose(s[1]);
    recipe = findRecipe(data);
    if (recipe) break;
  }

  const ogTitle = meta(html, ['og:title', 'twitter:title']);
  const titleTag = clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const ogImage = meta(html, ['og:image', 'og:image:url', 'twitter:image']);
  const ogDesc = meta(html, ['og:description', 'description', 'twitter:description']);
  const siteName = meta(html, ['og:site_name', 'application-name']);

  const r = recipe || {};
  let ingredients = asList(r.recipeIngredient || r.ingredients).map(clean).filter(Boolean);
  let { steps, times: stepTimes } = instructions(r.recipeInstructions);

  if (!ingredients.length) ingredients = microdata(html, 'recipeIngredient');
  if (!ingredients.length) ingredients = microdata(html, 'ingredients');
  if (!steps.length) { steps = microdata(html, 'recipeInstructions'); stepTimes = []; }

  // クックパッド形式 (JSON-LD なし): <li id="ingredient_..."><span>名前</span><bdi>分量</bdi>
  if (!ingredients.length) {
    for (const m of html.matchAll(/<li\b[^>]*id="ingredient_\d+"[^>]*>([\s\S]*?)<\/li>/gi)) {
      const name = clean((m[1].match(/<span[^>]*>([\s\S]*?)<\/span>/i) || [])[1] || m[1]);
      const qty = clean((m[1].match(/<bdi[^>]*>([\s\S]*?)<\/bdi>/i) || [])[1] || '');
      if (name) ingredients.push(qty && !name.includes(qty) ? `${name} ${qty}` : name);
    }
  }
  if (!steps.length) {
    for (const m of html.matchAll(/<div\b[^>]*id="step_\d+"[^>]*>[\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
      const t = clean(m[1]);
      if (t) steps.push(t);
    }
  }
  if (stepTimes.length !== steps.length || !stepTimes.some(t => t != null)) stepTimes = [];

  // 会員限定で一部しか見えないページ
  const partial = /mise-icon-locked|あと\d+(?:点|ステップ)あります/.test(html);

  const total = isoMinutes(r.totalTime) || (isoMinutes(r.prepTime) + isoMinutes(r.cookTime));

  return {
    found: Boolean(recipe) || ingredients.length > 0,
    partial,
    title: clean(r.name) || clean(ogTitle) || titleTag,
    description: clean(r.description) || youtubeDescription(html, pageUrl) || clean(ogDesc),
    image: absolute(imageUrl(r.image) || ogImage, pageUrl),
    yield: yieldText(r.recipeYield),
    minutes: total || 0,
    ingredients: ingredients.slice(0, 200),
    steps: steps.slice(0, 200),
    stepTimes: stepTimes.slice(0, 200),
    video: videoInfo(html, r, pageUrl, ogVideo(html)),
    site: clean(siteName),
    url: pageUrl,
  };
}
