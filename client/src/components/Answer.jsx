const SPLIT = /(\[[^\[\]\n]+?:\d+(?:-\d+)?\])/g;
const ONE = /^\[([^\[\]\n]+?):(\d+)(?:-(\d+))?\]$/;
const base = (p) => p.split('/').slice(-2).join('/');

/** Renders answer text with every [path:start-end] citation turned into a clickable chip. */
export default function Answer({ text, onOpen }) {
  return (
    <div className="answer">
      {text.split(SPLIT).map((part, i) => {
        const m = ONE.exec(part);
        if (!m) return <span key={i}>{part}</span>;
        const src = { path: m[1], startLine: Number(m[2]), endLine: Number(m[3] || m[2]) };
        return <button key={i} className="cite" title={m[1]} onClick={() => onOpen(src)}>{base(m[1])}:{m[2]}{m[3] ? `-${m[3]}` : ''}</button>;
      })}
    </div>
  );
}

export function SourceList({ sources, onOpen }) {
  if (!sources?.length) return null;
  return (
    <div className="sources">
      <span className="muted small">Sources</span>
      {sources.map((s) => (
        <button key={`${s.path}:${s.startLine}-${s.endLine}`} className="cite" onClick={() => onOpen(s)}>{s.path}:{s.startLine}-{s.endLine}</button>
      ))}
    </div>
  );
}
