import { DomainError } from '../domain/errors.js';

function splitSegments(pathname) {
  return pathname.split('/').filter((segment) => segment.length > 0);
}

/**
 * Minimal HTTP router supporting method + path matching with :param segments.
 */
export class Router {
  #routes = [];

  /**
   * Registers a route for an HTTP method and path pattern.
   * @param {string} method
   * @param {string} pattern
   * @param {Function} handler
   */
  register(method, pattern, handler) {
    if (typeof method !== 'string' || method.trim() === '') {
      throw new TypeError('Route method must be a non-empty string.');
    }
    if (typeof pattern !== 'string' || !pattern.startsWith('/')) {
      throw new TypeError('Route pattern must start with "/".');
    }
    if (typeof handler !== 'function') {
      throw new TypeError('Route handler must be a function.');
    }

    this.#routes.push({
      method: method.trim().toUpperCase(),
      pattern,
      segments: splitSegments(pattern),
      handler,
    });
    return this;
  }

  get(pattern, handler) {
    return this.register('GET', pattern, handler);
  }

  post(pattern, handler) {
    return this.register('POST', pattern, handler);
  }

  put(pattern, handler) {
    return this.register('PUT', pattern, handler);
  }

  patch(pattern, handler) {
    return this.register('PATCH', pattern, handler);
  }

  delete(pattern, handler) {
    return this.register('DELETE', pattern, handler);
  }

  /**
   * Matches an incoming method and pathname against registered routes.
   * @param {string} method
   * @param {string} pathname
   * @returns {{ handler: Function, params: Record<string, string> } | null}
   */
  match(method, pathname) {
    const normalizedMethod = String(method || '').toUpperCase();
    const requestSegments = splitSegments(pathname);

    for (const route of this.#routes) {
      if (route.method !== normalizedMethod) {
        continue;
      }
      if (route.segments.length !== requestSegments.length) {
        continue;
      }

      const params = {};
      let matched = true;

      for (let i = 0; i < route.segments.length; i += 1) {
        const expected = route.segments[i];
        const actual = requestSegments[i];

        if (expected.startsWith(':') && expected.length > 1) {
          try {
            params[expected.slice(1)] = decodeURIComponent(actual);
          } catch {
            throw new DomainError('INVALID_PATH', 'Malformed URL parameter.');
          }
        } else if (expected !== actual) {
          matched = false;
          break;
        }
      }

      if (matched) {
        return { handler: route.handler, params };
      }
    }

    return null;
  }
}

/**
 * Creates a new Router instance.
 * @returns {Router}
 */
export function createRouter() {
  return new Router();
}
