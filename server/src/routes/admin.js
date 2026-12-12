import { Router } from 'express';
import Song from '../models/Song.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(authenticate, requireRole('admin'));

router.get('/overview', async (_req, res, next) => {
  try {
    const [songs, artists, listeners, pendingArtists] = await Promise.all([
      Song.countDocuments(), User.countDocuments({ role: 'artist' }), User.countDocuments({ role: 'listener' }), User.countDocuments({ artistStatus: 'pending' }),
    ]);
    res.json({ songs, artists, listeners, pendingArtists });
  } catch (error) { next(error); }
});

router.get('/songs', async (req, res, next) => {
  try {
    const songs = await Song.find().sort({ createdAt: -1 }).populate('artist', 'username artistName profileImage');
    res.json({ songs });
  } catch (error) { next(error); }
});

router.post('/notifications', async (req, res, next) => {
  try {
    const { audience, recipientId, title, body } = req.body;
    const allowed = ['user', 'artist', 'all-users', 'all-artists'];
    if (!allowed.includes(audience) || !title?.trim() || !body?.trim()) return res.status(400).json({ error: 'Choose a valid audience and provide a title and message.' });
    let recipient = null;
    if (audience === 'user' || audience === 'artist') {
      if (!recipientId) return res.status(400).json({ error: 'recipientId is required for a specific user or artist.' });
      recipient = await User.findOne({ $or: [{ email: recipientId.toLowerCase() }, { username: recipientId.replace(/^@/, '') }] });
      if (!recipient && /^[a-f\d]{24}$/i.test(recipientId)) recipient = await User.findById(recipientId);
      if (!recipient || (audience === 'artist' && recipient.role !== 'artist')) return res.status(404).json({ error: 'The specified recipient was not found.' });
    }
    const notification = await Notification.create({ audience, recipient: recipient?._id || null, title: title.trim(), body: body.trim(), sentBy: req.user._id });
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
