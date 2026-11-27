require("dotenv").config({
  path: require("path").resolve(__dirname, "../.env"),
});
console.log("Working directory:", process.cwd());
console.log("MONGO_URI loaded:", Boolean(process.env.MONGO_URI));
console.log("MongoDB scheme:", process.env.MONGO_URI?.split(":")[0]);
const num = (v, d) =>
  v === undefined || v === "" || Number.isNaN(Number(v)) ? d : Number(v);

module.exports = {
  port: num(process.env.PORT, 5000),
  mongoUri: process.env.MONGO_URI || "",
  jwtSecret: process.env.JWT_SECRET || "dev-only-secret-change-me",
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  groqKey: process.env.GROQ_API_KEY || "",
  // Legacy alias kept for reference — no longer used
  anthropicKey: process.env.GROQ_API_KEY || process.env.ANTHROPIC_API_KEY || "",
  llmModel: process.env.LLM_MODEL || "llama-3.3-70b-versatile",
  embeddingProvider: (process.env.EMBEDDING_PROVIDER || "local").toLowerCase(), // local | openai | voyage
  embeddingModel: process.env.EMBEDDING_MODEL || "",
  embeddingKey: process.env.EMBEDDING_API_KEY || "",
  vectorSearch: (process.env.VECTOR_SEARCH || "memory").toLowerCase(), // memory | atlas
  vectorIndex: process.env.VECTOR_INDEX || "chunk_vector_idx",
  topK: num(process.env.TOP_K, 8),
  chunkMin: 40,
  chunkMax: 120,
  chunkHard: 150,
  maxFiles: num(process.env.MAX_FILES, 5000),
  maxFileBytes: 500 * 1024,
  maxChunks: 20000,
  contextChars: 24000, // about 6,000 tokens of retrieved code per question
};
