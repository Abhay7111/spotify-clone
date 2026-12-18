import { Router } from 'express';
import Playlist from '../models/Playlist.js';
import Song from '../models/Song.js';
import { authenticate, optionallyAuthenticate } from '../middleware/auth.js';

const router = Router();
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/public', optionallyAuthenticate, async (req, res, next) => {
  try {
    const query = String(req.query.q || '').trim();
    if (query.length > 100) return res.status(400).json({ error: 'Playlist search must be 100 characters or fewer.' });
    const filter = { isPublic: true };
    if (query) filter.name = { $regex: escapeRegex(query), $options: 'i' };
    const playlists = await Playlist.find(filter).sort({ updatedAt: -1 }).limit(50).populate('owner', 'username artistName role platformBlocked').populate({ path: 'songs', populate: { path: 'artist', select: 'username artistName profileImage platformBlocked' } });
    const blocked = req.user?.blockedArtists || [];
    res.json({ playlists: playlists.filter((playlist) => !playlist.owner?.platformBlocked).map((playlist) => {
      const item = playlist.toObject();
      item.songs = item.songs.filter((song) => !song.artist?.platformBlocked && !blocked.some((artistId) => artistId.equals(song.artist?._id)));
      return item;
    }) });
  } catch (error) { next(error); }
});

router.get('/:id', optionallyAuthenticate, async (req, res, next) => {
  try {
    const playlist = await Playlist.findById(req.params.id).populate('owner', 'username artistName role platformBlocked').populate({ path: 'songs', populate: { path: 'artist', select: 'username artistName profileImage platformBlocked' } });
    if (!playlist || playlist.owner?.platformBlocked || (!playlist.isPublic && !playlist.owner?._id.equals(req.user?._id))) return res.status(404).json({ error: 'Playlist not found.' });
    const item = playlist.toObject();
    const blocked = req.user?.blockedArtists || [];
    item.songs = item.songs.filter((song) => !song.artist?.platformBlocked && !blocked.some((artistId) => artistId.equals(song.artist?._id)));
    res.json({ playlist: item });
  } catch (error) { next(error); }
});

router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const playlists = await Playlist.find({ owner: req.user._id }).sort({ updatedAt: -1 }).populate({ path: 'songs', populate: { path: 'artist', select: 'username artistName profileImage platformBlocked' } });
    res.json({ playlists: playlists.map((playlist) => {
      const item = playlist.toObject();
      item.songs = item.songs.filter((song) => !song.artist?.platformBlocked);
      return item;
    }) });
  } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name || name.length > 80) return res.status(400).json({ error: 'Playlist name must be between 1 and 80 characters.' });
    const isPublic = req.body.isPublic === true;
    const playlist = await Playlist.create({ name, owner: req.user._id, isPublic });
    res.status(201).json({ playlist });
  } catch (error) { next(error); }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const updates = {};
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (!name || name.length > 80) return res.status(400).json({ error: 'Playlist name must be between 1 and 80 characters.' });
      updates.name = name;
    }
    if (req.body.isPublic !== undefined) {
      if (typeof req.body.isPublic !== 'boolean') return res.status(400).json({ error: 'Playlist visibility must be true or false.' });
      updates.isPublic = req.body.isPublic;
    }
    if (!Object.keys(updates).length) return res.status(400).json({ error: 'Provide a playlist name or visibility.' });
    const playlist = await Playlist.findOneAndUpdate({ _id: req.params.id, owner: req.user._id }, updates, { new: true, runValidators: true });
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
    const song = await Song.findOne({ _id: req.body.songId, published: true }).populate('artist', 'platformBlocked');
    if (!song) return res.status(404).json({ error: 'Published song not found.' });
    if (song.artist?.platformBlocked) return res.status(404).json({ error: 'Published song not found.' });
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
