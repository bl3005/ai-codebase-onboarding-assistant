import { useEffect, useState } from 'react';
import { api } from '../api';
import Answer, { SourceList } from './Answer.jsx';

function useRun() {
  const [state, setState] = useState({ busy: false, error: '', data: null });
  const run = async (fn) => {
    setState({ busy: true, error: '', data: null });
    try { setState({ busy: false, error: '', data: await fn() }); } catch (e) { setState({ busy: false, error: e.message, data: null }); }
  };
  return [state, run];
}

export default function Tools({ repoId, files, onOpen, prefill }) {
  const [path, setPath] = useState('');
  const [symbol, setSymbol] = useState('');
  const [errorText, setErrorText] = useState('');
  const [ex, runEx] = useRun();
  const [us, runUs] = useRun();
  const [db, runDb] = useRun();

  const explain = (p) => runEx(() => api(`/repos/${repoId}/explain`, { method: 'POST', body: { path: p } }));
  useEffect(() => { if (prefill?.path) { setPath(prefill.path); explain(prefill.path); } }, [prefill?.nonce]);

  return (
    <div className="tools">
      <section className="panel">
        <h3>Explain this file</h3>
        <div className="inline">
          <input list="repo-files" placeholder="src/routes/auth.js" value={path} onChange={(e) => setPath(e.target.value)} />
          <datalist id="repo-files">{files.slice(0, 1000).map((f) => <option key={f.path} value={f.path} />)}</datalist>
          <button className="primary small-btn" disabled={!path || ex.busy} onClick={() => explain(path)}>{ex.busy ? 'Working…' : 'Explain'}</button>
        </div>
        {ex.error && <p className="error">{ex.error}</p>}
        {ex.data && <><Answer text={ex.data.explanation} onOpen={onOpen} /><SourceList sources={ex.data.sources} onOpen={onOpen} />
          <p className="muted small">Imports: {ex.data.imports.join(', ') || 'none in repo'} · Imported by: {ex.data.importedBy.join(', ') || 'none found'}</p></>}
      </section>

      <section className="panel">
        <h3>Where is this used?</h3>
        <div className="inline">
          <input placeholder="function, class or variable name" value={symbol} onChange={(e) => setSymbol(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && symbol && runUs(() => api(`/repos/${repoId}/usages?symbol=${encodeURIComponent(symbol)}`))} />
          <button className="primary small-btn" disabled={!symbol || us.busy} onClick={() => runUs(() => api(`/repos/${repoId}/usages?symbol=${encodeURIComponent(symbol)}`))}>Find</button>
        </div>
        {us.error && <p className="error">{us.error}</p>}
        {us.data && (
          <>
            <p className="muted small">{us.data.results.length} matches for <code>{us.data.symbol}</code></p>
            <ul className="usages">
              {us.data.results.slice(0, 100).map((r, i) => (
                <li key={i}><button onClick={() => onOpen({ path: r.path, startLine: r.line, endLine: r.line })}>
                  <code>{r.path}:{r.line}</code>{r.isDefinition && <em className="badge">definition</em>}<span>{r.snippet}</span>
                </button></li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="panel">
        <h3>Analyze an error</h3>
        <textarea rows={5} placeholder="Paste an error message or stack trace" value={errorText} onChange={(e) => setErrorText(e.target.value)} />
        <button className="primary small-btn" disabled={!errorText.trim() || db.busy}
          onClick={() => runDb(() => api(`/repos/${repoId}/debug`, { method: 'POST', body: { errorText } }))}>{db.busy ? 'Analyzing…' : 'Diagnose'}</button>
        {db.error && <p className="error">{db.error}</p>}
        {db.data && <><Answer text={db.data.diagnosis} onOpen={onOpen} /><SourceList sources={db.data.sources} onOpen={onOpen} /></>}
      </section>
    </div>
  );
}
