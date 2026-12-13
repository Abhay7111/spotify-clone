import mongoose from 'mongoose';

const moodSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  query: { type: String, required: true, trim: true, maxlength: 100 },
  color: { type: String, required: true, match: /^#[\da-f]{6}$/i },
  image: { type: String, required: true, maxlength: 500 },
  position: { type: Number, default: 0 },
}, { timestamps: true });

moodSchema.index({ position: 1, name: 1 });
export default mongoose.model('Mood', moodSchema);
