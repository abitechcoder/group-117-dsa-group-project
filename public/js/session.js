import { el } from './ui.js';

const SESSION_KEY = 'seatly-session';

export function getSession() {
  const raw = window.localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const session = JSON.parse(raw);
    if (typeof session.token === 'string' && session.user) return session;
  } catch {
    window.localStorage.removeItem(SESSION_KEY);
  }
  return null;
}

export function getToken() {
  return getSession()?.token ?? null;
}

export function saveSession(session) {
  window.localStorage.setItem(SESSION_KEY, JSON.stringify({
    token: session.token,
    user: session.user,
  }));
}

export function clearSession() {
  window.localStorage.removeItem(SESSION_KEY);
}

export function renderAuthenticatedNavigation(activePage, user) {
  const navigation = document.querySelector('.site-header nav');
  if (!navigation || !user) return;

  const links = [
    el('a', {
      className: activePage === 'discover' ? 'active' : '',
      href: '/index.html',
    }, 'Discover'),
    user.role === 'attendee'
      ? el('a', {
        className: activePage === 'tickets' ? 'active' : '',
        href: '/tickets.html',
      }, 'My tickets')
      : null,
    user.role === 'organizer'
      ? el('a', {
        className: activePage === 'organizer' ? 'active' : '',
        href: '/organizer.html',
      }, 'Organizer')
      : null,
    user.role === 'staff'
      ? el('a', {
        className: activePage === 'checkin' ? 'active' : '',
        href: '/checkin.html',
      }, 'Check-in')
      : null,
    el('button', {
      type: 'button',
      className: 'nav-button',
      onClick: () => {
        clearSession();
        window.location.assign('/index.html');
      },
    }, `Sign out (${user.name})`),
  ].filter(Boolean);

  navigation.replaceChildren(...links);
}
