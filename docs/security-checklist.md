# Security Checklist

| What we protect | How it is protected |
|---|---|
| **Ticket QR codes against forgery** | Signed with HMAC-SHA256 (`src/lib/ticketToken.js`) using `TICKET_SECRET` (separate from `JWT_SECRET`) and verified with `crypto.timingSafeEqual`. |
| **Attendee privacy (no PII in QR codes)** | Ticket token payload contains only `{ ref, iat }` (booking reference and issued-at timestamp) — never names, emails, or user IDs. |
| **Double check-in / race conditions** | `sqlite.js` `checkInBooking` performs a single atomic `UPDATE bookings SET status = 'checked_in', ... WHERE UPPER(reference) = UPPER(?) AND status = 'paid'`. |
| **Cancelled, refunded, or wrong-event tickets** | Atomic `UPDATE` requires `status = 'paid'` and matching `event_id` when supplied; rejected with `409`. |
| **Door check-in access control** | `POST /api/checkin` requires a valid bearer token and the `staff` role (`requireRole(..., 'staff')`). |
| **Brute-force login & check-in probing** | Per-IP sliding-window rate limiter (`src/lib/rateLimit.js`) on `POST /api/auth/login` and `POST /api/checkin` returning `429 RATE_LIMITED`. |
| **XSS, MIME sniffing, & referrer leaks** | `src/http/securityHeaders.js` sets `Content-Security-Policy` (`script-src 'self'`, no inline scripts), `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer` on all responses. |
| **Secrets management** | `JWT_SECRET` and `TICKET_SECRET` are read from environment variables with no production defaults; `.env` is gitignored and `.env.example` holds placeholders only. |
