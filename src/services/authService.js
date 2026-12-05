import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { signToken } from '../lib/token.js';

const ROLES = new Set(['attendee', 'organizer', 'staff']);
const INVALID_CREDENTIALS_MESSAGE = 'Email or password is incorrect.';
const DUMMY_PASSWORD_HASH = await hashPassword('invalid-login-placeholder');

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

function validateSignup(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new DomainError('VALIDATION', 'Signup details must be an object.');
  }
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = input.password;
  const name = typeof input.name === 'string' && input.name.trim()
    ? input.name.trim()
    : email.split('@')[0];
  const role = input.role ?? 'attendee';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new DomainError('VALIDATION', 'A valid email address is required.');
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw new DomainError('VALIDATION', 'Password must be at least 8 characters long.');
  }
  if (!ROLES.has(role)) {
    throw new DomainError('VALIDATION', 'Role must be attendee, organizer, or staff.');
  }
  return { email, password, name, role };
}

export function createAuthService(repository, secret = process.env.JWT_SECRET) {
  if (!repository) throw new TypeError('authService requires a repository.');
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new TypeError('JWT_SECRET must contain at least 32 characters.');
  }

  return {
    async signup(input) {
      const { email, password, name, role } = validateSignup(input);
      if (await repository.getUserByEmail(email)) {
        throw new DomainError('EMAIL_TAKEN', 'An account with this email already exists.');
      }

      const user = {
        id: newId(),
        email,
        name,
        role,
        passwordHash: await hashPassword(password),
        createdAt: new Date().toISOString(),
      };

      let savedUser;
      try {
        savedUser = await repository.createUser(user);
      } catch (error) {
        if (
          error?.code === 'ERR_SQLITE_CONSTRAINT_UNIQUE' ||
          error?.code === 'SQLITE_CONSTRAINT_UNIQUE'
        ) {
          throw new DomainError('EMAIL_TAKEN', 'An account with this email already exists.');
        }
        throw error;
      }

      return { user: publicUser(savedUser), token: signToken(savedUser, secret) };
    },

    async login(input) {
      const email = input && typeof input.email === 'string'
        ? input.email.trim().toLowerCase()
        : '';
      const password = input && typeof input.password === 'string' ? input.password : '';
      const user = email ? await repository.getUserByEmail(email) : null;
      const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
      if (!valid) {
        throw new DomainError('INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
      }
      return { user: publicUser(user), token: signToken(user, secret) };
    },

    async getMe(userId) {
      const user = await repository.getUserById(userId);
      if (!user) {
        throw new DomainError('UNAUTHENTICATED', 'A valid bearer token is required.');
      }
      return publicUser(user);
    },
  };
}
