// 抽選受付の状態・残り時間を閲覧時の現在時刻で描画する。
// 静的サイトを再ビルドしなくても、時間の経過に応じて表示が変わる。
//
// 対象要素:
//   <span data-entry-status data-start="..." data-end="..." data-override="...">
//   <span data-event-status data-entries='[{"s":..,"e":..,"o":..}]'>
import { computeEntryStatus, aggregateStatus, STATUS_LABELS, type EntryStatus } from '../lib/status.ts';

export interface TimingAttr {
  s: string | null;
  e: string | null;
  o: 'closed' | 'suspended' | null;
  /** 受付開始・締切の補足（表示用） */
  sn?: string | null;
  en?: string | null;
}

export function statusOf(t: TimingAttr, now = Date.now()) {
  return computeEntryStatus({ applicationStart: t.s, applicationEnd: t.e, statusOverride: t.o, applicationStartNote: t.sn, applicationEndNote: t.en }, now);
}

export function parseEntriesAttr(el: HTMLElement): TimingAttr[] {
  try {
    return JSON.parse(el.dataset.entries ?? '[]') as TimingAttr[];
  } catch {
    return [];
  }
}

function render(el: HTMLElement, status: EntryStatus, label: string, detail: string | null, soon: boolean) {
  el.replaceChildren();
  const badge = document.createElement('span');
  badge.className = `badge badge-strong st-${status}`;
  badge.textContent = label;
  el.append(badge);
  if (soon && status === 'open') {
    const s = document.createElement('span');
    s.className = 'badge badge-danger';
    s.textContent = '締切間近';
    el.append(s);
  }
  if (detail) {
    const d = document.createElement('span');
    d.className = 'remaining';
    d.textContent = detail;
    el.append(d);
  }
  el.dataset.status = status;
}

export function refreshStatuses(now = Date.now()) {
  for (const el of document.querySelectorAll<HTMLElement>('[data-entry-status]')) {
    const r = statusOf(
      { s: el.dataset.start || null, e: el.dataset.end || null, o: (el.dataset.override || null) as TimingAttr['o'], sn: el.dataset.startNote || null, en: el.dataset.endNote || null },
      now,
    );
    render(el, r.status, r.label, r.detail, r.closingSoon);
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-event-status]')) {
    const results = parseEntriesAttr(el).map((t) => statusOf(t, now));
    const agg = aggregateStatus(results.map((r) => r.status));
    if (!agg) {
      el.replaceChildren();
      el.dataset.status = 'none';
      continue;
    }
    const soon = results.some((r) => r.status === 'open' && r.closingSoon);
    const count = results.filter((r) => r.status === agg).length;
    const label = agg === 'open' && count > 1 ? `${STATUS_LABELS[agg]}（${count}件）` : STATUS_LABELS[agg];
    render(el, agg, label, null, soon);
  }
  document.dispatchEvent(new CustomEvent('entry-status:updated', { detail: { now } }));
}

refreshStatuses();
// 1分ごとに再計算（タブ復帰時も即時更新）
setInterval(() => refreshStatuses(), 60_000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshStatuses();
});
