import '../config/env.js';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../models/User.js';

const { MONGODB_URI, ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!MONGODB_URI || !ADMIN_USERNAME || !ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
  throw new Error('Set MONGODB_URI, ADMIN_USERNAME, ADMIN_EMAIL, and an ADMIN_PASSWORD of at least 12 characters in the root .env file.');
}

await mongoose.connect(MONGODB_URI);
try {
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  const admin = await User.findOneAndUpdate(
    { email: ADMIN_EMAIL.toLowerCase() },
    { $set: { username: ADMIN_USERNAME, email: ADMIN_EMAIL.toLowerCase(), passwordHash, role: 'admin', artistStatus: 'approved' } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  console.log(`Administrator ready: ${admin.email}`);
} finally {
  await mongoose.disconnect();
}
