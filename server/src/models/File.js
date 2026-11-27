const { Schema, model } = require('mongoose');
const schema = new Schema({
  repo: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
  path: { type: String, required: true },
  language: String,
  size: Number,
  lines: Number,
  content: String,
});
schema.index({ repo: 1, path: 1 }, { unique: true });
module.exports = model('File', schema);
