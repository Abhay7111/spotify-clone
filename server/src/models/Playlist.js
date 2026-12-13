import mongoose from 'mongoose';

const playlistSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  songs: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Song' }],
  isPublic: { type: Boolean, default: false },
}, { timestamps: true });

playlistSchema.index({ owner: 1, updatedAt: -1 });
playlistSchema.index({ isPublic: 1, updatedAt: -1 });
export default mongoose.model('Playlist', playlistSchema);
