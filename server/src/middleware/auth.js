import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { redis } from '../services/redis.js';

export async function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  try {
    if (await redis.get(`token:blacklist:${token}`)) return res.status(401).json({ error: 'This session has ended. Please sign in again.' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'Account no longer exists.' });
    if (!payload.deviceId || await redis.get(`device:session:${user.id}:${payload.deviceId}`) !== token) {
      return res.status(401).json({ error: 'This device session is no longer active. Please sign in again.' });
    }
    req.user = user;
    req.authToken = token;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') return res.status(401).json({ error: 'Your session is invalid or expired.' });
    next(error);
  }
}

export async function optionallyAuthenticate(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return next();
  try {
    if (await redis.get(`token:blacklist:${token}`)) return res.status(401).json({ error: 'This session has ended. Please sign in again.' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub);
    if (!user || !payload.deviceId || await redis.get(`device:session:${payload.sub}:${payload.deviceId}`) !== token) {
      return res.status(401).json({ error: 'This device session is no longer active. Please sign in again.' });
    }
    req.user = user;
    req.authToken = token;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') return res.status(401).json({ error: 'Your session is invalid or expired.' });
    next(error);
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    if (req.user.role === 'artist' && req.user.platformBlocked) return res.status(403).json({ error: 'This artist account is blocked from publishing and managing music.' });
    next();
  };
}
