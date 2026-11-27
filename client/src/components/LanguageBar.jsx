export const COLORS = ['#2f6f5e', '#c2410c', '#1d4ed8', '#a21caf', '#ca8a04', '#0e7490', '#be123c', '#4d7c0f', '#6b7280'];

export default function LanguageBar({ languages, total }) {
  const entries = Object.entries(languages || {}).sort((a, b) => b[1] - a[1]);
  if (!total) return null;
  const color = (i) => COLORS[Math.min(i, COLORS.length - 1)];
  return (
    <div>
      <div className="langbar" role="img" aria-label="Language breakdown by lines of code">
        {entries.map(([lang, n], i) => <span key={lang} style={{ width: `${(n / total) * 100}%`, background: color(i) }} />)}
      </div>
      <ul className="legend">
        {entries.slice(0, 8).map(([lang, n], i) => (
          <li key={lang}><i style={{ background: color(i) }} />{lang} <b>{Math.round((n / total) * 100)}%</b></li>
        ))}
      </ul>
    </div>
  );
}
