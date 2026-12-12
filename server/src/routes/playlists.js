import { Router } from 'express';
import Playlist from '../models/Playlist.js';
import Song from '../models/Song.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const playlists = await Playlist.find({ owner: req.user._id }).sort({ updatedAt: -1 }).populate({ path: 'songs', populate: { path: 'artist', select: 'username artistName profileImage' } });
    res.json({ playlists });
  } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name || name.length > 80) return res.status(400).json({ error: 'Playlist name must be between 1 and 80 characters.' });
    const playlist = await Playlist.create({ name, owner: req.user._id });
    res.status(201).json({ playlist });
  } catch (error) { next(error); }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name || name.length > 80) return res.status(400).json({ error: 'Playlist name must be between 1 and 80 characters.' });
    const playlist = await Playlist.findOneAndUpdate({ _id: req.params.id, owner: req.user._id }, { name }, { new: true, runValidators: true });
    if (!playlist) return res.status(404).json({ error: 'Playlist not found.' });
    res.json({ playlist });
  } catch (error) { next(error); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const playlist = await Playlist.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
    if (!playlist) return res.status(404).json({ error: 'Playlist not found.' });
    res.json({ message: 'Playlist deleted.' });
  } catch (error) { next(error); }
});

router.post('/:id/songs', async (req, res, next) => {
  try {
    const song = await Song.findOne({ _id: req.body.songId, published: true });
    if (!song) return res.status(404).json({ error: 'Published song not found.' });
    const playlist = await Playlist.findOneAndUpdate({ _id: req.params.id, owner: req.user._id }, { $addToSet: { songs: song._id } }, { new: true }).populate('songs');
    if (!playlist) return res.status(404).json({ error: 'Playlist not found.' });
    res.json({ playlist });
  } catch (error) { next(error); }
});

router.delete('/:id/songs/:songId', async (req, res, next) => {
  try {
    const playlist = await Playlist.findOneAndUpdate({ _id: req.params.id, owner: req.user._id }, { $pull: { songs: req.params.songId } }, { new: true }).populate('songs');
    if (!playlist) return res.status(404).json({ error: 'Playlist not found.' });
    res.json({ playlist });
  } catch (error) { next(error); }
});

export default router;
