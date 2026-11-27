const fs = require('fs/promises');
const path = require('path');
const config = require('../config');

const IGNORE_DIRS = new Set([
  '.git', 'node_modules', 'dist', 'build', '.next', 'out', 'coverage', '__pycache__',
  '.venv', 'venv', 'vendor', 'target', '.idea', '.vscode', '.cache', '.turbo',
]);
const IGNORE_FILES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'composer.lock', 'poetry.lock', 'Cargo.lock']);
const SECRET_FILE = /(^\.env)|\.pem$|\.key$|\.p12$|\.pfx$|id_rsa|id_ed25519|(^|[._-])secrets?\.(json|ya?ml)$/i;
const NOISE_FILE = /\.min\.(js|css)$|\.map$/i;
const BINARY_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.svg', '.bmp', '.pdf', '.zip', '.gz', '.tar', '.7z',
  '.mp3', '.mp4', '.mov', '.avi', '.woff', '.woff2', '.ttf', '.eot', '.otf', '.exe', '.dll', '.so', '.dylib',
  '.class', '.jar', '.pyc', '.o', '.a', '.bin', '.db', '.sqlite',
]);

const LANGUAGES = {
  '.js': 'JavaScript', '.mjs': 'JavaScript', '.cjs': 'JavaScript', '.jsx': 'JavaScript (React)',
  '.ts': 'TypeScript', '.tsx': 'TypeScript (React)', '.py': 'Python', '.java': 'Java', '.go': 'Go',
  '.rs': 'Rust', '.rb': 'Ruby', '.php': 'PHP', '.cs': 'C#', '.cpp': 'C++', '.cc': 'C++', '.c': 'C',
  '.h': 'C', '.hpp': 'C++', '.kt': 'Kotlin', '.swift': 'Swift', '.html': 'HTML', '.css': 'CSS',
  '.scss': 'SCSS', '.json': 'JSON', '.md': 'Markdown', '.yml': 'YAML', '.yaml': 'YAML', '.sql': 'SQL',
  '.sh': 'Shell', '.vue': 'Vue', '.toml': 'TOML',
};
const BY_NAME = { Dockerfile: 'Dockerfile', Makefile: 'Makefile' };

const detectLanguage = (file) => BY_NAME[path.basename(file)] || LANGUAGES[path.extname(file).toLowerCase()] || 'Other';

/** Recursively scan `root`; returns text files with metadata. Throws if the repo exceeds the file limit. */
async function scanRepository(root) {
  const files = [];

  async function walk(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORE_DIRS.has(entry.name)) await walk(full);
        continue;
      }
      if (!entry.isFile()) continue; // also skips symlinks
      if (IGNORE_FILES.has(entry.name) || SECRET_FILE.test(entry.name) || NOISE_FILE.test(entry.name)) continue;
      if (BINARY_EXT.has(path.extname(entry.name).toLowerCase())) continue;

      const { size } = await fs.stat(full);
      if (size === 0 || size > config.maxFileBytes) continue;
      const buf = await fs.readFile(full);
      if (buf.subarray(0, 8000).includes(0)) continue; // NUL byte means binary

      const content = buf.toString('utf8');
      files.push({
        path: path.relative(root, full).split(path.sep).join('/'),
        language: detectLanguage(entry.name),
        size,
        lines: content.split('\n').length,
        content,
      });
      if (files.length > config.maxFiles) {
        const err = new Error(`Repository has more than ${config.maxFiles} source files.`);
        err.userMessage = err.message;
        throw err;
      }
    }
  }

  await walk(root);
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

module.exports = { scanRepository, detectLanguage };
