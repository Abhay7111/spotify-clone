import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { redis } from '../services/redis.js';
import { sendMail } from '../services/mailer.js';

const router = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false });
const userView = (user) => ({ id: user.id, username: user.username, email: user.email, role: user.role, artistStatus: user.artistStatus, artistName: user.artistName, bio: user.bio, profileImage: user.profileImage });
const sessionKey = (userId, deviceId) => `device:session:${userId}:${deviceId}`;
const tokenTtl = (token) => Math.max(1, jwt.decode(token).exp - Math.floor(Date.now() / 1000));
const deviceLimitFor = (role) => role === 'admin' ? 2 : role === 'artist' ? 4 : 2;

router.post('/signup', authLimiter, async (req, res, next) => {
  try {
    const { username, email, password } = req.body;
    if (!username || !email || !password || password.length < 8) return res.status(400).json({ error: 'Username, email, and a password of at least 8 characters are required.' });
    const user = await User.create({ username, email, passwordHash: await bcrypt.hash(password, 12) });
    res.status(201).json({ user: userView(user), message: 'Account created. You can now sign in.' });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'That email or username is already in use.' });
    next(error);
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const { identity, password, deviceId, deviceLabel = 'Unknown device' } = req.body;
    if (!identity || !password || !deviceId) return res.status(400).json({ error: 'Email/username, password, and device ID are required.' });
    const user = await User.findOne({ $or: [{ email: identity.toLowerCase() }, { username: identity }] });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ error: 'The email/username or password is incorrect.' });
    const existing = user.devices.find((device) => device.deviceId === deviceId);
    const limit = deviceLimitFor(user.role);
    if (!existing && user.devices.length >= limit) return res.status(409).json({ error: `This ${user.role} account is already active on ${limit} devices. Sign out a device before continuing.`, devices: user.devices.map(({ deviceId: id, label }) => ({ deviceId: id, label })) });
    if (existing) { existing.lastActiveAt = new Date(); existing.label = deviceLabel; }
    else user.devices.push({ deviceId, label: deviceLabel });
    await user.save();
    const token = jwt.sign({ sub: user.id, deviceId }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
    await redis.set(sessionKey(user.id, deviceId), token, { EX: tokenTtl(token) });
    res.json({ token, user: userView(user), devices: user.devices, deviceLimit: limit });
  } catch (error) { next(error); }
});

router.post('/logout', authenticate, async (req, res, next) => {
  try {
    const { deviceId } = jwt.decode(req.authToken);
    if (deviceId) {
      req.user.devices = req.user.devices.filter((device) => device.deviceId !== deviceId);
      await req.user.save();
      await redis.del(sessionKey(req.user.id, deviceId));
    }
    await redis.set(`token:blacklist:${req.authToken}`, '1', { EX: tokenTtl(req.authToken) });
    res.json({ message: 'You have been signed out.' });
  } catch (error) { next(error); }
});

router.get('/devices', authenticate, (req, res) => {
  const limit = deviceLimitFor(req.user.role);
  res.json({ devices: req.user.devices, limit });
});

router.delete('/devices/:deviceId', authenticate, async (req, res, next) => {
  try {
    const device = req.user.devices.find((item) => item.deviceId === req.params.deviceId);
    if (!device) return res.status(404).json({ error: 'Device not found.' });
    req.user.devices = req.user.devices.filter((item) => item.deviceId !== req.params.deviceId);
    await req.user.save();
    const key = sessionKey(req.user.id, req.params.deviceId);
    const token = await redis.get(key);
    if (token) await redis.set(`token:blacklist:${token}`, '1', { EX: tokenTtl(token) });
    await redis.del(key);
    res.json({ message: 'Device signed out.', devices: req.user.devices });
  } catch (error) { next(error); }
});

router.post('/forgot-password', authLimiter, async (req, res, next) => {
  try {
    const user = await User.findOne({ email: req.body.email?.toLowerCase() });
    if (user) {
      const resetToken = crypto.randomBytes(32).toString('hex');
      user.passwordResetHash = crypto.createHash('sha256').update(resetToken).digest('hex');
      user.passwordResetExpires = new Date(Date.now() + 30 * 60 * 1000);
      await user.save();
      const resetUrl = `${process.env.CLIENT_URL}/reset-password?token=${resetToken}`;
      await sendMail({ to: user.email, subject: 'Reset your Spotify password', text: `Use this link within 30 minutes to reset your password: ${resetUrl}` });
    }
    res.json({ message: 'If that email belongs to an account, a password reset link has been sent.' });
  } catch (error) { next(error); }
});

router.post('/reset-password', authLimiter, async (req, res, next) => {
  try {
    const { token, password } = req.body;
    if (!token || !password || password.length < 8) return res.status(400).json({ error: 'A reset token and a password of at least 8 characters are required.' });
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({ passwordResetHash: hash, passwordResetExpires: { $gt: new Date() } });
    if (!user) return res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
    for (const device of user.devices) {
      const key = sessionKey(user.id, device.deviceId);
      const sessionToken = await redis.get(key);
      if (sessionToken) await redis.set(`token:blacklist:${sessionToken}`, '1', { EX: tokenTtl(sessionToken) });
      await redis.del(key);
    }
    user.passwordHash = await bcrypt.hash(password, 12);
    user.passwordResetHash = undefined;
    user.passwordResetExpires = undefined;
    user.devices = [];
    await user.save();
    res.json({ message: 'Password updated. Please sign in on your devices again.' });
  } catch (error) { next(error); }
});

export default router;
