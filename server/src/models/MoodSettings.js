import mongoose from 'mongoose';

const moodSettingsSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
}, { versionKey: false });

export default mongoose.model('MoodSettings', moodSettingsSchema);
