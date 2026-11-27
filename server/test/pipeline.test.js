const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { scanRepository } = require('../src/services/scanner');
const { chunkFile } = require('../src/services/chunker');
const { embedLocal } = require('../src/services/embedder');
const { buildGraph } = require('../src/services/graphBuilder');
const { validateCitations } = require('../src/services/citations');
const { recentHistory } = require('../src/services/promptBuilder');
const { dedupe } = require('../src/services/retriever');

const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

test('scanner ignores .git, node_modules, .env, binaries, lockfiles and minified files', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-'));
  const w = (p, c) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), c); };
  w('src/a.js', 'const a = 1;');
  w('README.md', '# hi');
  w('.env', 'SECRET=1');
  w('.env.production', 'SECRET=2');
  w('node_modules/x/i.js', 'x');
  w('.git/config', 'x');
  w('package-lock.json', '{}');
  w('dist/app.min.js', 'x');
  w('key.pem', 'x');
  fs.writeFileSync(path.join(root, 'logo.bin'), Buffer.from([1, 2, 0, 0, 3]));
  const files = await scanRepository(root);
  assert.deepStrictEqual(files.map((f) => f.path), ['README.md', 'src/a.js']);
  assert.strictEqual(files[1].language, 'JavaScript');
});

test('chunker: small file is one chunk; large file chunks cover every line within size limits', () => {
  assert.strictEqual(chunkFile({ content: 'a\nb\nc', language: 'JavaScript' }).length, 1);
  let src = '';
  for (let i = 0; i < 12; i++) {
    src += `function handler${i}(req, res) {\n${Array.from({ length: 30 }, (_, j) => `  const v${j} = ${j};`).join('\n')}\n}\n\n`;
  }
  const chunks = chunkFile({ content: src, language: 'JavaScript' });
  assert.ok(chunks.length > 2);
  const total = src.split('\n').length;
  const covered = new Set();
  for (const c of chunks) {
    assert.ok(c.endLine - c.startLine + 1 <= 150, 'chunk too large');
    for (let l = c.startLine; l <= c.endLine; l++) covered.add(l);
  }
  for (let l = 1; l <= total; l++) if (src.split('\n')[l - 1].trim()) assert.ok(covered.has(l), `line ${l} not covered`);
  assert.ok(chunks.every((c) => c.symbol && c.symbol.startsWith('handler')));
});

test('chunker: a 400-line block with no boundaries is split with overlap', () => {
  const content = Array.from({ length: 400 }, (_, i) => `line ${i}`).join('\n');
  const chunks = chunkFile({ content, language: 'Other' });
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((c) => c.endLine - c.startLine + 1 <= 150));
  assert.ok(chunks[1].startLine <= chunks[0].endLine, 'expected overlap');
});

test('local embeddings rank an auth chunk above an unrelated one for an auth question', () => {
  const auth = embedLocal('routes/auth.js\nlogin\nasync function login(req, res) { const user = await User.findOne({ email }); bcrypt.compare(password, user.passwordHash); jwt.sign({ id: user._id }) }');
  const css = embedLocal('styles.css\n.button { color: red; padding: 4px; margin: 2px; border-radius: 4px } .card { display: flex }');
  const q = embedLocal('How does authentication and login work with password and jwt?');
  assert.ok(dot(q, auth) > dot(q, css) + 0.1);
  assert.ok(Math.abs(dot(auth, auth) - 1) < 1e-9);
});

test('graph builder resolves relative imports, index files, python imports and external packages', () => {
  const f = (p, language, content) => ({ path: p, language, content, lines: content.split('\n').length });
  const g = buildGraph([
    f('src/index.js', 'JavaScript', "const express = require('express');\nconst r = require('./routes/auth');\nimport db from './db';\nimport fs from 'fs';"),
    f('src/routes/auth.js', 'JavaScript', "import jwt from 'jsonwebtoken';\nimport { User } from '../models';"),
    f('src/models/index.js', 'JavaScript', 'export const User = 1;'),
    f('src/db.js', 'JavaScript', 'module.exports = {};'),
    f('app/main.py', 'Python', 'import requests\nfrom app.utils import helper\nfrom . import x'),
    f('app/utils.py', 'Python', 'def helper(): pass'),
  ]);
  const has = (a, b) => g.edges.some((e) => e.from === a && e.to === b);
  assert.ok(has('src/index.js', 'src/routes/auth.js'));
  assert.ok(has('src/index.js', 'src/db.js'));
  assert.ok(has('src/routes/auth.js', 'src/models/index.js'));
  assert.ok(has('app/main.py', 'app/utils.py'));
  const ext = g.externalDeps.map((d) => d.name);
  assert.ok(ext.includes('express') && ext.includes('jsonwebtoken') && ext.includes('requests'));
  assert.ok(!ext.includes('fs'));
});

test('citations: keeps valid, clips ranges, removes invented ones', () => {
  const chunks = [{ path: 'src/auth.js', startLine: 10, endLine: 40 }];
  const { text, sources } = validateCitations(
    'Login is checked here [src/auth.js:12-30] and also [src/auth.js:5-50] but not [src/fake.js:1-9] or [src/auth.js:200-210].', chunks);
  assert.deepStrictEqual(sources, [{ path: 'src/auth.js', startLine: 12, endLine: 30 }, { path: 'src/auth.js', startLine: 10, endLine: 40 }]);
  assert.ok(!text.includes('fake.js') && !text.includes('200-210'));
});

test('history keeps alternating turns that start with a user message', () => {
  const h = recentHistory([{ role: 'assistant', content: 'x' }, { role: 'user', content: 'q1' }, { role: 'assistant', content: 'a1' }, { role: 'user', content: 'q2' }]);
  assert.deepStrictEqual(h.map((m) => m.role), ['user', 'assistant']);
});

test('dedupe drops overlapping chunks from the same file', () => {
  const out = dedupe([{ path: 'a', startLine: 1, endLine: 50 }, { path: 'a', startLine: 40, endLine: 90 }, { path: 'b', startLine: 1, endLine: 5 }]);
  assert.strictEqual(out.length, 2);
});
