import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  audience: { type: String, enum: ['user', 'artist', 'all-users', 'all-artists'], required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  body: { type: String, required: true, trim: true, maxlength: 1000 },
  targetType: { type: String, enum: ['song', 'playlist'] },
  targetId: { type: mongoose.Schema.Types.ObjectId },
  readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

export default mongoose.model('Notification', notificationSchema);
