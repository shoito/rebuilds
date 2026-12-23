// Shopify: 200,000 people want the last units. Why does the shop never sell more than it has?
//
// Two buyers and the last unit: the smallest crowd that can go wrong.
// There is no clock and no network here, only what can happen next.
// Taken from inventory-and-reservations.md 5 (hold, order, release), cart-and-checkout.md 5.3, 7.2 (DT-CHK-001)
// and 8 (the job that asks again), and payments-integration.md 6 (a notice only says "ask the provider").
// Closing a payment page takes no time here. In the documents it does, and money that still arrives on it goes back.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'look', holds: false },                            // the page shows the count, and every payment becomes an order
  { id: 'check', holds: false, checks: true },             // the unit is taken when the order is made, if there is still one
  { id: 'hold', holds: false, checks: true, takes: true }, // the unit is taken when the payment starts
  // The hold ends after a while, and a payment that comes too late is given back if the unit is gone.
  { id: 'written', holds: false, checks: true, takes: true, ends: true, mixes: true }, // as the documents had it until 2026-12-23
  { id: 'now', holds: true, checks: true, takes: true, ends: true },                   // as they have it now
];

// How far `npm run lab` goes.
export const deeper = { tries: 3, failures: 2 };

export function model(design, { tries = 2, failures = 1 } = {}) {
  // at: where the shop thinks the buyer is: "shop", "bank" (paying), "order" or "refund".
  const start = { stock: 1, failures: 0, buyers: ['A', 'B'].map((name) => ({ name, at: 'shop', left: false, tries: [] })) };

  // Change one buyer, or one of their tries.
  const buyer = (s, b, to) => ({ ...s, buyers: s.buyers.map((x, k) => (k === b ? { ...x, ...to } : x)) });
  const change = (s, b, i, to) => buyer(s, b, { tries: s.buyers[b].tries.map((t, k) => (k === i ? { ...t, ...to } : t)) });
  const release = (s, b, i) => (s.buyers[b].tries[i].hold === 'held' ? { ...change(s, b, i, { hold: 'over' }), stock: s.stock + 1 } : s);

  // The shop asks the provider about try i, and acts on the answer (DT-CHK-001).
  function learn(s, b, i) {
    const { at, tries: all } = s.buyers[b];
    const { page, hold } = all[i];
    if (!design.mixes && i < all.length - 1) return s;                                          // row 0: an earlier try
    if (at !== 'bank' || page === 'open') return s;                                             // rows 1 to 3
    if (page === 'closed') return buyer(release(s, b, i), b, { at: 'shop' });                   // row 4
    const order = buyer(change(s, b, i, { hold: 'sold' }), b, { at: 'order' });
    if (hold === 'held') return order;                                                          // row 7
    if (s.stock > 0 || !design.checks) return { ...order, stock: s.stock - 1 };                 // row 8
    return design.ends ? buyer(change(s, b, i, { page: 'returned' }), b, { at: 'refund' }) : s; // row 9
  }

  function moves(s) {
    const list = [];
    s.buyers.forEach(({ name, at, left, tries: all }, b) => {
      const can = (what, next, kind) => list.push({ name: what, next, ...kind });
      const last = all.length - 1;
      const page = all[last]?.page;

      if (!left && at === 'shop' && s.stock > 0 && all.length < tries) {
        const next = buyer(s, b, { at: 'bank', tries: [...all, { page: 'open', hold: design.takes ? 'held' : 'none', news: false }] });
        can(`${name} starts to pay`, { ...next, stock: s.stock - (design.takes ? 1 : 0) }, { outside: true });
      }
      if (!left && page === 'open') {
        can(`${name} pays`, change(s, b, last, { page: 'paid', news: true }), { outside: true });
        can(`${name} leaves`, buyer(s, b, { left: true }), { outside: true });
        // The shop closes the payment page and lets go of the unit. The provider sends a notice about that too.
        if (at === 'bank') can(`${name} goes back`, buyer(change(release(s, b, last), b, last, { page: 'closed', news: true }), b, { at: 'shop' }), { outside: true });
      }
      all.forEach((t, i) => {
        const read = change(s, b, i, { news: false });
        const notice = `the ${i < last ? 'old ' : ''}notice about ${name}`;
        if (t.news) can(`${notice} arrives`, learn(read, b, i));
        if (t.news && s.failures < failures) can(`${notice} is lost`, { ...read, failures: s.failures + 1 }, { failure: true });
        if (t.hold === 'held' && design.ends) can(`the hold of ${name} ends`, release(s, b, i));
      });
      // A job asks again about everybody the shop still waits for.
      if (at === 'bank' && page !== 'open' && learn(s, b, last) !== s) can(`the shop asks about ${name}`, learn(s, b, last));
    });
    // Failures come last, so the shortest failing order has none if it can do without.
    return [...list.filter((m) => !m.failure), ...list.filter((m) => m.failure)];
  }

  function wrong(s) {
    if (s.buyers.filter((x) => x.at === 'order').length > 1) return 'sold twice';
    for (const { at, left, tries: all } of s.buyers) {
      if (all.some((t) => t.page === 'paid' && !(at === 'order' && t.hold === 'sold'))) return 'paid, no order';
      if (left && all.some((t) => t.hold === 'held')) return 'kept for nobody';
    }
    return null;
  }

  return { start, moves, wrong };
}
