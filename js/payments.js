// Pure payment rules.
export const DEFAULT_SUIT_PRICE = 250;

/** Suits a person is on the hook for in one reservation (cancelled = only those already taken). */
export const suitsOrdered = (r) => (r.status === "cancelled" ? r.taken : r.qty + r.taken);
export const amountDue = (suits, price) => suits * price;
export const balance = (due, paid) => ({ remaining: Math.max(0, due - paid), overpaid: Math.max(0, paid - due) });
/** "unpaid" | "partial" | "paid" */
export const paymentState = (due, paid) => (due <= paid ? "paid" : paid > 0 ? "partial" : "unpaid");
