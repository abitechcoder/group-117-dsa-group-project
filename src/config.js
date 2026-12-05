import { DEFAULT_DB_PATH } from './db/connection.js';

const DEFAULT_PORT = 3000;

/**
 * Loads application configuration from environment variables.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{ port: number, dbPath: string }}
 */
export function loadConfig(env = process.env) {
  const rawPort = env.PORT;
  const dbPath = env.DB_PATH && env.DB_PATH.trim() !== '' ? env.DB_PATH.trim() : DEFAULT_DB_PATH;

  if (rawPort === undefined || rawPort.trim() === '') {
    return { port: DEFAULT_PORT, dbPath };
  }

  const parsed = Number(rawPort);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new RangeError(`Invalid PORT "${rawPort}": expected an integer between 0 and 65535.`);
  }

  return { port: parsed, dbPath };
}
