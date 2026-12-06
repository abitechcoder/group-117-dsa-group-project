import { getToken } from './session.js';

async function request(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Unable to reach the server. Check your connection and try again.');
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an invalid response.');
  }
  if (!response.ok) {
    const error = new Error(data?.error?.message || `Request failed (${response.status}).`);
    error.code = data?.error?.code || 'REQUEST_FAILED';
    error.status = response.status;
    throw error;
  }
  return data;
}

export const signup = (details) => request('/api/auth/signup', { method: 'POST', body: details });
export const login = (credentials) => request('/api/auth/login', { method: 'POST', body: credentials });
export const getMe = () => request('/api/auth/me');

export async function listEvents(criteria = {}, sortBy = 'date') {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(criteria)) {
    if (value !== undefined && value !== null && value !== '' && value !== false) {
      query.set(key, String(value));
    }
  }
  if (sortBy) query.set('sortBy', sortBy);
  return request(`/api/events?${query.toString()}`);
}

export const getEvent = (eventId) =>
  request(`/api/events/${encodeURIComponent(eventId)}`);

export const createBooking = (details) =>
  request('/api/bookings', { method: 'POST', body: details });

export const pay = (reference, details = {}) =>
  request(`/api/bookings/${encodeURIComponent(reference)}/pay`, {
    method: 'POST',
    body: { decline: details.decline === true },
  });

export const listBookings = () => request('/api/bookings');
export const getOrganizerEvents = () => request('/api/events/mine');

export const cancelBooking = (reference) =>
  request(`/api/bookings/${encodeURIComponent(reference)}/cancel`, { method: 'POST' });

export const previewCancellation = (reference) =>
  request(`/api/bookings/${encodeURIComponent(reference)}/refund-preview`);

export const joinWaitlist = (tierId, quantity = 1) =>
  request('/api/waitlist', { method: 'POST', body: { tierId, quantity } });

export const listWaitlistOffers = () => request('/api/waitlist/offers');

export const acceptWaitlistOffer = (offerId) =>
  request(`/api/waitlist/offers/${encodeURIComponent(offerId)}/accept`, { method: 'POST' });

export const createEvent = (details) =>
  request('/api/events', { method: 'POST', body: details });

export const addTier = (eventId, details) =>
  request(`/api/events/${encodeURIComponent(eventId)}/tiers`, {
    method: 'POST',
    body: details,
  });

export const publishEvent = (eventId) =>
  request(`/api/events/${encodeURIComponent(eventId)}/publish`, { method: 'POST' });

export const checkInTicket = ({ token, eventId }) =>
  request('/api/checkin', {
    method: 'POST',
    body: eventId ? { token, eventId } : { token },
  });
