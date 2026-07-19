// Portfolio image storage: sharp processing + disk layout. The only place
// that knows where uploaded files live and what is done to them.
import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

// Uploaded photos are user content, not part of the codebase (gitignored).
// Relative paths resolve against the project root, same as DB_PATH; tests
// point this at a throwaway directory.
export const PORTFOLIO_UPLOADS_DIR = path.resolve(
  process.env.PORTFOLIO_UPLOADS_DIR ?? './uploads/portfolio');

fs.mkdirSync(PORTFOLIO_UPLOADS_DIR, { recursive: true });

// Processing policy: cap width at 1600px (never enlarge smaller images) and
// re-encode everything to webp — uniform format, good quality/size ratio,
// and re-encoding strips any active payload a crafted "image" might carry.
const MAX_WIDTH = 1600;
export const ALLOWED_UPLOAD_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Decode, resize and save an uploaded image buffer.
 *
 * The filename is a fresh uuid — never the client's original name, so no
 * collisions and no untrusted characters ever reach the filesystem.
 * sharp failing to decode the buffer is the real content-type check (the
 * multipart MIME header is client-controlled): callers should map that
 * rejection to a 400.
 *
 * @param {Buffer} buffer — raw upload
 * @returns {Promise<string>} the stored filename, e.g. 'a1b2….webp'
 */
export async function processAndSaveImage(buffer) {
  const filename = `${crypto.randomUUID()}.webp`;
  await sharp(buffer)
    .rotate() // honor EXIF orientation before it is lost in re-encoding
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .webp()
    .toFile(path.join(PORTFOLIO_UPLOADS_DIR, filename));
  return filename;
}

/**
 * Remove a stored image. A file that is already gone is not an error —
 * the DB row is the source of truth and the delete must not fail on an
 * out-of-sync disk.
 */
export async function deleteImage(filename) {
  try {
    await unlink(path.join(PORTFOLIO_UPLOADS_DIR, path.basename(filename)));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}
