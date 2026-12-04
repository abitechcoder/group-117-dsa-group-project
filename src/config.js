const DEFAULT_PORT = 3000;

/**
 * Loads application configuration from environment variables.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{ port: number }}
 */
export function loadConfig(env = process.env) {
  const rawPort = env.PORT;
  if (rawPort === undefined || rawPort.trim() === '') {
    return { port: DEFAULT_PORT };
  }

  const parsed = Number(rawPort);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new RangeError(`Invalid PORT "${rawPort}": expected an integer between 0 and 65535.`);
  }

  return { port: parsed };
}
