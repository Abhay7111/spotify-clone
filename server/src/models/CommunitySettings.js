import mongoose from 'mongoose';

export const defaultRoleBackgrounds = {
  listenerBackground: '#10110f',
  artistBackground: '#10110f',
};

const communitySettingsSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'global' },
  listenerBackground: { type: String, default: defaultRoleBackgrounds.listenerBackground },
  artistBackground: { type: String, default: defaultRoleBackgrounds.artistBackground },
}, { timestamps: true });

export default mongoose.model('CommunitySettings', communitySettingsSchema);
