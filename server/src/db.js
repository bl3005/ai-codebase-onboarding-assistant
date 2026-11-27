const mongoose = require('mongoose');
const config = require('./config');

async function connect() {
  let uri = config.mongoUri;
  if (!uri) {
    try {
      const { MongoMemoryServer } = require('mongodb-memory-server');
      uri = (await MongoMemoryServer.create()).getUri();
      console.log('MONGO_URI is empty: using a temporary in-memory MongoDB (data is lost on restart).');
    } catch {
      throw new Error('Set MONGO_URI in server/.env (or install mongodb-memory-server for a temporary database).');
    }
  }
  await mongoose.connect(uri);
  console.log('MongoDB connected.');
}
module.exports = { connect };
