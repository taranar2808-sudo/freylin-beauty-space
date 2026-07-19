// npm run db:init — creates the SQLite file from schema.sql if missing.
// Safe to run repeatedly: the schema only uses CREATE ... IF NOT EXISTS.
import db, { DB_PATH } from './db.js';

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all()
  .map(row => row.name);

console.log(`Database ready at ${DB_PATH}`);
console.log(`Tables: ${tables.join(', ')}`);
