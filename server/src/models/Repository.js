const { Schema, model } = require('mongoose');
module.exports = model('Repository', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  url: { type: String, required: true },
  name: { type: String, required: true },
  commitSha: String,
  status: { type: String, enum: ['pending', 'analyzing', 'ready', 'failed'], default: 'pending' },
  stage: String, // cloning | scanning | chunking | embedding | graph
  error: String,
  embedder: { provider: String, dim: Number },
  stats: {
    fileCount: { type: Number, default: 0 },
    chunkCount: { type: Number, default: 0 },
    totalLines: { type: Number, default: 0 },
    languages: { type: Map, of: Number, default: {} },
  },
  analyzedAt: Date,
}, { timestamps: true }));
