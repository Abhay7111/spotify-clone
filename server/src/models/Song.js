import mongoose from 'mongoose';

const commentSchema = new mongoose.Schema({
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  body: { type: String, required: true, trim: true, maxlength: 1000 },
}, { timestamps: true });

const songSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  artistName: { type: String, required: true, trim: true, maxlength: 80 },
  artist: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  audioUrl: { type: String, required: true },
  posterUrl: { type: String, default: '' },
  duration: { type: Number, min: 0, default: 0 },
  likes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  savedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  comments: [commentSchema],
  published: { type: Boolean, default: true },
  createdByAdmin: { type: Boolean, default: false },
}, { timestamps: true });

songSchema.index({ title: 'text', artistName: 'text' });
export default mongoose.model('Song', songSchema);
