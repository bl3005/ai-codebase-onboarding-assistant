const { Schema, model } = require('mongoose');
const schema = new Schema({
  repo: { type: Schema.Types.ObjectId, ref: 'Repository', required: true, index: true },
  file: { type: Schema.Types.ObjectId, ref: 'File' },
  path: { type: String, required: true },
  language: String,
  startLine: Number,
  endLine: Number,
  kind: { type: String, enum: ['function', 'class', 'block', 'doc'], default: 'block' },
  symbol: String,
  text: { type: String, required: true },
  embedding: { type: [Number], select: false },
});
module.exports = model('Chunk', schema);
