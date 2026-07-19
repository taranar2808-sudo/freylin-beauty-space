import 'dotenv/config';
import Database from 'better-sqlite3';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DB_PATH = path.resolve(process.env.DB_PATH || path.join(__dirname, '../../data/freylin.db'));

mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// schema.sql uses IF NOT EXISTS throughout, so applying it on every
// connection is idempotent and doubles as the db:init step.
db.exec(readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

export default db;
export { DB_PATH };
