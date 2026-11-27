const { Schema, model } = require('mongoose');
const source = new Schema({ path: String, startLine: Number, endLine: Number }, { _id: false });
const message = new Schema({
  role: { type: String, enum: ['user', 'assistant'], required: true },
  content: { type: String, required: true },
  sources: [source],
  createdAt: { type: Date, default: Date.now },
}, { _id: false });
const schema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  repo: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
  title: String,
  messages: [message],
}, { timestamps: true });
schema.index({ user: 1, repo: 1, updatedAt: -1 });
module.exports = model('Conversation', schema);
