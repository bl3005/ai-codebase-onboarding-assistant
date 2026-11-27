import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

export default function FileViewer({ repoId, target }) {
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const hit = useRef(null);

  useEffect(() => {
    let live = true;
    setFile(null); setError('');
    api(`/repos/${repoId}/files/content?path=${encodeURIComponent(target.path)}`)
      .then((f) => live && setFile(f)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [repoId, target.path]);

  useEffect(() => { hit.current?.scrollIntoView({ block: 'center' }); }, [file, target.startLine]);

  if (error) return <p className="error">{error}</p>;
  if (!file) return <p className="muted">Loading file…</p>;
  const lines = file.content.split('\n');
  const range = target.endLine > target.startLine ? `lines ${target.startLine}-${target.endLine}` : null;
  return (
    <div>
      <div className="viewer-head"><code>{file.path}</code><span className="muted small">{file.language} · {file.lines} lines{range ? ` · highlighting ${range}` : ''}</span></div>
      <div className="code" role="region" aria-label={`Source of ${file.path}`}>
        {lines.slice(0, 5000).map((text, i) => {
          const n = i + 1;
          const on = target.endLine > target.startLine ? n >= target.startLine && n <= target.endLine : n === target.startLine && target.startLine > 1;
          return (
            <div key={n} className={on ? 'line hl' : 'line'} ref={n === target.startLine ? hit : null}>
              <span className="no">{n}</span><span className="txt">{text || ' '}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
