# Build 8 debugging exercise write-up

## Symptom

The FIFO test joined attendees A, B, and C with a frozen clock. After a seat was
freed, the offer did not consistently go to A. Once that ordering issue was
fixed, the expiry test showed that an expired offer could be offered to the
same attendee again instead of passing to B.

## Investigation

I reproduced the issue with three waitlist entries created at the same
timestamp, then inspected the list returned by the repository. The entries
were sorted by `joinedAt` and then by their random UUID. Because the test clock
gave every entry the same timestamp, UUID order was unrelated to join order.
The first failure therefore came from the repository's tie-breaker, not from
seat allocation.

After changing the ordering, I advanced the injected clock past the offer
deadline and inspected the offer and entry statuses. Expiring an offer released
its seat but put the same entry back in `waiting`, so the next offer pass chose
that attendee again.

## Fix

- The memory repository relies on stable insertion order for entries with the
  same join timestamp; SQLite orders ties by its insertion `rowid`.
- An expired offer marks its waitlist entry as `passed`, so it cannot jump back
  ahead of the next attendee. It no longer counts as an active entry, and the
  attendee may join the end of the line again later.
- Offer expiry and seat release happen together in a repository transaction.

## Verification

`node --test test/build8.test.js` now verifies A receives the first offer, the
offer holds the seat, its expiry produces an `OFFER_EXPIRED` response, and B
receives the next offer. The same hold-and-pass sequence is also exercised
against the SQLite repository. The test uses an injected clock, so it does not
wait for a real offer deadline.
