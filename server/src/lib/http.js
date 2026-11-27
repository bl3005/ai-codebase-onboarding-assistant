const { HttpError } = require('./errors');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** fetch + JSON with timeout and retry on 429 / 5xx. Failures become 502 UPSTREAM_ERROR. */
async function fetchJson(url, options = {}, { retries = 2, timeoutMs = 90000 } = {}) {
  let lastMessage = 'Upstream request failed.';
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
      const body = await res.json().catch(() => ({}));
      if (res.ok) return body;
      lastMessage = body?.error?.message || body?.detail || `Upstream returned ${res.status}.`;
      if (res.status !== 429 && res.status < 500) break;
    } catch (err) {
      lastMessage = err.name === 'TimeoutError' ? 'Upstream request timed out.' : err.message;
    }
    if (attempt < retries) await sleep(800 * 2 ** attempt);
  }
  throw new HttpError(502, 'UPSTREAM_ERROR', lastMessage);
}
module.exports = { fetchJson };
