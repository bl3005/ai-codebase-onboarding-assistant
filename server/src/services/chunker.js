const config = require('../config');

const MIN = config.chunkMin;
const MAX = config.chunkMax;
const HARD = config.chunkHard;
const OVERLAP = 10;
const SMALL_FILE = 60;

const JS = /^(export\s+)?(default\s+)?(async\s+)?(function\*?|class)\s+\w+|^(export\s+)?(const|let|var)\s+[\w$]+\s*=\s*(async\s*)?(\(|function\b|[\w$]+\s*=>)|^(router|app)\.(get|post|put|patch|delete|use)\(|^module\.exports|^exports\.\w+\s*=|^(export\s+)?(interface|type|enum)\s+\w+/;
const PY = /^(@\w+|(async\s+)?def\s+\w+|class\s+\w+)/;
const CLIKE = /^\s{0,4}((public|private|protected|internal|static|abstract|final|async|override|export|pub)\s+)*(class|interface|enum|struct|func|fn|def|impl|trait|function|type)\b/;
const MD = /^#{1,3}\s/;
const CSS = /^[^\s}/@][^{]*\{\s*$|^@media[^{]*\{\s*$/;

function boundaryFor(language) {
  switch (language) {
    case 'JavaScript': case 'JavaScript (React)': case 'TypeScript': case 'TypeScript (React)': case 'Vue': return JS;
    case 'Python': return PY;
    case 'Markdown': return MD;
    case 'CSS': case 'SCSS': return CSS;
    case 'JSON': case 'YAML': case 'TOML': case 'HTML': case 'SQL': case 'Shell': case 'Other': case 'Dockerfile': case 'Makefile': return null;
    default: return CLIKE;
  }
}

const SYMBOL = /(?:function\*?|class|def|func|fn|struct|interface|enum|type|trait)\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=|^(?:router|app)\.(\w+)\(\s*['"`]([^'"`]+)/;

function symbolOf(line) {
  const m = SYMBOL.exec(line.trim());
  if (!m) return null;
  if (m[3]) return `${m[3].toUpperCase()} ${m[4]}`;
  return m[1] || m[2];
}

/** Split one file into chunks that carry 1-based start and end lines. */
function chunkFile({ content, language }) {
  const lines = content.split('\n');
  const re = boundaryFor(language);

  function make(s, e) {
    const text = lines.slice(s, e).join('\n');
    if (!text.trim()) return null;
    let symbol = null;
    let symbolLine = '';
    for (let i = s; i < Math.min(e, s + 25) && !symbol; i++) {
      symbol = symbolOf(lines[i]);
      if (symbol) symbolLine = lines[i];
    }
    const kind = language === 'Markdown' ? 'doc' : symbol ? (/\bclass\b/.test(symbolLine) ? 'class' : 'function') : 'block';
    return { startLine: s + 1, endLine: e, text, symbol, kind };
  }

  if (lines.length <= SMALL_FILE) return [make(0, lines.length)].filter(Boolean);

  const cuts = [0];
  if (re) lines.forEach((l, i) => { if (i > 0 && re.test(l)) cuts.push(i); });
  const segments = cuts.map((s, i) => [s, i + 1 < cuts.length ? cuts[i + 1] : lines.length]);

  // Merge small neighbours so chunks land between MIN and MAX lines where possible.
  const merged = [];
  for (const seg of segments) {
    const last = merged[merged.length - 1];
    if (last) {
      const lastLen = last[1] - last[0];
      const curLen = seg[1] - seg[0];
      if (seg[1] - last[0] <= MAX && (lastLen < MIN || curLen < MIN)) { last[1] = seg[1]; continue; }
    }
    merged.push([...seg]);
  }

  function splitLarge(s, e) {
    const out = [];
    let start = s;
    while (e - start > HARD) {
      let cut = -1;
      for (let i = Math.min(start + MAX, e - 1); i > start + MIN; i--) {
        if (lines[i].trim() === '') { cut = i; break; }
      }
      if (cut < 0) cut = start + MAX;
      out.push([start, cut]);
      start = cut - OVERLAP;
    }
    out.push([start, e]);
    return out;
  }

  return merged.flatMap(([s, e]) => (e - s > HARD ? splitLarge(s, e) : [[s, e]])).map(([s, e]) => make(s, e)).filter(Boolean);
}

module.exports = { chunkFile };
