import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';

export const STAGES = { cloning: 'Cloning', scanning: 'Scanning files', chunking: 'Chunking code', embedding: 'Creating embeddings', graph: 'Building graph' };
const busy = (r) => r.status === 'pending' || r.status === 'analyzing';

export default function Dashboard() {
  const [repos, setRepos] = useState([]);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();

  const load = useCallback(() => api('/repos').then(setRepos).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!repos.some(busy)) return;
    const t = setTimeout(load, 2500);
    return () => clearTimeout(t);
  }, [repos, load]);

  async function add(e) {
    e.preventDefault();
    setError('');
    setAdding(true);
    try {
      const repo = await api('/repos', { method: 'POST', body: { url } });
      setUrl('');
      navigate(`/repos/${repo._id}`);
    } catch (err) { setError(err.message); } finally { setAdding(false); }
  }

  async function remove(r) {
    if (!window.confirm(`Remove ${r.name} and all its indexed data?`)) return;
    await api(`/repos/${r._id}`, { method: 'DELETE' });
    load();
  }

  return (
    <div className="page">
      <form onSubmit={add} className="panel add-form">
        <label>GitHub repository URL
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/owner/repo" required />
        </label>
        <button className="primary" disabled={adding}>{adding ? 'Adding…' : 'Analyze repository'}</button>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
      <h2 className="section">Your repositories</h2>
      {repos.length === 0 && <p className="muted">No repositories yet. Paste a public GitHub URL above to start.</p>}
      <ul className="repo-cards">
        {repos.map((r) => (
          <li key={r._id} className="panel">
            <Link to={`/repos/${r._id}`} className="repo-title">{r.name}</Link>
            <p className="muted">
              {r.status === 'ready' && `${r.stats.fileCount} files · ${r.stats.chunkCount} chunks · ${r.stats.totalLines.toLocaleString()} lines`}
              {busy(r) && `${STAGES[r.stage] || 'Starting'}…`}
              {r.status === 'failed' && <span className="error">{r.error}</span>}
            </p>
            <div className="row">
              <em className={`status ${r.status}`}>{r.status}</em>
              <button className="link" onClick={() => remove(r)}>Remove</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
