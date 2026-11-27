const path = require('path').posix;

const JS_LANGS = new Set(['JavaScript', 'JavaScript (React)', 'TypeScript', 'TypeScript (React)', 'Vue']);
const JS_IMPORT = /(?:import\s+(?:[^'"`]*?\s+from\s+)?|export\s+[^'"`]*?\s+from\s+|require\(\s*|import\(\s*)['"`]([^'"`]+)['"`]/g;
const PY_IMPORT = /^\s*(?:from\s+([.\w]+)\s+import|import\s+([\w.]+))/gm;
const JS_EXT = ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.vue', '.json'];
const BUILTIN = new Set(['fs', 'path', 'os', 'http', 'https', 'crypto', 'util', 'url', 'stream', 'events', 'child_process', 'zlib', 'net', 'assert', 'buffer', 'querystring', 'readline', 'tls', 'dns', 'cluster', 'worker_threads', 'perf_hooks']);

const packageName = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);

function resolveJs(fromFile, spec, fileSet) {
  const base = path.normalize(path.join(path.dirname(fromFile), spec));
  const candidates = [base, ...JS_EXT.map((e) => base + e), ...JS_EXT.map((e) => `${base}/index${e}`)];
  return candidates.find((c) => fileSet.has(c)) || null;
}

function resolvePy(spec, fromFile, files) {
  const dots = spec.match(/^\.+/)?.[0].length || 0;
  const rel = spec.slice(dots).replace(/\./g, '/');
  const bases = dots ? [path.join(path.dirname(fromFile), ...Array(dots - 1).fill('..'), rel)] : [rel];
  for (const b of bases) {
    for (const cand of [`${b}.py`, `${b}/__init__.py`]) {
      if (files.has(cand)) return cand;
      const suffix = [...files].find((f) => f.endsWith(`/${cand}`));
      if (!dots && suffix) return suffix;
    }
  }
  return null;
}

/** Build file nodes, import edges and external package usage from scanned files. */
function buildGraph(files) {
  const fileSet = new Set(files.map((f) => f.path));
  const nodes = files.map((f) => ({ id: f.path, path: f.path, language: f.language, loc: f.lines }));
  const edges = [];
  const edgeKeys = new Set();
  const external = new Map();

  const addEdge = (from, to, kind) => {
    const key = `${from}>${to}`;
    if (from !== to && !edgeKeys.has(key)) { edgeKeys.add(key); edges.push({ from, to, kind }); }
  };
  const addExternal = (name, from) => {
    if (!external.has(name)) external.set(name, new Set());
    external.get(name).add(from);
  };

  for (const f of files) {
    if (JS_LANGS.has(f.language)) {
      for (const m of f.content.matchAll(JS_IMPORT)) {
        const spec = m[1];
        if (spec.startsWith('.')) {
          const target = resolveJs(f.path, spec, fileSet);
          if (target) addEdge(f.path, target, 'import');
        } else if (!spec.startsWith('node:') && !BUILTIN.has(spec.split('/')[0]) && !spec.startsWith('@/') && !spec.startsWith('~')) {
          addExternal(packageName(spec), f.path);
        }
      }
    } else if (f.language === 'Python') {
      for (const m of f.content.matchAll(PY_IMPORT)) {
        const spec = m[1] || m[2];
        const target = resolvePy(spec, f.path, fileSet);
        if (target) addEdge(f.path, target, 'import');
        else if (!spec.startsWith('.')) addExternal(spec.split('.')[0], f.path);
      }
    }
  }

  const externalDeps = [...external].map(([name, set]) => ({ name, usedBy: [...set].sort() })).sort((a, b) => b.usedBy.length - a.usedBy.length);
  return { nodes, edges, externalDeps };
}
module.exports = { buildGraph };
