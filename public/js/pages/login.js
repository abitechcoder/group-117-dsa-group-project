import { el } from '../ui.js';
import { getMe, login, signup } from '../api.js';
import { clearSession, getSession, saveSession } from '../session.js';

const nextPath = new URLSearchParams(window.location.search).get('next');
let safeNextPath = null;
if (nextPath) {
  try {
    const candidate = new URL(nextPath, window.location.origin);
    if (candidate.origin === window.location.origin) {
      safeNextPath = `${candidate.pathname}${candidate.search}${candidate.hash}`;
    }
  } catch {
    safeNextPath = null;
  }
}

function destination(user) {
  if (safeNextPath) return safeNextPath;
  if (user.role === 'organizer') return '/organizer.html';
  if (user.role === 'attendee') return '/tickets.html';
  return '/index.html';
}

const existingSession = getSession();
if (existingSession) {
  getMe().then(({ user }) => {
    saveSession({ ...existingSession, user });
    window.location.replace(destination(user));
  }).catch(() => clearSession());
}

document.querySelector('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector('#login-message');
  const button = form.querySelector('button');
  message.textContent = 'Signing in…';
  button.disabled = true;
  try {
    const result = await login({
      email: form.elements.email.value,
      password: form.elements.password.value,
    });
    form.elements.password.value = '';
    saveSession(result);
    window.location.assign(destination(result.user));
  } catch (error) {
    message.textContent = error.message;
    button.disabled = false;
  }
});

document.querySelector('#signup-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector('#signup-message');
  const button = form.querySelector('button');
  message.textContent = 'Creating your account…';
  button.disabled = true;
  try {
    const result = await signup({
      name: form.elements.name.value,
      email: form.elements.email.value,
      password: form.elements.password.value,
      role: form.elements.role.value,
    });
    form.elements.password.value = '';
    saveSession(result);
    window.location.assign(destination(result.user));
  } catch (error) {
    message.textContent = error.message;
    button.disabled = false;
  }
});
