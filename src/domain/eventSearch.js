import { DomainError } from './errors.js';
import { mergeSort } from './sorting.js';

function assertList(summaries) {
  if (!Array.isArray(summaries)) {
    throw new DomainError('VALIDATION', 'summaries must be an array.');
  }
}

function assertDate(value, fieldName) {
  if (value === undefined || value === null || value === '') {
    return;
  }
  if (typeof value !== 'string') {
    throw new DomainError('VALIDATION', `${fieldName} must be a real ISO date.`);
  }

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (
      date.getUTCFullYear() !== Number(year) ||
      date.getUTCMonth() !== Number(month) - 1 ||
      date.getUTCDate() !== Number(day)
    ) {
      throw new DomainError('VALIDATION', `${fieldName} must be a real ISO date.`);
    }
    return;
  }

  const calendarMatch = /^(\d{4})-(\d{2})-(\d{2})T/.exec(value);
  if (calendarMatch) {
    const [, year, month, day] = calendarMatch;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (
      date.getUTCFullYear() !== Number(year) ||
      date.getUTCMonth() !== Number(month) - 1 ||
      date.getUTCDate() !== Number(day)
    ) {
      throw new DomainError('VALIDATION', `${fieldName} must be a real ISO date.`);
    }
  }

  if (!value.includes('T') || Number.isNaN(Date.parse(value))) {
    throw new DomainError('VALIDATION', `${fieldName} must be a real ISO date.`);
  }
}

function lower(value) {
  return typeof value === 'string' ? value.toLowerCase() : '';
}

function eventDateValue(event) {
  const value = event.startsAt ?? event.date;
  return typeof value === 'string' ? Date.parse(value) : Number.NaN;
}

function cheapestPrice(event) {
  if (typeof event.cheapestPriceCents === 'number') {
    return event.cheapestPriceCents;
  }
  if (typeof event.priceCents === 'number') {
    return event.priceCents;
  }
  if (!Array.isArray(event.tiers) || event.tiers.length === 0) {
    return null;
  }
  const prices = event.tiers.map((tier) => tier.priceCents).filter(Number.isSafeInteger);
  return prices.length === 0 ? null : Math.min(...prices);
}

function availability(event) {
  if (typeof event.totalSeatsRemaining === 'number') {
    return event.totalSeatsRemaining;
  }
  if (typeof event.seatsRemaining === 'number') {
    return event.seatsRemaining;
  }
  if (typeof event.availableSeats === 'number') {
    return event.availableSeats;
  }
  if (!Array.isArray(event.tiers)) {
    return 0;
  }
  return event.tiers.reduce((total, tier) => total + (tier.seatsRemaining ?? 0), 0);
}

function toBoundary(value, isTo) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return Date.parse(value);
  }
  const suffix = isTo ? 'T23:59:59.999Z' : 'T00:00:00.000Z';
  return Date.parse(`${value}${suffix}`);
}

export function filterEvents(summaries, criteria = {}) {
  assertList(summaries);
  if (!criteria || typeof criteria !== 'object' || Array.isArray(criteria)) {
    throw new DomainError('VALIDATION', 'criteria must be an object.');
  }

  const { q, city, from, to, maxPriceCents, onlyAvailable } = criteria;
  assertDate(from, 'from');
  assertDate(to, 'to');

  if (
    maxPriceCents !== undefined &&
    (!Number.isSafeInteger(maxPriceCents) || maxPriceCents < 0)
  ) {
    throw new DomainError(
      'VALIDATION',
      'maxPriceCents must be a non-negative whole number.'
    );
  }

  const query = typeof q === 'string' ? q.trim().toLowerCase() : '';
  const cityQuery = typeof city === 'string' ? city.trim().toLowerCase() : '';
  const fromTime = from ? toBoundary(from, false) : null;
  const toTime = to ? toBoundary(to, true) : null;

  return summaries.filter((event) => {
    if (query) {
      const haystack = `${event.title ?? ''} ${event.venue ?? ''}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    if (cityQuery && lower(event.city).trim() !== cityQuery) return false;

    const dateTime = eventDateValue(event);
    if (fromTime !== null && (!Number.isFinite(dateTime) || dateTime < fromTime)) return false;
    if (toTime !== null && (!Number.isFinite(dateTime) || dateTime > toTime)) return false;

    if (maxPriceCents !== undefined) {
      const price = cheapestPrice(event);
      if (price === null || price > maxPriceCents) return false;
    }
    if (onlyAvailable === true && availability(event) <= 0) return false;
    return true;
  });
}

function compareTitleThenId(left, right) {
  const titleComparison = String(left.title ?? '').localeCompare(String(right.title ?? ''));
  if (titleComparison !== 0) return titleComparison;
  return String(left.id ?? '').localeCompare(String(right.id ?? ''));
}

export function sortEvents(summaries, sortBy = 'date') {
  assertList(summaries);
  if (!['date', 'price', 'availability'].includes(sortBy)) {
    throw new DomainError('VALIDATION', `Unknown sort option "${sortBy}".`);
  }

  return mergeSort(summaries, (left, right) => {
    let primary = 0;
    if (sortBy === 'date') {
      const leftDate = eventDateValue(left);
      const rightDate = eventDateValue(right);
      if (!Number.isFinite(leftDate) && !Number.isFinite(rightDate)) primary = 0;
      else if (!Number.isFinite(leftDate)) primary = 1;
      else if (!Number.isFinite(rightDate)) primary = -1;
      else primary = leftDate - rightDate;
    } else if (sortBy === 'price') {
      const leftPrice = cheapestPrice(left);
      const rightPrice = cheapestPrice(right);
      if (leftPrice === null && rightPrice === null) primary = 0;
      else if (leftPrice === null) primary = 1;
      else if (rightPrice === null) primary = -1;
      else primary = leftPrice - rightPrice;
    } else {
      primary = availability(right) - availability(left);
    }
    return primary !== 0 ? primary : compareTitleThenId(left, right);
  });
}

export function searchEvents(summaries, criteria = {}, sortBy = 'date') {
  assertList(summaries);
  return sortEvents(filterEvents(summaries, criteria), sortBy);
}
