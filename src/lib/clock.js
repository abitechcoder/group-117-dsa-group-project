export function createClock(now = () => new Date()) {
  if (typeof now !== 'function') {
    throw new TypeError('clock requires a function that returns the current time.');
  }

  return Object.freeze({
    now() {
      const value = now();
      const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
      if (Number.isNaN(date.getTime())) {
        throw new TypeError('clock returned an invalid date.');
      }
      return date;
    },
  });
}
