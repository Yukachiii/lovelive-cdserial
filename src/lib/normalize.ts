// 検索用の文字列正規化。サイトのクライアント検索とテストで共用する。
//  - NFKC 正規化（全角英数→半角、半角カナ→全角）
//  - 小文字化
//  - カタカナ→ひらがな
//  - 空白・記号（！・♪☆ など）を除去
// 品番の「LACM-24000」と「lacm24000」も一致する。

const SYMBOLS_RE = /[\s　!-/:-@[-`{-~、。・「」『』（）【】〈〉《》〔〕［］｛｝〜～ー―‐－♪☆★♡♥◇◆○●◎△▽※＃＆＊＋＝｜’”“‘…]/g;

export function normalizeForSearch(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(SYMBOLS_RE, '');
}

/** クエリを空白で分割し、各語を正規化（空語は除外） */
export function tokenizeQuery(query: string): string[] {
  return query
    .normalize('NFKC')
    .split(/\s+/)
    .map((t) => normalizeForSearch(t))
    .filter((t) => t.length > 0);
}

/** 全トークンが haystack（正規化済み）に含まれるか */
export function matchesAll(haystack: string, tokens: string[]): boolean {
  for (const t of tokens) if (!haystack.includes(t)) return false;
  return true;
}

/** 検索対象文字列を連結して正規化 */
export function buildHaystack(parts: Array<string | null | undefined>): string {
  return parts
    .filter((p): p is string => typeof p === 'string' && p.length > 0)
    .map((p) => normalizeForSearch(p))
    .join('\u0000');
}
