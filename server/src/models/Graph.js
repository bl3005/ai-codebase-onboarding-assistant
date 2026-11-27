const { Schema, model } = require('mongoose');
module.exports = model('Graph', new Schema({
  repo: { type: Schema.Types.ObjectId, ref: 'Repository', required: true, unique: true },
  nodes: [{ _id: false, id: String, path: String, language: String, loc: Number }],
  edges: [{ _id: false, from: String, to: String, kind: String }],
  externalDeps: [{ _id: false, name: String, usedBy: [String] }],
}));
