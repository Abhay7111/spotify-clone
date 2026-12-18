import { Router } from 'express';
import User from '../models/User.js';
import Song from '../models/Song.js';
import Notification from '../models/Notification.js';
import ArtistReport from '../models/ArtistReport.js';
import CommunitySettings, { defaultRoleBackgrounds } from '../models/CommunitySettings.js';
import { authenticate, optionallyAuthenticate, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/community-settings', async (_req, res, next) => {
  try {
    const settings = await CommunitySettings.findOne({ key: 'global' }).select('listenerBackground artistBackground').lean();
    res.json({ backgrounds: {
      listenerBackground: settings?.listenerBackground || defaultRoleBackgrounds.listenerBackground,
      artistBackground: settings?.artistBackground || defaultRoleBackgrounds.artistBackground,
    } });
  } catch (error) { next(error); }
});

router.get('/me', authenticate, async (req, res) => {
  const user = req.user.toObject();
  delete user.passwordHash;
  delete user.passwordResetHash;
  delete user.passwordResetExpires;
  res.json({ user });
});

router.patch('/me', authenticate, async (req, res, next) => {
  try {
    const allowed = ['username', 'artistName', 'bio', 'profileImage'];
    for (const key of allowed) if (req.body[key] !== undefined) req.user[key] = req.body[key];
    await req.user.save();
    res.json({ user: { id: req.user.id, username: req.user.username, email: req.user.email, role: req.user.role, artistName: req.user.artistName, bio: req.user.bio, profileImage: req.user.profileImage } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'That username is already in use.' });
    next(error);
  }
});

router.post('/artist/apply', authenticate, async (req, res, next) => {
  try {
    if (req.user.artistStatus === 'approved' || req.user.role === 'artist') return res.status(409).json({ error: 'This account is already approved as an artist.' });
    req.user.artistName = req.body.artistName || req.user.username;
    req.user.bio = req.body.bio || '';
    req.user.artistStatus = 'pending';
    await req.user.save();
    res.status(202).json({ message: 'Artist application submitted for review.', artistStatus: req.user.artistStatus });
  } catch (error) { next(error); }
});

router.get('/artists', optionallyAuthenticate, async (req, res, next) => {
  try {
    const term = String(req.query.q || '').trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const query = term ? { $or: [{ artistName: new RegExp(term, 'i') }, { username: new RegExp(term, 'i') }] } : {};
    const blocked = req.user?.blockedArtists || [];
    const users = await User.aggregate([
      { $match: { ...query, role: 'artist', platformBlocked: { $ne: true }, _id: { $nin: blocked } } },
      { $sort: { createdAt: -1 } },
      { $limit: 50 },
      { $project: {
        username: 1,
        artistName: 1,
        profileImage: 1,
        bio: 1,
        followerCount: { $size: { $ifNull: ['$followers', []] } },
      } },
    ]);
    const withCounts = await Promise.all(users.map(async (artist) => ({ ...artist, postCount: await Song.countDocuments({ artist: artist._id, published: true }) })));
    res.json({ artists: withCounts });
  } catch (error) { next(error); }
});

router.get('/artists/:id', async (req, res, next) => {
  try {
    const artist = await User.findOne({ _id: req.params.id, role: 'artist', platformBlocked: { $ne: true } }).select('username artistName profileImage bio followers');
    if (!artist) return res.status(404).json({ error: 'Artist not found.' });
    const posts = await Song.find({ artist: artist.id, published: true }).sort({ createdAt: -1 }).populate('comments.author', 'username profileImage role');
    res.json({ artist: { ...artist.toObject(), postCount: posts.length }, posts });
  } catch (error) { next(error); }
});

router.post('/artists/:id/reports', authenticate, async (req, res, next) => {
  try {
    const artist = await User.findOne({ _id: req.params.id, role: 'artist', platformBlocked: { $ne: true } }).select('_id');
    if (!artist) return res.status(404).json({ error: 'Artist not found.' });
    if (artist._id.equals(req.user._id)) return res.status(400).json({ error: 'You cannot report your own artist profile.' });

    const category = String(req.body.category || '').trim();
    const details = String(req.body.details || '').trim();
    const categories = ['Spam or misleading', 'Harassment or hate', 'Impersonation', 'Copyright or ownership', 'Inappropriate content', 'Other'];
    if (!categories.includes(category) || !details || details.length > 1000) {
      return res.status(400).json({ error: 'Choose a report reason and provide details of up to 1000 characters.' });
    }

    const existingReport = await ArtistReport.exists({ artist: artist._id, reporter: req.user._id, status: 'open' });
    if (existingReport) return res.status(409).json({ error: 'You already have an open report for this artist.' });

    const report = await ArtistReport.create({ artist: artist._id, reporter: req.user._id, category, details });
    res.status(201).json({ report });
  } catch (error) { next(error); }
});

router.post('/artists/:id/follow', authenticate, async (req, res, next) => {
  try {
    const artist = await User.findOne({ _id: req.params.id, role: 'artist', platformBlocked: { $ne: true } });
    if (!artist) return res.status(404).json({ error: 'Artist not found.' });
    if (artist.id === req.user.id) return res.status(400).json({ error: 'You cannot follow your own artist account.' });
    const following = req.user.following.some((id) => id.equals(artist._id));
    if (following) {
      req.user.following.pull(artist._id);
      artist.followers.pull(req.user._id);
    } else {
      req.user.following.addToSet(artist._id);
      artist.followers.addToSet(req.user._id);
    }
    await Promise.all([req.user.save(), artist.save()]);
    res.json({ following: !following, followerCount: artist.followers.length });
  } catch (error) { next(error); }
});

router.post('/artists/:id/block', authenticate, async (req, res, next) => {
  try {
    const artist = await User.findOne({ _id: req.params.id, role: 'artist', platformBlocked: { $ne: true } });
    if (!artist) return res.status(404).json({ error: 'Artist not found.' });
    const blocked = req.user.blockedArtists.some((id) => id.equals(artist._id));
    if (blocked) {
      req.user.blockedArtists.pull(artist._id);
      res.json({ blocked: false });
    } else {
      req.user.blockedArtists.addToSet(artist._id);
      req.user.following.pull(artist._id);
      artist.followers.pull(req.user._id);
      res.json({ blocked: true });
    }
    await Promise.all([req.user.save(), artist.save()]);
  } catch (error) { next(error); }
});

router.get('/history', authenticate, async (req, res, next) => {
  try {
    const songs = await Song.find({ _id: { $in: req.user.listeningHistory.map((entry) => entry.song) } }).populate('artist', 'artistName username profileImage platformBlocked');
    const byId = new Map(songs.map((song) => [song.id, song]));
    res.json({ history: req.user.listeningHistory.map((entry) => ({ song: byId.get(entry.song.toString()), playedAt: entry.playedAt })).filter((entry) => entry.song && !entry.song.artist?.platformBlocked) });
  } catch (error) { next(error); }
});

router.get('/notifications', authenticate, async (req, res, next) => {
  try {
    const notifications = await Notification.find({ $or: [{ recipient: req.user._id }, { recipient: null, audience: req.user.role === 'artist' ? 'all-artists' : 'all-users' }] }).sort({ createdAt: -1 }).limit(50);
    res.json({ notifications: notifications.map((item) => ({ ...item.toObject(), read: item.readBy.some((id) => id.equals(req.user._id)) })) });
  } catch (error) { next(error); }
});

router.patch('/notifications/:id/read', authenticate, async (req, res, next) => {
  try {
    const notification = await Notification.findOne({ _id: req.params.id, $or: [{ recipient: req.user._id }, { recipient: null }] });
    if (!notification) return res.status(404).json({ error: 'Notification not found.' });
    notification.readBy.addToSet(req.user._id);
    await notification.save();
    res.json({ read: true });
  } catch (error) { next(error); }
});

router.get('/following', authenticate, async (req, res, next) => {
  try {
    const following = await User.find({ _id: { $in: req.user.following }, role: 'artist' }).select('username artistName profileImage bio followers');
    res.json({ following });
  } catch (error) { next(error); }
});

router.post('/admin/artist-applications/:id/approve', authenticate, requireRole('admin'), async (req, res, next) => {
  try {
    const artist = await User.findById(req.params.id);
    if (!artist || artist.artistStatus !== 'pending') return res.status(404).json({ error: 'Pending artist application not found.' });
    artist.role = 'artist';
    artist.artistStatus = 'approved';
    await artist.save();
    res.json({ message: 'Artist approved.', artist: { id: artist.id, artistName: artist.artistName, role: artist.role } });
  } catch (error) { next(error); }
});

router.post('/admin/artist-applications/:id/reject', authenticate, requireRole('admin'), async (req, res, next) => {
  try {
    const artist = await User.findOneAndUpdate({ _id: req.params.id, artistStatus: 'pending' }, { artistStatus: 'rejected' }, { new: true });
    if (!artist) return res.status(404).json({ error: 'Pending artist application not found.' });
    res.json({ message: 'Artist application rejected.' });
  } catch (error) { next(error); }
});

router.get('/admin/artist-applications', authenticate, requireRole('admin'), async (_req, res, next) => {
  try {
    const applications = await User.find({ artistStatus: 'pending' }).select('username email artistName bio profileImage followers createdAt');
    res.json({ applications });
  } catch (error) { next(error); }
});

export default router;
