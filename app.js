import { GRADES, today, addDays, schedule, preview, retention } from './srs.js';

const THEMES = [{ id: 'ma', file: 'content/ma.json' }];
// テーマ持ち込みの送り先。Googleフォームを用意したら form に回答用URL、theme / goal に各質問の entry.xxx を入れる。
// form が空の間は、GitHub の Issue 作成画面を開く。
const REQUEST = {
  form: '', theme: '', goal: '',
  issue: 'https://github.com/akashin0730/niche-study/issues/new',
};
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
  const list = await Promise.all(THEMES.map(x => theme(x.id)));
  const left = newLeftToday();
  const due = list.reduce((n, t) => n + dueCards(t).length, 0);
  const nw = Math.min(left, list.reduce((n, t) => n + newCards(t).length, 0));

  $view.innerHTML = `
  <div class="today">
    <div>
      <h1>今日の学習</h1>
      <p class="muted" style="margin:0">気になるテーマを毎日少しずつ。忘れかけた頃に復習が回ってきます。</p>
    </div>
    <div class="nums">
      <div class="num hot"><b>${due}</b><span>復習</span></div>
      <div class="num"><b>${nw}</b><span>新しいカード</span></div>
      <div class="num"><b>${streak()}</b><span>日連続</span></div>
    </div>
  </div>
  <section>
    <h2>テーマを選ぶ</h2>
    <div class="units">${list.map(t => {
      const d = dueCards(t).length;
      const fresh = newCards(t).length;
      const n = Math.min(left, fresh);
      const seen = t.all.length - fresh;
      return `<div class="unit theme">
        <h3><a href="#theme-${esc(t.id)}">${esc(t.title)}</a></h3><p>${esc(t.tagline)}</p>
        <div class="meter"><i style="width:${(seen / t.all.length) * 100}%"></i></div>
        <div class="meta"><span>${t.units.length}章・${seen}/${t.all.length}枚</span><span>${d + n ? `今日 ${d + n}枚` : '今日の分は完了'}</span></div>
        <div class="row">${d + n ? `<a class="btn primary" href="#study-${esc(t.id)}">学習をはじめる</a>` : ''}<a class="btn" href="#theme-${esc(t.id)}">中身を見る</a></div>
      </div>`;
    }).join('')}
      <div class="unit theme ask">
        <h3>学びたいテーマがありますか？</h3>
        <p>知りたいことを教えてください。公開情報をもとに学習プランを用意します。</p>
        <div class="row"><a class="btn" href="#request">テーマを持ち込む</a></div>
      </div>
    </div>
  </section>`;
}

// ---------- 画面: テーマ ----------
async function themePage(id) {
  const t = await theme(id);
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
  <p class="back"><a href="#home">← テーマ一覧</a></p>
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
        <a class="btn primary" href="#study-${esc(t.id)}" ${due + nw ? '' : 'aria-disabled="true"'}>${due + nw ? '学習をはじめる' : '今日はおしまい'}</a>
        <a class="btn" href="#learn-${esc(t.id)}">レッスンを読む</a>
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
      return `<a class="unit" href="#learn-${esc(t.id)}" data-unit="${esc(u.id)}">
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

async function study(id) {
  const t = await theme(id);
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
      <div class="row" style="justify-content:center"><a class="btn primary" href="#home">ホームへ</a><a class="btn" href="#learn-${esc(s.t.id)}">レッスンを読む</a></div></div>`;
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
  if (!session || location.hash !== '#study-' + session.t.id || e.target.closest('input,textarea')) return;
  if (!session.shown && (e.key === ' ' || e.key === 'Enter')) {
    e.preventDefault();
    const b = document.getElementById('show') || document.getElementById('go');
    b?.click();
  } else if (session.shown && /^[1-4]$/.test(e.key)) grade(Number(e.key));
});

// ---------- 画面: レッスン一覧 ----------
let pendingScroll = null;
async function learn(id) {
  const t = await theme(id);
  const srcList = l => `<ul class="src">${l.map(s => `<li><a href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.t)}</a></li>`).join('')}</ul>`;
  const srcOf = u => t.sources.filter(s => s.units?.includes(u.id));
  $view.innerHTML = `<p class="back"><a href="#theme-${esc(t.id)}">← ${esc(t.title)}</a></p><h1>${esc(t.title)}のレッスン</h1>
  <p class="muted">全${t.units.length}章・${t.all.length}枚。内容は ${esc(t.updated)} 時点の情報です。</p>
  <div class="toc">${t.units.map(u => `<a href="#learn-${esc(t.id)}" data-jump="${esc(u.id)}">${esc(u.title)}</a>`).join('')}</div>
  ${t.units.map(u => `<div class="lesson" id="u-${esc(u.id)}">
    <h2>${esc(u.title)}</h2><p class="muted">${esc(u.summary)}</p>
    <ul>${u.lesson.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
    <details class="cards"><summary>この章のカード（${u.cards.length}枚）</summary>
      ${u.cards.map(c => `<div class="qa"><b>${esc(c.q)}</b>${esc(c.a)}</div>`).join('')}
    </details>
    ${srcOf(u).length ? `<details class="cards"><summary>この章の出典・参考（${srcOf(u).length}件）</summary>${srcList(srcOf(u))}</details>` : ''}</div>`).join('')}
  <section><h2>コース全体の出典・参考</h2>${srcList(t.sources)}</section>`;
  const jump = id => document.getElementById('u-' + id)?.scrollIntoView({ block: 'start' });
  $view.querySelectorAll('[data-jump]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); jump(a.dataset.jump); }));
  if (pendingScroll) { jump(pendingScroll); pendingScroll = null; }
}

// ---------- 画面: テーマ持ち込み ----------
function request() {
  $view.innerHTML = `<h1>テーマを持ち込む</h1>
  <p>学びたいテーマを送ってください。公開情報で学べそうなら、章立てと1日の量を決めた学習プランにします。</p>
  <form id="req">
    <div class="field"><label for="rt"><b>学びたいテーマ</b></label>
      <input id="rt" type="text" maxlength="80" required placeholder="例：ウイスキーの蒸留所">
      <span class="note">資格・検定の試験対策は扱っていません。</span></div>
    <div class="field"><label for="rg"><b>どうなりたいですか</b></label>
      <textarea id="rg" maxlength="500" required placeholder="例：バーで銘柄の違いを話せるようになりたい"></textarea></div>
    <div class="row"><button class="primary" type="submit">${REQUEST.form ? '送信画面へ進む' : 'GitHubで送る'}</button><button type="button" id="rc">文章をコピー</button></div>
    <p class="note">${REQUEST.form
      ? '次の画面で内容を確認して送信すると完了です。'
      : 'GitHubのアカウントが必要です。次の画面で「Create」を押すと完了し、内容は誰でも見られる形で公開されます。個人情報は書かないでください。'}</p>
    <p class="note" id="rm" role="status"></p>
  </form>`;
  const val = id => document.getElementById(id).value.trim();
  const msg = document.getElementById('rm');
  const text = () => `学びたいテーマ：${val('rt')}\n\nどうなりたいか：${val('rg')}`;
  document.getElementById('req').onsubmit = e => {
    e.preventDefault();
    if (!val('rt') || !val('rg')) { msg.textContent = '2つとも入力してください。'; return; }
    const url = new URL(REQUEST.form || REQUEST.issue);
    if (REQUEST.form) {
      url.searchParams.set('usp', 'pp_url');
      url.searchParams.set(REQUEST.theme, val('rt'));
      url.searchParams.set(REQUEST.goal, val('rg'));
    } else {
      url.searchParams.set('title', `テーマ持ち込み：${val('rt')}`);
      url.searchParams.set('body', text());
    }
    open(url, '_blank', 'noopener');
    msg.textContent = '送信画面を開きました。まだ送信は終わっていません。開いた画面で送信してください。';
  };
  document.getElementById('rc').onclick = async () => {
    try { await navigator.clipboard.writeText(text()); msg.textContent = 'コピーしました。'; }
    catch { msg.textContent = 'コピーできませんでした。'; }
  };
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
const routes = { home, request, settings };
const themeRoutes = { theme: themePage, study, learn };
async function route() {
  const name = location.hash.slice(1) || 'home';
  const [, kind, id] = name.match(/^(theme|study|learn)-(.+)$/) || [];
  const known = THEMES.some(t => t.id === id);
  const fn = known ? () => themeRoutes[kind](id) : routes[name] || home;
  document.querySelectorAll('[data-nav]').forEach(a => {
    const on = a.dataset.nav === (routes[name] ? name : 'home');
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  try { await fn(); } catch (e) {
    console.error(e);
    $view.innerHTML = '<p>読み込めませんでした。ページを再読み込みしてください。</p>';
  }
  if (kind !== 'learn') scrollTo(0, 0);
}
addEventListener('hashchange', route);
route();
