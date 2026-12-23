// 日時ユーティリティ。基準タイムゾーンは日本標準時（Asia/Tokyo, UTC+9, 夏時間なし）。
//
// 値は次の2形式のみ:
//   - 日付のみ    "2026-12-25"                 … 時刻不明。JSTのその日全体として扱う
//   - 日時        "2026-12-25T23:59:00+09:00"  … オフセット必須
// 日付のみの値に時刻を補完しない。比較は「最も早い可能性 lower」「最も遅い可能性 upper」の区間で行う。

export const JST_OFFSET_MINUTES = 9 * 60;
const DAY_MS = 24 * 60 * 60 * 1000;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?([+-])(\d{2}):(\d{2})$/;

export interface TimeRange {
  /** 日付のみの場合 true */
  dateOnly: boolean;
  /** その時点として最も早い可能性（ms） */
  lower: number;
  /** その時点として最も遅い可能性（ms, 日付のみなら翌日0時JST直前） */
  upper: number;
  raw: string;
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= dim;
}

/** 文字列が有効な日付 or 日時かを判定（暦として存在するかも確認）。 */
export function isValidDateValue(value: string): boolean {
  return parseTimeRange(value) !== null;
}

export function isDateOnly(value: string): boolean {
  return DATE_RE.test(value);
}

/** JSTの暦日の0時を表すUTCミリ秒 */
function jstMidnightMs(y: number, m: number, d: number): number {
  return Date.UTC(y, m - 1, d) - JST_OFFSET_MINUTES * 60 * 1000;
}

export function parseTimeRange(value: string | null | undefined): TimeRange | null {
  if (!value) return null;
  let m = DATE_RE.exec(value);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (!isValidYmd(y, mo, d)) return null;
    const start = jstMidnightMs(y, mo, d);
    return { dateOnly: true, lower: start, upper: start + DAY_MS - 1, raw: value };
  }
  m = DATETIME_RE.exec(value);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const hh = Number(m[4]);
    const mi = Number(m[5]);
    const ss = m[6] ? Number(m[6]) : 0;
    if (!isValidYmd(y, mo, d) || hh > 24 || mi > 59 || ss > 59) return null;
    if (hh === 24 && (mi !== 0 || ss !== 0)) return null;
    const sign = m[7] === '-' ? -1 : 1;
    const offH = Number(m[8]);
    const offM = Number(m[9]);
    if (offH > 14 || offM > 59) return null;
    const offsetMs = sign * (offH * 60 + offM) * 60 * 1000;
    const t = Date.UTC(y, mo - 1, d, hh, mi, ss) - offsetMs;
    return { dateOnly: false, lower: t, upper: t, raw: value };
  }
  return null;
}

/** オフセットが +09:00 か（日付のみの値は true） */
export function hasJstOffset(value: string): boolean {
  if (DATE_RE.test(value)) return true;
  return value.endsWith('+09:00');
}

/** ms を JST の各要素に分解 */
export function jstParts(ms: number): { y: number; m: number; d: number; hh: number; mi: number; wd: number } {
  const dt = new Date(ms + JST_OFFSET_MINUTES * 60 * 1000);
  return {
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
    hh: dt.getUTCHours(),
    mi: dt.getUTCMinutes(),
    wd: dt.getUTCDay(),
  };
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const pad = (n: number) => String(n).padStart(2, '0');

/** JSTの今日の日付文字列 YYYY-MM-DD */
export function jstDateString(ms: number): string {
  const p = jstParts(ms);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

/**
 * 表示用フォーマット（JST）。
 * 日付のみ → "2026/12/25(金)"、日時 → "2026/12/25(金) 23:59"
 * JST以外のオフセットで入力された日時もJSTに換算して表示する。
 */
export function formatJst(value: string | null | undefined, opts: { withYear?: boolean } = {}): string {
  if (!value) return '未発表';
  const r = parseTimeRange(value);
  if (!r) return value;
  const p = jstParts(r.lower);
  const withYear = opts.withYear ?? true;
  const date = `${withYear ? `${p.y}/` : ''}${p.m}/${p.d}(${WEEKDAYS[p.wd]})`;
  if (r.dateOnly) return date;
  // 24:00 表記は翌日0:00として表示される
  return `${date} ${pad(p.hh)}:${pad(p.mi)}`;
}

/**
 * 日時＋補足文の表示。
 *  - 日時あり → 日時（補足があれば「日時（補足）」）
 *  - 日時なし・補足あり → 補足文をそのまま（日時に変換しない）
 *  - どちらもなし → 「未発表」
 */
export function formatWhen(value: string | null | undefined, note?: string | null, opts: { withYear?: boolean } = {}): string {
  const n = note?.trim() || null;
  if (value) return n ? `${formatJst(value, opts)}（${n}）` : formatJst(value, opts);
  return n ?? '未発表';
}

/** 期間（開始〜終了）の表示。両方とも日時・補足がなければ「未発表」 */
export function formatPeriod(
  start: string | null | undefined,
  end: string | null | undefined,
  note?: string | null,
  opts: { withYear?: boolean } = {},
): string {
  const n = note?.trim() || null;
  if (!start && !end) return n ?? '未発表';
  const range = `${formatJst(start, opts)} 〜 ${formatJst(end, opts)}`;
  return n ? `${range}（${n}）` : range;
}

/** 2つの値の前後関係を判定。a が確実に b より後なら 1、確実に前なら -1、判定不能/重なりは 0 */
export function compareRanges(a: TimeRange, b: TimeRange): -1 | 0 | 1 {
  if (a.lower > b.upper) return 1;
  if (a.upper < b.lower) return -1;
  return 0;
}

/** 残り時間の日本語表現 */
export function formatRemaining(ms: number): string {
  if (ms <= 0) return '締切済み';
  const totalMin = Math.floor(ms / 60000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `あと${days}日${hours}時間`;
  if (hours > 0) return `あと${hours}時間${mins}分`;
  if (totalMin > 0) return `あと${mins}分`;
  return 'まもなく締切';
}

/** ソート用キー（不明は null） */
export function sortKey(value: string | null | undefined): number | null {
  const r = parseTimeRange(value);
  return r ? r.lower : null;
}
