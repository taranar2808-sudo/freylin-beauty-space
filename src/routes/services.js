import { Router } from 'express';
import db from '../db/db.js';

const router = Router();

// The frontend (services.js getServicesForMaster) matches master strictly
// against the capitalized Airtable values 'Antonina' / 'Elena', so the API
// must keep that casing even though the DB stores lowercase keys.
const MASTER_LABEL = { antonina: 'Antonina', elena: 'Elena' };

// Add-on rows (is_addon = 1) stay in this response on purpose: the frontend
// receives them through the same catalog, hides them from the price list by
// category_ru === ADDONS_CATEGORY_RU and offers them as booking checkboxes.
const selectActiveServices = db.prepare(`
  SELECT id, category_ru, category_de, category_ua,
         name_ru, name_de, name_ua,
         price_from, price_to, duration_minutes, master, sort_order
  FROM services
  WHERE active = 1
  ORDER BY master, sort_order, id
`);

router.get('/', (_req, res) => {
  const services = selectActiveServices.all().map(row => ({
    id: row.id,
    category: { ru: row.category_ru, de: row.category_de, ua: row.category_ua },
    name: { ru: row.name_ru, de: row.name_de, ua: row.name_ua },
    price_from: row.price_from,
    price_to: row.price_to,
    duration_minutes: row.duration_minutes,
    master: MASTER_LABEL[row.master] ?? row.master,
    sort_order: row.sort_order,
  }));

  res.json(services);
});

export default router;
