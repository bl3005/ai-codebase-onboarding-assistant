const File = require('../models/File');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function findUsages(repoId, symbol, limit = 300) {
  const word = new RegExp(`(?<![\\w$])${escapeRe(symbol)}(?![\\w$])`);
  const def = new RegExp(`\\b(function\\*?|class|def|const|let|var|func|fn|interface|type|enum)\\s+${escapeRe(symbol)}\\b|(?<![\\w$])${escapeRe(symbol)}\\s*[:=]\\s*(async\\s*)?(function\\b|\\(|[\\w$]+\\s*=>)`);
  const results = [];
  for await (const file of File.find({ repo: repoId }).select('path content').lean().cursor()) {
    const lines = file.content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (word.test(lines[i])) {
        results.push({ path: file.path, line: i + 1, snippet: lines[i].trim().slice(0, 200), isDefinition: def.test(lines[i]) && !/require\(|^\s*import\b/.test(lines[i]) });
        if (results.length >= limit) return sort(results);
      }
    }
  }
  return sort(results);
}
const isDoc = (p) => /\.mdx?$/i.test(p);
const sort = (r) => r.sort((a, b) => Number(b.isDefinition) - Number(a.isDefinition) || Number(isDoc(a.path)) - Number(isDoc(b.path)) || a.path.localeCompare(b.path) || a.line - b.line);

module.exports = { findUsages };
