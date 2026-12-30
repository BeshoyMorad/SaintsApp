// Who gets the next suit (pure). One suit is handed out at a time.
// Rule: whoever received a suit the longest time ago goes first. Someone who never received one goes before
// everybody; ties (same last date, or nobody received yet) go to the earliest reservation, then the given order.

/**
 * @param candidates [{reservationId, personId, createdAt}] the waiting reservations of one saint
 * @param lastReceived Map(personId -> sortable "last received" key, e.g. "2026-11-20|..."); missing = never
 * @returns the same candidates, first in line first
 */
export function rankQueue(candidates, lastReceived) {
  const key = (c) => lastReceived.get(c.personId) ?? "";
  return candidates
    .map((c, i) => ({ c, i }))
    .sort((a, b) => {
      const ka = key(a.c);
      const kb = key(b.c);
      if (ka !== kb) return ka < kb ? -1 : 1;
      if (a.c.createdAt !== b.c.createdAt) return a.c.createdAt < b.c.createdAt ? -1 : 1;
      return a.i - b.i;
    })
    .map((x) => x.c);
}
