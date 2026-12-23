// Netskope: the part that inspects all traffic of a company has stopped. Does the traffic pass, or does it stop?
//
// One employee opens a page, and sends a list of customers to the outside by mistake. Both go through one machine: a proxy,
// and an inspection part that the proxy asks. The control side is somewhere else, and it is the one that knows the rules.
// There is no clock and no network here, only what can happen next. A part that has stopped stays stopped, except the proxy:
// it starts again, and has forgotten everything that was only in its memory.
//
// Taken from docs/decisions/0004 (one table decides, and what passes is recorded), docs/architecture/availability-and-failure-modes.md
// 4.2 (DT-FAIL-001: F06 for the page, F07 for the list, F12 for the control side), docs/decisions/0065 (when the record is
// written) and docs/decisions/0001 and 0006 (a PoP has the rules with it, and never asks the control side about one request).
// Left out: a record that cannot be written (then nothing passes unchecked, F22), a disk that is full or lost, a rule that
// changes, a page with something harmful in it, a copy that is inspected later, and a connection that is opened before anybody
// knows what will be sent over it.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  // The proxy asks the control side for the rule, every time.
  { id: 'ask', holds: false, page: 'stop', list: 'stop', ask: true },
  // The rules are with the proxy. When the inspection does not answer, everything stops.
  { id: 'stop', holds: false, page: 'stop', list: 'stop' },
  // When the inspection does not answer, everything passes.
  { id: 'pass', holds: false, page: 'pass', list: 'pass' },
  // One table decides by the kind of traffic. The record is written when the traffic is over. As the documents had it until 2026-12-23.
  { id: 'table', holds: false, page: 'pass', list: 'stop' },
  // The record is on the disk before anything passes. As the documents have it now.
  { id: 'first', holds: true, page: 'pass', list: 'stop', first: true },
];

// How far `npm run lab` goes: three pages, and a proxy that stops three times.
export const deeper = { pages: 3, stops: 3 };

export function model(design, { pages = 1, stops = 1 } = {}) {
  const names = ['the page', 'the list', 'page 2', 'page 3'].slice(0, pages + 1);
  // at: 'no' (the employee has not asked for it yet), 'asked', 'through', 'stopped'. checked: the inspection has seen it.
  // record of a page that passes unchecked: null, 'memory', 'disk', or 'lost' (the proxy has forgotten it).
  const start = {
    control: true, inspection: true, stops: 0,
    asks: names.map((name) => ({ name, at: 'no', checked: false, record: null })),
  };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });

    s.asks.forEach((r, i) => {
      const { name, record } = r;
      const customers = name === 'the list';
      const put = (to) => ({ asks: s.asks.map((q, k) => (k === i ? { ...q, ...to } : q)) });
      if (r.at === 'no') can(`the employee ${customers ? 'sends' : 'opens'} ${name}`, put({ at: 'asked' }), { outside: true });
      if (record === 'memory') can(`the record of ${name} is written`, put({ record: 'disk' }));
      if (r.at !== 'asked' || (design.ask && !s.control)) return;

      // The inspection finds nothing in a page, and it finds the customers in the list.
      if (s.inspection) can(`${name} is checked`, put({ at: customers ? 'stopped' : 'through', checked: true }));
      else if (design[customers ? 'list' : 'page'] === 'stop') can(`no answer: ${name} is stopped`, put({ at: 'stopped' }));
      else if (design.first && !record) can(`the record of ${name} is written`, put({ record: 'disk' }));
      // A list that is outside is outside, with a record or without one. So only the records of pages are followed.
      else can(`no answer: ${name} passes`, put({ at: 'through', record: customers ? null : record ?? 'memory' }));
    });

    if (s.control) can('the control side stops', { control: false }, { failure: true });
    if (s.inspection) can('the inspection stops', { inspection: false }, { failure: true });
    // A proxy that lets nothing pass unchecked has no record to forget. What was not through yet, the browser asks for again.
    if (design.page === 'pass' && s.stops < stops && s.asks.some((r) => r.at !== 'no')) {
      const forget = (r) => (r.record === 'memory' ? { ...r, record: 'lost' } : r);
      can('the proxy stops and starts again', { stops: s.stops + 1, asks: s.asks.map(forget) }, { failure: true });
    }
    return list;
  }

  function wrong(s) {
    const opened = s.asks.filter((r) => r.name !== 'the list');
    if (s.asks.some((r) => r.name === 'the list' && r.at === 'through')) return 'the list is outside';
    if (opened.some((r) => r.at === 'asked')) return 'a page waits for the rule';
    if (opened.some((r) => r.at === 'stopped')) return 'a page is stopped';
    return opened.some((r) => r.at === 'through' && !r.checked && r.record !== 'disk') ? 'nobody can tell that a page was not checked' : null;
  }

  return { start, moves, wrong };
}
