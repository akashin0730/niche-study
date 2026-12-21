// 間隔反復（SM-2 をベースにした簡易版）
// カードの状態: { r: 連続正解数, i: 間隔(日), e: 易しさ係数, d: 次回日 'YYYY-MM-DD', l: 忘れた回数, t: 最終復習日 }

export const GRADES = [
  { g: 1, label: 'もう一度', key: '1' },
  { g: 2, label: '難しい', key: '2' },
  { g: 3, label: 'できた', key: '3' },
  { g: 4, label: '簡単', key: '4' },
];

export function today(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return ymd(d);
}

export function ymd(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function parse(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function daysBetween(a, b) {
  return Math.round((parse(b) - parse(a)) / 86400000);
}

export function addDays(s, n) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

// 採点後の新しい状態を返す（元の状態は変更しない）
export function schedule(state, grade, now = today()) {
  const s = state ? { ...state } : { r: 0, i: 0, e: 2.5, l: 0 };
  if (grade === 1) {
    s.l = (s.l || 0) + 1;
    s.r = 0;
    s.i = 0;
    s.e = Math.max(1.3, s.e - 0.2);
  } else if (grade === 2) {
    s.i = s.r === 0 ? 1 : Math.max(s.i + 1, Math.round(s.i * 1.2));
    s.e = Math.max(1.3, s.e - 0.15);
    s.r += 1;
  } else if (grade === 3) {
    s.i = s.r === 0 ? 1 : s.r === 1 ? 3 : Math.max(s.i + 1, Math.round(s.i * s.e));
    s.r += 1;
  } else {
    s.i = s.r === 0 ? 4 : Math.max(s.i + 2, Math.round(s.i * s.e * 1.3));
    s.e = s.e + 0.15;
    s.r += 1;
  }
  s.t = now;
  s.d = addDays(now, s.i);
  return s;
}

// ボタンに出す「次は◯日後」
export function preview(state, grade) {
  const n = schedule(state, grade).i;
  if (n === 0) return 'すぐ';
  if (n < 30) return `${n}日後`;
  if (n < 365) return `${Math.round(n / 30)}か月後`;
  return `${(n / 365).toFixed(1)}年後`;
}

// 忘却曲線: 次回予定日にちょうど 90% 覚えている、と置いた推定記憶率
export function retention(state, now = today()) {
  if (!state || !state.t) return 0;
  const elapsed = Math.max(0, daysBetween(state.t, now));
  const iv = Math.max(1, state.i);
  return Math.pow(0.9, elapsed / iv);
}
