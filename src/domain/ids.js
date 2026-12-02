import { randomInt, randomUUID } from 'node:crypto';

// Unambiguous uppercase characters safe to read aloud (excludes 0, O, 1, I, L).
const REFERENCE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const REFERENCE_GROUP_LENGTH = 4;

/**
 * Generates a unique internal identifier using node:crypto.
 * @returns {string}
 */
export function newId() {
  return randomUUID();
}

/**
 * Generates a short, readable booking reference code safe to read aloud (e.g. "K7M9-P2X4").
 * Uses node:crypto exclusively.
 * @returns {string}
 */
export function newReference() {
  const part = () => {
    let chunk = '';
    for (let i = 0; i < REFERENCE_GROUP_LENGTH; i += 1) {
      chunk += REFERENCE_ALPHABET[randomInt(0, REFERENCE_ALPHABET.length)];
    }
    return chunk;
  };
  return `${part()}-${part()}`;
}
