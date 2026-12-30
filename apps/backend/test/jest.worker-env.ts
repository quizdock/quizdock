/**
 * Points this worker at its own database and Redis database, prepared by
 * `test/jest.global-setup.ts`: `<database>_test_<worker>` and Redis database
 * `<worker>`. Runs before each test file, so before anything reads the variables.
 */
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const worker = Number(process.env.JEST_WORKER_ID ?? '1');

const database = process.env.QUIZDOCK_TEST_DATABASE_URL;
if (database) {
  const url = new URL(database);
  url.pathname = `${url.pathname}_${worker}`;
  process.env.DATABASE_URL = url.toString();
}

const redis = process.env.QUIZDOCK_TEST_REDIS_URL;
if (redis) {
  const url = new URL(redis);
  url.pathname = `/${worker}`;
  process.env.REDIS_URL = url.toString();
}

// Files of its own too: the default folder is the development one, and is not there on every machine.
process.env.MEDIA_DIR = join(tmpdir(), `quizdock-test-media-${worker}`);
mkdirSync(process.env.MEDIA_DIR, { recursive: true });

// An application that starts creates the shipped samples of the home page, for as long as it takes:
// a suite over by then would leave them to the next one of this worker, in the same database.
process.env.SOLO_SAMPLES = 'unlisted';

export {};
