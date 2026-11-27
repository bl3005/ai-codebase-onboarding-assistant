import { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { STAGES } from './Dashboard.jsx';
import LanguageBar from '../components/LanguageBar.jsx';
import FileViewer from '../components/FileViewer.jsx';
import ChatPanel from '../components/ChatPanel.jsx';
import GraphView from '../components/GraphView.jsx';
import Tools from '../components/Tools.jsx';
import History from '../components/History.jsx';

const TABS = [['overview', 'Overview'], ['files', 'Files'], ['chat', 'Ask'], ['graph', 'Graph'], ['tools', 'Tools'], ['history', 'History']];

export default function RepoView() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');
  const [target, setTarget] = useState(null);          // file + lines shown in the Files tab
  const [convId, setConvId] = useState(null);
  const [explain, setExplain] = useState(null);        // { path, nonce } handed to Tools

  const load = useCallback(() => api(`/repos/${id}`).then(setData).catch((e) => setError(e.message)), [id]);
  useEffect(() => { setData(null); load(); }, [load]);
  useEffect(() => {
    if (!data || !['pending', 'analyzing'].includes(data.repo.status)) return;
    const t = setTimeout(load, 2000);
    return () => clearTimeout(t);
  }, [data, load]);

  const openSource = (src) => { setTarget(src); setTab('files'); };
  const reanalyze = async () => { await api(`/repos/${id}/analyze`, { method: 'POST' }); load(); };

  if (error) return <div className="page"><p className="error">{error}</p><Link to="/">Back to repositories</Link></div>;
  if (!data) return <div className="page"><p className="muted">Loading…</p></div>;
  const { repo, files } = data;
  const ready = repo.status === 'ready';

  return (
    <div className="page">
      <div className="repo-head">
        <div><Link to="/" className="link">← Repositories</Link><h2>{repo.name}</h2></div>
        <button className="link" onClick={reanalyze} disabled={repo.status === 'analyzing'}>Re-analyze</button>
      </div>
      <nav className="tabs" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label}</button>
        ))}
      </nav>

      {tab === 'overview' && <Overview repo={repo} />}
      {tab !== 'overview' && !ready && <p className="muted panel">This repository is {repo.status === 'failed' ? 'not available' : 'still being analyzed'}. Check the Overview tab.</p>}
      {ready && tab === 'files' && <Files id={id} files={files} target={target} setTarget={setTarget} />}
      {ready && tab === 'chat' && <ChatPanel repoId={id} conversationId={convId} onConversation={setConvId} onOpen={openSource} />}
      {ready && tab === 'graph' && <GraphView repoId={id} onOpen={(p) => openSource({ path: p, startLine: 1, endLine: 1 })} onExplain={(p) => { setExplain({ path: p, nonce: Date.now() }); setTab('tools'); }} />}
      {ready && tab === 'tools' && <Tools repoId={id} files={files} onOpen={openSource} prefill={explain} />}
      {ready && tab === 'history' && <History repoId={id} onPick={(cid) => { setConvId(cid); setTab('chat'); }} onNew={() => { setConvId(null); setTab('chat'); }} />}
    </div>
  );
}

function Overview({ repo }) {
  const order = Object.keys(STAGES);
  const current = order.indexOf(repo.stage);
  return (
    <div className="panel">
      {repo.status === 'failed' && <p className="error">{repo.error}</p>}
      {(repo.status === 'pending' || repo.status === 'analyzing') && (
        <ol className="stages">
          {order.map((s, i) => <li key={s} className={i < current ? 'done' : i === current ? 'now' : ''}>{STAGES[s]}</li>)}
        </ol>
      )}
      {repo.status === 'ready' && (
        <>
          <div className="stats">
            <div><b>{repo.stats.fileCount}</b><span>files</span></div>
            <div><b>{repo.stats.chunkCount}</b><span>chunks indexed</span></div>
            <div><b>{repo.stats.totalLines.toLocaleString()}</b><span>lines of code</span></div>
            <div><b>{Object.keys(repo.stats.languages).length}</b><span>languages</span></div>
          </div>
          <LanguageBar languages={repo.stats.languages} total={repo.stats.totalLines} />
          <p className="muted small">Commit {repo.commitSha?.slice(0, 7)} · analyzed {new Date(repo.analyzedAt).toLocaleString()}</p>
        </>
      )}
    </div>
  );
}

function Files({ id, files, target, setTarget }) {
  const [filter, setFilter] = useState('');
  const shown = files.filter((f) => f.path.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="files-layout">
      <aside className="panel">
        <input placeholder="Filter files" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <ul className="file-list">
          {shown.slice(0, 300).map((f) => (
            <li key={f.path}>
              <button className={target?.path === f.path ? 'on' : ''} onClick={() => setTarget({ path: f.path, startLine: 1, endLine: 1 })}>
                <code>{f.path}</code><span>{f.lines}</span>
              </button>
            </li>
          ))}
        </ul>
        {shown.length > 300 && <p className="muted small">Showing 300 of {shown.length}. Narrow the filter.</p>}
      </aside>
      <section className="panel viewer">
        {target ? <FileViewer repoId={id} target={target} /> : <p className="muted">Pick a file, or click a source in an answer.</p>}
      </section>
    </div>
  );
}
