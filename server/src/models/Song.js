import mongoose from 'mongoose';

const commentSchema = new mongoose.Schema({
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  body: { type: String, required: true, trim: true, maxlength: 1000 },
}, { timestamps: true });

const songSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  titleKey: { type: String, select: false },
  artistName: { type: String, required: true, trim: true, maxlength: 80 },
  artist: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  audioUrl: { type: String, required: true },
  posterUrl: { type: String, default: '' },
  duration: { type: Number, min: 0, default: 0 },
  tags: { type: [{ type: String, trim: true, maxlength: 24 }], default: [] },
  likes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  savedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  comments: [commentSchema],
  published: { type: Boolean, default: true },
  createdByAdmin: { type: Boolean, default: false },
}, { timestamps: true });

songSchema.pre('validate', function () {
  if ((this.isNew || this.isModified('title')) && typeof this.title === 'string') this.titleKey = this.title.trim().toLowerCase();
});
songSchema.set('toJSON', { transform: (_document, value) => {
  delete value.titleKey;
  return value;
} });
songSchema.index({ title: 'text', artistName: 'text' });
songSchema.index({ titleKey: 1 }, { unique: true, partialFilterExpression: { titleKey: { $type: 'string' } }, name: 'unique_song_title_key' });
export default mongoose.model('Song', songSchema);
