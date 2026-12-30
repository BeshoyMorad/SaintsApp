// Who gets the next suit (pure). One suit is handed out at a time.
// Rule (unchanged from the original agreement): whoever received the fewest suits so far goes first;
// ties go to the earliest reservation, then to the given order.

/**
 * @param candidates [{reservationId, personId, createdAt}] the waiting reservations of one saint
 * @param received Map(personId -> suits received in the past)
 * @returns the same candidates, first in line first
 */
export function rankQueue(candidates, received) {
  const n = (c) => received.get(c.personId) ?? 0;
  return candidates
    .map((c, i) => ({ c, i }))
    .sort((a, b) => {
      if (n(a.c) !== n(b.c)) return n(a.c) - n(b.c);
      if (a.c.createdAt !== b.c.createdAt) return a.c.createdAt < b.c.createdAt ? -1 : 1;
      return a.i - b.i;
    })
    .map((x) => x.c);
}
