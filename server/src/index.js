const express = require('express');
const cors = require('cors');
const config = require('./config');
const { connect } = require('./db');
const errorHandler = require('./middleware/errorHandler');
const { failInterruptedRepos } = require('./services/indexer');

const app = express();
app.use(cors({ origin: config.clientOrigin }));
app.use(express.json({ limit: '200kb' }));

app.get('/api/health', (_req, res) => res.json({
  ok: true, llm: Boolean(config.groqKey), embeddings: config.embeddingProvider, vectorSearch: config.vectorSearch,
}));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/repos', require('./routes/repos').router);
app.use('/api/repos', require('./routes/chat'));
app.use('/api/repos', require('./routes/insights'));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Route not found.', code: 'NOT_FOUND' }));
app.use(errorHandler);

async function main() {
  if (config.jwtSecret === 'dev-only-secret-change-me') console.warn('Warning: JWT_SECRET is not set. Using an insecure development secret.');
  if (!config.groqKey) console.warn('Warning: GROQ_API_KEY is not set. Chat will return retrieved code only.');
  await connect();
  await failInterruptedRepos();
  app.listen(config.port, () => console.log(`API ready on http://localhost:${config.port}`));
}

if (require.main === module) main().catch((err) => { console.error(err.message); process.exit(1); });
module.exports = app;
