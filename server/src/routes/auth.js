const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');
const User = require('../models/User');
const rateLimit = require('../middleware/rateLimit');
const { HttpError, asyncHandler } = require('../lib/errors');

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 40 });
const sign = (user) => jwt.sign({ id: user._id }, config.jwtSecret, { expiresIn: '7d' });
const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/register', limiter, asyncHandler(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!name || !EMAIL.test(email) || password.length < 6) {
    throw new HttpError(400, 'INVALID_INPUT', 'Enter a name, a valid email, and a password of at least 6 characters.');
  }
  if (await User.findOne({ email })) throw new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
  const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 10) });
  res.status(201).json({ token: sign(user), user: publicUser(user) });
}));

router.post('/login', limiter, asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: String(req.body.email || '').trim().toLowerCase() });
  if (!user || !(await bcrypt.compare(String(req.body.password || ''), user.passwordHash))) {
    throw new HttpError(401, 'BAD_CREDENTIALS', 'Email or password is incorrect.');
  }
  res.json({ token: sign(user), user: publicUser(user) });
}));

module.exports = router;
