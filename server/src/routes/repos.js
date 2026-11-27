const router = require('express').Router();
const requireAuth = require('../middleware/auth');
const Repository = require('../models/Repository');
const File = require('../models/File');
const Chunk = require('../models/Chunk');
const Graph = require('../models/Graph');
const Conversation = require('../models/Conversation');
const { analyzeRepository, parseGithubUrl } = require('../services/indexer');
const { HttpError, asyncHandler } = require('../lib/errors');

router.use(requireAuth);

async function ownRepo(req) {
  const repo = await Repository.findOne({ _id: req.params.id, user: req.userId });
  if (!repo) throw new HttpError(404, 'REPO_NOT_FOUND', 'Repository not found.');
  return repo;
}

router.get('/', asyncHandler(async (req, res) => {
  res.json(await Repository.find({ user: req.userId }).sort('-createdAt'));
}));

router.post('/', asyncHandler(async (req, res) => {
  const parsed = parseGithubUrl(req.body.url);
  if (!parsed) throw new HttpError(400, 'INVALID_URL', 'Enter a GitHub URL like https://github.com/owner/repo.');
  const repo = await Repository.create({ user: req.userId, url: req.body.url.trim(), name: `${parsed.owner}/${parsed.name}` });
  analyzeRepository(repo._id); // background job; the client polls for status
  res.status(201).json(repo);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const repo = await ownRepo(req);
  const files = await File.find({ repo: repo._id }).select('path language lines size').sort('path');
  res.json({ repo, files });
}));

router.post('/:id/analyze', asyncHandler(async (req, res) => {
  const repo = await ownRepo(req);
  if (repo.status === 'analyzing') throw new HttpError(409, 'ALREADY_ANALYZING', 'Analysis is already running.');
  repo.status = 'pending';
  repo.error = undefined;
  await repo.save();
  analyzeRepository(repo._id);
  res.status(202).json({ ok: true });
}));

router.get('/:id/files/content', asyncHandler(async (req, res) => {
  const repo = await ownRepo(req);
  const file = await File.findOne({ repo: repo._id, path: String(req.query.path || '') });
  if (!file) throw new HttpError(404, 'FILE_NOT_FOUND', 'File not found in this repository.');
  res.json({ path: file.path, language: file.language, lines: file.lines, content: file.content });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const repo = await ownRepo(req);
  await Promise.all([
    File.deleteMany({ repo: repo._id }), Chunk.deleteMany({ repo: repo._id }),
    Graph.deleteMany({ repo: repo._id }), Conversation.deleteMany({ repo: repo._id }),
  ]);
  await repo.deleteOne();
  res.json({ ok: true });
}));

module.exports = { router, ownRepo };
