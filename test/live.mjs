// 実サイトで取り込みを試す: node test/live.mjs [URL ...]
// URL を省略すると、各サイトのトップから最初のレシピリンクを探して試す。
import worker from '../worker/src/index.js';

const SITES = [
  ['https://cookpad.com/jp', /href="(\/jp\/recipes\/\d+)/],
  ['https://delishkitchen.tv/', /href="(\/recipes\/\d+)/],
  ['https://www.kurashiru.com/', /href="(\/recipes\/[0-9a-f-]{36})/],
  ['https://www.kikkoman.co.jp/homecook/', /href="(\/homecook\/search\/recipe\/\d+\/?)/],
  ['https://park.ajinomoto.co.jp/', /href="((?:https:\/\/park\.ajinomoto\.co\.jp)?\/recipe\/card\/\d+\/?)/],
  ['https://www.orangepage.net/', /href="((?:https:\/\/www\.orangepage\.net)?\/recipes\/detail_\d+)/],
  ['https://www.lettuceclub.net/recipe/', /href="((?:https:\/\/www\.lettuceclub\.net)?\/recipe\/dish\/\d+\/?)/],
];

async function call(path, url) {
  const req = new Request(`https://w.test${path}?url=${encodeURIComponent(url)}`, { headers: { Origin: 'http://localhost:8080' } });
  const res = await worker.fetch(req, {});
  return res.json();
}

async function discover() {
  const urls = [];
  for (const [home, re] of SITES) {
    try {
      const html = await (await fetch(home, { headers: { 'User-Agent': 'Mozilla/5.0' } })).text();
      const m = html.match(re);
      if (m) urls.push(new URL(m[1], home).href); else console.log('リンクなし:', home);
    } catch (e) { console.log('取得失敗:', home, e.message); }
  }
  return urls;
}

const urls = process.argv.slice(2).length ? process.argv.slice(2) : await discover();
for (const u of urls) {
  const r = await call('/recipe', u);
  if (r.error) { console.log('✗', u, r.error); continue; }
  console.log(`${r.found ? '✓' : '△'} ${u}\n   ${r.title} | ${r.yield} | ${r.minutes}分 | 材料${r.ingredients.length} 手順${r.steps.length} | 画像${r.image ? 'あり' : 'なし'}`);
  console.log('   動画:', JSON.stringify(r.video), '再生位置:', r.stepTimes.slice(0, 4).join(','));
  console.log('   材料例:', r.ingredients.slice(0, 3).join(' / '));
  console.log('   手順例:', (r.steps[0] || '').slice(0, 60));
}
