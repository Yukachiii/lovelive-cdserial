// 一覧ページ共通のクライアントサイド検索・絞り込み・並べ替え。
// 検索条件は URL のクエリ文字列に反映され、そのまま共有できる。
//
//  <form data-filter-form> … name 属性: q, series, artist, category, serial, benefit, type, status, upcoming, past, sort
//  <ul data-filter-list> <li data-item data-text=... data-series=... ...>
//  [data-filter-count] [data-filter-empty]
import { tokenizeQuery, matchesAll } from '../lib/normalize.ts';
import { jstDateString, parseTimeRange } from '../lib/datetime.ts';
import { computeEntryStatus, aggregateStatus, STATUS_ORDER, type EntryStatus } from '../lib/status.ts';
import { parseEntriesAttr } from './entry-status.ts';

const form = document.querySelector<HTMLFormElement>('[data-filter-form]');
const list = document.querySelector<HTMLElement>('[data-filter-list]');

type Controls = Record<string, HTMLInputElement | HTMLSelectElement>;

function controlsOf(f: HTMLFormElement): Controls {
  const c: Controls = {};
  for (const el of Array.from(f.elements)) {
    if ((el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && el.name) c[el.name] = el;
  }
  return c;
}

function valueOf(el: HTMLInputElement | HTMLSelectElement | undefined): string {
  if (!el) return '';
  if (el instanceof HTMLInputElement && el.type === 'checkbox') return el.checked ? '1' : '';
  return el.value.trim();
}

function setValue(el: HTMLInputElement | HTMLSelectElement, v: string) {
  if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = v === '1' || v === 'true';
  else if (el instanceof HTMLSelectElement) {
    if (Array.from(el.options).some((o) => o.value === v)) el.value = v;
  } else el.value = v;
}

const words = (s: string | undefined) => (s ? s.split(' ').filter(Boolean) : []);

function itemStatus(li: HTMLElement, now: number): EntryStatus | null {
  if (li.dataset.entries !== undefined) {
    const statuses = parseEntriesAttr(li).map(
      (t) => computeEntryStatus({ applicationStart: t.s, applicationEnd: t.e, statusOverride: t.o }, now).status,
    );
    return aggregateStatus(statuses);
  }
  if (li.hasAttribute('data-entry-item')) {
    return computeEntryStatus(
      {
        applicationStart: li.dataset.start || null,
        applicationEnd: li.dataset.end || null,
        statusOverride: (li.dataset.override || null) as 'closed' | 'suspended' | null,
      },
      now,
    ).status;
  }
  return null;
}

function matchStatus(filter: string, st: EntryStatus | null): boolean {
  if (!filter) return true;
  if (filter === 'none') return st === null;
  if (filter === 'active') return st !== null && st !== 'closed' && st !== 'suspended';
  return st === filter;
}

function numOrNull(v: string | undefined): number | null {
  if (v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function dateKey(v: string | undefined): number | null {
  const r = parseTimeRange(v || null);
  return r ? r.lower : null;
}

/** null は常に末尾 */
function cmp(a: number | null, b: number | null, dir: 1 | -1): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (a - b) * dir;
}

function sortItems(items: HTMLElement[], sort: string, now: number): HTMLElement[] {
  const byTitle = (a: HTMLElement, b: HTMLElement) => (a.dataset.title ?? '').localeCompare(b.dataset.title ?? '', 'ja');
  const sorted = [...items];
  switch (sort) {
    case 'release_asc':
      return sorted.sort((a, b) => cmp(dateKey(a.dataset.release), dateKey(b.dataset.release), 1) || byTitle(a, b));
    case 'release_desc':
      return sorted.sort((a, b) => cmp(dateKey(a.dataset.release), dateKey(b.dataset.release), -1) || byTitle(a, b));
    case 'price_asc':
      return sorted.sort((a, b) => cmp(numOrNull(a.dataset.price), numOrNull(b.dataset.price), 1) || byTitle(a, b));
    case 'price_desc':
      return sorted.sort((a, b) => cmp(numOrNull(a.dataset.price), numOrNull(b.dataset.price), -1) || byTitle(a, b));
    case 'date_asc':
      return sorted.sort((a, b) => cmp(dateKey(a.dataset.start), dateKey(b.dataset.start), 1) || byTitle(a, b));
    case 'date_desc':
      return sorted.sort((a, b) => cmp(dateKey(a.dataset.start), dateKey(b.dataset.start), -1) || byTitle(a, b));
    case 'deadline_asc':
      return sorted.sort(
        (a, b) =>
          STATUS_ORDER[itemStatus(a, now) ?? 'closed'] - STATUS_ORDER[itemStatus(b, now) ?? 'closed'] ||
          cmp(dateKey(a.dataset.end), dateKey(b.dataset.end), 1),
      );
    case 'end_desc':
      return sorted.sort((a, b) => cmp(dateKey(a.dataset.end), dateKey(b.dataset.end), -1));
    case 'title':
      return sorted.sort(byTitle);
    default:
      return sorted;
  }
}

function apply(f: HTMLFormElement, ul: HTMLElement, updateUrl: boolean) {
  const c = controlsOf(f);
  const now = Date.now();
  const today = jstDateString(now);
  const tokens = tokenizeQuery(valueOf(c.q));
  const v = (k: string) => valueOf(c[k]);
  const items = Array.from(ul.querySelectorAll<HTMLElement>(':scope > [data-item]'));
  let shown = 0;
  for (const li of items) {
    let ok = matchesAll(li.dataset.text ?? '', tokens);
    if (ok && v('series')) ok = words(li.dataset.series).includes(v('series'));
    if (ok && v('artist')) ok = words(li.dataset.artists).includes(v('artist'));
    if (ok && v('category')) ok = li.dataset.category === v('category');
    if (ok && v('serial')) ok = li.dataset.serial === v('serial');
    if (ok && v('benefit')) ok = words(li.dataset.benefitTypes).includes(v('benefit'));
    if (ok && v('type')) ok = li.dataset.type === v('type');
    if (ok && c.status) ok = matchStatus(v('status'), itemStatus(li, now));
    if (ok && v('upcoming')) {
      const r = li.dataset.release ?? '';
      ok = r === '' || r > today;
    }
    if (ok && c.past && !v('past')) {
      // 終了したイベントを隠す（受付中・受付予定がある場合は表示）
      const end = li.dataset.end ?? '';
      const st = itemStatus(li, now);
      ok = end === '' || end >= today || (st !== null && st !== 'closed' && st !== 'suspended');
    }
    li.hidden = !ok;
    if (ok) shown++;
  }
  const sort = v('sort');
  if (sort) for (const li of sortItems(items, sort, now)) ul.append(li);

  const count = document.querySelector('[data-filter-count]');
  if (count) count.textContent = `${shown}件 / 全${items.length}件`;
  const empty = document.querySelector<HTMLElement>('[data-filter-empty]');
  if (empty) empty.hidden = shown !== 0;

  if (updateUrl) {
    const params = new URLSearchParams();
    for (const [name, el] of Object.entries(c)) {
      const val = valueOf(el);
      const def = el.dataset.default ?? '';
      if (val !== def) params.set(name, val === '' ? '0' : val);
    }
    const qs = params.toString();
    history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  }
}

if (form && list) {
  const c = controlsOf(form);
  // 既定値を記録し、URLの値を反映
  for (const el of Object.values(c)) el.dataset.default = valueOf(el);
  const params = new URLSearchParams(location.search);
  for (const [name, val] of params) {
    const el = c[name];
    if (el) setValue(el, val === '0' ? '' : val);
  }
  let timer: number | undefined;
  const run = () => apply(form, list, true);
  form.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, 120);
  });
  form.addEventListener('change', run);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run();
  });
  form.addEventListener('reset', () => {
    window.setTimeout(() => {
      for (const el of Object.values(c)) setValue(el, el.dataset.default ?? '');
      run();
    });
  });
  apply(form, list, false);
  document.addEventListener('entry-status:updated', () => apply(form, list, false));
}
