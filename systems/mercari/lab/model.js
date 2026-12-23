// Mercari: thousands press "buy" at once. Why does only one of them get it, and why does nobody else pay for it?
//
// One item, two buyers. A is slow: A's card company wants to check who it is. B is quick and pays at once.
// There is no clock and no network here, only what can happen next.
// Taken from transactions-and-state-machine.md 5.1 (buying), 6.2 (rows 7 and 10 to 12) and 6.4 (close first, then give up),
// and payments-and-escrow.md 7 and 8.3 (the 30 minutes, and money that comes too late).
// Left out: the daily comparison with the payment company (ledger-and-proceeds.md 9.3). It finds lost money, but a day later.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'look', holds: false },                                     // look first, write later
  { id: 'mark', holds: false, mark: true },                         // the first one takes a mark in a cache, and the cache can lose it
  { id: 'row', holds: false, row: true },                           // the item's own row decides. After 30 minutes: ask, then give up. As the documents had it until 2026-12-23
  { id: 'close', holds: false, row: true, close: true },            // close the payment at the payment company before giving up
  { id: 'back', holds: true, row: true, close: true, back: true },  // and send back money that still comes. As the documents have it now
];

// How far `npm run lab` goes: how many things may go wrong in one story.
export const deeper = { failures: 4 };

export function model(design, { failures = 2 } = {}) {
  // a, b: the deals. saw: A is between looking and writing. money: A's payment, as the payment company has it.
  // news: word of the payment is on its way. heard: what we were told when we asked. slipped: paid although it was closed.
  const start = { a: 'none', b: 'none', saw: false, mark: false, money: 'none', news: false, heard: null, slipped: false, failures: 0 };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const fail = (name, next) => s.failures < failures && can(name, { ...next, failures: s.failures + 1 }, { failure: true });
    const outside = { outside: true };
    const forSale = !['waiting', 'paid'].includes(s.a) && s.b === 'none' && !s.mark;

    // Buying. Only the row looks and writes in one step. B is so quick that it makes no difference.
    if (s.mark) fail('the mark is lost', { mark: false });
    if (s.a === 'none') {
      const buy = { a: 'waiting', money: 'open', mark: false };   // the deal is written, so the mark has done its work
      if (design.row) { if (forSale) can('A buys', buy, outside); }
      else if (s.saw) can('A buys', buy);
      else if (forSale) can(design.mark ? 'A takes the mark' : 'A sees it for sale', { saw: true, mark: !!design.mark }, outside);
    }
    if (forSale) can('B buys', { b: 'bought' }, outside);

    // 30 minutes later the deal still waits for the money.
    if (s.a === 'waiting') {
      if (design.close) {
        // One step at the payment company: either it is closed now, or it was paid before.
        can('we close the payment', s.money === 'taken' ? { a: 'paid' } : { a: 'over', money: 'closed' });
        fail('no answer', {});
      } else if (s.heard) can('we decide', { heard: null, a: s.heard === 'taken' ? 'paid' : 'over' });
      else can('we ask if A paid', { heard: s.money });
    }

    // A pays. The payment company knows first, and then sends word.
    if (s.money === 'open') can('A pays', { money: 'taken', news: true }, outside);
    if (s.money === 'closed') fail('the money had already left', { money: 'taken', news: true, slipped: true });
    if (s.news) {
      can('the news arrives', { news: false, ...(s.a === 'waiting' ? { a: 'paid', heard: null } : s.a === 'over' && design.back ? { money: 'returned' } : {}) });
      if (!s.slipped) fail('the news is lost', { news: false });   // lost after a slip: only the daily comparison finds it
    }
    return list;
  }

  function wrong(s) {
    if (s.a === 'paid' && s.b === 'bought') return 'sold to two people';
    if (s.money === 'taken' && s.a !== 'paid') return s.b === 'bought' ? 'A paid for an item that B got' : 'A paid, but got nothing';
    return null;
  }

  return { start, moves, wrong };
}
