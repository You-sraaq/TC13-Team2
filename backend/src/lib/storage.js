import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';

const root = path.resolve(env.UPLOAD_DIR);

/** Absolute path of a stored file. Keys are generated here, never taken from users. */
export const filePath = (key) => path.join(root, key);

export async function storeFile(buffer) {
  await mkdir(root, { recursive: true });
  const key = `${randomUUID()}.pdf`;
  await writeFile(filePath(key), buffer, { flag: 'wx' });
  return key;
}

export async function deleteFile(key) {
  try {
    await unlink(filePath(key));
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Could not delete a stored file:', error.message);
  }
}
