// Browser Run: the page has taken over the browser that an AI program uses. What stays safe?
//
// A borrows a browser for its AI program, and B borrows one too. In the end A gives its browser back.
// One thing is given and may happen at any moment while A has the browser: the page takes it over. From then on the
// browser does what the page wants. There is no clock and no network here, only what can happen next.
// Taken from egress-control.md 4.2 and 4.7 (where a browser may go, and what a person lets out), isolation.md 4.5 and 5
// (a browser is thrown away; the program on the host stops) and pool-and-capacity.md 4.4 (lending).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
// The first three fail even when the program on the host never stops.
export const designs = [
  { id: 'inside', holds: false, steady: true, one: true, inside: true }, // the browser itself keeps to the allowed addresses
  { id: 'gate', holds: false, steady: true, one: true }, // a gate outside does it. One browser is cleaned and lent again
  { id: 'fresh', holds: false, steady: true, next: true }, // a new browser for everybody. A person may let "the next thing" out
  { id: 'written', holds: false },          // an approval names one receiver, as the documents had it until 2026-12-23
  { id: 'now', holds: true, first: true },  // the host notes a loan before it hands the browser over (isolation.md 4.5)
];

// How far `npm run lab` goes.
export const deeper = { stops: 3, calls: 3, asks: 3 };

export function model(design, { stops = 1, calls = 1, asks = 1 } = {}) {
  // Two browsers, 0 and 1 (or only one). `table` is what the program on the host knows, `notes` is what it has written down.
  const all = design.one ? ['free'] : ['free', 'free'];
  const start = {
    a: null, b: null,                       // which browser they have
    back: false, over: false,               // A has given it back; it was cleaned or thrown away
    table: all, notes: all, up: true, stops: 0,
    bad: false,                             // the page has taken it over
    approval: 'none', asks: 0, calls: 0, sent: [],
  };
  const put = (row, i, value) => row.map((x, k) => (k === i ? value : x));

  function moves(s) {
    if (wrong(s)) return [];                // the harm is done, and nothing can undo it
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const outside = { outside: true };
    const failure = { failure: true };
    const waits = s.a === null && s.notes.includes('lent');    // noted for A, but not handed over yet

    if (s.up) {
      const free = s.table.indexOf('free');
      const lent = { table: put(s.table, free, 'lent'), notes: put(s.notes, free, 'lent') };
      if (s.a === null && !waits) can('A borrows a browser', design.first ? lent : { a: free, table: lent.table });
      if (waits) can('A gets the browser', { a: s.notes.indexOf('lent') });
      if (!design.first && !design.steady && s.table[s.a] === 'lent' && s.notes[s.a] === 'free') can('the host notes the loan', { notes: put(s.notes, s.a, 'lent') });
      if ((s.a !== null || waits) && s.b === null && free >= 0) can('B borrows a browser', { b: free, ...lent }); // in one step
      // A browser that was taken over says that it is clean.
      if (s.back && s.table[s.a] === 'lent' && s.b !== s.a) {
        const after = design.one ? 'free' : 'gone';
        can('the used browser is cleared away', { over: true, table: put(s.table, s.a, after), notes: put(s.notes, s.a, after) });
      }
    }
    if (s.a !== null && !s.back) {
      if (!s.bad) can('the page takes over the browser', { bad: true }, failure);
      can('A gives the browser back', { back: true, approval: 'none' });
      // A receiver that is not on the list: the program asks, and a person looks at it.
      if (!design.one && s.approval === 'none' && s.asks < asks) can('the program asks to send a report', { approval: 'asked', asks: s.asks + 1 }, outside);
      if (s.approval === 'asked') can('the person approves', { approval: 'given' }, outside);
    }
    // Everything that leaves the browser goes through the host.
    if (s.a !== null && s.up && !s.over) {
      if (s.approval === 'given') can('the report is sent', { approval: 'none', sent: [...s.sent, 'report'] });
      if (s.bad && s.calls < calls) {
        const byApproval = design.next && s.approval === 'given';
        can('the browser calls a stranger', {
          calls: s.calls + 1,
          sent: design.inside || byApproval ? [...s.sent, 'to a stranger'] : s.sent,
          approval: byApproval ? 'none' : s.approval,
        }, outside);
      }
    }
    // The program on the host stops, and the browsers go on. It comes back with what it had written down.
    if (!design.steady && s.up && s.stops < stops) can('the program on the host stops', { up: false, stops: s.stops + 1 }, failure);
    if (!s.up) can('the program on the host is back', { up: true, table: s.notes });
    return list;
  }

  function wrong(s) {
    if (s.sent.includes('to a stranger')) return design.inside ? 'it went to a stranger' : 'something else was done with the approval';
    if (s.b === null || s.b !== s.a) return null;
    if (design.one) return s.bad ? 'the page is still there when B comes' : null;
    return 'B is in the browser of A';
  }

  return { start, moves, wrong };
}
