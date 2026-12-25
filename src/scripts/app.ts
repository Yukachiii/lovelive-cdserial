// 画面用スクリプト（全ページ共通）。
//  1. 抽選受付の状態・残り時間を閲覧時の時刻で計算して表示（再ビルド不要）
//  2. トップ: イベントを「受付中 / これから受付 / その他」に振り分け
//  3. 一覧の検索・絞り込み・並べ替え（条件はURLに保存され共有できる）
//  4. 表示テーマの切り替え
import { computeEntryStatus, aggregateStatus, type EntryStatus, type EntryStatusResult } from '../lib/status.ts';
import { tokenizeQuery, matchesAll } from '../lib/normalize.ts';
import { jstDateString, parseTimeRange } from '../lib/datetime.ts';

const DAY = 86400000;
const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => Array.from(root.querySelectorAll<T>(sel));
const key = (v: string | undefined) => parseTimeRange(v || null)?.lower ?? null;
const ACTIVE: EntryStatus[] = ['open', 'uncertain', 'upcoming', 'unannounced'];

// ---------------------------------------------------------------- 受付状態
function entryResult(el: HTMLElement, now: number): EntryStatusResult {
  const d = el.dataset;
  return computeEntryStatus(
    {
      applicationStart: d.start || null,
      applicationEnd: d.end || null,
      statusOverride: (d.override || null) as 'closed' | 'suspended' | null,
      applicationStartNote: d.startNote || null,
      applicationEndNote: d.endNote || null,
    },
    now,
  );
}

function renderStatuses(now: number) {
  for (const el of $$('[data-entry]')) {
    const r = entryResult(el, now);
    el.dataset.state = r.status;
    el.toggleAttribute('data-soon', (r.status === 'open' || r.status === 'uncertain') && r.closingSoon);
    for (const slot of $$('[data-status]', el)) {
      if (slot.closest('[data-entry]') !== el) continue;
      slot.replaceChildren();
      const b = document.createElement('span');
      b.className = `st st-${r.status}`;
      b.textContent = r.label;
      slot.append(b);
      if (el.hasAttribute('data-soon')) {
        const s = document.createElement('span');
        s.className = 'st st-soon';
        s.textContent = '締切間近';
        slot.append(s);
      }
      if (r.detail) {
        const t = document.createElement('span');
        t.className = 'st-detail';
        t.textContent = r.detail;
        slot.append(t);
      }
    }
  }
  // イベント単位の代表状態と、並べ替え用の値
  for (const ev of $$('[data-event]')) {
    const entries = $$('[data-entry]', ev);
    // 一覧のカードでは、受付中・これからの受付を先に、終了したものを後ろに並べる
    const list = ev.querySelector('.en-list');
    if (list) for (const e of [...entries].sort((x, y) => Number(x.dataset.state === 'closed') - Number(y.dataset.state === 'closed'))) list.append(e);
    const agg = aggregateStatus(entries.map((e) => e.dataset.state as EntryStatus));
    ev.dataset.state = agg ?? 'none';
    const open = entries.filter((e) => e.dataset.state === 'open' || e.dataset.state === 'uncertain');
    const upcoming = entries.filter((e) => e.dataset.state === 'upcoming');
    const min = (list: HTMLElement[], attr: 'end' | 'start') => {
      const v = list.map((e) => key(e.dataset[attr])).filter((x): x is number => x !== null);
      return v.length ? String(Math.min(...v)) : '';
    };
    ev.dataset.deadline = min(open, 'end');
    ev.dataset.opens = min(upcoming, 'start');
    ev.toggleAttribute('data-soon', open.some((e) => e.hasAttribute('data-soon')));
  }
}

// ---------------------------------------------------------------- トップの振り分け
const num = (v: string | undefined) => (v ? Number(v) : Number.POSITIVE_INFINITY);

function arrangeBoard(now: number) {
  const board = document.querySelector<HTMLElement>('[data-board]');
  if (!board) return;
  const today = jstDateString(now);
  const lists: Record<string, HTMLElement | null> = {
    open: board.querySelector('[data-group="open"]'),
    upcoming: board.querySelector('[data-group="upcoming"]'),
    other: board.querySelector('[data-group="other"]'),
  };
  const buckets: Record<string, HTMLElement[]> = { open: [], upcoming: [], other: [] };
  for (const ev of $$('[data-event]', board)) {
    const st = ev.dataset.state;
    const past = (ev.dataset.dateEnd ?? '') !== '' && (ev.dataset.dateEnd ?? '') < today;
    let g: string | null;
    if (st === 'open' || st === 'uncertain') g = 'open';
    else if (st === 'upcoming' || st === 'unannounced') g = 'upcoming';
    else g = past ? null : 'other';
    ev.hidden = g === null;
    if (g) buckets[g]!.push(ev);
  }
  buckets.open!.sort((a, b) => num(a.dataset.deadline) - num(b.dataset.deadline));
  buckets.upcoming!.sort((a, b) => num(a.dataset.opens) - num(b.dataset.opens) || (key(a.dataset.date) ?? Infinity) - (key(b.dataset.date) ?? Infinity));
  buckets.other!.sort((a, b) => (key(a.dataset.date) ?? Infinity) - (key(b.dataset.date) ?? Infinity));
  for (const [g, items] of Object.entries(buckets)) {
    const ul = lists[g];
    if (!ul) continue;
    for (const it of items) ul.append(it);
    const count = board.querySelector(`[data-count="${g}"]`);
    if (count) count.textContent = String(items.length);
    const empty = board.querySelector<HTMLElement>(`[data-empty="${g}"]`);
    if (empty) empty.hidden = items.length > 0;
    const sec = ul.closest<HTMLElement>('[data-section]');
    if (sec && sec.dataset.section === 'optional') sec.hidden = items.length === 0;
  }
  const soon = board.querySelector('[data-count="soon"]');
  if (soon) soon.textContent = String(buckets.open!.filter((e) => e.hasAttribute('data-soon')).length);
  const clock = board.querySelector('[data-now]');
  if (clock) {
    clock.textContent = `${new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(now)} 現在（日本時間）`;
  }
  board.dataset.ready = '';
}

/** トップの「発売予定」「最近発売」 */
function arrangeReleases(now: number) {
  const today = jstDateString(now);
  for (const sec of $$('[data-release]')) {
    const kind = sec.dataset.release;
    const limit = Number(sec.dataset.limit || '8');
    const from = jstDateString(now - Number(sec.dataset.days || '60') * DAY);
    const ul = sec.querySelector('ul');
    if (!ul) continue;
    const items = $$('[data-item]', ul);
    const hit = items.filter((li) => {
      const r = li.dataset.release ?? '';
      return kind === 'future' ? r === '' || r > today : r !== '' && r <= today && r >= from;
    });
    hit.sort((a, b) => {
      const x = key(a.dataset.release) ?? Infinity;
      const y = key(b.dataset.release) ?? Infinity;
      return kind === 'future' ? x - y : y - x;
    });
    for (const li of items) li.hidden = true;
    hit.slice(0, limit).forEach((li) => {
      li.hidden = false;
      ul.append(li);
    });
    const empty = sec.querySelector<HTMLElement>('[data-empty]');
    if (empty) empty.hidden = hit.length > 0;
    const more = sec.querySelector<HTMLElement>('[data-more]');
    if (more) more.hidden = hit.length <= limit;
    sec.dataset.ready = '';
  }
}

// ---------------------------------------------------------------- 一覧の絞り込み
type Control = HTMLInputElement | HTMLSelectElement;
const controlsOf = (f: HTMLFormElement) => {
  const c: Record<string, Control> = {};
  for (const el of Array.from(f.elements)) if ((el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && el.name) c[el.name] = el;
  return c;
};
const valueOf = (el: Control | undefined) => (!el ? '' : el instanceof HTMLInputElement && el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value.trim());
function setValue(el: Control, v: string) {
  if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = v === '1';
  else if (el instanceof HTMLSelectElement) {
    if (Array.from(el.options).some((o) => o.value === v)) el.value = v;
  } else el.value = v;
}
const words = (s: string | undefined) => (s ? s.split(' ').filter(Boolean) : []);
const cmp = (a: number | null, b: number | null, dir: 1 | -1) => (a === null && b === null ? 0 : a === null ? 1 : b === null ? -1 : (a - b) * dir);
const numOrNull = (v: string | undefined) => (v === undefined || v === '' ? null : Number(v));

function matchState(filter: string, li: HTMLElement, today: string): boolean {
  if (!filter) return true;
  const st = (li.dataset.state ?? 'none') as EntryStatus | 'none';
  const past = (li.dataset.dateEnd ?? '') !== '' && (li.dataset.dateEnd ?? '') < today;
  if (filter === 'active') return ACTIVE.includes(st as EntryStatus);
  if (filter === 'open') return st === 'open' || st === 'uncertain';
  if (filter === 'upcoming') return st === 'upcoming' || st === 'unannounced';
  if (filter === 'ended') return st === 'closed' || st === 'suspended' || (st === 'none' && past);
  return true;
}

function applyFilter(f: HTMLFormElement, ul: HTMLElement, updateUrl: boolean, now: number) {
  const c = controlsOf(f);
  const v = (k: string) => valueOf(c[k]);
  const today = jstDateString(now);
  const tokens = tokenizeQuery(v('q'));
  const items = $$(':scope > [data-item]', ul);
  let shown = 0;
  for (const li of items) {
    let ok = matchesAll(li.dataset.text ?? '', tokens);
    if (ok && v('series')) ok = words(li.dataset.series).includes(v('series'));
    if (ok && v('artist')) ok = words(li.dataset.artists).includes(v('artist'));
    if (ok && v('category')) ok = li.dataset.category === v('category');
    if (ok && v('serial')) ok = li.dataset.serial === v('serial');
    if (ok && v('type')) ok = li.dataset.type === v('type');
    if (ok && c.status) ok = matchState(v('status'), li, today);
    if (ok && v('upcoming')) ok = (li.dataset.release ?? '') === '' || (li.dataset.release ?? '') > today;
    if (ok && c.past && !v('past')) {
      const end = li.dataset.dateEnd ?? '';
      ok = end === '' || end >= today || ACTIVE.includes(li.dataset.state as EntryStatus);
    }
    li.hidden = !ok;
    if (ok) shown++;
  }
  const title = (a: HTMLElement, b: HTMLElement) => (a.dataset.title ?? '').localeCompare(b.dataset.title ?? '', 'ja');
  const sorters: Record<string, (a: HTMLElement, b: HTMLElement) => number> = {
    release_desc: (a, b) => cmp(key(a.dataset.release), key(b.dataset.release), -1) || title(a, b),
    release_asc: (a, b) => cmp(key(a.dataset.release), key(b.dataset.release), 1) || title(a, b),
    price_asc: (a, b) => cmp(numOrNull(a.dataset.price), numOrNull(b.dataset.price), 1) || title(a, b),
    price_desc: (a, b) => cmp(numOrNull(a.dataset.price), numOrNull(b.dataset.price), -1) || title(a, b),
    date_asc: (a, b) => cmp(key(a.dataset.date), key(b.dataset.date), 1) || title(a, b),
    date_desc: (a, b) => cmp(key(a.dataset.date), key(b.dataset.date), -1) || title(a, b),
    deadline: (a, b) => cmp(numOrNull(a.dataset.deadline), numOrNull(b.dataset.deadline), 1) || cmp(numOrNull(a.dataset.opens), numOrNull(b.dataset.opens), 1) || cmp(key(a.dataset.date), key(b.dataset.date), 1),
    title,
  };
  const sorter = sorters[v('sort')];
  if (sorter) for (const li of [...items].sort(sorter)) ul.append(li);

  const count = document.querySelector('[data-filter-count]');
  if (count) count.textContent = `${shown}件 / 全${items.length}件`;
  const empty = document.querySelector<HTMLElement>('[data-filter-empty]');
  if (empty) empty.hidden = shown !== 0;

  if (updateUrl) {
    const params = new URLSearchParams();
    for (const [name, el] of Object.entries(c)) {
      if (el instanceof HTMLInputElement && el.type === 'hidden') continue;
      const val = valueOf(el);
      if (val !== (el.dataset.default ?? '')) params.set(name, val === '' ? '0' : val);
    }
    const qs = params.toString();
    history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  }
}

function initFilter(): (() => void) | null {
  const form = document.querySelector<HTMLFormElement>('[data-filter]');
  const list = document.querySelector<HTMLElement>('[data-list]');
  if (!form || !list) return null;
  const c = controlsOf(form);
  for (const el of Object.values(c)) el.dataset.default = valueOf(el);
  for (const [name, val] of new URLSearchParams(location.search)) {
    const el = c[name];
    if (el && !(el instanceof HTMLInputElement && el.type === 'hidden')) setValue(el, val === '0' ? '' : val);
  }
  const run = (update: boolean) => applyFilter(form, list, update, Date.now());
  let timer: number | undefined;
  form.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => run(true), 120);
  });
  form.addEventListener('change', () => run(true));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(true);
  });
  form.addEventListener('reset', () =>
    window.setTimeout(() => {
      for (const el of Object.values(c)) setValue(el, el.dataset.default ?? '');
      run(true);
    }),
  );
  return () => run(false);
}

// ---------------------------------------------------------------- テーマ
function initTheme() {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const labels: Record<string, string> = { auto: '表示: 自動', light: '表示: ライト', dark: '表示: ダーク' };
  const order = ['auto', 'light', 'dark'];
  const current = () => {
    const t = document.documentElement.dataset.theme;
    return t === 'light' || t === 'dark' ? t : 'auto';
  };
  btn.textContent = labels[current()]!;
  btn.addEventListener('click', () => {
    const next = order[(order.indexOf(current()) + 1) % order.length]!;
    if (next === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    try {
      if (next === 'auto') localStorage.removeItem('theme');
      else localStorage.setItem('theme', next);
    } catch {
      /* 保存できなくても切り替えは行う */
    }
    btn.textContent = labels[next]!;
  });
}

// ---------------------------------------------------------------- ガラスの光
const GLASS = '.ev, .eb, .pr, .filter, .bd-stats div, .tabbar ul, .btn';

function initGlass() {
  const root = document.documentElement;
  // 縁の屈折（SVGフィルターを backdrop-filter から参照）は Chromium 系だけが描ける。
  // 非対応のブラウザで指定するとぼかしごと消えるので、対応が確かな場合だけ有効にする。
  const ua = navigator.userAgent;
  const chromium = /Chrome\/|Chromium\//.test(ua) && !/iPhone|iPad|iPod|CriOS|FxiOS|EdgiOS/.test(ua);
  if (chromium && CSS.supports('backdrop-filter', 'blur(1px)')) root.classList.add('refract');

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // 面の光: 指・ポインタの位置に映り込みを動かす
  let lit: HTMLElement | null = null;
  let frame = 0;
  let last: PointerEvent | null = null;
  const paint = () => {
    frame = 0;
    if (!last) return;
    const el = (last.target as Element | null)?.closest?.<HTMLElement>(GLASS) ?? null;
    if (lit && lit !== el) lit.removeAttribute('data-lit');
    lit = el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${Math.round(last.clientX - r.left)}px`);
    el.style.setProperty('--my', `${Math.round(last.clientY - r.top)}px`);
    el.setAttribute('data-lit', '');
  };
  const onPointer = (e: PointerEvent) => {
    last = e;
    if (!frame) frame = requestAnimationFrame(paint);
  };
  document.addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('pointerdown', onPointer, { passive: true });
  const clear = () => {
    lit?.removeAttribute('data-lit');
    lit = null;
  };
  document.addEventListener('pointerleave', clear);
  document.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse') window.setTimeout(clear, 500);
  });

  // 縁の光: スクロールに合わせて光源の向きをゆっくり回す
  let sFrame = 0;
  const turn = () => {
    sFrame = 0;
    root.style.setProperty('--ang', `${135 + (window.scrollY / 14) % 360}deg`);
  };
  window.addEventListener('scroll', () => { if (!sFrame) sFrame = requestAnimationFrame(turn); }, { passive: true });
}

// ---------------------------------------------------------------- タブバー
/** 押した瞬間に選択中の見た目を移す（ページの読み込みを待たない） */
function initTabs() {
  const bar = document.querySelector<HTMLElement>('.tabbar ul');
  if (!bar) return;
  const go = (e: Event) => {
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('.tabbar a');
    if (!a || a.getAttribute('aria-current') === 'page') return;
    for (const x of bar.querySelectorAll('.is-going')) x.classList.remove('is-going');
    a.classList.add('is-going');
    bar.classList.add('is-going');
  };
  bar.addEventListener('pointerdown', go, { passive: true });
  bar.addEventListener('click', go);
  // 戻る操作でこのページが復元されたときは元の状態に戻す
  window.addEventListener('pageshow', () => {
    bar.classList.remove('is-going');
    for (const x of bar.querySelectorAll('.is-going')) x.classList.remove('is-going');
  });
}

// ---------------------------------------------------------------- 起動
initTheme();
initTabs();
initGlass();
const refilter = initFilter();
function tick() {
  const now = Date.now();
  renderStatuses(now);
  arrangeBoard(now);
  arrangeReleases(now);
  refilter?.();
}
tick();
setInterval(tick, 60_000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') tick();
});
