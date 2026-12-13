import { Router } from 'express';
import { listMoods } from '../services/moods.js';

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    res.json({ moods: await listMoods() });
  } catch (error) { next(error); }
});

export default router;
