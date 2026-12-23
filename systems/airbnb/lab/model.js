// Airbnb: can one night be sold twice, or can a guest pay and end up with neither the room nor the money?
//
// One room, one night, two guests. A is slow to pay. B wants the same night and pays at once.
// There is no clock and no network here, only what can happen next.
// Taken from booking-and-holds.md 6.2 (booking), 7.2 (what may change into what), 7.4 (the watcher),
// availability-and-calendars.md 4.5 and 4.6 (the row of a night) and payments-and-fx.md 4.2 and 6.4 (late money).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'look', holds: false },                                          // look first, write later
  { id: 'row', holds: false, row: true },                                // one row per night, held for 10 minutes. As the documents had it until 2026-12-23
  { id: 'again', holds: false, row: true, again: true },                 // when the news arrives, look for the row before confirming
  { id: 'back', holds: true, row: true, again: true, back: true },       // whoever ends or finds an ended booking returns the money. As the documents have it now
];

// How far `npm run lab` goes: how often the card company may fail to answer. The watcher gives up after three times.
export const deeper = { silent: 3 };

export function model(design, { silent = 0 } = {}) {
  // a, b: a booking. rowA, rowB: does this guest hold the night? card: A's money. told: A's payment is recorded.
  const start = { a: 'none', b: 'none', sawA: false, sawB: false, rowA: false, rowB: false, late: false, card: 'none', told: false, news: false, heard: null, silent: 0 };
  const over = (s) => s.a === 'cancelled';

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const outside = { outside: true };

    // Booking. Without a rule in the database, looking and writing are two steps.
    if (!design.row) {
      if (s.a === 'none' && !s.sawA && !s.rowB) can('A sees a free night', { sawA: true });
      if (s.b === 'none' && !s.sawB && !s.rowA) can('B sees a free night', { sawB: true }, outside);
      if (s.a === 'none' && s.sawA) can('A books', { a: 'pending', rowA: true });
      if (s.b === 'none' && s.sawB) can('B books', { b: 'booked', rowB: true });
    } else {
      if (s.a === 'none') can('A books', { a: 'pending', rowA: true });
      // A hold that is past its time gives way to the next guest.
      if (s.b === 'none' && s.a !== 'none' && (!s.rowA || (s.late && s.a === 'pending'))) can('B books', { b: 'booked', rowB: true, rowA: false }, outside);
    }

    // A pays, sooner or later. The card company knows first.
    if (s.a === 'pending' && s.card === 'none') can('A pays', { card: 'paid' }, outside);
    // Payments writes it down and sends word. Until now it also returned the money if the booking was over by then.
    if (s.card === 'paid' && !s.told) can('the payment is recorded', { told: true, news: true, card: design.row && !design.back && over(s) ? 'returned' : 'paid' });
    if (s.news) {
      if (over(s)) can('the news arrives', { news: false, card: design.back && s.card === 'paid' ? 'returned' : s.card });
      else if (s.a === 'booked') can('the news arrives', { news: false });
      else can('the news arrives', { news: false, ...confirm(s, design.again) });
    }

    // Ten minutes. After that the watcher asks the card company, and then decides on what it heard.
    if (design.row && s.a === 'pending' && !s.late) can('10 minutes pass', { late: true });
    if (s.late && s.a === 'pending') {
      const cancel = { a: 'cancelled', rowA: false };
      if (s.heard) can('the watcher decides', { heard: null, ...(s.heard === 'paid' ? confirm(s, true) : cancel) });
      else can('the watcher asks', { heard: s.card });
      if (!s.heard && s.silent < silent) can('no answer', { silent: s.silent + 1, ...(s.silent === 2 && cancel) }, { failure: true });
    }
    return list;
  }

  // The money is there. Is the night? The watcher always looked. The news did not.
  function confirm(s, look) {
    if (!look || s.rowA) return { a: 'booked' };
    if (!s.rowB) return { a: 'booked', rowA: true };
    return { a: 'cancelled', card: 'returned' };
  }

  function wrong(s) {
    if ((s.rowA || s.a === 'booked') && s.rowB) return 'two guests, one night';
    if (s.a === 'cancelled' && s.card === 'paid') return 'paid, but no room';
    return null;
  }

  return { start, moves, wrong };
}
