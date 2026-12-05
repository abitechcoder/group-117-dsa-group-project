# API Examples (Build 4)

Start the server first:

```bash
npm start
```

All mutating endpoints identify the caller with the `x-user-id` header until Build 7 adds authentication. Money is always in whole cents (or kobo).

## 1. Health check

```bash
curl -s http://localhost:3000/health
```

## 2. Create an event (`POST /api/events`)

```bash
curl -s -X POST http://localhost:3000/api/events \
  -H "Content-Type: application/json" \
  -H "x-user-id: org-1" \
  -d '{
    "title": "Lagos JS & Systems Night",
    "city": "Lagos",
    "venue": "Landmark Centre",
    "startsAt": "2026-12-20T18:00:00Z"
  }'
```

Copy the returned `id` as `<EVENT_ID>`.

## 3. Add a ticket tier (`POST /api/events/:id/tiers`)

```bash
curl -s -X POST http://localhost:3000/api/events/<EVENT_ID>/tiers \
  -H "Content-Type: application/json" \
  -H "x-user-id: org-1" \
  -d '{
    "name": "General Admission",
    "priceCents": 500000,
    "capacity": 100
  }'
```

Copy the returned `id` as `<TIER_ID>`.

## 4. Publish the event (`POST /api/events/:id/publish`)

```bash
curl -s -X POST http://localhost:3000/api/events/<EVENT_ID>/publish \
  -H "x-user-id: org-1"
```

*(To unpublish later: `curl -s -X POST http://localhost:3000/api/events/<EVENT_ID>/unpublish -H "x-user-id: org-1"`.)*

## 5. Search, filter, and sort published events (`GET /api/events`)

```bash
curl -s "http://localhost:3000/api/events?q=lagos&city=Lagos&maxPriceCents=600000&onlyAvailable=true&sortBy=price"
```

## 6. Book tickets (`POST /api/bookings`)

```bash
curl -s -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -H "x-user-id: attendee-1" \
  -d '{
    "tierId": "<TIER_ID>",
    "attendeeName": "Ada",
    "quantity": 2
  }'
```

Copy the returned `reference` as `<BOOKING_REF>`.

## 7. Pay for a booking (`POST /api/bookings/:reference/pay`)

Success:

```bash
curl -s -X POST http://localhost:3000/api/bookings/<BOOKING_REF>/pay \
  -H "Content-Type: application/json" \
  -H "x-user-id: attendee-1" \
  -d '{}'
```

Simulated decline (returns `402` with `PAYMENT_DECLINED`; booking remains `pending` so you can retry):

```bash
curl -s -X POST http://localhost:3000/api/bookings/<BOOKING_REF>/pay \
  -H "Content-Type: application/json" \
  -H "x-user-id: attendee-1" \
  -d '{"decline": true}'
```

## 8. Cancel an unpaid booking (`POST /api/bookings/:reference/cancel`)

```bash
curl -s -X POST http://localhost:3000/api/bookings/<BOOKING_REF>/cancel \
  -H "x-user-id: attendee-1"
```
