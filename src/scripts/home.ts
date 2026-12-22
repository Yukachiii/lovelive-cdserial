// トップページの各セクション（受付中・締切間近・受付予定・最近発売・発売予定）を
// 閲覧時の現在時刻で振り分ける。各セクションには候補をすべて hidden で出力しておき、ここで表示を決める。
import { computeEntryStatus } from '../lib/status.ts';
import { jstDateString, parseTimeRange } from '../lib/datetime.ts';

const DAY = 24 * 60 * 60 * 1000;

function entryResult(li: HTMLElement, now: number) {
  return computeEntryStatus(
    {
      applicationStart: li.dataset.start || null,
      applicationEnd: li.dataset.end || null,
      statusOverride: (li.dataset.override || null) as 'closed' | 'suspended' | null,
    },
    now,
  );
}
const key = (v: string | undefined) => parseTimeRange(v || null)?.lower ?? Number.POSITIVE_INFINITY;

function run() {
  const now = Date.now();
  const today = jstDateString(now);
  for (const section of document.querySelectorAll<HTMLElement>('[data-home-section]')) {
    const kind = section.dataset.homeSection;
    const limit = Number(section.dataset.limit || '10');
    const recentDays = Number(section.dataset.days || '60');
    const ul = section.querySelector<HTMLElement>('ul');
    if (!ul) continue;
    const items = Array.from(ul.querySelectorAll<HTMLElement>(':scope > [data-item]'));
    let matched: HTMLElement[] = [];
    if (kind === 'open' || kind === 'closing' || kind === 'upcoming') {
      matched = items.filter((li) => {
        const r = entryResult(li, now);
        if (kind === 'open') return r.status === 'open' || r.status === 'uncertain';
        if (kind === 'closing') return (r.status === 'open' || r.status === 'uncertain') && r.closingSoon;
        return r.status === 'upcoming' || r.status === 'unannounced';
      });
      matched.sort((a, b) =>
        kind === 'upcoming' ? key(a.dataset.start) - key(b.dataset.start) : key(a.dataset.end) - key(b.dataset.end),
      );
    } else if (kind === 'recent') {
      const from = jstDateString(now - recentDays * DAY);
      matched = items.filter((li) => {
        const r = li.dataset.release ?? '';
        return r !== '' && r <= today && r >= from;
      });
      matched.sort((a, b) => (b.dataset.release ?? '').localeCompare(a.dataset.release ?? ''));
    } else if (kind === 'future') {
      matched = items.filter((li) => {
        const r = li.dataset.release ?? '';
        return r === '' || r > today;
      });
      matched.sort((a, b) => key(a.dataset.release) - key(b.dataset.release));
    }
    for (const li of items) li.hidden = true;
    matched.slice(0, limit).forEach((li) => {
      li.hidden = false;
      ul.append(li);
    });
    const empty = section.querySelector<HTMLElement>('[data-empty]');
    if (empty) empty.hidden = matched.length > 0;
    const more = section.querySelector<HTMLElement>('[data-more]');
    if (more) more.hidden = matched.length <= limit;
    const count = section.querySelector<HTMLElement>('[data-count]');
    if (count) count.textContent = `（${matched.length}件）`;
    section.dataset.ready = '';
  }
}

run();
document.addEventListener('entry-status:updated', run);
