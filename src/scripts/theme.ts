// テーマ切り替え（自動 → ライト → ダーク）
const LABELS: Record<string, string> = { auto: '表示: 自動', light: '表示: ライト', dark: '表示: ダーク' };
const ORDER = ['auto', 'light', 'dark'];

function current(): string {
  const t = document.documentElement.dataset.theme;
  return t === 'light' || t === 'dark' ? t : 'auto';
}

function apply(theme: string) {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    if (theme === 'auto') localStorage.removeItem('theme');
    else localStorage.setItem('theme', theme);
  } catch {
    /* ストレージ不可でも表示は切り替える */
  }
  const btn = document.getElementById('theme-toggle');
  if (btn) btn.textContent = LABELS[theme] ?? LABELS.auto!;
}

const btn = document.getElementById('theme-toggle');
if (btn) {
  btn.textContent = LABELS[current()] ?? LABELS.auto!;
  btn.addEventListener('click', () => {
    const next = ORDER[(ORDER.indexOf(current()) + 1) % ORDER.length] ?? 'auto';
    apply(next);
  });
}
