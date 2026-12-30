// Fair allocation of suits to a saint's waiting queue (pure).
// Rule: whoever received the fewest suits so far (history + this plan) goes first; ties go to the earliest
// reservation, then to the given order. Priority is re-evaluated after every suit.

/**
 * @param candidates [{reservationId, personId, createdAt, qty}]
 * @param received Map(personId -> suits received in the past)
 * @param slots how many suits are available
 * @returns [{reservationId, personId}] one entry per suit, in hand-out order
 */
export function proposeAllocation(candidates, received, slots) {
  const remaining = new Map(candidates.map((c) => [c.reservationId, c.qty]));
  const planned = new Map();
  const score = (p) => (received.get(p) ?? 0) + (planned.get(p) ?? 0);
  const out = [];
  while (out.length < slots) {
    let best = null;
    for (const c of candidates) {
      if ((remaining.get(c.reservationId) ?? 0) <= 0) continue;
      if (best === null || score(c.personId) < score(best.personId) || (score(c.personId) === score(best.personId) && c.createdAt < best.createdAt)) best = c;
    }
    if (best === null) break;
    out.push({ reservationId: best.reservationId, personId: best.personId });
    remaining.set(best.reservationId, remaining.get(best.reservationId) - 1);
    planned.set(best.personId, (planned.get(best.personId) ?? 0) + 1);
  }
  return out;
}
