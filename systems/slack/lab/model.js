// Slack: can a reader's screen stay different from the server's record?
//
// One channel and one reader. There is no clock and no network here, only what can happen next.
// Taken from ADR-0001 (a number per channel), ADR-0002 (the record is the truth, delivery may drop),
// realtime.md 3.1 (subscribe first, then read the last number) and 11.3 (the relay gives up).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'plain', holds: false },
  { id: 'numbered', holds: false, numbers: true },
  { id: 'written', holds: false, numbers: true, asksOnReturn: 'copy' },   // what the documents said until 2026-12-23
  { id: 'record', holds: false, numbers: true, asksOnReturn: 'record' },
  { id: 'compare', holds: true, numbers: true, asksOnReturn: 'record', compares: 'record' },
  { id: 'compare-copy', holds: true, numbers: true, asksOnReturn: 'copy', compares: 'copy' }, // what they say now (realtime.md 6): one change to 'written'
];

// How far `npm run lab` goes: one step deeper than the page, which has to answer at once on a phone.
export const deeper = { posts: 4, failures: 3 };

export function model(design, { posts = 3, failures = 2, kinds = ['tunnel', 'drop', 'twice'] } = {}) {
  const start = {
    record: 0,     // the last number written to the record
    copy: 0,       // how far the read-only copy has caught up
    relayed: 0,    // how far the relay has gone
    line: 'up',    // up, down, or opening (subscribed, but the last number is not read yet)
    flying: [],    // sent to the phone, not there yet
    screen: [],    // what the reader sees, in the order shown
    early: [],     // on the phone, but a number before it is missing
    asking: null,  // the phone asked for what is missing, at least up to this number
    failures: 0,
  };
  const last = (s) => Math.max(0, ...s.screen);

  function receive(s, n) {
    if (!design.numbers) return { ...s, screen: [...s.screen, n] };
    if (n <= last(s) || s.early.includes(n)) return s;
    return show({ ...s, early: [...s.early, n].sort((a, b) => a - b) });
  }

  // Show what follows on without a gap. If a gap is left, ask for what is missing.
  function show(s) {
    const screen = [...s.screen];
    const early = s.early.filter((n) => n > last(s));
    while (early[0] === Math.max(0, ...screen) + 1) screen.push(early.shift());
    const asking = s.asking ?? (early.length ? early.at(-1) : null);
    return { ...s, screen, early, asking };
  }

  // The copy answers if it has reached the number asked for. If not, the record does.
  function answer(s) {
    const upTo = s.copy >= s.asking ? s.copy : s.record;
    const screen = [...s.screen];
    for (let n = last(s) + 1; n <= upTo; n++) screen.push(n);
    return show({ ...s, screen, asking: null });
  }

  function comeBack(s) {
    const t = { ...s, line: 'up' };
    if (!design.asksOnReturn) return t;
    const told = s[design.asksOnReturn];
    return told > last(s) ? { ...t, asking: told } : t;
  }

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next, ...kind });
    const fail = (name, next) => s.failures < failures && kinds.includes(name) && can(name, { ...next, failures: s.failures + 1 }, { failure: true });

    if (s.record < posts) can('post', { ...s, record: s.record + 1 }, { outside: true });
    if (s.copy < s.record) can('copy', { ...s, copy: s.copy + 1 });
    if (s.relayed < s.record) {
      const n = s.relayed + 1;
      can('send', { ...s, relayed: n, flying: s.line === 'down' ? s.flying : [...s.flying, n] });
      fail('drop', { ...s, relayed: n });
    }
    if (s.line === 'up' && s.relayed) fail('twice', { ...s, flying: [...s.flying, s.relayed] });
    if (s.line === 'up' && s.flying.length) can('arrive', receive({ ...s, flying: s.flying.slice(1) }, s.flying[0]));
    if (s.line === 'up' && s.asking) can('answer', answer(s));
    if (s.line !== 'down') fail('tunnel', { ...s, line: 'down', flying: [], early: [], asking: null });
    if (s.line === 'down') can('dial', { ...s, line: 'opening' });
    if (s.line === 'opening') can('back', comeBack(s));
    if (design.compares && s.line === 'up' && !s.asking && s[design.compares] > last(s)) can('compare', { ...s, asking: s[design.compares] });
    return list;
  }

  function wrong(s) {
    if (new Set(s.screen).size < s.screen.length) return 'twice';
    if (s.screen.some((n, i) => n < s.screen[i - 1])) return 'order';
    return s.screen.length < s.record ? 'missing' : null;
  }

  return { start, moves, wrong };
}
