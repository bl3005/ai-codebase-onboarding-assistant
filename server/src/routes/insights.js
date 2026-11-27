const router = require('express').Router();
const requireAuth = require('../middleware/auth');
const rateLimit = require('../middleware/rateLimit');
const File = require('../models/File');
const Chunk = require('../models/Chunk');
const Graph = require('../models/Graph');
const { ownRepo } = require('./repos');
const { retrieve } = require('../services/retriever');
const { buildExplain, buildDebug } = require('../services/promptBuilder');
const { complete } = require('../services/llm');
const { validateCitations } = require('../services/citations');
const { findUsages } = require('../services/usageFinder');
const { HttpError, asyncHandler } = require('../lib/errors');

router.use(requireAuth);
const limiter = rateLimit({ windowMs: 60 * 1000, max: 20, key: (req) => req.userId });

const readyRepo = async (req) => {
  const repo = await ownRepo(req);
  if (repo.status !== 'ready') throw new HttpError(422, 'REPO_NOT_READY', 'This repository has not finished analyzing yet.');
  return repo;
};
const getGraph = async (repo) => {
  const graph = await Graph.findOne({ repo: repo._id }).lean();
  if (!graph) throw new HttpError(404, 'GRAPH_NOT_FOUND', 'No graph yet. Re-analyze the repository.');
  return graph;
};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/:id/graph', asyncHandler(async (req, res) => {
  const { nodes, edges } = await getGraph(await readyRepo(req));
  res.json({ nodes, edges });
}));

router.get('/:id/dependencies', asyncHandler(async (req, res) => {
  const graph = await getGraph(await readyRepo(req));
  const importedBy = new Map();
  for (const e of graph.edges) importedBy.set(e.to, (importedBy.get(e.to) || 0) + 1);
  res.json({
    external: graph.externalDeps.map((d) => ({ name: d.name, count: d.usedBy.length, files: d.usedBy.slice(0, 20) })),
    hotspots: [...importedBy].map(([path, count]) => ({ path, importedBy: count })).sort((a, b) => b.importedBy - a.importedBy).slice(0, 15),
  });
}));

router.get('/:id/usages', asyncHandler(async (req, res) => {
  const repo = await readyRepo(req);
  const symbol = String(req.query.symbol || '').trim();
  if (!/^[\w$.]{1,100}$/.test(symbol)) throw new HttpError(400, 'INVALID_SYMBOL', 'Enter a function, class or variable name.');
  res.json({ symbol, results: await findUsages(repo._id, symbol) });
}));

router.post('/:id/explain', limiter, asyncHandler(async (req, res) => {
  const repo = await readyRepo(req);
  const file = await File.findOne({ repo: repo._id, path: String(req.body.path || '') });
  if (!file) throw new HttpError(404, 'FILE_NOT_FOUND', 'File not found in this repository.');
  const graph = await getGraph(repo);
  const imports = graph.edges.filter((e) => e.from === file.path).map((e) => e.to);
  const importedBy = graph.edges.filter((e) => e.to === file.path).map((e) => e.from);
  const numbered = file.content.split('\n').slice(0, 1200).map((l, i) => `${i + 1}: ${l}`).join('\n');
  const { system, messages } = buildExplain(file, numbered, imports.slice(0, 15), importedBy.slice(0, 15));
  const raw = await complete({ system, messages, maxTokens: 1800 });
  const { text, sources } = validateCitations(raw, [{ path: file.path, startLine: 1, endLine: Math.min(file.lines, 1200) }]);
  res.json({ explanation: text, sources, imports, importedBy });
}));

router.post('/:id/debug', limiter, asyncHandler(async (req, res) => {
  const repo = await readyRepo(req);
  const errorText = String(req.body.errorText || '').trim().slice(0, 4000);
  if (!errorText) throw new HttpError(400, 'INVALID_INPUT', 'Paste the error message or stack trace.');
  const chunks = await retrieve(repo, errorText.slice(0, 1500));

  // Stack traces name exact files and lines: pull the chunks that cover them to the front.
  const pinned = [];
  for (const m of errorText.matchAll(/([\w./\\-]+\.(?:js|jsx|ts|tsx|mjs|py|java|go|rb|php|cs)):(\d+)/g)) {
    const chunk = await Chunk.findOne({
      repo: repo._id, path: new RegExp(`${escapeRe(m[1].replace(/\\/g, '/'))}$`),
      startLine: { $lte: Number(m[2]) }, endLine: { $gte: Number(m[2]) },
    }).select('path startLine endLine symbol kind text').lean();
    if (chunk && ![...pinned, ...chunks].some((c) => c.path === chunk.path && c.startLine === chunk.startLine)) pinned.push(chunk);
    if (pinned.length >= 4) break;
  }
  const context = [...pinned, ...chunks];
  const { system, messages } = buildDebug(errorText, context);
  const { text, sources } = validateCitations(await complete({ system, messages, maxTokens: 1800 }), context);
  res.json({ diagnosis: text, sources });
}));

module.exports = router;
