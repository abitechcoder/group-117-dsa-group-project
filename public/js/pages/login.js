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
  if (user.role === 'staff') return '/checkin.html';
  return '/index.html';
}

const switchLink = document.querySelector('#auth-switch-link');
if (switchLink && safeNextPath) {
  const target = new URL(switchLink.getAttribute('href'), window.location.origin);
  target.searchParams.set('next', safeNextPath);
  switchLink.setAttribute('href', `${target.pathname}${target.search}`);
}

const existingSession = getSession();
if (existingSession) {
  getMe().then(({ user }) => {
    saveSession({ ...existingSession, user });
    window.location.replace(destination(user));
  }).catch(() => clearSession());
}

const loginForm = document.querySelector('#login-form');
if (loginForm) {
  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = document.querySelector('#login-message');
    const button = form.querySelector('.auth-submit');
    message.classList.remove('error-message');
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
      message.classList.add('error-message');
      message.textContent = error.message;
      button.disabled = false;
    }
  });
}

const signupForm = document.querySelector('#signup-form');
if (signupForm) {
  signupForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = document.querySelector('#signup-message');
    const button = form.querySelector('.auth-submit');
    message.classList.remove('error-message');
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
      message.classList.add('error-message');
      message.textContent = error.message;
      button.disabled = false;
    }
  });
}

document.querySelectorAll('[data-toggle-password]').forEach((toggle) => {
  toggle.addEventListener('click', () => {
    const input = document.getElementById(toggle.dataset.togglePassword);
    if (!input) return;
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    toggle.textContent = isHidden ? 'Hide' : 'Show';
    toggle.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    toggle.setAttribute('aria-pressed', String(isHidden));
  });
});
