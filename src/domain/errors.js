/**
 * Domain-level error carrying a machine-readable error code.
 */
export class DomainError extends Error {
  /**
   * @param {string} code - Machine-readable error code (e.g. 'VALIDATION', 'NOT_FOUND', 'SOLD_OUT').
   * @param {string} message - Human-readable description of the error.
   * @param {unknown} [details] - Optional structured context about the error.
   */
  constructor(code, message, details) {
    if (typeof code !== 'string' || code.trim() === '') {
      throw new TypeError('DomainError requires a non-empty string code');
    }
    super(message);
    this.name = 'DomainError';
    this.code = code.trim();
    if (details !== undefined) {
      this.details = details;
    }
    Error.captureStackTrace?.(this, DomainError);
  }
}
