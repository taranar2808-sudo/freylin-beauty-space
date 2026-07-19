import { Router } from 'express';
import db from '../db/db.js';

// Same casing contract as /services: DB stores lowercase keys, the public
// API answers with the capitalized labels the frontend compares against.
const MASTER_LABEL = { antonina: 'Antonina', elena: 'Elena' };
const MASTER_KEY = { Antonina: 'antonina', Elena: 'elena' };

const selectActive = db.prepare(`
  SELECT id, master, image_filename, caption FROM portfolio
  WHERE active = 1 AND (@master IS NULL OR master = @master)
  ORDER BY sort_order, id
`);

const router = Router();

router.get('/', (req, res) => {
  let masterKey = null;
  if (req.query.master !== undefined) {
    masterKey = MASTER_KEY[req.query.master];
    if (!masterKey) {
      return res.status(400).json({ error: "Parameter 'master' must be 'Antonina' or 'Elena'" });
    }
  }
  res.json(selectActive.all({ master: masterKey }).map(row => ({
    id: row.id,
    master: MASTER_LABEL[row.master] ?? row.master,
    image_url: `/uploads/portfolio/${row.image_filename}`,
    caption: row.caption ?? '',
  })));
});

export default router;
