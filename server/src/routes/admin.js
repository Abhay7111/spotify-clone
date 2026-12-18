import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import Song from '../models/Song.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import Playlist from '../models/Playlist.js';
import Mood from '../models/Mood.js';
import ArtistReport from '../models/ArtistReport.js';
import CommunitySettings, { defaultRoleBackgrounds } from '../models/CommunitySettings.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { listMoods } from '../services/moods.js';

const router = Router();
router.use(authenticate, requireRole('admin'));

const moodInput = (body) => {
  const name = String(body.name || '').trim();
  const query = String(body.query || '').trim();
  const color = String(body.color || '').trim();
  const image = String(body.image || '').trim();
  let imageUrl;
  try { imageUrl = new URL(image); } catch { return null; }
  if (!name || name.length > 80 || !query || query.length > 100 || !/^#[\da-f]{6}$/i.test(color) || imageUrl.protocol !== 'https:' || image.length > 500) return null;
  return { name, query, color, image };
};

router.get('/overview', async (_req, res, next) => {
  try {
    const [songs, artists, listeners, pendingArtists] = await Promise.all([
      Song.countDocuments(), User.countDocuments({ role: 'artist' }), User.countDocuments({ role: 'listener' }), User.countDocuments({ artistStatus: 'pending' }),
    ]);
    res.json({ songs, artists, listeners, pendingArtists });
  } catch (error) { next(error); }
});

router.get('/community-settings', async (_req, res, next) => {
  try {
    const settings = await CommunitySettings.findOne({ key: 'global' }).select('listenerBackground artistBackground').lean();
    res.json({ backgrounds: {
      listenerBackground: settings?.listenerBackground || defaultRoleBackgrounds.listenerBackground,
      artistBackground: settings?.artistBackground || defaultRoleBackgrounds.artistBackground,
    } });
  } catch (error) { next(error); }
});

router.patch('/community-settings', async (req, res, next) => {
  try {
    const { listenerBackground, artistBackground } = req.body;
    if (![listenerBackground, artistBackground].every((color) => typeof color === 'string' && /^#[\da-f]{6}$/i.test(color))) {
      return res.status(400).json({ error: 'Choose a valid six-digit hex color for listeners and artists.' });
    }
    const settings = await CommunitySettings.findOneAndUpdate(
      { key: 'global' },
      { $set: { listenerBackground: listenerBackground.toLowerCase(), artistBackground: artistBackground.toLowerCase() }, $setOnInsert: { key: 'global' } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).select('listenerBackground artistBackground');
    res.json({ backgrounds: { listenerBackground: settings.listenerBackground, artistBackground: settings.artistBackground } });
  } catch (error) { next(error); }
});

router.get('/songs', async (req, res, next) => {
  try {
    const songs = await Song.find().sort({ createdAt: -1 }).populate('artist', 'username artistName profileImage');
    res.json({ songs });
  } catch (error) { next(error); }
});

router.get('/artist-reports', async (_req, res, next) => {
  try {
    const [reports, blockedArtists] = await Promise.all([
      ArtistReport.find().sort({ createdAt: -1 }).limit(200)
        .populate('artist', 'username artistName profileImage role platformBlocked')
        .populate('reporter', 'username'),
      User.find({ role: 'artist', platformBlocked: true }).select('username artistName profileImage').sort({ platformBlockedAt: -1 }),
    ]);
    res.json({ reports, blockedArtists });
  } catch (error) { next(error); }
});

router.post('/artists/:id/block', async (req, res, next) => {
  try {
    const artist = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'artist' },
      { $set: { platformBlocked: true, platformBlockedAt: new Date() } },
      { new: true, runValidators: true },
    ).select('_id username artistName platformBlocked platformBlockedAt');
    if (!artist) return res.status(404).json({ error: 'Artist not found.' });
    res.json({ artist });
  } catch (error) { next(error); }
});

router.post('/artists/:id/unblock', async (req, res, next) => {
  try {
    const artist = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'artist' },
      { $set: { platformBlocked: false }, $unset: { platformBlockedAt: 1 } },
      { new: true, runValidators: true },
    ).select('_id username artistName platformBlocked');
    if (!artist) return res.status(404).json({ error: 'Artist not found.' });
    res.json({ artist });
  } catch (error) { next(error); }
});

router.patch('/artist-reports/:id', async (req, res, next) => {
  try {
    if (req.body.status !== 'resolved') return res.status(400).json({ error: 'Report status must be resolved.' });
    const report = await ArtistReport.findByIdAndUpdate(
      req.params.id,
      { $set: { status: 'resolved', reviewedAt: new Date(), reviewedBy: req.user._id } },
      { new: true, runValidators: true },
    );
    if (!report) return res.status(404).json({ error: 'Artist report not found.' });
    res.json({ report });
  } catch (error) { next(error); }
});

router.get('/moods', async (_req, res, next) => {
  try {
    res.json({ moods: await listMoods() });
  } catch (error) { next(error); }
});

router.post('/moods', async (req, res, next) => {
  try {
    const values = moodInput(req.body);
    if (!values) {
      return res.status(400).json({ error: 'Provide a name, search term, six-digit color, and HTTPS image URL for the mood.' });
    }
    const position = await Mood.countDocuments();
    const mood = await Mood.create({ key: `custom-${randomUUID()}`, ...values, position });
    res.status(201).json({ mood });
  } catch (error) { next(error); }
});

router.patch('/moods/:id', async (req, res, next) => {
  try {
    const values = moodInput(req.body);
    if (!values) {
      return res.status(400).json({ error: 'Provide a name, search term, six-digit color, and HTTPS image URL for the mood.' });
    }
    const mood = await Mood.findByIdAndUpdate(req.params.id, values, { new: true, runValidators: true });
    if (!mood) return res.status(404).json({ error: 'Mood not found.' });
    res.json({ mood });
  } catch (error) { next(error); }
});

router.delete('/moods/:id', async (req, res, next) => {
  try {
    const mood = await Mood.findByIdAndDelete(req.params.id);
    if (!mood) return res.status(404).json({ error: 'Mood not found.' });
    res.json({ message: 'Mood removed.' });
  } catch (error) { next(error); }
});

router.post('/notifications', async (req, res, next) => {
  try {
    const { audience, recipientId, title, body, targetType, targetId } = req.body;
    const allowed = ['user', 'artist', 'all-users', 'all-artists'];
    if (!allowed.includes(audience) || !title?.trim() || !body?.trim()) return res.status(400).json({ error: 'Choose a valid audience and provide a title and message.' });
    if ((targetType && !['song', 'playlist'].includes(targetType)) || (targetType && !/^[a-f\d]{24}$/i.test(String(targetId || ''))) || (!targetType && targetId)) return res.status(400).json({ error: 'Choose a valid song or playlist link.' });
    if (targetType === 'song' && !await Song.exists({ _id: targetId, published: true })) return res.status(404).json({ error: 'The selected song could not be found.' });
    if (targetType === 'playlist' && !await Playlist.exists({ _id: targetId, isPublic: true })) return res.status(404).json({ error: 'The selected public playlist could not be found.' });
    let recipient = null;
    if (audience === 'user' || audience === 'artist') {
      if (!recipientId) return res.status(400).json({ error: 'recipientId is required for a specific user or artist.' });
      recipient = await User.findOne({ $or: [{ email: recipientId.toLowerCase() }, { username: recipientId.replace(/^@/, '') }] });
      if (!recipient && /^[a-f\d]{24}$/i.test(recipientId)) recipient = await User.findById(recipientId);
      if (!recipient || (audience === 'artist' && recipient.role !== 'artist')) return res.status(404).json({ error: 'The specified recipient was not found.' });
    }
    const notification = await Notification.create({ audience, recipient: recipient?._id || null, title: title.trim(), body: body.trim(), targetType: targetType || undefined, targetId: targetId || undefined, sentBy: req.user._id });
    res.status(201).json({ notification });
  } catch (error) { next(error); }
});

router.get('/users', async (req, res, next) => {
  try {
    const users = await User.find(req.query.role ? { role: req.query.role } : {}).select('username email role artistStatus devices createdAt').sort({ createdAt: -1 }).limit(200);
    res.json({ users });
  } catch (error) { next(error); }
});

export default router;
