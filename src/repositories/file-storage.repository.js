import { mkdir, copyFile, open, rm, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { AppError } from '../utils/app-error.js';
const projectRoot = fileURLToPath(new URL('../../', import.meta.url));

export function outsideProject(directory) {
  const part = relative(resolve(projectRoot), resolve(directory));
  return Boolean(part) && (part === '..' || part.startsWith('..' + sep) || isAbsolute(part));
}

export function createFileStorage(directory) {
  const root = resolve(directory);
  function target(key) {
    if (!/^[a-f0-9-]{36}\.bin$/.test(key)) throw new AppError('FILE_NOT_FOUND');
    return join(root, key);
  }
  return {
    async initialize() {
      try {
        await mkdir(root, { recursive: true });
        if (!outsideProject(await realpath(root))) throw new Error('UPLOAD_DIR debe estar fuera del repositorio.');
        const probe = join(root, '.write-check-' + randomUUID());
        const handle = await open(probe, 'wx');
        await handle.close();
        await rm(probe);
      } catch (cause) { throw new AppError('UPLOAD_STORAGE_UNAVAILABLE', { cause }); }
    },
    async save(file) {
      const key = randomUUID() + '.bin';
      try { await copyFile(file.path, target(key), constants.COPYFILE_EXCL); return key; }
      catch (cause) {
        await rm(target(key), { force: true }).catch(() => {});
        throw new AppError('UPLOAD_STORAGE_UNAVAILABLE', { cause });
      }
    },
    async read(key) {
      try { return (await open(target(key), 'r')).createReadStream(); }
      catch (cause) { throw new AppError(cause.code === 'ENOENT' ? 'FILE_NOT_FOUND' : 'UPLOAD_STORAGE_UNAVAILABLE', { cause }); }
    },
    async remove(key) {
      try { await rm(target(key), { force: true }); }
      catch (cause) { throw new AppError('UPLOAD_STORAGE_UNAVAILABLE', { cause }); }
    }
  };
}
