import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { COLORS } from './LanguageBar.jsx';

const W = 176, H = 26, GX = 64, GY = 12, MAX_NODES = 60, MAX_LAYER = 5;

function layout(graph) {
  const degree = new Map();
  graph.edges.forEach((e) => { degree.set(e.from, (degree.get(e.from) || 0) + 1); degree.set(e.to, (degree.get(e.to) || 0) + 1); });
  const nodes = graph.nodes.filter((n) => degree.has(n.id)).sort((a, b) => degree.get(b.id) - degree.get(a.id)).slice(0, MAX_NODES);
  const ids = new Set(nodes.map((n) => n.id));
  const edges = graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  const layer = new Map(nodes.map((n) => [n.id, 0]));
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (const e of edges) {
      const l = layer.get(e.from) + 1;
      if (l > layer.get(e.to) && l <= MAX_LAYER) { layer.set(e.to, l); changed = true; }
    }
    if (!changed) break;
  }
  const columns = [];
  nodes.forEach((n) => { const l = layer.get(n.id); (columns[l] ||= []).push(n); });
  const pos = new Map();
  columns.forEach((col, l) => (col || []).sort((a, b) => a.path.localeCompare(b.path)).forEach((n, r) => pos.set(n.id, { x: 16 + l * (W + GX), y: 16 + r * (H + GY) })));
  const rows = Math.max(...columns.map((c) => (c || []).length), 1);
  return { nodes, edges, pos, width: 32 + columns.length * (W + GX) - GX, height: 32 + rows * (H + GY) };
}

const topDir = (p) => (p.includes('/') ? p.split('/')[0] : '(root)');

export default function GraphView({ repoId, onOpen, onExplain }) {
  const [graph, setGraph] = useState(null);
  const [deps, setDeps] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    api(`/repos/${repoId}/graph`).then(setGraph).catch((e) => setError(e.message));
    api(`/repos/${repoId}/dependencies`).then(setDeps).catch(() => {});
  }, [repoId]);

  const view = useMemo(() => (graph ? layout(graph) : null), [graph]);
  const colorOf = useMemo(() => {
    const dirs = [...new Set((graph?.nodes || []).map((n) => topDir(n.path)))].sort();
    return (p) => COLORS[dirs.indexOf(topDir(p)) % COLORS.length];
  }, [graph]);

  if (error) return <p className="error panel">{error}</p>;
  if (!view) return <p className="muted panel">Loading graph…</p>;
  if (view.nodes.length === 0) return <p className="muted panel">No import relationships were found. The graph supports JavaScript, TypeScript and Python imports.</p>;

  const imports = selected ? graph.edges.filter((e) => e.from === selected).map((e) => e.to) : [];
  const importedBy = selected ? graph.edges.filter((e) => e.to === selected).map((e) => e.from) : [];

  return (
    <div className="graph-layout">
      <section className="panel">
        <p className="muted small">Files that import others sit on the left, the files they depend on to the right. Showing the {view.nodes.length} most connected files. Click one for details.</p>
        <div className="graph-scroll">
          <svg width={view.width} height={view.height} role="img" aria-label="Architecture graph of file imports">
            <defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor" /></marker></defs>
            {view.edges.map((e, i) => {
              const a = view.pos.get(e.from), b = view.pos.get(e.to);
              const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2;
              const hot = selected && (e.from === selected || e.to === selected);
              return <path key={i} d={`M${x1} ${y1}C${x1 + GX / 2} ${y1} ${x2 - GX / 2} ${y2} ${x2} ${y2}`} className={hot ? 'edge hot' : 'edge'} markerEnd="url(#arr)" />;
            })}
            {view.nodes.map((n) => {
              const p = view.pos.get(n.id);
              const name = n.path.split('/').pop();
              return (
                <g key={n.id} transform={`translate(${p.x},${p.y})`} className={selected === n.id ? 'gnode on' : 'gnode'} onClick={() => setSelected(n.id)} tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setSelected(n.id)} role="button" aria-label={n.path}>
                  <title>{n.path}</title>
                  <rect width={W} height={H} rx="6" style={{ stroke: colorOf(n.path) }} />
                  <rect width="5" height={H} rx="2" style={{ fill: colorOf(n.path) }} />
                  <text x="14" y={H / 2 + 4}>{name.length > 22 ? `${name.slice(0, 21)}…` : name}</text>
                </g>
              );
            })}
          </svg>
        </div>
        {selected && (
          <div className="graph-detail">
            <code>{selected}</code>
            <div className="row">
              <button className="primary small-btn" onClick={() => onOpen(selected)}>Open file</button>
              <button className="link" onClick={() => onExplain(selected)}>Explain this file</button>
            </div>
            <p className="small"><b>Imports ({imports.length}):</b> {imports.join(', ') || 'none'}</p>
            <p className="small"><b>Imported by ({importedBy.length}):</b> {importedBy.join(', ') || 'none'}</p>
          </div>
        )}
      </section>
      {deps && (
        <section className="panel">
          <h3>Dependencies</h3>
          <h4>External packages</h4>
          <ul className="deps">{deps.external.slice(0, 20).map((d) => <li key={d.name}><code>{d.name}</code><span>{d.count} {d.count === 1 ? 'file' : 'files'}</span></li>)}</ul>
          {deps.external.length === 0 && <p className="muted small">None detected.</p>}
          <h4>Most depended-on files</h4>
          <ul className="deps">{deps.hotspots.slice(0, 10).map((h) => <li key={h.path}><button className="linkish" onClick={() => onOpen(h.path)}><code>{h.path}</code></button><span>{h.importedBy}</span></li>)}</ul>
        </section>
      )}
    </div>
  );
}
