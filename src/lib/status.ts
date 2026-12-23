// 抽選受付の状態判定。閲覧時（ブラウザ）に現在時刻で計算するための純粋関数。
// 日時が不明・曖昧な場合は無理に判定せず 'unannounced' / 'uncertain' を返す。

import { parseTimeRange, formatRemaining, formatJst } from './datetime.ts';

export type EntryStatus = 'upcoming' | 'open' | 'closed' | 'unannounced' | 'uncertain' | 'suspended';

export interface EntryTiming {
  applicationStart: string | null;
  applicationEnd: string | null;
  statusOverride?: 'closed' | 'suspended' | null;
  /** 日時が未発表の場合に表示する補足（公式の表現どおり。状態の判定には使わない） */
  applicationStartNote?: string | null;
  applicationEndNote?: string | null;
}

export interface EntryStatusResult {
  status: EntryStatus;
  /** 表示ラベル */
  label: string;
  /** 補足（残り時間・時刻未発表など） */
  detail: string | null;
  /** 締切までのミリ秒（締切時刻が確定している受付中のみ） */
  remainingMs: number | null;
  /** 締切間近（受付中で締切が7日以内の可能性がある） */
  closingSoon: boolean;
}

export const STATUS_LABELS: Record<EntryStatus, string> = {
  upcoming: '受付開始前',
  open: '受付中',
  closed: '受付終了',
  unannounced: '受付期間未発表',
  uncertain: '要確認',
  suspended: '受付停止',
};

export const CLOSING_SOON_MS = 7 * 24 * 60 * 60 * 1000;

export function computeEntryStatus(entry: EntryTiming, now: number): EntryStatusResult {
  const make = (
    status: EntryStatus,
    detail: string | null = null,
    remainingMs: number | null = null,
    closingSoon = false,
  ): EntryStatusResult => ({ status, label: STATUS_LABELS[status], detail, remainingMs, closingSoon });

  if (entry.statusOverride === 'suspended') return make('suspended');
  if (entry.statusOverride === 'closed') return make('closed');

  const s = parseTimeRange(entry.applicationStart);
  const e = parseTimeRange(entry.applicationEnd);
  const startNote = entry.applicationStartNote?.trim() || null;
  const endNote = entry.applicationEndNote?.trim() || null;

  // 締切を確実に過ぎている
  if (e && now > e.upper) return make('closed');

  if (!s && !e) {
    // 時期の補足だけ発表されている場合は「未発表」と表示しない（状態は判定しない）
    const notes = [startNote && `開始: ${startNote}`, endNote && `締切: ${endNote}`].filter(Boolean).join('・');
    if (notes) return { ...make('unannounced', notes), label: '受付日時未確定' };
    return make('unannounced');
  }

  // 開始前が確実
  if (s && now < s.lower) {
    return make('upcoming', `${formatJst(entry.applicationStart, { withYear: false })} 受付開始`);
  }

  // 開始日（時刻未発表）の当日
  if (s && s.dateOnly && now <= s.upper && now >= s.lower) {
    return make('uncertain', '本日受付開始予定（開始時刻未発表）');
  }

  // ここまでで s が null または開始済みが確実
  if (!s) {
    // 開始日時が不明で締切のみ判明 → 受付中かは断定しない
    return make('uncertain', `${startNote ? `開始: ${startNote}` : '開始日時未発表'}・${formatJst(entry.applicationEnd, { withYear: false })}締切`);
  }

  // 開始済み
  if (!e) return make('open', endNote ? `締切: ${endNote}` : '締切日時未発表');

  if (e.dateOnly) {
    if (now < e.lower) {
      const soon = e.upper - now <= CLOSING_SOON_MS;
      return make('open', `${formatJst(entry.applicationEnd, { withYear: false })}締切（時刻未発表）`, null, soon);
    }
    // 締切日当日（時刻未発表）
    return make('uncertain', '本日締切予定（締切時刻未発表）', null, true);
  }

  const remaining = e.lower - now;
  return make('open', formatRemaining(remaining), remaining, remaining <= CLOSING_SOON_MS);
}

/** 受付状態の並び順（受付中 → 要確認 → 開始前 → 未発表 → 終了） */
export const STATUS_ORDER: Record<EntryStatus, number> = {
  open: 0,
  uncertain: 1,
  upcoming: 2,
  unannounced: 3,
  suspended: 4,
  closed: 5,
};

/** 複数受付からイベント全体の代表状態を求める */
export function aggregateStatus(statuses: EntryStatus[]): EntryStatus | null {
  if (statuses.length === 0) return null;
  return [...statuses].sort((a, b) => STATUS_ORDER[a] - STATUS_ORDER[b])[0] ?? null;
}
