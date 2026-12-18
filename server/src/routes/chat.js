import { Router } from 'express';
import User from '../models/User.js';
import Message from '../models/Message.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/contacts', async (req, res, next) => {
  try {
    const contacts = await User.find({ _id: { $ne: req.user._id }, role: { $in: ['artist', 'listener'] }, platformBlocked: { $ne: true } }).select('username artistName profileImage role').limit(100);
    res.json({ contacts });
  } catch (error) { next(error); }
});

router.get('/:userId', async (req, res, next) => {
  try {
    const other = await User.findById(req.params.userId).select('_id');
    if (!other) return res.status(404).json({ error: 'Conversation participant not found.' });
    const messages = await Message.find({ $or: [{ sender: req.user._id, recipient: other._id }, { sender: other._id, recipient: req.user._id }] }).sort({ createdAt: 1 }).limit(200);
    await Message.updateMany({ sender: other._id, recipient: req.user._id, readAt: null }, { readAt: new Date() });
    res.json({ messages });
  } catch (error) { next(error); }
});

export default router;
