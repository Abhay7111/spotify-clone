import './config/env.js';
import http from 'node:http';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import songRoutes from './routes/songs.js';
import adminRoutes from './routes/admin.js';
import chatRoutes from './routes/chat.js';
import playlistRoutes from './routes/playlists.js';
import moodRoutes from './routes/moods.js';
import Message from './models/Message.js';
import Song from './models/Song.js';
import User from './models/User.js';
import { connectRedis, redis } from './services/redis.js';

const required = ['MONGODB_URI', 'REDIS_URL', 'JWT_SECRET'];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
if (process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters long.');

await mongoose.connect(process.env.MONGODB_URI);
await connectRedis();

const app = express();
const httpServer = http.createServer(app);
const productionClientOrigin = 'https://abhay7111-spotify.netlify.app';
const clientOrigin = new URL(process.env.CLIENT_URL || productionClientOrigin).origin;
const allowedClientOrigins = [...new Set([clientOrigin, productionClientOrigin])];
const configuredClientUrl = new URL(clientOrigin);
if (configuredClientUrl.hostname === 'localhost' || configuredClientUrl.hostname === '127.0.0.1') {
  configuredClientUrl.hostname = configuredClientUrl.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
  allowedClientOrigins.push(configuredClientUrl.origin);
}
const io = new Server(httpServer, { cors: { origin: allowedClientOrigins, credentials: true } });
const listeningSessions = new Map();

app.use(helmet({
  contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    fontSrc: ["'self'", 'data:'],
    imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
    mediaSrc: ["'self'", 'blob:', 'https:'],
    connectSrc: ["'self'", ...allowedClientOrigins, 'ws:', 'wss:'],
  } },
}));
app.use(cors({ origin: allowedClientOrigins, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(path.resolve('uploads'), { fallthrough: false, maxAge: '1d' }));

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'spotify-api' }));
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/songs', songRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/playlists', playlistRoutes);
app.use('/api/moods', moodRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token || await redis.get(`token:blacklist:${token}`)) return next(new Error('Authentication required.'));
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub).select('_id role');
    if (!user) return next(new Error('Account no longer exists.'));
    if (!payload.deviceId || await redis.get(`device:session:${user.id}:${payload.deviceId}`) !== token) return next(new Error('This device session is no longer active.'));
    socket.data.user = user;
    next();
  } catch (error) { next(error); }
});

const getListeningState = (session) => {
  const now = Date.now();
  return {
    roomId: session.roomId,
    songId: session.songId,
    position: session.position + (session.playing ? (now - session.updatedAt) / 1000 : 0),
    playing: session.playing,
    updatedAt: now,
    memberCount: session.members.size,
  };
};

const endListeningSession = (session) => {
  listeningSessions.delete(session.roomId);
  io.to(`jam:${session.roomId}`).emit('jam:ended', { roomId: session.roomId });
};

const leaveListeningSession = (socket) => {
  const roomId = socket.data.listeningRoomId;
  if (!roomId) return;
  const session = listeningSessions.get(roomId);
  if (session?.hostSocketId === socket.id) {
    endListeningSession(session);
  } else if (session) {
    session.members.delete(socket.id);
    io.to(`jam:${roomId}`).emit('jam:members', { roomId, memberCount: session.members.size });
  }
  socket.data.listeningRoomId = null;
  socket.leave(`jam:${roomId}`);
};

io.on('connection', (socket) => {
  const ownRoom = socket.data.user.id;
  socket.join(ownRoom);
  socket.on('jam:create', async (payload, acknowledge = () => {}) => {
    const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
    try {
      const songId = String(payload?.songId || '');
      if (!mongoose.isValidObjectId(songId)) return reply({ error: 'Choose a valid song to share.' });
      const song = await Song.findOne({ _id: songId, published: true }).select('_id');
      if (!song) return reply({ error: 'This song is no longer available.' });
      const position = payload?.position === undefined ? 0 : Number(payload.position);
      if (!Number.isFinite(position) || position < 0 || position > 86400) return reply({ error: 'The current song position is invalid.' });

      leaveListeningSession(socket);
      const roomId = randomUUID();
      const session = {
        roomId,
        songId: song.id,
        hostSocketId: socket.id,
        position,
        playing: payload?.playing === true,
        updatedAt: Date.now(),
        members: new Set([socket.id]),
      };
      listeningSessions.set(roomId, session);
      socket.data.listeningRoomId = roomId;
      socket.join(`jam:${roomId}`);
      reply({ roomId, state: getListeningState(session) });
    } catch (error) {
      console.error('Unable to create listening session:', error.message);
      reply({ error: 'A listening session could not be created.' });
    }
  });
  socket.on('jam:join', (payload, acknowledge = () => {}) => {
    const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
    const roomId = String(payload?.roomId || '');
    const session = listeningSessions.get(roomId);
    if (!session) return reply({ error: 'This listening session has ended or the link is invalid.' });
    if (payload?.songId && String(payload.songId) !== session.songId) return reply({ error: 'This link does not match the shared song.' });
    if (session.hostSocketId === socket.id) return reply({ state: getListeningState(session), role: 'host' });
    if (session.members.size >= 20 && !session.members.has(socket.id)) return reply({ error: 'This listening session is full.' });
    leaveListeningSession(socket);
    session.members.add(socket.id);
    socket.data.listeningRoomId = roomId;
    socket.join(`jam:${roomId}`);
    reply({ state: getListeningState(session), role: 'guest' });
    io.to(`jam:${roomId}`).emit('jam:members', { roomId, memberCount: session.members.size });
  });
  socket.on('jam:update', (payload) => {
    const roomId = String(payload?.roomId || socket.data.listeningRoomId || '');
    const session = listeningSessions.get(roomId);
    if (!session || session.hostSocketId !== socket.id) return;
    const position = Number(payload?.position);
    if (!Number.isFinite(position) || position < 0 || position > 86400 || typeof payload?.playing !== 'boolean') return;
    session.position = position;
    session.playing = payload.playing;
    session.updatedAt = Date.now();
    socket.to(`jam:${roomId}`).emit('jam:update', getListeningState(session));
  });
  socket.on('jam:leave', () => leaveListeningSession(socket));
  socket.on('jam:end', () => {
    const roomId = socket.data.listeningRoomId;
    const session = listeningSessions.get(roomId);
    if (session?.hostSocketId === socket.id) endListeningSession(session);
    socket.data.listeningRoomId = null;
    if (roomId) socket.leave(`jam:${roomId}`);
  });
  socket.on('send_message', async (payload, acknowledge = () => {}) => {
    try {
      const body = String(payload?.body || '').trim();
      const recipient = await User.findById(payload?.recipientId).select('_id');
      if (!recipient || recipient.id === ownRoom || !body || body.length > 2000) return acknowledge({ error: 'Choose a recipient and enter a message of 1–2000 characters.' });
      const message = await Message.create({ sender: ownRoom, recipient: recipient._id, body });
      const result = await message.populate([{ path: 'sender', select: 'username profileImage' }, { path: 'recipient', select: 'username profileImage' }]);
      io.to(recipient.id).to(ownRoom).emit('new_message', result);
      acknowledge({ message: result });
    } catch (error) {
      console.error('Unable to deliver chat message:', error.message);
      acknowledge({ error: 'Message could not be sent. Please try again.' });
    }
  });
  socket.on('disconnect', () => leaveListeningSession(socket));
});

app.use((error, _req, res, _next) => {
  if (error.name === 'MulterError' || error.name === 'ValidationError' || error.name === 'CastError') {
    const status = error.name === 'MulterError' && error.code === 'LIMIT_FILE_SIZE' ? 413 : error.name === 'CastError' ? 404 : 400;
    return res.status(status).json({ error: error.message });
  }
  if (error.status === 404) return res.status(404).json({ error: 'File not found.' });
  if (error.status >= 400 && error.status < 500) return res.status(error.status).json({ error: error.message });
  console.error('Request failed:', error.message);
  res.status(500).json({ error: 'Something went wrong while processing your request.' });
});

const port = Number(process.env.PORT || 4000);
httpServer.listen(port, () => console.log(`Spotify API listening on http://localhost:${port}`));

async function shutdown() {
  await new Promise((resolve) => io.close(resolve));
  await mongoose.disconnect();
  if (redis.isOpen) await redis.quit();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
