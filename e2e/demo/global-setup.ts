import { unlinkSync } from 'node:fs';
import { resolve } from 'node:path';

// Every recording starts from an empty database, so the demo always shows the
// same story whatever was recorded before.
const backendDir = resolve(__dirname, '../../backend');
const dbFiles = ['habits.demo.db', 'habits.demo.db-shm', 'habits.demo.db-wal'];

export default async function globalSetup() {
  for (const file of dbFiles) {
    try {
      unlinkSync(resolve(backendDir, file));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }
}
