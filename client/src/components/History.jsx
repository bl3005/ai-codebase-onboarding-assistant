import { useEffect, useState } from 'react';
import { api } from '../api';

export default function History({ repoId, onPick, onNew }) {
  const [items, setItems] = useState(null);
  const load = () => api(`/repos/${repoId}/conversations`).then(setItems).catch(() => setItems([]));
  useEffect(() => { load(); }, [repoId]);

  const remove = async (cid) => { await api(`/repos/${repoId}/conversations/${cid}`, { method: 'DELETE' }); load(); };
  return (
    <div className="panel">
      <div className="row"><h3>Conversations</h3><button className="primary small-btn" onClick={onNew}>New chat</button></div>
      {items === null && <p className="muted">Loading…</p>}
      {items?.length === 0 && <p className="muted">No conversations yet. Ask a question in the Ask tab.</p>}
      <ul className="history">
        {items?.map((c) => (
          <li key={c._id}>
            <button onClick={() => onPick(c._id)}><span>{c.title}</span><span className="muted small">{new Date(c.updatedAt).toLocaleString()}</span></button>
            <button className="link" onClick={() => remove(c._id)}>Delete</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
