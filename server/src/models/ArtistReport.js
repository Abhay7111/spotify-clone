import mongoose from 'mongoose';

const artistReportSchema = new mongoose.Schema({
  artist: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  category: {
    type: String,
    enum: ['Spam or misleading', 'Harassment or hate', 'Impersonation', 'Copyright or ownership', 'Inappropriate content', 'Other'],
    required: true,
  },
  details: { type: String, required: true, trim: true, maxlength: 1000 },
  status: { type: String, enum: ['open', 'resolved'], default: 'open' },
  reviewedAt: Date,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

artistReportSchema.index({ artist: 1, createdAt: -1 });
artistReportSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model('ArtistReport', artistReportSchema);
