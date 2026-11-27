const { execFile } = require('child_process');
const { promisify } = require('util');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const config = require('../config');
const Repository = require('../models/Repository');
const File = require('../models/File');
const Chunk = require('../models/Chunk');
const Graph = require('../models/Graph');
const { scanRepository } = require('./scanner');
const { chunkFile } = require('./chunker');
const { embedTexts, embedderInfo } = require('./embedder');
const { buildGraph } = require('./graphBuilder');

const run = promisify(execFile);
const GITHUB_URL = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;
const running = new Set();

const parseGithubUrl = (url) => {
  const m = GITHUB_URL.exec((url || '').trim());
  return m ? { owner: m[1], name: m[2], cloneUrl: `https://github.com/${m[1]}/${m[2]}.git` } : null;
};

const friendlyError = (err) => {
  if (err.userMessage) return err.userMessage;
  if (err.code === 'ENOENT' && err.syscall?.includes('git')) return 'git is not installed on the server.';
  if (/not found|Authentication|could not read|terminal prompts/i.test(err.message)) return 'Repository not found or not public.';
  if (err.killed) return 'Cloning took too long and was stopped.';
  return `Analysis failed: ${String(err.message).split('\n')[0]}`;
};

async function insertInBatches(Model, docs, size) {
  const out = [];
  for (let i = 0; i < docs.length; i += size) out.push(...(await Model.insertMany(docs.slice(i, i + size), { ordered: false })));
  return out;
}

/** Clone, scan, chunk, embed, graph, save. Runs in the background; the client polls repo.status. */
async function analyzeRepository(repoId) {
  const id = String(repoId);
  if (running.has(id)) return;
  running.add(id);
  const repo = await Repository.findById(repoId);
  const dir = path.join(os.tmpdir(), 'codebase-onboarding', id);
  const stage = async (s) => { repo.stage = s; await repo.save(); };

  try {
    repo.status = 'analyzing';
    repo.error = undefined;
    await stage('cloning');
    await fs.rm(dir, { recursive: true, force: true });
    await run('git', ['clone', '--depth', '1', parseGithubUrl(repo.url).cloneUrl, dir], {
      timeout: 180000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    repo.commitSha = (await run('git', ['-C', dir, 'rev-parse', 'HEAD'])).stdout.trim();

    await stage('scanning');
    const files = await scanRepository(dir);
    if (!files.length) throw Object.assign(new Error('No source files found.'), { userMessage: 'No readable source files were found in this repository.' });
    await Promise.all([File.deleteMany({ repo: repo._id }), Chunk.deleteMany({ repo: repo._id }), Graph.deleteMany({ repo: repo._id })]);
    const fileDocs = await insertInBatches(File, files.map((f) => ({ ...f, repo: repo._id })), 200);
    const idByPath = new Map(fileDocs.map((d) => [d.path, d._id]));

    await stage('chunking');
    const chunks = [];
    for (const f of files) {
      for (const c of chunkFile(f)) chunks.push({ ...c, repo: repo._id, file: idByPath.get(f.path), path: f.path, language: f.language });
    }
    if (chunks.length > config.maxChunks) {
      throw Object.assign(new Error('too many chunks'), { userMessage: `Repository is too large (more than ${config.maxChunks} chunks).` });
    }

    await stage('embedding');
    const vectors = await embedTexts(chunks.map((c) => `${c.path}\n${c.symbol || ''}\n${c.text}`));
    chunks.forEach((c, i) => { c.embedding = vectors[i]; });
    await insertInBatches(Chunk, chunks, 300);
    repo.embedder = await embedderInfo();

    await stage('graph');
    await Graph.create({ repo: repo._id, ...buildGraph(files) });

    const languages = {};
    let totalLines = 0;
    for (const f of files) { languages[f.language] = (languages[f.language] || 0) + f.lines; totalLines += f.lines; }
    repo.stats = { fileCount: files.length, chunkCount: chunks.length, totalLines, languages };
    repo.status = 'ready';
    repo.stage = undefined;
    repo.analyzedAt = new Date();
  } catch (err) {
    repo.status = 'failed';
    repo.stage = undefined;
    repo.error = friendlyError(err);
    if (!err.userMessage) console.error('Indexing failed:', err.message);
  } finally {
    running.delete(id);
    await repo.save();
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/** After a crash or restart, repos stuck mid-analysis would spin forever in the UI. */
async function failInterruptedRepos() {
  await Repository.updateMany(
    { status: { $in: ['pending', 'analyzing'] } },
    { status: 'failed', stage: null, error: 'The server restarted during analysis. Click Re-analyze.' },
  );
}

module.exports = { analyzeRepository, parseGithubUrl, failInterruptedRepos };
