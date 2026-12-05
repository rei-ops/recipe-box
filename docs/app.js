{
'use strict';
const API = window.RB_API;
const $ = s => document.querySelector(s);
const app = $('#app');

/* ---------- 保存 (IndexedDB) ---------- */
const db = (() => {
  let p;
  const open = () => p ||= new Promise((res, rej) => {
    const r = indexedDB.open('recipe-box', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('recipes', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const tx = async (mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction('recipes', mode);
      const req = fn(t.objectStore('recipes'));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    all: () => tx('readonly', s => s.getAll()),
    put: r => tx('readwrite', s => s.put(r)),
    del: id => tx('readwrite', s => s.delete(id)),
  };
})();

let recipes = [];
const state = { q: '', tag: '', sort: 'new', homeY: 0, done: {} };
try { state.sort = localStorage.getItem('rb-sort') || 'new'; } catch {}

/* ---------- 小物 ---------- */
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const mins = m => !m ? '' : m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? (m % 60) + '分' : ''}` : `${m}分`;
const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
const ytId = u => (String(u || '').match(/(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?(?:.*&)?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/) || [])[1] || '';
const ts = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
// 保存できる形の動画情報か確かめる
function okVideo(v) {
  if (!v || typeof v !== 'object') return null;
  if (v.type === 'youtube' && /^[\w-]{11}$/.test(v.src)) return { type: 'youtube', src: v.src };
  if ((v.type === 'mp4' || v.type === 'link') && safeUrl(v.src)) return { type: v.type, src: v.src };
  return null;
}
// 編集画面で入力された URL から動画情報を作る
function parseVideo(u) {
  u = String(u || '').trim();
  const id = ytId(u);
  if (id) return { type: 'youtube', src: id };
  if (!safeUrl(u)) return null;
  return { type: /\.mp4(\?|#|$)/i.test(u) ? 'mp4' : 'link', src: u };
}
const videoUrl = v => !v ? '' : v.type === 'youtube' ? `https://www.youtube.com/watch?v=${v.src}` : v.src;
const findUrl = s => (String(s || '').match(/https?:\/\/[^\s"'<>]+/) || [])[0] || '';

const I = {
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  cart: '<svg viewBox="0 0 24 24"><path d="M3 4h2.5l2.2 11h10.6l2-8H6.6"/><circle cx="9" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/></svg>',
};

/* ---------- 分量の計算 ---------- */
const half = s => String(s ?? '').replace(/[０-９．／]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
// 「2人分」「4人前」「12個分」から元の数と単位を取り出す
function baseServ(y) {
  const s = half(y).trim();
  const m = s.match(/(\d+(?:\.\d+)?)\s*(?:[〜~～-]\s*\d+(?:\.\d+)?)?\s*(人分|人前|名分|人|名|個分|本分|枚分|皿分|杯分|食分|台分|切れ分|切分)/);
  if (m && +m[1] > 0) return { n: +m[1], unit: /^(人|名)/.test(m[2]) ? '人分' : m[2] };
  if (/^\d+$/.test(s) && +s > 0) return { n: +s, unit: '人分' };
  return null;
}
const FR = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8 };
// 台所で使いやすい分数 (1と1/2 など) にまるめる
function fracText(x) {
  if (x >= 10) return String(Math.round(x));
  let w = Math.floor(x + 1e-9);
  const f = x - w;
  const opts = [[0, ''], [1 / 4, '1/4'], [1 / 3, '1/3'], [1 / 2, '1/2'], [2 / 3, '2/3'], [3 / 4, '3/4'], [1, '']];
  let best = opts[0];
  for (const o of opts) if (Math.abs(o[0] - f) < Math.abs(best[0] - f)) best = o;
  if (best[0] === 1) w++;
  if (!w && !best[1]) return x > 0 ? '1/8' : '0';
  return w && best[1] ? `${w}と${best[1]}` : w ? String(w) : best[1];
}
function numText(x, rest) {
  // g・ml などの重さ・量は小数、大さじ・個などは分数で
  if (/^\s*(k?g|mg|ｇ|ml|mL|ｍｌ|cc|ｃｃ|l|L|リットル|グラム|ミリ)/.test(rest)) return x >= 10 ? String(Math.round(x)) : String(Math.round(x * 10) / 10);
  return fracText(x);
}
function scaleQty(q, k) {
  if (!q || k === 1) return q;
  const s = half(q);
  const re = /(\d+(?:\.\d+)?)\s*と\s*(\d+)\/(\d+)|(\d+)\/(\d+)|(\d*)([½¼¾⅓⅔⅛])|(\d+(?:\.\d+)?)(?![\d.]|\s*(?:cm|mm|センチ|ミリ|℃|度|%|％|号|等分))/g;
  let changed = false;
  const out = s.replace(re, (m, a, b, c, d, e, f, g, n, off) => {
    const v = a != null ? +a + b / c : d != null ? d / e : g ? (+f || 0) + FR[g] : +n;
    if (!(v > 0)) return m;
    changed = true;
    return numText(v * k, s.slice(off + m.length));
  });
  return changed ? out : q;
}
// 材料を名前と分量に分ける
function splitIng(s) {
  const m = s.match(/^(.+?)(?:\s*[…・:：]+\s*|\s+)([^\s…]{1,14})$/);
  if (m && /[0-9０-９½¼¾少適宜好量大小半一二三四五六七八九十個本枚g]/.test(m[2])) return [m[1], m[2]];
  // 「卵2個」のように空白なしで続く分量
  const m2 = s.match(/^(.+?)((?:大さじ|小さじ|約|各)?[0-9０-９½¼¾⅓⅔][0-9０-９.．/／と½¼¾⅓⅔〜~～-]*[^\s0-9０-９()（）]{0,4})$/);
  if (m2 && !/[(（]$/.test(m2[1])) return [m2[1], m2[2]];
  // 「鶏もも肉(300g)」
  const m3 = s.match(/^(.+?)\s*[(（]([^()（）]{0,6}[0-9０-９½¼¾][^()（）]{0,8})[)）]$/);
  if (m3) return [m3[1], m3[2]];
  return [s, ''];
}

/* ---------- タイマー ---------- */
// 手順の文中の「10分」「1時間半」「30秒」を見つける
const TM = /(\d+(?:\.\d+)?)\s*時間(半)?(?:\s*(\d+)\s*分)?|(\d+(?:\.\d+)?)(?:\s*[〜~～-]\s*\d+(?:\.\d+)?)?\s*(分|秒)(半)?(?![のけ割])/g;
function stepHtml(text, step) {
  const n = half(text);
  let out = '', last = 0;
  for (const m of n.matchAll(TM)) {
    const sec = m[1] != null ? m[1] * 3600 + (m[2] ? 1800 : 0) + (+m[3] || 0) * 60
      : m[5] === '分' ? m[4] * 60 + (m[6] ? 30 : 0) : +m[4];
    if (!(sec > 0 && sec <= 86400)) continue;
    out += h(text.slice(last, m.index)) + `<button class="tm" data-sec="${Math.round(sec)}" data-step="${step}">${I.clock}${h(text.slice(m.index, m.index + m[0].length))}</button>`;
    last = m.index + m[0].length;
  }
  return out + h(text.slice(last));
}

const timers = (() => {
  let list = [];
  try { list = JSON.parse(localStorage.getItem('rb-timers')) || []; } catch {}
  list = list.filter(t => t && t.end > Date.now() - 600000);
  let ac, tick, beepT;
  const box = $('#timers');
  const save = () => { try { localStorage.setItem('rb-timers', JSON.stringify(list)); } catch {} };
  const beep = () => {
    try {
      if (!ac) return;
      ac.resume();
      [0, .25].forEach(d => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = 880;
        g.gain.setValueAtTime(.0001, ac.currentTime + d);
        g.gain.exponentialRampToValueAtTime(.3, ac.currentTime + d + .02);
        g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + d + .18);
        o.connect(g).connect(ac.destination);
        o.start(ac.currentTime + d); o.stop(ac.currentTime + d + .2);
      });
    } catch {}
  };
  const draw = () => {
    const now = Date.now();
    let ringing = false;
    box.innerHTML = list.map(t => {
      const left = Math.max(0, Math.ceil((t.end - now) / 1000));
      if (!left) ringing = true;
      const clock = left >= 3600 ? `${Math.floor(left / 3600)}:${String(Math.floor(left / 60) % 60).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}` : ts(left);
      return `<div class="tmr ${left ? '' : 'ring'}" data-id="${h(t.id)}"><a class="tl" href="#/r/${h(t.rid)}">${h(t.label)}</a><b>${left ? clock : '時間です'}</b><button class="x" aria-label="${left ? 'タイマーを止める' : '止める'}">${left ? '×' : 'OK'}</button></div>`;
    }).join('');
    box.querySelectorAll('.x').forEach(b => b.onclick = () => stop(b.closest('.tmr').dataset.id));
    document.body.classList.toggle('has-timers', list.length > 0);
    if (ringing && !beepT) {
      beep(); try { navigator.vibrate?.([300, 150, 300]); } catch {}
      beepT = setInterval(() => { beep(); try { navigator.vibrate?.([300, 150, 300]); } catch {} }, 1500);
    }
    if (!ringing && beepT) { clearInterval(beepT); beepT = null; }
  };
  const run = () => {
    clearInterval(tick); tick = null;
    if (list.length) tick = setInterval(draw, 250);
    autoWake(list.length > 0);
    draw();
  };
  function stop(id) { list = list.filter(t => t.id !== id); save(); run(); }
  function start(sec, label, rid) {
    try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {}
    list.push({ id: uid(), label, rid, end: Date.now() + sec * 1000 });
    save(); run();
    toast(`${mins(Math.floor(sec / 60)) || ''}${sec % 60 ? (sec % 60) + '秒' : ''}のタイマーを始めました`);
  }
  return { start, run };
})();

/* ---------- 買い物リスト ---------- */
const shop = (() => {
  let items = [];
  try { items = JSON.parse(localStorage.getItem('rb-shop')) || []; } catch {}
  const save = () => { try { localStorage.setItem('rb-shop', JSON.stringify(items)); } catch {} };
  return {
    get items() { return items; },
    set(v) { items = v; save(); },
    left: () => items.filter(x => !x.done).length,
    has: rid => items.some(x => x.rid === rid),
  };
})();

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2600);
}

function ask(msg, yes = 'OK', danger = false) {
  const d = $('#dlg');
  $('#dlg-msg').textContent = msg;
  const y = $('#dlg-yes');
  y.textContent = yes;
  y.className = danger ? 'btn danger' : 'btn';
  if (!d.showModal) return Promise.resolve(window.confirm(msg));
  d.showModal();
  return new Promise(res => {
    const done = v => { d.close(); y.onclick = $('#dlg-no').onclick = null; res(v); };
    y.onclick = () => done(true);
    $('#dlg-no').onclick = () => done(false);
    d.oncancel = () => done(false);
  });
}

// 画像を縮小して JPEG の data URL に (端末容量の節約)
function shrink(blob, max = 960) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k);
      c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('image')); };
    img.src = url;
  });
}

/* ---------- 取り込み ---------- */
let importing = false;
async function importUrl(raw) {
  const url = findUrl(raw);
  if (!url) { toast('URL を貼り付けてください'); return; }
  const dup = recipes.find(r => r.url === url);
  if (dup) {
    if (await ask('このレシピはすでに保存されています。開きますか？', '開く')) location.hash = '#/r/' + dup.id;
    return;
  }
  if (importing) return;
  importing = true;
  render();
  try {
    const res = await fetch(`${API}/recipe?url=${encodeURIComponent(url)}`);
    const d = await res.json().catch(() => ({}));
    if (!res.ok || d.error) throw new Error(d.error || '読み込みに失敗しました');
    let image = '';
    if (safeUrl(d.image)) {
      try {
        const ir = await fetch(`${API}/img?url=${encodeURIComponent(d.image)}`);
        if (ir.ok) image = await shrink(await ir.blob());
      } catch {}
    }
    const now = Date.now();
    const r = {
      id: uid(), url: d.url || url, site: d.site || host(url), title: d.title || host(url) || '無題のレシピ',
      description: d.description || '', image, yield: d.yield || '', minutes: d.minutes || 0,
      ingredients: d.ingredients || [], steps: d.steps || [], tags: [], memo: '',
      video: okVideo(d.video), stepTimes: Array.isArray(d.stepTimes) ? d.stepTimes : [],
      status: !d.found ? 'none' : d.partial ? 'partial' : '', createdAt: now, updatedAt: now,
    };
    await db.put(r);
    recipes.push(r);
    importing = false;
    location.hash = '#/r/' + r.id;
    toast('保存しました');
  } catch (e) {
    importing = false;
    render();
    toast(e.message === 'Failed to fetch' ? 'ネットにつながっていないようです' : e.message);
  }
}

/* ---------- 画面: 一覧 ---------- */
function filtered() {
  const q = state.q.trim().toLowerCase();
  let list = recipes.filter(r => (!state.tag || r.tags.includes(state.tag)) &&
    (!q || [r.title, r.site, r.memo, ...r.tags, ...r.ingredients, ...cookedOf(r).map(c => c.note)].join('\n').toLowerCase().includes(q)));
  if (state.sort === 'name') list.sort((a, b) => a.title.localeCompare(b.title, 'ja'));
  else if (state.sort === 'old') list.sort((a, b) => a.createdAt - b.createdAt);
  else if (state.sort === 'cooked') list.sort((a, b) => cookedOf(b).length - cookedOf(a).length || b.createdAt - a.createdAt);
  else if (state.sort === 'recent') list.sort((a, b) => (cookedOf(b).at(-1)?.t || 0) - (cookedOf(a).at(-1)?.t || 0) || b.createdAt - a.createdAt);
  else list.sort((a, b) => b.createdAt - a.createdAt);
  return list;
}

function listItems() {
  const list = filtered();
  if (!recipes.length) return `<div class="empty"><b>まだレシピがありません</b>気になるレシピのページの URL を、上の欄に貼り付けてください。</div>`;
  if (!list.length) return `<div class="empty">見つかりませんでした</div>`;
  return `<ul class="list">${list.map(r => `<li><a href="#/r/${h(r.id)}">
    ${r.image ? `<img class="thumb" src="${h(r.image)}" alt="" loading="lazy">` : `<span class="thumb">${h(r.title.slice(0, 1))}</span>`}
    <div><div class="t">${h(r.title)}</div><div class="m">${h([r.site, mins(r.minutes), r.video ? '動画' : '', cookedOf(r).length ? `作った${cookedOf(r).length}回` : '', r.tags.join('・')].filter(Boolean).join(' · '))}</div></div>
  </a></li>`).join('')}</ul>`;
}

function home() {
  const tags = [...new Set(recipes.flatMap(r => r.tags))].sort((a, b) => a.localeCompare(b, 'ja'));
  if (state.tag && !tags.includes(state.tag)) state.tag = '';
  app.innerHTML = `
    <div class="bar"><h1>レシピ帳</h1><a class="icon" href="#/plan" aria-label="献立">${I.cal}</a><a class="icon cart" href="#/shop" aria-label="買い物リスト">${I.cart}${shop.left() ? `<i>${shop.left()}</i>` : ''}</a><a class="icon" href="#/settings" aria-label="設定">${I.gear}</a></div>
    <form class="import" id="imp">
      <input class="field" id="url" type="text" inputmode="url" enterkeyhint="go" placeholder="レシピの URL を貼り付け" autocomplete="off" ${importing ? 'disabled' : ''}>
      <button class="btn" ${importing ? 'disabled' : ''}>${importing ? '<span class="spin"></span>読込中' : '取り込む'}</button>
    </form>
    <div class="hint">${navigator.clipboard?.readText ? '<button type="button" id="paste">コピーした URL を貼り付け</button>' : ''}<button type="button" id="manual">手で入力する</button></div>
    ${recipes.length ? `<div class="search">${I.search}<input class="field" id="q" type="search" placeholder="料理名・材料で検索" value="${h(state.q)}"></div>` : ''}
    ${tags.length ? `<div class="chips"><button class="chip ${state.tag ? '' : 'on'}" data-tag="">すべて</button>${tags.map(t => `<button class="chip ${t === state.tag ? 'on' : ''}" data-tag="${h(t)}">${h(t)}</button>`).join('')}</div>` : ''}
    ${recipes.length ? `<div class="count"><span id="cnt">${filtered().length} 件</span><select id="sort" aria-label="並び順">
      <option value="new">新しい順</option><option value="old">古い順</option><option value="name">名前順</option><option value="cooked">よく作る順</option><option value="recent">最近作った順</option></select></div>` : ''}
    <div id="items">${listItems()}</div>`;

  $('#imp').onsubmit = e => { e.preventDefault(); importUrl($('#url').value); };
  $('#manual').onclick = () => { location.hash = '#/new'; };
  const paste = $('#paste');
  if (paste) paste.onclick = async () => {
    try {
      const t = await navigator.clipboard.readText();
      const u = findUrl(t);
      if (!u) { toast('コピーした内容に URL がありません'); return; }
      $('#url').value = u;
      importUrl(u);
    } catch { toast('貼り付けが許可されませんでした'); }
  };
  const q = $('#q');
  if (q) q.oninput = () => { state.q = q.value; $('#items').innerHTML = listItems(); $('#cnt').textContent = filtered().length + ' 件'; };
  const sort = $('#sort');
  if (sort) { sort.value = state.sort; sort.onchange = () => { state.sort = sort.value; try { localStorage.setItem('rb-sort', state.sort); } catch {} $('#items').innerHTML = listItems(); }; }
  app.querySelectorAll('.chip').forEach(c => c.onclick = () => { state.tag = c.dataset.tag; home(); });
  requestAnimationFrame(() => window.scrollTo(0, state.homeY));
}

/* ---------- 画面: 詳細 ---------- */
const isHead = s => /^(【.*】|■.*|〈.*〉|《.*》|\[.*\]|[A-ZＡ-Ｚ●◎○☆★◆]{1,2})$/.test(s);

// 画面を消さない: 手動のスイッチ・タイマー・調理モードのどれかが必要としていれば
let wake = null, wantWake = false, timerWake = false, cookWake = false;
async function syncWake(report = false) {
  const on = wantWake || timerWake || cookWake;
  if (!('wakeLock' in navigator)) { if (report && on) toast('この端末では使えません'); return; }
  try {
    if (on && !wake && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.onrelease = () => { wake = null; }; }
    if (!on && wake) { const w = wake; wake = null; await w.release(); }
  } catch { if (report) toast('この端末では使えません'); }
}
const autoWake = on => { timerWake = on; syncWake(); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncWake(); });

const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const md = t => { const d = new Date(t); return `${d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() + '年' : ''}${d.getMonth() + 1}月${d.getDate()}日`; };
// 作った記録: 古い形式 (日時の数値だけ) も {t, note} にそろえる
const cookedOf = r => (Array.isArray(r.cooked) ? r.cooked : []).map(c => typeof c === 'number' ? { t: c, note: '' }
  : c && Number.isFinite(c.t) ? { t: c.t, note: String(c.note || '') } : null).filter(Boolean);

// ひとこと入力ダイアログ。{action: 'save'|'delete', text} か null を返す
function noteDlg(title, value = '', canDelete = false, yes = '保存') {
  const d = $('#ndlg');
  $('#ndlg-t').textContent = title;
  const x = $('#ndlg-x');
  x.value = value;
  $('#ndlg-del').hidden = !canDelete;
  $('#ndlg-yes').textContent = yes;
  d.showModal();
  return new Promise(res => {
    const done = v => { d.close(); $('#ndlg-yes').onclick = $('#ndlg-no').onclick = $('#ndlg-del').onclick = d.oncancel = null; res(v); };
    $('#ndlg-yes').onclick = () => done({ action: 'save', text: x.value.trim().slice(0, 500) });
    $('#ndlg-no').onclick = () => done(null);
    $('#ndlg-del').onclick = async () => { d.close(); res(await ask('この日の記録を削除しますか？', '削除', true) ? { action: 'delete' } : null); };
    d.oncancel = () => done(null);
  });
}
async function saveCooked(r, list) {
  r.cooked = list;
  r.updatedAt = Date.now();
  await db.put(r);
}
// 「作った」を押したとき。今日の記録がすでにあれば、そのひとことを編集
async function recordCooked(r) {
  const list = cookedOf(r);
  const last = list[list.length - 1];
  const isToday = last && dayKey(last.t) === dayKey(Date.now());
  const res = isToday
    ? await noteDlg('今日の記録のひとこと', last.note, true)
    : await noteDlg(`${list.length + 1}回目の記録をします。ひとことあれば書いてください (なくても大丈夫です)。`, '', false, '記録する');
  if (!res) return null;
  if (res.action === 'delete') list.pop();
  else if (isToday) last.note = res.text;
  else list.push({ t: Date.now(), note: res.text });
  await saveCooked(r, list);
  return isToday ? res.action : 'add';
}
async function editCooked(r, t) {
  const list = cookedOf(r);
  const e = list.find(c => c.t === t);
  if (!e) return false;
  const res = await noteDlg(`${md(t)}の記録`, e.note, true);
  if (!res) return false;
  if (res.action === 'delete') list.splice(list.indexOf(e), 1); else e.note = res.text;
  await saveCooked(r, list);
  return true;
}

/* ---------- 動画 ---------- */
function playIn(box, r, sec = 0) {
  const v = okVideo(r.video);
  if (!box || !v || v.type === 'link') return;
  const poster = r.image ? `<img src="${h(r.image)}" alt="">` : '';
  if (v.type === 'youtube') {
    box.style.aspectRatio = '16 / 9';
    box.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${h(v.src)}?autoplay=1&playsinline=1&rel=0&start=${Math.floor(sec)}" title="動画" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    return;
  }
  let vid = box.querySelector('video');
  if (!vid) {
    box.innerHTML = '';
    vid = document.createElement('video');
    Object.assign(vid, { controls: true, playsInline: true, preload: 'metadata', src: v.src });
    if (r.image) vid.poster = r.image;
    vid.onerror = () => {
      box.innerHTML = `<a class="play-btn" href="${h(r.url || v.src)}" target="_blank" rel="noopener">${poster}<span class="play">${I.play}元のページで動画を見る</span></a>`;
      toast('ここでは再生できませんでした');
    };
    box.appendChild(vid);
  }
  const go = () => { vid.currentTime = sec; vid.play().catch(() => {}); };
  vid.readyState >= 1 ? go() : vid.addEventListener('loadedmetadata', go, { once: true });
}
const stepLabel = (r, i) => `${r.title.length > 14 ? r.title.slice(0, 13) + '…' : r.title} 手順${r.steps.slice(0, i + 1).filter(s => !/^■/.test(s)).length}`;

function detail(r) {
  const done = state.done[r.id] ||= { i: new Set(), s: new Set() };
  const src = safeUrl(r.url);
  const v = okVideo(r.video);
  const playable = v && v.type !== 'link';
  const yt = v && v.type === 'youtube';
  const note = r.status === 'partial'
    ? '会員限定のページのため、見えている部分だけを取り込みました。続きは元のページを開いて確認し、「編集」から追加できます。'
    : r.status === 'none' && yt ? '動画の説明欄を表示しています。材料や手順は「編集」から書き足せます。'
    : r.status === 'none' ? '材料と手順を読み取れませんでした。「編集」から書き足せます。' : '';
  const poster = r.image ? `<img src="${h(r.image)}" alt="">` : '';
  const media = !v ? (r.image ? `<img class="hero" src="${h(r.image)}" alt="">` : '')
    : v.type === 'link'
      ? `<a class="hero media" href="${h(v.src)}" target="_blank" rel="noopener">${poster}<span class="play">${I.play}元のページで動画を見る</span></a>`
      : `<div class="hero media" id="media"><button class="play-btn" id="play" aria-label="動画を再生">${poster}<span class="play">${I.play}動画を再生</span></button></div>`;
  const times = playable && Array.isArray(r.stepTimes) && r.stepTimes.length === r.steps.length ? r.stepTimes : [];
  const base = baseServ(r.yield);
  state.serv ||= {};
  let serv = base ? (state.serv[r.id] || base.n) : 0;
  const k = () => base ? serv / base.n : 1;
  const ingItems = () => r.ingredients.map((s, i) => {
    if (isHead(s)) return `<li class="head">${h(s)}</li>`;
    const [n, q] = splitIng(s);
    const sq = scaleQty(q, k());
    return `<li data-i="${i}" class="${done.i.has(i) ? 'done' : ''}"><span class="n">${h(n)}</span><span class="q${sq !== q ? ' scaled' : ''}">${h(sq)}</span></li>`;
  }).join('');
  const servText = () => `${fracText(serv)}${base.unit}`;
  const cooked = cookedOf(r);
  const last = cooked[cooked.length - 1];
  const today = last && dayKey(last.t) === dayKey(Date.now());
  const cookInfo = !cooked.length ? 'まだ作っていません' : `${cooked.length}回作りました`;
  app.innerHTML = `
    <div class="bar"><a class="icon" href="#/" aria-label="戻る">${I.back}</a><span class="grow"></span><a class="text-btn" href="#/edit/${h(r.id)}">編集</a></div>
    ${media}
    <h1 class="title">${h(r.title)}</h1>
    <div class="meta">${src ? `<a href="${h(src)}" target="_blank" rel="noopener">${h(r.site || host(src))}</a>` : ''}${r.yield ? `<span>${h(r.yield)}</span>` : ''}${r.minutes ? `<span>${mins(r.minutes)}</span>` : ''}</div>
    ${r.tags.length ? `<div class="tags">${r.tags.map(t => `<span>${h(t)}</span>`).join('')}</div>` : ''}
    ${r.description ? `<p class="desc ${r.status === 'none' && yt ? 'open' : ''}">${h(r.description)}</p>` : ''}
    ${note ? `<p class="note">${note}${src ? ` <a href="${h(src)}" target="_blank" rel="noopener">元のページ</a>` : ''}</p>` : ''}
    <div class="acts">${r.steps.length ? `<a class="btn" href="#/cook/${h(r.id)}">調理モード</a>` : ''}<button class="btn ghost" id="toplan">献立に入れる</button></div>
    ${r.ingredients.length ? `${base
      ? `<div class="ing-h"><h2>材料</h2><div class="serv"><button id="svm" aria-label="人数を減らす">−</button><b id="sv" aria-live="polite">${servText()}</b><button id="svp" aria-label="人数を増やす">＋</button></div></div>
         <p class="scale-note" id="svn" ${k() === 1 ? 'hidden' : ''}>元は${h(fracText(base.n) + base.unit)}。分量は計算した目安で、手順の中の分量は変わりません。<button id="svr">元に戻す</button></p>`
      : `<h2>材料${r.yield ? `<small>${h(r.yield)}</small>` : ''}</h2>`}
      <ul class="ing" id="ing">${ingItems()}</ul>
      <button class="btn ghost wide shop-add" id="toshop">${I.cart}${shop.has(r.id) ? '買い物リストを更新' : '買い物リストに追加'}</button>` : ''}
    ${r.steps.length ? `<h2>作り方</h2><ol class="steps">${r.steps.map((s, i) => /^■/.test(s)
      ? `<li class="sec">${h(s.replace(/^■\s*/, ''))}</li>`
      : `<li data-s="${i}" class="${done.s.has(i) ? 'done' : ''}"><div>${stepHtml(s, i)}${Number.isFinite(times[i]) ? `<button class="seek" data-t="${times[i]}">${I.play}${ts(times[i])} から再生</button>` : ''}</div></li>`).join('')}</ol>` : ''}
    ${r.memo ? `<h2>メモ</h2><p class="memo">${h(r.memo)}</p>` : ''}
    ${'wakeLock' in navigator ? `<label class="switch">作っている間、画面を消さない<input type="checkbox" id="wake" ${wantWake ? 'checked' : ''}></label>` : ''}
    <div class="cooked"><button class="btn ${today ? 'ghost' : ''}" id="cook">${today ? '✓ 今日作った' : '作った'}</button><span>${cookInfo}</span></div>
    ${cooked.length ? `<ul class="log">${cooked.slice().reverse().map(c => `<li data-t="${c.t}"><span class="d">${md(c.t)}</span><span class="nt ${c.note ? '' : 'empty'}">${c.note ? h(c.note) : 'ひとことを書く'}</span></li>`).join('')}</ul>` : ''}
    ${src ? `<div class="row"><a class="btn ghost wide" style="display:grid;place-items:center;text-decoration:none" href="${h(src)}" target="_blank" rel="noopener">元のページを開く</a></div>` : ''}`;

  const bindIng = () => app.querySelectorAll('[data-i]').forEach(li => li.onclick = () => {
    const i = +li.dataset.i; done.i.has(i) ? done.i.delete(i) : done.i.add(i); li.classList.toggle('done');
  });
  bindIng();
  // 人数の変更
  if (base) {
    const step = base.n >= 8 && base.unit !== '人分' ? Math.max(1, Math.round(base.n / 4)) : 1;
    const setServ = v => {
      serv = Math.min(Math.max(base.n * 10, 20), Math.max(step === 1 ? 1 : step, v));
      state.serv[r.id] = serv;
      $('#sv').textContent = servText();
      $('#ing').innerHTML = ingItems();
      $('#svn').hidden = k() === 1;
      bindIng();
    };
    // 1未満や半端な数から始まる場合も整数に寄せる
    $("#svm").onclick = () => setServ(serv % step ? Math.floor(serv / step) * step : serv - step);
    $("#svp").onclick = () => setServ(serv % step ? Math.ceil(serv / step) * step : serv + step);
    $('#svr').onclick = () => setServ(base.n);
  }
  // 買い物リストへ
  const ts2 = $('#toshop');
  if (ts2) ts2.onclick = () => {
    const add = r.ingredients.filter(s => !isHead(s)).map(s => {
      const [n, q] = splitIng(s);
      const sq = scaleQty(q, k());
      return { id: uid(), text: sq ? `${n} ${sq}` : n, rid: r.id, title: r.title + (base && k() !== 1 ? ` (${servText()})` : ''), done: false };
    });
    const had = shop.has(r.id);
    shop.set(shop.items.filter(x => x.rid !== r.id).concat(add));
    ts2.innerHTML = `${I.cart}買い物リストを更新`;
    toast(`${had ? '買い物リストを更新しました' : '買い物リストに追加しました'} (${add.length}品)`);
  };
  // 作った記録
  const again = () => { const y = window.scrollY; detail(r); window.scrollTo(0, y); };
  $('#cook').onclick = async () => {
    const a = await recordCooked(r);
    if (!a) return;
    again();
    toast(a === 'add' ? `${cookedOf(r).length}回目の記録をしました` : a === 'delete' ? '記録を削除しました' : '保存しました');
  };
  app.querySelectorAll('.log li').forEach(li => li.onclick = async () => { if (await editCooked(r, +li.dataset.t)) again(); });
  $('#toplan').onclick = () => addToPlan(r);
  // タイマー
  app.querySelectorAll('.tm').forEach(b => b.onclick = e => {
    e.stopPropagation();
    timers.start(+b.dataset.sec, stepLabel(r, +b.dataset.step), r.id);
  });
  app.querySelectorAll('[data-s]').forEach(li => li.onclick = () => {
    const i = +li.dataset.s; done.s.has(i) ? done.s.delete(i) : done.s.add(i); li.classList.toggle('done');
  });
  // 動画の再生 (押されるまで読み込まない)
  const box = $('#media');
  const playAt = (sec = 0) => {
    if (!box) return;
    playIn(box, r, sec);
    if (box.getBoundingClientRect().top < 0) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const pb = $('#play');
  if (pb) pb.onclick = () => playAt(0);
  app.querySelectorAll('.seek').forEach(b => b.onclick = e => { e.stopPropagation(); playAt(+b.dataset.t); });
  const desc = app.querySelector('.desc');
  if (desc) desc.onclick = () => desc.classList.toggle('open');
  const w = $('#wake');
  if (w) w.onchange = () => { wantWake = w.checked; syncWake(true); };
  window.scrollTo(0, 0);
}

/* ---------- 画面: 編集 ---------- */
function edit(r) {
  const isNew = !r;
  r ||= { id: uid(), url: '', site: '', title: '', description: '', image: '', yield: '', minutes: 0, ingredients: [], steps: [], tags: [], memo: '', status: '', createdAt: Date.now() };
  let image = r.image;
  app.innerHTML = `
    <div class="bar"><a class="text-btn" href="${isNew ? '#/' : '#/r/' + h(r.id)}">キャンセル</a><span class="grow"></span><button class="text-btn strong" id="save">保存</button></div>
    <form id="f">
      <label class="l" for="title">料理名</label><input class="field" id="title" value="${h(r.title)}" required>
      <label class="l">写真</label>
      <div class="photo"><span id="ph">${image ? `<img class="thumb" src="${h(image)}" alt="">` : '<span class="thumb">—</span>'}</span>
        <label class="btn ghost" style="display:grid;place-items:center">選ぶ<input type="file" id="file" accept="image/*" hidden></label>
        <button type="button" class="btn ghost" id="noimg" ${image ? '' : 'hidden'}>外す</button></div>
      <div class="two">
        <div><label class="l" for="yield">分量</label><input class="field" id="yield" value="${h(r.yield)}" placeholder="2人分"></div>
        <div><label class="l" for="min">時間 (分)</label><input class="field" id="min" type="number" inputmode="numeric" min="0" value="${r.minutes || ''}"></div>
      </div>
      <label class="l" for="ing">材料 (1行に1つ)</label><textarea class="field" id="ing" rows="8" placeholder="卵 2個&#10;砂糖 大さじ1">${h(r.ingredients.join('\n'))}</textarea>
      <label class="l" for="steps">作り方 (1行に1手順)</label><textarea class="field" id="steps" rows="8">${h(r.steps.join('\n'))}</textarea>
      <label class="l" for="tags">タグ (スペース区切り)</label><input class="field" id="tags" value="${h(r.tags.join(' '))}" placeholder="主菜 作り置き">
      <label class="l" for="memo">メモ</label><textarea class="field" id="memo" rows="3" placeholder="次は砂糖を控えめに">${h(r.memo)}</textarea>
      <label class="l" for="desc">説明</label><textarea class="field" id="desc" rows="3">${h(r.description)}</textarea>
      <label class="l" for="src">元のページの URL</label><input class="field" id="src" type="url" inputmode="url" value="${h(r.url)}">
      <label class="l" for="vid">動画の URL (YouTube など)</label><input class="field" id="vid" type="url" inputmode="url" value="${h(videoUrl(okVideo(r.video)))}">
      ${isNew ? '' : '<div class="row"><button type="button" class="btn danger" id="del">このレシピを削除</button></div>'}
    </form>`;

  $('#file').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    try { image = await shrink(f); $('#ph').innerHTML = `<img class="thumb" src="${h(image)}" alt="">`; $('#noimg').hidden = false; }
    catch { toast('この画像は読み込めませんでした'); }
  };
  $('#noimg').onclick = () => { image = ''; $('#ph').innerHTML = '<span class="thumb">—</span>'; $('#noimg').hidden = true; };
  const save = async () => {
    const title = $('#title').value.trim();
    if (!title) { $('#title').focus(); toast('料理名を入力してください'); return; }
    const url = safeUrl($('#src').value.trim());
    const video = parseVideo($('#vid').value);
    const steps = lines($('#steps').value);
    // 手順の数か動画が変わったら、手順ごとの再生位置は使えない
    const keepTimes = Array.isArray(r.stepTimes) && r.stepTimes.length === steps.length && videoUrl(video) === videoUrl(okVideo(r.video));
    Object.assign(r, {
      video, stepTimes: keepTimes ? r.stepTimes : [],
      title, image, url, site: url ? (r.url === url && r.site ? r.site : host(url)) : '',
      yield: $('#yield').value.trim(), minutes: Math.max(0, parseInt($('#min').value, 10) || 0),
      ingredients: lines($('#ing').value), steps,
      tags: [...new Set($('#tags').value.split(/[\s,、　]+/).filter(Boolean))],
      memo: $('#memo').value.trim(), description: $('#desc').value.trim(), status: '', updatedAt: Date.now(),
    });
    await db.put(r);
    if (isNew) recipes.push(r);
    delete state.done[r.id];
    location.hash = '#/r/' + r.id;
    toast('保存しました');
  };
  $('#save').onclick = save;
  $('#f').onsubmit = e => { e.preventDefault(); save(); };
  const del = $('#del');
  if (del) del.onclick = async () => {
    if (!await ask(`「${r.title}」を削除します。元に戻せません。`, '削除', true)) return;
    await db.del(r.id);
    recipes = recipes.filter(x => x.id !== r.id);
    location.hash = '#/';
    toast('削除しました');
  };
  window.scrollTo(0, 0);
}

/* ---------- 画面: 買い物リスト ---------- */
function shopping() {
  const items = shop.items;
  const groups = [];
  for (const x of items) {
    let g = groups.find(g => g.rid === x.rid);
    if (!g) groups.push(g = { rid: x.rid, title: x.rid ? x.title : 'その他', list: [] });
    g.list.push(x);
  }
  const bought = items.some(x => x.done);
  app.innerHTML = `
    <div class="bar"><a class="icon" href="#/" aria-label="戻る">${I.back}</a><h1 style="font-size:20px">買い物リスト</h1>${items.length ? '<button class="text-btn" id="send">送る</button>' : ''}</div>
    <form class="import" id="add"><input class="field" id="item" placeholder="品物を追加" autocomplete="off" enterkeyhint="done"><button class="btn ghost">追加</button></form>
    ${!items.length ? '<div class="empty"><b>買い物リストは空です</b>レシピの材料の下にある「買い物リストに追加」から入れられます。</div>'
      : groups.map(g => `<div class="sh-g"><div class="sh-h">${g.rid === 'plan' ? `<a href="#/plan">${h(g.title)}</a>` : g.rid && recipes.some(r => r.id === g.rid) ? `<a href="#/r/${h(g.rid)}">${h(g.title)}</a>` : `<span>${h(g.title)}</span>`}<button data-rm="${h(g.rid)}">外す</button></div>
        <ul class="sh">${g.list.map(x => `<li data-id="${h(x.id)}" class="${x.done ? 'done' : ''}"><span class="ck" aria-hidden="true"></span><span class="n">${h(x.text)}${x.note ? `<small>${h(x.note)}</small>` : ''}</span><button class="x" aria-label="消す">×</button></li>`).join('')}</ul></div>`).join('')}
    ${items.length ? `<div class="row"><button class="btn ghost" id="clear-done" ${bought ? '' : 'disabled'}>買った物を消す</button><button class="btn danger" id="clear-all">すべて消す</button></div>` : ''}`;
  const put = v => { shop.set(v); const y = window.scrollY; shopping(); window.scrollTo(0, y); };
  $('#add').onsubmit = e => {
    e.preventDefault();
    const t = $('#item').value.trim();
    if (!t) return;
    put(items.concat({ id: uid(), text: t, rid: '', title: '', done: false }));
    $('#item').focus();
  };
  app.querySelectorAll('.sh li').forEach(li => li.onclick = e => {
    const id = li.dataset.id;
    if (e.target.closest('.x')) put(items.filter(x => x.id !== id));
    else put(items.map(x => x.id === id ? { ...x, done: !x.done } : x));
  });
  app.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => put(items.filter(x => x.rid !== b.dataset.rm)));
  const cd = $('#clear-done');
  if (cd) cd.onclick = () => put(items.filter(x => !x.done));
  const ca = $('#clear-all');
  if (ca) ca.onclick = async () => { if (await ask('買い物リストをすべて消します。', '消す', true)) put([]); };
  const send = $('#send');
  if (send) send.onclick = async () => {
    const text = '買い物リスト\n' + groups.map(g => {
      const left = g.list.filter(x => !x.done);
      return left.length ? `\n【${g.title}】\n` + left.map(x => '・' + x.text).join('\n') : '';
    }).join('');
    try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('コピーしました'); } catch { toast('コピーできませんでした'); }
  };
  window.scrollTo(0, 0);
}

/* ---------- 画面: 調理モード ---------- */
let cookKeys = null;
document.addEventListener('keydown', e => { if (cookKeys && !e.target.closest?.('input, textarea, dialog')) cookKeys(e); });
function cook(r) {
  const done = state.done[r.id] ||= { i: new Set(), s: new Set() };
  const base = baseServ(r.yield);
  const serv = base ? ((state.serv || {})[r.id] || base.n) : 0;
  const k = base ? serv / base.n : 1;
  const v = okVideo(r.video);
  const playable = v && v.type !== 'link';
  const times = playable && Array.isArray(r.stepTimes) && r.stepTimes.length === r.steps.length ? r.stepTimes : [];
  // ページ: 材料 → 手順 1つずつ → 完成
  const pages = [];
  if (r.ingredients.length) pages.push({ type: 'ing' });
  let sec = '', total = 0;
  r.steps.forEach((s, i) => {
    if (/^■/.test(s)) { sec = s.replace(/^■\s*/, ''); return; }
    pages.push({ type: 'step', i, n: ++total, sec, t: times[i] });
    sec = '';
  });
  pages.push({ type: 'end' });
  state.cookAt ||= {};
  let at = Math.min(state.cookAt[r.id] || 0, pages.length - 1);
  document.body.classList.add('cooking');
  cookWake = true;
  syncWake();
  app.innerHTML = `
    <div class="cm" id="cm">
      <div class="bar"><a class="icon" href="#/r/${h(r.id)}" aria-label="調理モードを閉じる">${I.close}</a><span class="cm-pos" id="cmpos"></span><span class="grow"></span>${playable ? '<button class="text-btn" id="cmv">動画</button>' : ''}</div>
      <div class="cm-prog"><i id="cmbar"></i></div>
      <div class="hero media cm-media" id="cmmedia" hidden></div>
      <div class="cm-body" id="cmb"></div>
      <div class="cm-nav"><button class="btn ghost" id="cmp">前へ</button><button class="btn" id="cmn">次へ</button></div>
    </div>`;
  const box = $('#cmmedia');
  const showVideo = t => { box.hidden = false; playIn(box, r, t); $('#cmv') && ($('#cmv').textContent = '動画を閉じる'); };
  const hideVideo = () => { box.hidden = true; box.innerHTML = ''; box.style.aspectRatio = ''; $('#cmv') && ($('#cmv').textContent = '動画'); };
  const draw = () => {
    state.cookAt[r.id] = at;
    const p = pages[at];
    $('#cmpos').textContent = p.type === 'ing' ? '材料' : p.type === 'step' ? `手順 ${p.n} / ${total}` : '完成';
    $('#cmbar').style.width = `${pages.length > 1 ? at / (pages.length - 1) * 100 : 100}%`;
    if (p.type === 'ing') {
      $('#cmb').innerHTML = `<h2 class="cm-h">材料<small>${h(base ? fracText(serv) + base.unit : r.yield)}</small></h2>
        <ul class="ing cm-ing">${r.ingredients.map((s, i) => {
          if (isHead(s)) return `<li class="head">${h(s)}</li>`;
          const [n, q] = splitIng(s);
          const sq = scaleQty(q, k);
          return `<li data-i="${i}" class="${done.i.has(i) ? 'done' : ''}"><span class="n">${h(n)}</span><span class="q${sq !== q ? ' scaled' : ''}">${h(sq)}</span></li>`;
        }).join('')}</ul><p class="cm-tip">そろえた材料をタップすると線が引かれます。横にスワイプしても進めます。</p>`;
    } else if (p.type === 'step') {
      $('#cmb').innerHTML = `${p.sec ? `<p class="cm-sec">${h(p.sec)}</p>` : ''}<p class="cm-text">${stepHtml(r.steps[p.i], p.i)}</p>
        ${Number.isFinite(p.t) ? `<button class="seek" data-t="${p.t}">${I.play}この手順の動画 (${ts(p.t)})</button>` : ''}`;
    } else {
      const last = cookedOf(r).at(-1);
      const today = last && dayKey(last.t) === dayKey(Date.now());
      $('#cmb').innerHTML = `<div class="cm-end"><b>完成です</b><p>おつかれさまでした。</p>
        <button class="btn wide" id="cmdone">${today ? '今日の記録のひとことを書く' : '作った記録をつける'}</button></div>`;
    }
    $('#cmp').disabled = at === 0;
    $('#cmn').textContent = at === pages.length - 1 ? 'レシピに戻る' : at === pages.length - 2 ? '完成' : '次へ';
    app.querySelectorAll('#cmb [data-i]').forEach(li => li.onclick = () => {
      const i = +li.dataset.i; done.i.has(i) ? done.i.delete(i) : done.i.add(i); li.classList.toggle('done');
    });
    app.querySelectorAll('#cmb .tm').forEach(b => b.onclick = () => timers.start(+b.dataset.sec, stepLabel(r, +b.dataset.step), r.id));
    app.querySelectorAll('#cmb .seek').forEach(b => b.onclick = () => showVideo(+b.dataset.t));
    const cd = $('#cmdone');
    if (cd) cd.onclick = async () => {
      const a = await recordCooked(r);
      if (!a) return;
      toast(a === 'add' ? `${cookedOf(r).length}回目の記録をしました` : '保存しました');
      draw();
    };
    window.scrollTo(0, 0);
  };
  const go = d => {
    const p = pages[at];
    if (d > 0 && at === pages.length - 1) { location.hash = '#/r/' + r.id; return; }
    if (d > 0 && p.type === 'step') done.s.add(p.i);
    const nx = Math.max(0, Math.min(pages.length - 1, at + d));
    if (nx === at) return;
    at = nx;
    draw();
  };
  $('#cmp').onclick = () => go(-1);
  $('#cmn').onclick = () => go(1);
  const vb = $('#cmv');
  if (vb) vb.onclick = () => box.hidden ? showVideo(Number.isFinite(pages[at].t) ? pages[at].t : 0) : hideVideo();
  // スワイプで前後へ
  let sx = null, sy = 0;
  const cm = $('#cm');
  cm.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; }, { passive: true });
  cm.addEventListener('touchend', e => {
    if (sx == null) return;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dy) < Math.abs(dx) * .6) go(dx < 0 ? 1 : -1);
  });
  cookKeys = e => {
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'Escape') location.hash = '#/r/' + r.id;
  };
  draw();
}

/* ---------- 献立 ---------- */
const plan = (() => {
  let d = {};
  try { d = JSON.parse(localStorage.getItem('rb-plan')) || {}; } catch {}
  const save = () => { try { localStorage.setItem('rb-plan', JSON.stringify(d)); } catch {} };
  // 60日より前の献立は片付ける
  const old = ymd(new Date(Date.now() - 60 * 864e5));
  for (const key of Object.keys(d)) if (key < old || !Array.isArray(d[key])) delete d[key];
  return {
    get: key => d[key] || [],
    set(key, list) { if (list.length) d[key] = list; else delete d[key]; save(); },
  };
})();
function ymd(dt) { return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`; }
const dayLabel = dt => `${dt.getMonth() + 1}/${dt.getDate()}(${'日月火水木金土'[dt.getDay()]})`;
const shortTitle = t => t.length > 14 ? t.slice(0, 13) + '…' : t;
const daysFrom = (offset, n) => [...Array(n)].map((_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset + i); return d; });
const defaultServ = r => { const b = baseServ(r.yield); return b ? ((state.serv || {})[r.id] || b.n) : 0; };

// 選択肢の一覧を出して、選ばれた値を返す (閉じたら null)
function choose(title, items, search = false) {
  return new Promise(res => {
    const d = document.createElement('dialog');
    d.className = 'pick';
    d.innerHTML = `<div class="pick-in"><div class="pick-h"><b>${h(title)}</b><button class="icon" data-x aria-label="閉じる">${I.close}</button></div>
      ${search ? '<input class="field" type="search" placeholder="料理名で検索" data-q>' : ''}<ul class="pick-l"></ul></div>`;
    const ul = d.querySelector('ul');
    const draw = (q = '') => {
      const list = items.filter(x => !q || x.label.toLowerCase().includes(q.trim().toLowerCase()));
      ul.innerHTML = list.map(x => `<li><button data-v="${h(x.v)}">${'img' in x ? (x.img ? `<img class="thumb" src="${h(x.img)}" alt="">` : `<span class="thumb">${h(x.label.slice(0, 1))}</span>`) : ''}
        <span><span class="pl">${h(x.label)}</span>${x.sub ? `<span class="ps">${h(x.sub)}</span>` : ''}</span></button></li>`).join('') || '<li class="pick-none">見つかりませんでした</li>';
    };
    draw();
    const done = v => { d.close(); d.remove(); res(v); };
    d.onclick = e => {
      const b = e.target.closest('[data-v]');
      if (b) done(b.dataset.v);
      else if (e.target.closest('[data-x]') || e.target === d) done(null);
    };
    d.oncancel = e => { e.preventDefault(); done(null); };
    const q = d.querySelector('[data-q]');
    if (q) q.oninput = () => draw(q.value);
    document.body.appendChild(d);
    d.showModal();
  });
}

async function addToPlan(r) {
  const items = daysFrom(0, 14).map((d, i) => ({
    v: ymd(d), label: dayLabel(d) + (i === 0 ? ' 今日' : i === 1 ? ' 明日' : ''),
    sub: plan.get(ymd(d)).map(x => recipes.find(y => y.id === x.rid)?.title).filter(Boolean).map(shortTitle).join('・'),
  }));
  const key = await choose(`「${shortTitle(r.title)}」をいつ作りますか`, items);
  if (!key) return;
  plan.set(key, plan.get(key).concat({ id: uid(), rid: r.id, serv: defaultServ(r) }));
  toast(`${items.find(x => x.v === key).label.split(' ')[0]} の献立に入れました`);
}

// 分量を「大さじ」「1と1/2」「個」に分ける (合計できる形のときだけ)
function amountOf(q) {
  const m = half(q).trim().match(/^(大さじ|小さじ|約)?\s*(\d+(?:\.\d+)?\s*と\s*\d+\/\d+|\d+\/\d+|\d*[½¼¾⅓⅔⅛]|\d+(?:\.\d+)?)\s*([^\d〜~～\-\/]{0,6})$/);
  if (!m) return null;
  const t = m[2].replace(/\s/g, '');
  let x, v;
  if ((x = t.match(/^(\d+(?:\.\d+)?)と(\d+)\/(\d+)$/))) v = +x[1] + x[2] / x[3];
  else if ((x = t.match(/^(\d+)\/(\d+)$/))) v = x[1] / x[2];
  else if ((x = t.match(/^(\d*)([½¼¾⅓⅔⅛])$/))) v = (+x[1] || 0) + FR[x[2]];
  else v = +t;
  return v > 0 && Number.isFinite(v) ? { pre: m[1] === '約' ? '' : (m[1] || ''), v, unit: m[3].trim() } : null;
}
// 「★しょうゆ」「(A)砂糖」の印を外す
const ingName = n => n.replace(/^[・●◎○☆★◆◇■□▲△※*＊]+\s*/, '').replace(/^[(（【\[〈<]\s*[A-Za-zＡ-Ｚａ-ｚ0-9０-９]\s*[)）】\]〉>]\s*/, '').trim() || n;
function mergeIngredients(entries) {
  const map = new Map(), order = [];
  for (const { r, k } of entries) for (const s of r.ingredients) {
    if (isHead(s)) continue;
    const [n0, q] = splitIng(s);
    const name = ingName(n0);
    const sq = scaleQty(q, k);
    const a = amountOf(sq);
    const key = a ? `${name}\u0000${a.pre}\u0000${a.unit}` : `${name}\u0000${sq}`;
    let e = map.get(key);
    if (!e) {
      map.set(key, e = { name, a: a ? { ...a, v: 0 } : null, q: sq, from: new Set() });
      if (!order.includes(name)) order.push(name);
    }
    if (a) e.a.v += a.v;
    e.from.add(shortTitle(r.title));
  }
  return [...map.values()].sort((x, y) => order.indexOf(x.name) - order.indexOf(y.name)).map(e => ({
    text: e.a ? `${e.name} ${e.a.pre}${numText(e.a.v, e.a.unit)}${e.a.unit}` : e.q ? `${e.name} ${e.q}` : e.name,
    from: [...e.from].join('・'),
  }));
}

function planView() {
  state.week ||= 0;
  const days = daysFrom(state.week * 7, 7);
  const todayKey = ymd(new Date());
  const live = x => recipes.find(r => r.id === x.rid);
  const future = days.filter(d => ymd(d) >= todayKey).flatMap(d => plan.get(ymd(d))).filter(live);
  app.innerHTML = `
    <div class="bar"><a class="icon" href="#/" aria-label="戻る">${I.back}</a><h1 style="font-size:20px">献立</h1></div>
    <div class="wk"><button class="text-btn" id="wkp" ${state.week <= -4 ? 'disabled' : ''}>‹ 前の週</button><b>${dayLabel(days[0])}〜${dayLabel(days[6])}</b><button class="text-btn" id="wkn" ${state.week >= 8 ? 'disabled' : ''}>次の週 ›</button></div>
    ${days.map(d => {
      const key = ymd(d);
      const list = plan.get(key).filter(live);
      return `<section class="day ${key < todayKey ? 'past' : ''}"><div class="day-h"><b>${dayLabel(d)}</b>${key === todayKey ? '<span class="today">今日</span>' : ''}<span class="grow"></span>${recipes.length ? `<button class="add" data-add="${key}">＋ 追加</button>` : ''}</div>
        ${list.length ? `<ul class="pl-l">${list.map(x => {
          const r = live(x), b = baseServ(r.yield);
          return `<li>${r.image ? `<img class="thumb" src="${h(r.image)}" alt="">` : `<span class="thumb">${h(r.title.slice(0, 1))}</span>`}
            <div class="pl-m"><a class="t" href="#/r/${h(r.id)}">${h(r.title)}</a>${b ? `<span class="serv sm"><button data-sv="-1" data-k="${key}" data-id="${h(x.id)}" aria-label="人数を減らす">−</button><b>${fracText(x.serv || b.n)}${b.unit}</b><button data-sv="1" data-k="${key}" data-id="${h(x.id)}" aria-label="人数を増やす">＋</button></span>` : ''}</div>
            <button class="x" data-del="${h(x.id)}" data-k="${key}" aria-label="献立から外す">×</button></li>`;
        }).join('')}</ul>` : ''}</section>`;
    }).join('')}
    ${recipes.length ? `<div class="row"><button class="btn wide" id="mkshop" ${future.length ? '' : 'disabled'}>この週の材料を買い物リストにまとめる</button></div>
    <p class="hint-s">今日より前の日の分は入りません。同じ材料は分量を合計します (単位がちがうものは別々に並びます)。</p>`
      : '<div class="empty">レシピを保存すると、献立に入れられます。</div>'}`;

  const again = () => { const y = window.scrollY; planView(); window.scrollTo(0, y); };
  const update = (key, fn) => { plan.set(key, fn(plan.get(key))); again(); };
  $('#wkp').onclick = () => { state.week--; planView(); };
  $('#wkn').onclick = () => { state.week++; planView(); };
  app.querySelectorAll('[data-add]').forEach(b => b.onclick = async () => {
    const list = recipes.slice().sort((a, b) => cookedOf(b).length - cookedOf(a).length || b.createdAt - a.createdAt);
    const rid = await choose(`${dayLabel(new Date(b.dataset.add + 'T00:00'))} に作るもの`, list.map(r => ({ v: r.id, label: r.title, img: r.image, sub: cookedOf(r).length ? `作った${cookedOf(r).length}回` : '' })), true);
    const r = rid && recipes.find(x => x.id === rid);
    if (r) update(b.dataset.add, l => l.concat({ id: uid(), rid, serv: defaultServ(r) }));
  });
  app.querySelectorAll('[data-sv]').forEach(b => b.onclick = () => update(b.dataset.k, l => l.map(x => {
    if (x.id !== b.dataset.id) return x;
    const base = baseServ(live(x).yield);
    const cur = x.serv || base.n;
    return { ...x, serv: Math.max(1, Math.min(99, (+b.dataset.sv > 0 ? Math.floor(cur) + 1 : Math.ceil(cur) - 1))) };
  })));
  app.querySelectorAll('[data-del]').forEach(b => b.onclick = () => update(b.dataset.k, l => l.filter(x => x.id !== b.dataset.del)));
  const mk = $('#mkshop');
  if (mk) mk.onclick = () => {
    const entries = future.map(x => { const r = live(x), b = baseServ(r.yield); return { r, k: b && x.serv ? x.serv / b.n : 1 }; });
    const merged = mergeIngredients(entries);
    if (!merged.length) { toast('材料が登録されていないレシピだけのようです'); return; }
    const fd = days.filter(d => ymd(d) >= todayKey);
    const label = `献立 ${dayLabel(fd[0])}〜${dayLabel(fd[fd.length - 1])}`;
    const rids = new Set(entries.map(e => e.r.id));
    shop.set(shop.items.filter(x => x.rid !== 'plan' && !rids.has(x.rid)).concat(merged.map(m => ({ id: uid(), text: m.text, note: m.from, rid: 'plan', title: label, done: false }))));
    toast(`${merged.length}品を買い物リストにまとめました`);
    location.hash = '#/shop';
  };
  window.scrollTo(0, 0);
}

/* ---------- 画面: 設定 ---------- */
async function settings() {
  let usage = '';
  try {
    const e = await navigator.storage.estimate();
    usage = `端末の使用量 約 ${(e.usage / 1048576).toFixed(1)} MB`;
  } catch {}
  let persisted = false;
  try { persisted = await navigator.storage.persisted(); } catch {}
  app.innerHTML = `
    <div class="bar"><a class="icon" href="#/" aria-label="戻る">${I.back}</a><h1 style="font-size:20px">設定</h1></div>
    <div class="set">
      <div class="sec-t">保存しているレシピ</div>
      <p>${recipes.length} 件${usage ? ' · ' + usage : ''}${persisted ? ' · 自動削除されない設定です' : ''}<br>レシピはこの端末の中だけに保存されています。機種変更や、ブラウザのデータ消去に備えて、ときどきバックアップしてください。</p>
      <div class="row" style="margin-top:0"><button class="btn" id="exp" ${recipes.length ? '' : 'disabled'}>バックアップを保存</button>
        <label class="btn ghost" style="display:grid;place-items:center">バックアップから戻す<input type="file" id="imp" accept="application/json,.json" hidden></label></div>
      <div class="sec-t">使い方</div>
      <p>・レシピのページの URL をコピーし、トップの欄に貼り付けて「取り込む」を押します。<br>
      ・Android では、ブラウザの「共有」からこのアプリを選んでも取り込めます。<br>
      ・材料や手順はタップすると線が引かれ、どこまで進んだか分かります。<br>
      ・材料の横の − ＋ で人数を変えると、分量を計算し直します。<br>
      ・手順の中の「10分」などを押すと、タイマーが始まります。画面を開いたままにしてください。<br>
      ・「作った」を押すと日付とひとことが残り、一覧を「よく作る順」に並べられます。<br>
      ・「調理モード」では手順を1つずつ大きく表示します。横にスワイプで次へ進みます。<br>
      ・カレンダーのアイコンから1週間の献立を立て、材料をまとめて買い物リストにできます。<br>
      ・ホーム画面に追加すると、アプリのように使えます (iPhone は Safari の共有ボタン →「ホーム画面に追加」)。</p>
    </div>`;
  $('#exp').onclick = async () => {
    const data = JSON.stringify({ app: 'recipe-box', version: 1, exportedAt: new Date().toISOString(), recipes });
    const d = new Date();
    const name = `recipes-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
    const file = new File([data], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $('#imp').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      const list = Array.isArray(d) ? d : d.recipes;
      if (!Array.isArray(list)) throw 0;
      let n = 0;
      for (const x of list) {
        if (!x || !x.id || !x.title) continue;
        const r = { url: '', site: '', description: '', image: '', yield: '', minutes: 0, ingredients: [], steps: [], tags: [], memo: '', status: '', video: null, stepTimes: [], cooked: [], createdAt: Date.now(), updatedAt: 0, ...x };
        r.video = okVideo(r.video);
        r.cooked = cookedOf(r);
        const cur = recipes.find(y => y.id === r.id);
        if (cur && (cur.updatedAt || 0) >= (r.updatedAt || 0)) continue;
        await db.put(r);
        recipes = recipes.filter(y => y.id !== r.id).concat(r);
        n++;
      }
      toast(`${n} 件を読み込みました`);
      settings();
    } catch { toast('バックアップのファイルではないようです'); }
  };
}

/* ---------- ルーティング ---------- */
let current = '';
function render() {
  const hash = location.hash || '#/';
  if (current === '#/' && hash !== '#/') state.homeY = window.scrollY;
  current = hash;
  const [, view, id] = hash.split('/');
  const r = id && recipes.find(x => x.id === decodeURIComponent(id));
  if (view !== 'cook' && cookWake) { cookWake = false; cookKeys = null; document.body.classList.remove('cooking'); syncWake(); }
  if (view === 'cook' && r) return cook(r);
  if (view === 'plan') return planView();
  if (view === 'r' && r) return detail(r);
  if (view === 'edit' && r) return edit(r);
  if (view === 'new') return edit(null);
  if (view === 'settings') return settings();
  if (view === 'shop') return shopping();
  if (hash !== '#/' && hash !== '#') { history.replaceState(null, '', '#/'); current = '#/'; }
  home();
}
window.addEventListener('hashchange', render);

(async () => {
  try { recipes = (await db.all()) || []; }
  catch { app.innerHTML = '<div class="empty"><b>保存領域を開けませんでした</b>プライベートブラウズを終了してから開き直してください。</div>'; return; }
  render();
  timers.run();
  try { if (recipes.length && navigator.storage?.persist) navigator.storage.persist(); } catch {}
  // 共有メニューから開かれたとき (?url= / ?text=)
  const p = new URLSearchParams(location.search);
  const shared = findUrl(p.get('url')) || findUrl(p.get('text')) || findUrl(p.get('title'));
  if (shared) { history.replaceState(null, '', location.pathname + '#/'); render(); importUrl(shared); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
}
