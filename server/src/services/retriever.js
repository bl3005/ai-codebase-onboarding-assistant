const config = require('../config');
const Chunk = require('../models/Chunk');
const { embedTexts, embedderInfo, tokens, stem } = require('./embedder');
const { HttpError } = require('../lib/errors');

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const TEST_PATH = /(^|\/)(tests?|__tests__|spec|e2e)\/|\.(test|spec)\.[a-z]+$/i;
const NON_CODE = new Set(['Markdown', 'JSON', 'YAML', 'TOML', 'Other', 'Dockerfile', 'Makefile', 'HTML']);

/**
 * Hybrid ranking used when VECTOR_SEARCH=memory: vector similarity plus BM25 keyword score
 * (stemmed, with path and symbol names weighted up). Docs and config files are down-weighted.
 */
function rankMemory(chunks, qvec, question, k) {
  const qStems = [...new Set(tokens(question).map(stem))];
  const asksAboutTests = /\b(tests?|testing|spec|jest|mocha|pytest)\b/i.test(question);
  const docs = chunks.map((c) => {
    const pathWords = tokens(`${c.path} ${c.symbol || ''}`).map(stem);
    const words = [...pathWords, ...pathWords, ...pathWords, ...tokens(c.text).map(stem)];
    const tf = new Map();
    for (const w of words) tf.set(w, (tf.get(w) || 0) + 1);
    return { tf, len: words.length, pathSet: new Set(pathWords) };
  });
  const N = chunks.length;
  const avgLen = docs.reduce((s, d) => s + d.len, 0) / (N || 1) || 1;
  const idf = new Map(qStems.map((w) => {
    const df = docs.filter((d) => d.tf.has(w)).length;
    return [w, Math.log(1 + (N - df + 0.5) / (df + 0.5))];
  }));
  const scored = chunks.map((c, i) => {
    const d = docs[i];
    let bm25 = 0;
    for (const w of qStems) {
      const f = d.tf.get(w) || 0;
      if (f) bm25 += idf.get(w) * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.len / avgLen))));
    }
    const pathHit = qStems.some((w) => d.pathSet.has(w));
    return { c, cos: Math.max(0, dot(qvec, c.embedding)), bm25, penalty: (NON_CODE.has(c.language) && !pathHit ? 0.7 : 1) * (TEST_PATH.test(c.path) && !asksAboutTests ? 0.75 : 1) };
  });
  const maxCos = Math.max(...scored.map((s) => s.cos), 1e-9);
  const maxBm = Math.max(...scored.map((s) => s.bm25), 1e-9);
  return scored
    .map(({ c, cos, bm25, penalty }) => {
      const { embedding, ...rest } = c;
      return { ...rest, score: (0.4 * (cos / maxCos) + 0.6 * (bm25 / maxBm)) * penalty };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, k * 2);
}

/** Drop chunks that overlap a higher-ranked chunk from the same file. */
function dedupe(chunks) {
  const kept = [];
  for (const c of chunks) {
    if (!kept.some((k) => k.path === c.path && c.startLine <= k.endLine && c.endLine >= k.startLine)) kept.push(c);
  }
  return kept;
}

/** Stay inside the prompt budget (about 6,000 tokens), then order by file and line for readability. */
function capContext(chunks) {
  const out = [];
  let used = 0;
  for (const c of chunks) {
    if (used + c.text.length > config.contextChars && out.length) break;
    out.push(c);
    used += c.text.length;
  }
  return out.sort((a, b) => a.path.localeCompare(b.path) || a.startLine - b.startLine);
}

async function retrieve(repo, question, k = config.topK) {
  const info = await embedderInfo();
  if (repo.embedder?.provider && (repo.embedder.provider !== info.provider || repo.embedder.dim !== info.dim)) {
    throw new HttpError(409, 'REINDEX_REQUIRED', 'The embedding settings changed since this repository was indexed. Click Re-analyze.');
  }
  const [qvec] = await embedTexts([question], { isQuery: true });
  let ranked;

  if (config.vectorSearch === 'atlas') {
    ranked = await Chunk.aggregate([
      { $vectorSearch: { index: config.vectorIndex, path: 'embedding', queryVector: qvec, numCandidates: 100, limit: k * 2, filter: { repo: repo._id } } },
      { $project: { path: 1, language: 1, startLine: 1, endLine: 1, symbol: 1, kind: 1, text: 1, score: { $meta: 'vectorSearchScore' } } },
    ]);
  } else {
    const all = await Chunk.find({ repo: repo._id }).select('+embedding path language startLine endLine symbol kind text').lean();
    ranked = rankMemory(all, qvec, question, k);
  }
  if (config.vectorSearch === 'atlas') ranked = ranked.map((c) => ({ ...c, score: c.score * (NON_CODE.has(c.language) ? 0.8 : 1) })).sort((a, b) => b.score - a.score);
  return capContext(dedupe(ranked).slice(0, k));
}

module.exports = { retrieve, dedupe, capContext, rankMemory };
