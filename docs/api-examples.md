# API Examples (Build 8)

Start the server with a private `JWT_SECRET` of at least 32 characters:

```powershell
$env:JWT_SECRET = '<at-least-32-random-characters>'
npm start
```

Never commit the secret. Passwords are accepted only by signup/login and are
stored as scrypt hashes. Money is always in whole cents (or kobo).

## 1. Health check

```bash
curl -s http://localhost:3000/health
```

## 2. Sign up and obtain an organizer token

```bash
curl -s -X POST http://localhost:3000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"name":"Organizer","email":"organizer@example.test","password":"<PASSWORD>","role":"organizer"}'
```

Copy the returned token as `<ORGANIZER_TOKEN>`.

## 3. Create an event (`POST /api/events`)

```bash
curl -s -X POST http://localhost:3000/api/events \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <ORGANIZER_TOKEN>" \
  -d '{"title":"Lagos JS & Systems Night","city":"Lagos","venue":"Landmark Centre","startsAt":"2026-12-20T18:00:00Z"}'
```

Copy the returned `id` as `<EVENT_ID>`.

## 4. Add a ticket tier (`POST /api/events/:id/tiers`)

```bash
curl -s -X POST http://localhost:3000/api/events/<EVENT_ID>/tiers \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <ORGANIZER_TOKEN>" \
  -d '{"name":"General Admission","priceCents":500000,"capacity":100}'
```

Copy the returned `id` as `<TIER_ID>`.

## 5. Publish the event

```bash
curl -s -X POST http://localhost:3000/api/events/<EVENT_ID>/publish \
  -H "Authorization: Bearer <ORGANIZER_TOKEN>"
```

Unpublishing uses `POST /api/events/<EVENT_ID>/unpublish` with the same header.
Organizers can list only their own drafts and events at `GET /api/events/mine`.

## 6. Search and view public events

```bash
curl -s "http://localhost:3000/api/events?q=lagos&city=Lagos&maxPriceCents=600000&onlyAvailable=true&sortBy=price"
curl -s http://localhost:3000/api/events/<EVENT_ID>
```

## 7. Sign up and obtain an attendee token

```bash
curl -s -X POST http://localhost:3000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"name":"Ada","email":"ada@example.test","password":"<PASSWORD>","role":"attendee"}'
```

Copy the returned token as `<ATTENDEE_TOKEN>`. Login uses
`POST /api/auth/login` with the same email and password. `GET /api/auth/me`
returns the current account without its password hash.

## 8. Book tickets (`POST /api/bookings`)

```bash
curl -s -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>" \
  -d '{"tierId":"<TIER_ID>","attendeeName":"Ada","quantity":2}'
```

Copy the returned `reference` as `<BOOKING_REF>`.

## 9. View private tickets, pay, or cancel

```bash
curl -s http://localhost:3000/api/bookings \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>"

curl -s http://localhost:3000/api/bookings/<BOOKING_REF> \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>"

curl -s -X POST http://localhost:3000/api/bookings/<BOOKING_REF>/pay \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>" \
  -d '{}'

curl -s -X POST http://localhost:3000/api/bookings/<BOOKING_REF>/pay \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>" \
  -d '{"decline":true}'

curl -s -X POST http://localhost:3000/api/bookings/<BOOKING_REF>/cancel \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>"
```

An attendee requesting another user's booking receives `NOT_FOUND`. Requests
without a valid bearer token receive `UNAUTHENTICATED`; endpoints for the wrong
role receive `FORBIDDEN`.

## 10. Preview a refund, then cancel

Check the whole-cent refund before asking the attendee to confirm cancellation.
Paid bookings receive 100% at least 7 days before the event, 50% from 2 days up
to 7 days, and 0% inside 2 days. Pending bookings have a refund of 0 cents.

```bash
curl -s http://localhost:3000/api/bookings/<BOOKING_REF>/refund-preview \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>"
```

Cancel with the existing endpoint in section 9. A paid booking is marked
`refunded`, including when the refund amount is zero; its seats are released
once.

## 11. Join a sold-out tier and accept an offer

```bash
curl -s -X POST http://localhost:3000/api/waitlist \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>" \
  -d '{"tierId":"<TIER_ID>","quantity":1}'

curl -s http://localhost:3000/api/waitlist/offers \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>"

curl -s -X POST http://localhost:3000/api/waitlist/offers/<OFFER_ID>/accept \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>"
```

An offer reserves its seats for 10 minutes. Accepting creates a pending
booking, which can be paid using the endpoint in section 9. Joining a tier that
is not sold out returns `NOT_SOLD_OUT`; trying to accept after the deadline
returns `OFFER_EXPIRED`.
