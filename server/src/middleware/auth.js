const jwt = require('jsonwebtoken');
const config = require('../config');
const { HttpError } = require('../lib/errors');

module.exports = function requireAuth(req, _res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  try {
    req.userId = jwt.verify(token, config.jwtSecret).id;
    next();
  } catch {
    next(new HttpError(401, 'UNAUTHORIZED', 'Please sign in again.'));
  }
};
