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
const findUrl = s => (String(s || '').match(/https?:\/\/[^\s"'<>]+/) || [])[0] || '';

const I = {
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
};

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
    (!q || [r.title, r.site, r.memo, ...r.tags, ...r.ingredients].join('\n').toLowerCase().includes(q)));
  if (state.sort === 'name') list.sort((a, b) => a.title.localeCompare(b.title, 'ja'));
  else if (state.sort === 'old') list.sort((a, b) => a.createdAt - b.createdAt);
  else list.sort((a, b) => b.createdAt - a.createdAt);
  return list;
}

function listItems() {
  const list = filtered();
  if (!recipes.length) return `<div class="empty"><b>まだレシピがありません</b>気になるレシピのページの URL を、上の欄に貼り付けてください。</div>`;
  if (!list.length) return `<div class="empty">見つかりませんでした</div>`;
  return `<ul class="list">${list.map(r => `<li><a href="#/r/${h(r.id)}">
    ${r.image ? `<img class="thumb" src="${h(r.image)}" alt="" loading="lazy">` : `<span class="thumb">${h(r.title.slice(0, 1))}</span>`}
    <div><div class="t">${h(r.title)}</div><div class="m">${h([r.site, mins(r.minutes), r.tags.join('・')].filter(Boolean).join(' · '))}</div></div>
  </a></li>`).join('')}</ul>`;
}

function home() {
  const tags = [...new Set(recipes.flatMap(r => r.tags))].sort((a, b) => a.localeCompare(b, 'ja'));
  if (state.tag && !tags.includes(state.tag)) state.tag = '';
  app.innerHTML = `
    <div class="bar"><h1>レシピ帳</h1><a class="icon" href="#/settings" aria-label="設定">${I.gear}</a></div>
    <form class="import" id="imp">
      <input class="field" id="url" type="text" inputmode="url" enterkeyhint="go" placeholder="レシピの URL を貼り付け" autocomplete="off" ${importing ? 'disabled' : ''}>
      <button class="btn" ${importing ? 'disabled' : ''}>${importing ? '<span class="spin"></span>読込中' : '取り込む'}</button>
    </form>
    <div class="hint">${navigator.clipboard?.readText ? '<button type="button" id="paste">コピーした URL を貼り付け</button>' : ''}<button type="button" id="manual">手で入力する</button></div>
    ${recipes.length ? `<div class="search">${I.search}<input class="field" id="q" type="search" placeholder="料理名・材料で検索" value="${h(state.q)}"></div>` : ''}
    ${tags.length ? `<div class="chips"><button class="chip ${state.tag ? '' : 'on'}" data-tag="">すべて</button>${tags.map(t => `<button class="chip ${t === state.tag ? 'on' : ''}" data-tag="${h(t)}">${h(t)}</button>`).join('')}</div>` : ''}
    ${recipes.length ? `<div class="count"><span id="cnt">${filtered().length} 件</span><select id="sort" aria-label="並び順">
      <option value="new">新しい順</option><option value="old">古い順</option><option value="name">名前順</option></select></div>` : ''}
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
// 「卵 4個」「とりささ身…8本」を名前と分量に分ける
function splitIng(s) {
  const m = s.match(/^(.+?)(?:\s*[…・:：]+\s*|\s+)([^\s…]{1,14})$/);
  if (m && /[0-9０-９½¼¾少適宜好量大小半一二三四五六七八九十個本枚g]/.test(m[2])) return [m[1], m[2]];
  return [s, ''];
}
const isHead = s => /^(【.*】|■.*|〈.*〉|《.*》|\[.*\]|[A-ZＡ-Ｚ●◎○☆★◆]{1,2})$/.test(s);

let wake = null;
async function setWake(on) {
  try {
    if (on && !wake) { wake = await navigator.wakeLock.request('screen'); wake.onrelease = () => { wake = null; }; }
    if (!on && wake) { await wake.release(); wake = null; }
  } catch { toast('この端末では使えません'); }
}
let wantWake = false;
document.addEventListener('visibilitychange', () => { if (wantWake && document.visibilityState === 'visible') setWake(true); });

function detail(r) {
  const done = state.done[r.id] ||= { i: new Set(), s: new Set() };
  const src = safeUrl(r.url);
  const note = r.status === 'partial'
    ? '会員限定のページのため、見えている部分だけを取り込みました。続きは元のページを開いて確認し、「編集」から追加できます。'
    : r.status === 'none' ? '材料と手順を読み取れませんでした。「編集」から書き足せます。' : '';
  app.innerHTML = `
    <div class="bar"><a class="icon" href="#/" aria-label="戻る">${I.back}</a><span class="grow"></span><a class="text-btn" href="#/edit/${h(r.id)}">編集</a></div>
    ${r.image ? `<img class="hero" src="${h(r.image)}" alt="">` : ''}
    <h1 class="title">${h(r.title)}</h1>
    <div class="meta">${src ? `<a href="${h(src)}" target="_blank" rel="noopener">${h(r.site || host(src))}</a>` : ''}${r.yield ? `<span>${h(r.yield)}</span>` : ''}${r.minutes ? `<span>${mins(r.minutes)}</span>` : ''}</div>
    ${r.tags.length ? `<div class="tags">${r.tags.map(t => `<span>${h(t)}</span>`).join('')}</div>` : ''}
    ${r.description ? `<p class="desc">${h(r.description)}</p>` : ''}
    ${note ? `<p class="note">${note}${src ? ` <a href="${h(src)}" target="_blank" rel="noopener">元のページ</a>` : ''}</p>` : ''}
    ${r.ingredients.length ? `<h2>材料${r.yield ? `<small>${h(r.yield)}</small>` : ''}</h2><ul class="ing">${r.ingredients.map((s, i) => {
      if (isHead(s)) return `<li class="head">${h(s)}</li>`;
      const [n, q] = splitIng(s);
      return `<li data-i="${i}" class="${done.i.has(i) ? 'done' : ''}"><span class="n">${h(n)}</span><span class="q">${h(q)}</span></li>`;
    }).join('')}</ul>` : ''}
    ${r.steps.length ? `<h2>作り方</h2><ol class="steps">${r.steps.map((s, i) => /^■/.test(s)
      ? `<li class="sec">${h(s.replace(/^■\s*/, ''))}</li>`
      : `<li data-s="${i}" class="${done.s.has(i) ? 'done' : ''}">${h(s)}</li>`).join('')}</ol>` : ''}
    ${r.memo ? `<h2>メモ</h2><p class="memo">${h(r.memo)}</p>` : ''}
    ${'wakeLock' in navigator ? `<label class="switch">作っている間、画面を消さない<input type="checkbox" id="wake" ${wantWake ? 'checked' : ''}></label>` : ''}
    ${src ? `<div class="row"><a class="btn ghost wide" style="display:grid;place-items:center;text-decoration:none" href="${h(src)}" target="_blank" rel="noopener">元のページを開く</a></div>` : ''}`;

  app.querySelectorAll('[data-i]').forEach(li => li.onclick = () => {
    const i = +li.dataset.i; done.i.has(i) ? done.i.delete(i) : done.i.add(i); li.classList.toggle('done');
  });
  app.querySelectorAll('[data-s]').forEach(li => li.onclick = () => {
    const i = +li.dataset.s; done.s.has(i) ? done.s.delete(i) : done.s.add(i); li.classList.toggle('done');
  });
  const desc = app.querySelector('.desc');
  if (desc) desc.onclick = () => desc.classList.toggle('open');
  const w = $('#wake');
  if (w) w.onchange = () => { wantWake = w.checked; setWake(w.checked); };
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
    Object.assign(r, {
      title, image, url, site: url ? (r.url === url && r.site ? r.site : host(url)) : '',
      yield: $('#yield').value.trim(), minutes: Math.max(0, parseInt($('#min').value, 10) || 0),
      ingredients: lines($('#ing').value), steps: lines($('#steps').value),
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
        const r = { url: '', site: '', description: '', image: '', yield: '', minutes: 0, ingredients: [], steps: [], tags: [], memo: '', status: '', createdAt: Date.now(), updatedAt: 0, ...x };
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
  if (view === 'r' && r) return detail(r);
  if (view === 'edit' && r) return edit(r);
  if (view === 'new') return edit(null);
  if (view === 'settings') return settings();
  if (hash !== '#/' && hash !== '#') { history.replaceState(null, '', '#/'); current = '#/'; }
  home();
}
window.addEventListener('hashchange', render);

(async () => {
  try { recipes = (await db.all()) || []; }
  catch { app.innerHTML = '<div class="empty"><b>保存領域を開けませんでした</b>プライベートブラウズを終了してから開き直してください。</div>'; return; }
  render();
  try { if (recipes.length && navigator.storage?.persist) navigator.storage.persist(); } catch {}
  // 共有メニューから開かれたとき (?url= / ?text=)
  const p = new URLSearchParams(location.search);
  const shared = findUrl(p.get('url')) || findUrl(p.get('text')) || findUrl(p.get('title'));
  if (shared) { history.replaceState(null, '', location.pathname + '#/'); render(); importUrl(shared); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
}
