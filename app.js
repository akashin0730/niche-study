import { GRADES, today, addDays, schedule, preview, retention } from './srs.js';

const THEMES = [{ id: 'ma', file: 'content/ma.json' }];
const KEY = 'niche-study:v1';
const $view = document.getElementById('view');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- 保存 ----------
function blank() {
  return { cards: {}, lessons: {}, log: {}, settings: { newPerDay: 8 } };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.cards) return { ...blank(), ...s, settings: { ...blank().settings, ...s.settings } };
  } catch (e) { /* 保存なし・使えない */ }
  return blank();
}
let store = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* 保存できない環境 */ }
}
function logToday(kind) {
  const d = today();
  const l = store.log[d] || (store.log[d] = { rev: 0, new: 0 });
  l[kind] += 1;
}

// ---------- コンテンツ ----------
const themes = {};
async function theme(id) {
  if (themes[id]) return themes[id];
  const t = THEMES.find(x => x.id === id);
  const res = await fetch(t.file);
  const data = await res.json();
  data.all = data.units.flatMap(u => u.cards.map(c => ({ ...c, unit: u.id })));
  themes[id] = data;
  return data;
}

// ---------- 集計 ----------
function dueCards(t, day = today()) {
  return t.all.filter(c => store.cards[c.id] && store.cards[c.id].d <= day);
}
function newCards(t) {
  return t.all.filter(c => !store.cards[c.id]);
}
function newLeftToday() {
  const done = store.log[today()]?.new || 0;
  return Math.max(0, store.settings.newPerDay - done);
}
function streak() {
  let n = 0, d = today();
  if (!store.log[d]) d = addDays(d, -1);
  while (store.log[d]) { n++; d = addDays(d, -1); }
  return n;
}
function unitStats(u) {
  const seen = u.cards.filter(c => store.cards[c.id]);
  const r = seen.length ? seen.reduce((s, c) => s + retention(store.cards[c.id]), 0) / seen.length : 0;
  return { seen: seen.length, total: u.cards.length, ret: Math.round(r * 100) };
}

// ---------- 画面: ホーム ----------
async function home() {
  const t = await theme('ma');
  const due = dueCards(t).length;
  const nw = Math.min(newLeftToday(), newCards(t).length);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today(), i);
    const n = t.all.filter(c => {
      const s = store.cards[c.id];
      return s && (i === 0 ? s.d <= d : s.d === d);
    }).length;
    return { d, n, label: i === 0 ? '今日' : ['日', '月', '火', '水', '木', '金', '土'][new Date(d.replace(/-/g, '/')).getDay()] };
  });
  const max = Math.max(1, ...week.map(w => w.n));
  const learned = t.all.length - newCards(t).length;

  $view.innerHTML = `
  <div class="hero">
    <div class="today">
      <div>
        <h1>今日の${esc(t.title)}</h1>
        <p class="muted" style="margin:0">${esc(t.tagline)}。忘れかけた頃に復習が回ってきます。</p>
      </div>
      <div class="nums">
        <div class="num hot"><b>${due}</b><span>復習</span></div>
        <div class="num"><b>${nw}</b><span>新しいカード</span></div>
        <div class="num"><b>${streak()}</b><span>日連続</span></div>
      </div>
      <div class="row">
        <a class="btn primary" href="#study-ma" ${due + nw ? '' : 'aria-disabled="true"'}>${due + nw ? '学習をはじめる' : '今日はおしまい'}</a>
        <a class="btn" href="#learn-ma">レッスンを読む</a>
      </div>
      ${due + nw ? '' : '<p class="note" style="margin:0">今日の分は終わりました。設定で1日の新しいカード数を増やすこともできます。</p>'}
    </div>
    <div class="side">
      <h3>これから7日間の復習</h3>
      <div class="week">${week.map(w => `<div><em>${w.n}</em><i style="height:${(w.n / max) * 80}%"></i>${w.label}</div>`).join('')}</div>
      <p class="note" style="margin:12px 0 0">覚えたカード ${learned} / ${t.all.length}</p>
    </div>
  </div>
  <section>
    <h2>コースの中身</h2>
    <div class="units">${t.units.map(u => {
      const s = unitStats(u);
      return `<a class="unit" href="#learn-ma" data-unit="${esc(u.id)}">
        <h3>${esc(u.title)}</h3><p>${esc(u.summary)}</p>
        <div class="meter"><i style="width:${(s.seen / s.total) * 100}%"></i></div>
        <div class="meta"><span>${s.seen}/${s.total}枚</span><span>${s.seen ? `記憶度 ${s.ret}%` : '未着手'}</span></div>
      </a>`;
    }).join('')}</div>
  </section>`;
  $view.querySelectorAll('[data-unit]').forEach(a => a.addEventListener('click', () => { pendingScroll = a.dataset.unit; }));
}

// ---------- 画面: 学習 ----------
let session = null;
function buildSession(t) {
  const due = dueCards(t).sort((a, b) => store.cards[a.id].d.localeCompare(store.cards[b.id].d));
  const fresh = newCards(t).slice(0, newLeftToday());
  return { t, queue: [...due, ...fresh], done: 0, total: due.length + fresh.length, shown: false };
}

async function study() {
  const t = await theme('ma');
  if (!session || session.t !== t || session.date !== today()) {
    session = buildSession(t);
    session.date = today();
  }
  renderStudy();
}

function renderStudy() {
  const s = session;
  const c = s.queue[0];
  if (!c) {
    $view.innerHTML = `<div class="study done"><b>完了</b><h2>今日の学習はおしまい</h2>
      <p class="muted">${s.done}枚を復習しました。次の復習は忘れかけた頃にやってきます。</p>
      <div class="row" style="justify-content:center"><a class="btn primary" href="#home">ホームへ</a><a class="btn" href="#learn-ma">レッスンを読む</a></div></div>`;
    session = null;
    return;
  }
  const unit = s.t.units.find(u => u.id === c.unit);
  const isNew = !store.cards[c.id];

  // そのユニットの最初の新カードの前にレッスンを挟む
  if (isNew && !store.lessons[unit.id]) {
    $view.innerHTML = `<div class="study">
      <div class="progress"><span>${esc(unit.title)}</span><span>まず読む</span></div>
      <div class="lessonbox card"><span class="tag">レッスン</span><h2>${esc(unit.title)}</h2>
      <ul>${unit.lesson.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>
      <button class="primary reveal" id="go">読んだ。カードへ進む</button></div>`;
    document.getElementById('go').onclick = () => { store.lessons[unit.id] = today(); save(); renderStudy(); };
    return;
  }

  const st = store.cards[c.id];
  $view.innerHTML = `<div class="study">
    <div class="progress"><span>${esc(unit.title)}</span><span>${s.done} / ${s.total}</span></div>
    <div class="card">
      <span class="tag ${isNew ? 'new' : ''}">${isNew ? '新しいカード' : '復習'}</span>
      <div class="q">${esc(c.q)}</div>
      ${s.shown ? `<div class="a">${esc(c.a)}${c.x ? `<div class="x">${esc(c.x)}</div>` : ''}</div>` : ''}
    </div>
    ${s.shown
      ? `<div class="grades">${GRADES.map(g => `<button class="g${g.g}" data-g="${g.g}">${g.label}<small>${preview(st, g.g)}</small></button>`).join('')}</div>
         <p class="keys">キー: 1〜4 で採点</p>`
      : `<button class="primary reveal" id="show">答えを見る</button><p class="keys">キー: スペースで答え</p>`}
  </div>`;
  if (s.shown) $view.querySelectorAll('[data-g]').forEach(b => b.onclick = () => grade(Number(b.dataset.g)));
  else document.getElementById('show').onclick = () => { s.shown = true; renderStudy(); };
}

function grade(g) {
  const s = session;
  const c = s.queue.shift();
  const wasNew = !store.cards[c.id];
  store.cards[c.id] = schedule(store.cards[c.id], g);
  logToday(wasNew ? 'new' : 'rev');
  save();
  if (g === 1) s.queue.splice(Math.min(3, s.queue.length), 0, c); // 少し後にもう一度
  else s.done += 1;
  s.shown = false;
  renderStudy();
}

addEventListener('keydown', e => {
  if (!session || location.hash !== '#study-ma' || e.target.closest('input,textarea')) return;
  if (!session.shown && (e.key === ' ' || e.key === 'Enter')) {
    e.preventDefault();
    const b = document.getElementById('show') || document.getElementById('go');
    b?.click();
  } else if (session.shown && /^[1-4]$/.test(e.key)) grade(Number(e.key));
});

// ---------- 画面: レッスン一覧 ----------
let pendingScroll = null;
async function learn() {
  const t = await theme('ma');
  $view.innerHTML = `<h1>${esc(t.title)}のレッスン</h1>
  <p class="muted">全${t.units.length}章・${t.all.length}枚。内容は ${esc(t.updated)} 時点の情報です。</p>
  <div class="toc">${t.units.map(u => `<a href="#learn-ma" data-jump="${esc(u.id)}">${esc(u.title)}</a>`).join('')}</div>
  ${t.units.map(u => `<div class="lesson" id="u-${esc(u.id)}">
    <h2>${esc(u.title)}</h2><p class="muted">${esc(u.summary)}</p>
    <ul>${u.lesson.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
    <details class="cards"><summary>この章のカード（${u.cards.length}枚）</summary>
      ${u.cards.map(c => `<div class="qa"><b>${esc(c.q)}</b>${esc(c.a)}</div>`).join('')}
    </details></div>`).join('')}
  <section><h2>主な出典</h2><ul class="src">${t.sources.map(s => `<li><a href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.t)}</a></li>`).join('')}</ul></section>`;
  const jump = id => document.getElementById('u-' + id)?.scrollIntoView({ block: 'start' });
  $view.querySelectorAll('[data-jump]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); jump(a.dataset.jump); }));
  if (pendingScroll) { jump(pendingScroll); pendingScroll = null; }
}

// ---------- 画面: 設定 ----------
function settings() {
  $view.innerHTML = `<h1>設定</h1>
  <div class="field"><label for="npd"><b>1日に増やす新しいカード</b></label>
    <input id="npd" type="number" min="1" max="50" value="${store.settings.newPerDay}">
    <span class="note">少なめに続けるのが一番の近道です。おすすめは5〜10枚。</span></div>
  <div class="field" style="max-width:none"><label for="dump"><b>記録の書き出し・読み込み</b></label>
    <span class="note">別の端末に移すときは、ここの文字をコピーして、移した先で貼り付けて「読み込む」を押してください。</span>
    <textarea id="dump" spellcheck="false"></textarea>
    <div class="row"><button id="copy">コピー</button><button id="imp">読み込む</button><button id="reset">記録をすべて消す</button></div>
    <span class="note" id="msg" role="status"></span></div>`;
  const dump = document.getElementById('dump');
  const msg = document.getElementById('msg');
  dump.value = JSON.stringify(store);
  document.getElementById('npd').onchange = e => {
    store.settings.newPerDay = Math.max(1, Math.min(50, Number(e.target.value) || 8));
    save(); session = null; msg.textContent = '保存しました。';
  };
  document.getElementById('copy').onclick = async () => {
    try { await navigator.clipboard.writeText(dump.value); msg.textContent = 'コピーしました。'; }
    catch { dump.select(); msg.textContent = '選択しました。手動でコピーしてください。'; }
  };
  document.getElementById('imp').onclick = () => {
    try {
      const s = JSON.parse(dump.value);
      if (!s.cards) throw 0;
      store = { ...blank(), ...s }; save(); session = null; msg.textContent = '読み込みました。';
    } catch { msg.textContent = '読み込めませんでした。文字がすべてコピーされているか確認してください。'; }
  };
  const reset = document.getElementById('reset');
  reset.onclick = () => {
    if (reset.dataset.armed) { store = blank(); save(); session = null; dump.value = JSON.stringify(store); msg.textContent = '消去しました。'; delete reset.dataset.armed; reset.textContent = '記録をすべて消す'; }
    else { reset.dataset.armed = '1'; reset.textContent = 'もう一度押すと消去'; }
  };
}

// ---------- ルーター ----------
const routes = { home, 'study-ma': study, 'learn-ma': learn, settings };
async function route() {
  const name = location.hash.slice(1) || 'home';
  const fn = routes[name] || home;
  document.querySelectorAll('[data-nav]').forEach(a => {
    const on = name.startsWith(a.dataset.nav) || (name === 'study-ma' && a.dataset.nav === 'home');
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  try { await fn(); } catch (e) {
    console.error(e);
    $view.innerHTML = '<p>読み込めませんでした。ページを再読み込みしてください。</p>';
  }
  if (name !== 'learn-ma') scrollTo(0, 0);
}
addEventListener('hashchange', route);
route();
