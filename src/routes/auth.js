import { requireUser } from '../http/guards.js';

export function registerAuthRoutes(router, { authService, sendJson, tokenSecret, loginLimiter }) {
  router.post('/api/auth/signup', async ({ res, body }) => {
    const result = await authService.signup(body);
    sendJson(res, 201, result);
  });

  router.post('/api/auth/login', async ({ req, res, body }) => {
    if (loginLimiter) loginLimiter.assertAllowed(req, res);
    const result = await authService.login(body);
    sendJson(res, 200, result);
  });

  router.get('/api/auth/me', async ({ req, res }) => {
    const claims = requireUser(req, tokenSecret);
    const user = await authService.getMe(claims.sub);
    sendJson(res, 200, { user });
  });
}
