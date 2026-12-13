import Mood from '../models/Mood.js';
import MoodSettings from '../models/MoodSettings.js';

const defaultMoods = [
  { key: 'indie-alternative', name: 'Indie & alternative', query: 'Indie', color: '#b67c5c', image: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=250&q=80', position: 0 },
  { key: 'slow-morning', name: 'For a slow morning', query: 'Slow', color: '#829283', image: 'https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?auto=format&fit=crop&w=250&q=80', position: 1 },
  { key: 'electronic', name: 'Electronic', query: 'Electronic', color: '#766b88', image: 'https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=250&q=80', position: 2 },
  { key: 'jazz-blues', name: 'Jazz & blues', query: 'Jazz', color: '#b28c5e', image: 'https://images.unsplash.com/photo-1511192336575-5a79af67a629?auto=format&fit=crop&w=250&q=80', position: 3 },
  { key: 'folk-stories', name: 'Folk stories', query: 'Folk', color: '#6f8b92', image: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=250&q=80', position: 4 },
  { key: 'fresh-finds', name: 'Fresh finds', query: 'Fresh', color: '#967d8a', image: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=250&q=80', position: 5 },
];

export async function listMoods() {
  const initialized = await MoodSettings.exists({ key: 'browse-moods-seeded' });
  if (!initialized) {
    try {
      await Mood.insertMany(defaultMoods, { ordered: false });
    } catch (error) {
      if (error.code !== 11000 && !error.writeErrors?.every((item) => item.code === 11000)) throw error;
    }
    try {
      await MoodSettings.updateOne(
        { key: 'browse-moods-seeded' },
        { $setOnInsert: { key: 'browse-moods-seeded' } },
        { upsert: true },
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  return Mood.find().sort({ position: 1, name: 1 });
}
