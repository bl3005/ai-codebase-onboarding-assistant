const router = require('express').Router();
const requireAuth = require('../middleware/auth');
const rateLimit = require('../middleware/rateLimit');
const Conversation = require('../models/Conversation');
const { ownRepo } = require('./repos');
const { retrieve } = require('../services/retriever');
const { buildChat } = require('../services/promptBuilder');
const { complete, llmConfigured } = require('../services/llm');
const { validateCitations } = require('../services/citations');
const { HttpError, asyncHandler } = require('../lib/errors');

router.use(requireAuth);
const limiter = rateLimit({ windowMs: 60 * 1000, max: 20, key: (req) => req.userId });

const toSource = (c) => ({ path: c.path, startLine: c.startLine, endLine: c.endLine });

function requireReady(repo) {
  if (repo.status !== 'ready') throw new HttpError(422, 'REPO_NOT_READY', 'This repository has not finished analyzing yet.');
}

router.post('/:id/chat', limiter, asyncHandler(async (req, res) => {
  const repo = await ownRepo(req);
  requireReady(repo);
  const question = String(req.body.question || '').trim();
  if (!question || question.length > 2000) throw new HttpError(400, 'INVALID_QUESTION', 'Ask a question of up to 2000 characters.');

  let convo = null;
  if (req.body.conversationId) {
    convo = await Conversation.findOne({ _id: req.body.conversationId, user: req.userId, repo: repo._id });
    if (!convo) throw new HttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
  }

  const chunks = await retrieve(repo, question);
  let answer;
  let sources;
  if (!chunks.length) {
    answer = 'No indexed code matched this question.';
    sources = [];
  } else if (!llmConfigured()) {
    // Works without a key so retrieval can be checked on its own.
    answer = 'ANTHROPIC_API_KEY is not set on the server, so no written answer was generated. These are the most relevant code sections found.';
    sources = [...chunks].sort((a, b) => b.score - a.score).slice(0, 5).map(toSource);
  } else {
    const { system, messages } = buildChat(question, chunks, convo?.messages);
    ({ text: answer, sources } = validateCitations(await complete({ system, messages }), chunks));
  }

  if (!convo) convo = new Conversation({ user: req.userId, repo: repo._id, title: question.slice(0, 60), messages: [] });
  convo.messages.push({ role: 'user', content: question }, { role: 'assistant', content: answer, sources });
  await convo.save();
  res.json({ conversationId: convo._id, answer, sources });
}));

router.get('/:id/conversations', asyncHandler(async (req, res) => {
  const repo = await ownRepo(req);
  res.json(await Conversation.find({ user: req.userId, repo: repo._id }).select('title updatedAt').sort('-updatedAt').limit(100));
}));

router.get('/:id/conversations/:cid', asyncHandler(async (req, res) => {
  const repo = await ownRepo(req);
  const convo = await Conversation.findOne({ _id: req.params.cid, user: req.userId, repo: repo._id });
  if (!convo) throw new HttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
  res.json(convo);
}));

router.delete('/:id/conversations/:cid', asyncHandler(async (req, res) => {
  const repo = await ownRepo(req);
  await Conversation.deleteOne({ _id: req.params.cid, user: req.userId, repo: repo._id });
  res.json({ ok: true });
}));

module.exports = router;
