const { HttpError } = require('../lib/errors');

/** Small in-memory sliding-window limiter. Use Redis instead if you run several server instances. */
module.exports = function rateLimit({ windowMs, max, key = (req) => req.ip }) {
  const hits = new Map();
  return (req, _res, next) => {
    const k = key(req);
    const now = Date.now();
    const recent = (hits.get(k) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) return next(new HttpError(429, 'RATE_LIMITED', 'Too many requests. Please wait a moment.'));
    recent.push(now);
    hits.set(k, recent);
    next();
  };
};
