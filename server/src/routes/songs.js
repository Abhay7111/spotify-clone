import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import ImageKit from '@imagekit/nodejs';
import Song from '../models/Song.js';
import User from '../models/User.js';
import { authenticate, optionallyAuthenticate, requireRole } from '../middleware/auth.js';

const router = Router();
const uploadDirectory = path.join(os.tmpdir(), 'sportify-incoming');
const maxAudioBytes = 26 * 1024 * 1024;
const storage = multer.diskStorage({
  destination: async (_req, _file, callback) => {
    try { await fs.mkdir(uploadDirectory, { recursive: true }); callback(null, uploadDirectory); }
    catch (error) { callback(error, uploadDirectory); }
  },
  filename: (_req, file, callback) => callback(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
});
const mediaUpload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024, files: 2 },
  fileFilter: (_req, file, callback) => {
    const accepted = file.fieldname === 'audio' ? file.mimetype.startsWith('audio/') : file.fieldname === 'poster' && file.mimetype.startsWith('image/');
    callback(accepted ? null : Object.assign(new Error('Upload an audio file and an optional image poster.'), { status: 400 }), accepted);
  },
});
const imagekit = process.env.IMAGEKIT_PRIVATE_KEY
  ? new ImageKit({ privateKey: process.env.IMAGEKIT_PRIVATE_KEY })
  : null;
const requireImageKit = (_req, res, next) => {
  if (!imagekit) return res.status(503).json({ error: 'ImageKit is required for song uploads. Configure IMAGEKIT_PRIVATE_KEY and restart the API.' });
  next();
};
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const duplicateTitle = (title, excludedId) => Song.exists({
  title: new RegExp(`^${escapeRegex(title.trim())}$`, 'i'),
  ...(excludedId ? { _id: { $ne: excludedId } } : {}),
});
const duplicateTitleError = () => Object.assign(new Error('A song with this title already exists.'), { status: 409 });
const parseTags = (value) => {
  if (value === undefined || value === '') return [];
  const values = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : null;
  if (!values) throw Object.assign(new Error('Tags must be a comma-separated list.'), { status: 400 });
  if (values.length > 10 || values.some((tag) => typeof tag !== 'string')) {
    throw Object.assign(new Error('Add no more than 10 song tags.'), { status: 400 });
  }
  const tags = [...new Set(values.map((tag) => tag.trim().toLowerCase()).filter(Boolean))];
  if (tags.some((tag) => tag.length > 24)) {
    throw Object.assign(new Error('Each song tag must be 24 characters or fewer.'), { status: 400 });
  }
  return tags;
};

router.get('/', optionallyAuthenticate, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const filter = { published: true };
    if (q) filter.$or = [
      { title: new RegExp(escapeRegex(q), 'i') },
      { artistName: new RegExp(escapeRegex(q), 'i') },
      { tags: new RegExp(escapeRegex(q), 'i') },
    ];
    const platformBlocked = await User.find({ role: 'artist', platformBlocked: true }).distinct('_id');
    const blocked = [...platformBlocked, ...(req.user?.blockedArtists || [])];
    if (blocked.length) filter.artist = { $nin: blocked };
    const songs = await Song.find(filter).sort({ createdAt: -1 }).limit(50).populate('artist', 'username artistName profileImage');
    res.json({ songs });
  } catch (error) { next(error); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const song = await Song.findOne({ _id: req.params.id, published: true }).populate('artist', 'username artistName profileImage platformBlocked').populate('comments.author', 'username profileImage role');
    if (!song || song.artist?.platformBlocked) return res.status(404).json({ error: 'Song not found.' });
    res.json({ song });
  } catch (error) { next(error); }
});

router.post('/:id/play', authenticate, async (req, res, next) => {
  try {
    const song = await Song.findOne({ _id: req.params.id, published: true }).populate('artist', 'platformBlocked');
    if (!song || song.artist?.platformBlocked) return res.status(404).json({ error: 'Song not found.' });
    req.user.listeningHistory = [{ song: song._id, playedAt: new Date() }, ...req.user.listeningHistory.filter((item) => !item.song.equals(song._id))].slice(0, 100);
    await req.user.save();
    res.json({ recorded: true });
  } catch (error) { next(error); }
});

router.post('/', authenticate, requireRole('artist', 'admin'), requireImageKit, mediaUpload.fields([{ name: 'audio', maxCount: 1 }, { name: 'poster', maxCount: 1 }]), async (req, res, next) => {
  const temporaryFiles = Object.values(req.files || {}).flat();
  const uploadedFileIds = [];
  let song;
  let requestError;
  try {
    const audio = req.files?.audio?.[0];
    if (!audio) throw Object.assign(new Error('An audio file is required.'), { status: 400 });
    if (audio.size > maxAudioBytes) throw Object.assign(new Error('Audio files must be 26 MB or smaller.'), { status: 413 });
    const { title, artistName } = req.body;
    if (!title?.trim() || !artistName?.trim()) throw Object.assign(new Error('Track title and artist name are required.'), { status: 400 });
    if (await duplicateTitle(title)) throw duplicateTitleError();
    const tags = parseTags(req.body.tags);
    const duration = req.body.duration === undefined || req.body.duration === '' ? 0 : Number(req.body.duration);
    if (!Number.isFinite(duration) || duration < 0) throw Object.assign(new Error('Track duration must be a non-negative number of seconds.'), { status: 400 });

    const uploadedAudio = await imagekit.files.upload({
      file: createReadStream(audio.path),
      fileName: audio.filename,
      folder: '/sportify/audio',
    });
    if (uploadedAudio.fileId) uploadedFileIds.push(uploadedAudio.fileId);

    const poster = req.files?.poster?.[0];
    let posterUrl = '';
    if (poster) {
      const uploadedPoster = await imagekit.files.upload({
        file: createReadStream(poster.path),
        fileName: poster.filename,
        folder: '/sportify/posters',
      });
      if (uploadedPoster.fileId) uploadedFileIds.push(uploadedPoster.fileId);
      posterUrl = uploadedPoster.url;
    }

    song = await Song.create({
      title: title.trim(),
      artistName: artistName.trim(),
      artist: req.user._id,
      duration: Math.round(duration),
      tags,
      audioUrl: uploadedAudio.url,
      posterUrl,
      published: true,
      createdByAdmin: req.user.role === 'admin',
    });
  } catch (error) {
    requestError = error.code === 11000 && error.keyPattern?.titleKey ? duplicateTitleError() : error;
    try {
      await Promise.all(uploadedFileIds.map((fileId) => imagekit.files.delete(fileId)));
    } catch (cleanupError) {
      console.error('Unable to remove ImageKit files after a failed song upload:', cleanupError.message);
    }
  }

  try {
    await Promise.all(temporaryFiles.map((file) => fs.unlink(file.path).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    })));
  } catch (cleanupError) {
    console.error('Unable to remove temporary upload files:', cleanupError.message);
    if (!requestError && !song) requestError = cleanupError;
  }

  if (requestError) return next(requestError);
  res.status(201).json({ song });
});

router.patch('/:id', authenticate, mediaUpload.fields([{ name: 'audio', maxCount: 1 }, { name: 'poster', maxCount: 1 }]), async (req, res, next) => {
  const temporaryFiles = Object.values(req.files || {}).flat();
  const uploadedFileIds = [];
  let song;
  let requestError;
  try {
    song = await Song.findById(req.params.id);
    if (!song) throw Object.assign(new Error('Song not found.'), { status: 404 });
    if (req.user.role === 'artist' && req.user.platformBlocked) throw Object.assign(new Error('This artist account is blocked from publishing and managing music.'), { status: 403 });
    if (req.user.role !== 'admin' && !song.artist.equals(req.user._id)) throw Object.assign(new Error('You can only edit your own songs.'), { status: 403 });

    const audio = req.files?.audio?.[0];
    const poster = req.files?.poster?.[0];
    if (audio?.size > maxAudioBytes) throw Object.assign(new Error('Audio files must be 26 MB or smaller.'), { status: 413 });
    if ((audio || poster) && !imagekit) throw Object.assign(new Error('ImageKit is required to replace song media. Configure IMAGEKIT_PRIVATE_KEY and restart the API.'), { status: 503 });

    if (req.body.title !== undefined) {
      const title = String(req.body.title).trim();
      if (!title || title.length > 120) throw Object.assign(new Error('Song title must be between 1 and 120 characters.'), { status: 400 });
      if (title.toLowerCase() !== song.title.toLowerCase() && await duplicateTitle(title, song._id)) throw duplicateTitleError();
      song.title = title;
    }
    if (req.body.artistName !== undefined) {
      const artistName = String(req.body.artistName).trim();
      if (!artistName || artistName.length > 80) throw Object.assign(new Error('Artist name must be between 1 and 80 characters.'), { status: 400 });
      song.artistName = artistName;
    }
    if (req.body.tags !== undefined) song.tags = parseTags(req.body.tags);
    for (const field of ['posterUrl', 'published']) if (req.body[field] !== undefined) song[field] = req.body[field];

    if (audio) {
      const uploadedAudio = await imagekit.files.upload({
        file: createReadStream(audio.path),
        fileName: audio.filename,
        folder: '/sportify/audio',
      });
      if (uploadedAudio.fileId) uploadedFileIds.push(uploadedAudio.fileId);
      song.audioUrl = uploadedAudio.url;
    }
    if (poster) {
      const uploadedPoster = await imagekit.files.upload({
        file: createReadStream(poster.path),
        fileName: poster.filename,
        folder: '/sportify/posters',
      });
      if (uploadedPoster.fileId) uploadedFileIds.push(uploadedPoster.fileId);
      song.posterUrl = uploadedPoster.url;
    }
    if (req.body.duration !== undefined && req.body.duration !== '') {
      const duration = Number(req.body.duration);
      if (!Number.isFinite(duration) || duration < 0) throw Object.assign(new Error('Track duration must be a non-negative number of seconds.'), { status: 400 });
      song.duration = Math.round(duration);
    }
    await song.save();
  } catch (error) {
    requestError = error.code === 11000 && error.keyPattern?.titleKey ? duplicateTitleError() : error;
  }

  if (requestError) {
    try {
      await Promise.all(uploadedFileIds.map((fileId) => imagekit.files.delete(fileId)));
    } catch (cleanupError) {
      console.error('Unable to remove ImageKit files after a failed song update:', cleanupError.message);
    }
  }
  try {
    await Promise.all(temporaryFiles.map((file) => fs.unlink(file.path).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    })));
  } catch (cleanupError) {
    console.error('Unable to remove temporary song update files:', cleanupError.message);
    if (!requestError) requestError = cleanupError;
  }

  if (requestError) return next(requestError);
  res.json({ song });
});

router.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const song = await Song.findById(req.params.id);
    if (!song) return res.status(404).json({ error: 'Song not found.' });
    if (req.user.role === 'artist' && req.user.platformBlocked) return res.status(403).json({ error: 'This artist account is blocked from publishing and managing music.' });
    if (req.user.role !== 'admin' && !song.artist.equals(req.user._id)) return res.status(403).json({ error: 'You can only delete your own songs.' });
    await song.deleteOne();
    res.json({ message: 'Song removed.' });
  } catch (error) { next(error); }
});

router.post('/:id/like', authenticate, async (req, res, next) => {
  try {
    const song = await Song.findOne({ _id: req.params.id, published: true }).populate('artist', 'platformBlocked');
    if (!song || song.artist?.platformBlocked) return res.status(404).json({ error: 'Song not found.' });
    const liked = song.likes.some((id) => id.equals(req.user._id));
    if (liked) { song.likes.pull(req.user._id); req.user.likedSongs.pull(song._id); }
    else { song.likes.addToSet(req.user._id); req.user.likedSongs.addToSet(song._id); }
    await Promise.all([song.save(), req.user.save()]);
    res.json({ liked: !liked, count: song.likes.length });
  } catch (error) { next(error); }
});

router.post('/:id/save', authenticate, async (req, res, next) => {
  try {
    const song = await Song.findOne({ _id: req.params.id, published: true }).populate('artist', 'platformBlocked');
    if (!song || song.artist?.platformBlocked) return res.status(404).json({ error: 'Song not found.' });
    const saved = song.savedBy.some((id) => id.equals(req.user._id));
    if (saved) song.savedBy.pull(req.user._id); else song.savedBy.addToSet(req.user._id);
    await song.save();
    res.json({ saved: !saved });
  } catch (error) { next(error); }
});

router.post('/:id/comments', authenticate, async (req, res, next) => {
  try {
    const body = String(req.body.body || '').trim();
    if (!body || body.length > 1000) return res.status(400).json({ error: 'Comment must be between 1 and 1000 characters.' });
    const song = await Song.findOne({ _id: req.params.id, published: true }).populate('artist', 'platformBlocked');
    if (!song || song.artist?.platformBlocked) return res.status(404).json({ error: 'Song not found.' });
    song.comments.push({ author: req.user._id, body });
    await song.save();
    await song.populate('comments.author', 'username profileImage role');
    res.status(201).json({ comment: song.comments.at(-1) });
  } catch (error) { next(error); }
});

router.get('/me/liked', authenticate, async (req, res, next) => {
  try {
    const songs = await Song.find({ _id: { $in: req.user.likedSongs }, published: true }).populate('artist', 'username artistName profileImage platformBlocked');
    res.json({ songs: songs.filter((song) => !song.artist?.platformBlocked) });
  } catch (error) { next(error); }
});

router.get('/me/posts', authenticate, requireRole('artist', 'admin'), async (req, res, next) => {
  try {
    const filter = req.user.role === 'admin' ? {} : { artist: req.user._id };
    const songs = await Song.find(filter).sort({ createdAt: -1 });
    res.json({ songs });
  } catch (error) { next(error); }
});

export default router;
