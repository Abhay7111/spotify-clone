import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, trim: true, minlength: 2, maxlength: 40 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['listener', 'artist', 'admin'], default: 'listener' },
  artistStatus: { type: String, enum: ['none', 'pending', 'approved', 'rejected'], default: 'none' },
  artistName: { type: String, trim: true, maxlength: 80, default: '' },
  bio: { type: String, maxlength: 500, default: '' },
  profileImage: { type: String, default: '' },
  followers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  following: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  blockedArtists: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  platformBlocked: { type: Boolean, default: false },
  platformBlockedAt: Date,
  likedSongs: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Song' }],
  listeningHistory: [{ song: { type: mongoose.Schema.Types.ObjectId, ref: 'Song' }, playedAt: { type: Date, default: Date.now } }],
  devices: [{ deviceId: { type: String, required: true }, label: { type: String, default: 'Unknown device' }, lastActiveAt: { type: Date, default: Date.now } }],
  passwordResetHash: String,
  passwordResetExpires: Date,
}, { timestamps: true });

export default mongoose.model('User', userSchema);
