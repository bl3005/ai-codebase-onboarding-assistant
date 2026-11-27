const config = require('../config');
const { fetchJson } = require('../lib/http');
const { HttpError } = require('../lib/errors');

const LOCAL_DIM = 1024;
const STOP = new Set(('the a an and or of to in is are was were be been it its this that these those for on with as at by from how what where when why who which do does did can could should would will '
  + 'i you we they he she me my our your their there here not no yes if then else so than into about over under up down out use used using work works working code file files project app').split(' '));

/** Lowercase identifier words: splits camelCase and snake_case, drops stop words. */
function tokens(text) {
  const raw = text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-z][a-z0-9]+/g) || [];
  return raw.filter((t) => !STOP.has(t));
}

/** Crude stem: the first 4 letters, so authentication / authenticate / auth all meet. */
const stem = (t) => (t.length > 4 ? t.slice(0, 4) : t);

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Feature-hashing embedding: no API key needed. Unigrams plus bigrams, signed buckets, L2-normalised. */
function embedLocal(text) {
  const toks = tokens(text);
  const tf = new Map();
  toks.forEach((t, i) => {
    tf.set(t, (tf.get(t) || 0) + 1);
    if (t.length > 4) tf.set(`~${stem(t)}`, (tf.get(`~${stem(t)}`) || 0) + 0.7);
    if (i > 0) { const bg = `${toks[i - 1]}_${t}`; tf.set(bg, (tf.get(bg) || 0) + 0.5); }
  });
  const v = new Array(LOCAL_DIM).fill(0);
  for (const [t, c] of tf) v[hash(t) % LOCAL_DIM] += (hash(`${t}#`) & 1 ? 1 : -1) * (1 + Math.log(c));
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

async function embedRemote(texts, isQuery) {
  const out = [];
  for (let i = 0; i < texts.length; i += 64) {
    const batch = texts.slice(i, i + 64).map((t) => t.slice(0, 8000));
    let body;
    if (config.embeddingProvider === 'openai') {
      body = await fetchJson('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.embeddingKey}` },
        body: JSON.stringify({ model: config.embeddingModel || 'text-embedding-3-small', input: batch }),
      });
    } else {
      body = await fetchJson('https://api.voyageai.com/v1/embeddings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.embeddingKey}` },
        body: JSON.stringify({ model: config.embeddingModel || 'voyage-code-3', input: batch, input_type: isQuery ? 'query' : 'document' }),
      });
    }
    out.push(...body.data.map((d) => d.embedding));
  }
  return out;
}

async function embedTexts(texts, { isQuery = false } = {}) {
  if (config.embeddingProvider === 'local') return texts.map(embedLocal);
  if (!config.embeddingKey) throw new HttpError(503, 'EMBEDDING_NOT_CONFIGURED', 'EMBEDDING_API_KEY is not set on the server.');
  return embedRemote(texts, isQuery);
}

/** Descriptor stored on the repo so a later provider change is detected. */
const embedderInfo = async () => ({
  provider: config.embeddingProvider + (config.embeddingModel ? `:${config.embeddingModel}` : ''),
  dim: config.embeddingProvider === 'local' ? LOCAL_DIM : (await embedTexts(['dimension probe'], { isQuery: true }))[0].length,
});

module.exports = { embedTexts, embedLocal, embedderInfo, tokens, stem };
