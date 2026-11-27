const RE = /\[([^\[\]\n]+?):(\d+)(?:\s*-\s*(\d+))?\]/g;

/**
 * Keep only citations that overlap a chunk the model was actually given.
 * Invalid ones are removed from the text; valid ones are normalised to [path:start-end].
 */
function validateCitations(answer, chunks) {
  const sources = [];
  const seen = new Set();
  const text = answer.replace(RE, (_m, rawPath, a, b) => {
    const p = rawPath.trim();
    const start = Number(a);
    const end = b ? Number(b) : start;
    const hit = chunks.find((c) => c.path === p && start <= c.endLine && end >= c.startLine);
    if (!hit) return '';
    const s = Math.max(start, hit.startLine);
    const e = Math.min(Math.max(end, start), hit.endLine);
    const key = `${p}:${s}-${e}`;
    if (!seen.has(key)) { seen.add(key); sources.push({ path: p, startLine: s, endLine: e }); }
    return `[${key}]`;
  });
  return { text: text.replace(/[ \t]{2,}/g, ' ').replace(/\s+([.,;:])/g, '$1'), sources };
}
module.exports = { validateCitations };
