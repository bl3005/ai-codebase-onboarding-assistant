module.exports = function errorHandler(err, _req, res, _next) {
  if (err.name === 'CastError') return res.status(404).json({ error: 'Not found.', code: 'NOT_FOUND' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.', code: 'BAD_JSON' });
  const status = err.status || 500;
  if (status >= 500 && status !== 502) console.error(err);
  res.status(status).json({
    error: status === 500 ? 'Something went wrong on the server.' : err.message,
    code: err.code || 'SERVER_ERROR',
  });
};
