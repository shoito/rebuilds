// Netskope: the part that inspects all traffic of a company has stopped. Does the traffic pass, or does it stop?
//
// One employee sends out a file with customer data and opens a page. Both go through one machine of the service: a proxy,
// and an inspection part that the proxy asks. The control side is somewhere else. It knows the rules and shows the records.
// There is no clock and no network here, only what can happen next. A part that has stopped stays stopped, except the proxy:
// it starts again, and has forgotten everything that was only in its memory.
//
// Taken from docs/decisions/0004 (one table decides, and what passes is recorded), docs/architecture/availability-and-failure-modes.md
// 4.2 (DT-FAIL-001: F06 for the page, F07 for the file, F12 for the control side), docs/decisions/0065 (when the record is
// written) and docs/decisions/0001 and 0006 (a PoP has the rules with it, and never asks the control side about one request).
// Left out: a record that cannot be written (then nothing passes unchecked, F22), a disk that is full, a page with a harmful
// file, a connection that is opened before anybody knows what will be sent over it, and a copy that is inspected later.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  // The proxy asks the control side for the rule, every time.
  { id: 'ask', holds: false, page: 'stop', file: 'stop', ask: true },
  // The rules are in the PoP. When the inspection does not answer, everything stops.
  { id: 'stop', holds: false, page: 'stop', file: 'stop' },
  // When the inspection does not answer, everything passes.
  { id: 'pass', holds: false, page: 'pass', file: 'pass' },
  // One table decides by the kind of traffic. The record is written when the traffic is over. As the documents had it until 2026-12-23.
  { id: 'table', holds: false, page: 'pass', file: 'stop' },
  // The record is on the disk before anything passes. As the documents have it now.
  { id: 'first', holds: true, page: 'pass', file: 'stop', first: true },
];

// How far `npm run lab` goes: three pages, and a proxy that stops three times.
export const deeper = { pages: 3, stops: 3 };

export function model(design, { pages = 1, stops = 1 } = {}) {
  const names = ['the file', 'the page', 'page 2', 'page 3'].slice(0, pages + 1);
  // at: 'no' (nobody has asked for it yet), 'asked', 'through', 'stopped'. checked: the inspection has seen it.
  // record of what passes unchecked: null, 'memory', 'disk', or 'lost' (the proxy has forgotten it).
  const start = {
    control: true, inspection: true, stops: 0,
    asks: names.map((name) => ({ name, at: 'no', checked: false, record: null })),
  };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });

    s.asks.forEach((r, i) => {
      const file = r.name === 'the file';
      const put = (to) => ({ asks: s.asks.map((q, k) => (k === i ? { ...q, ...to } : q)) });
      if (r.at === 'no') can(`the employee ${file ? 'sends' : 'opens'} ${r.name}`, put({ at: 'asked' }), { outside: true });
      if (r.record === 'memory') can(`the record of ${r.name} is written`, put({ record: 'disk' }));
      if (r.at !== 'asked' || (design.ask && !s.control)) return;

      // The inspection finds nothing in a page, and it finds the customer data in the file.
      if (s.inspection) can(`${r.name} is checked`, put({ at: file ? 'stopped' : 'through', checked: true }));
      else if (design[file ? 'file' : 'page'] === 'stop') can(`no answer: ${r.name} is stopped`, put({ at: 'stopped' }));
      else if (design.first && !r.record) can(`the record of ${r.name} is written`, put({ record: 'disk' }));
      else can(`no answer: ${r.name} passes`, put({ at: 'through', record: r.record ?? 'memory' }));
    });

    if (s.control) can('the control side stops', { control: false }, { failure: true });
    if (s.inspection) can('the inspection stops', { inspection: false }, { failure: true });
    // What was not through yet is asked for again by the browser.
    const forget = (q) => (q.record === 'memory' ? { ...q, record: 'lost' } : q);
    if (s.stops < stops) can('the proxy stops and starts again', { stops: s.stops + 1, asks: s.asks.map(forget) }, { failure: true });
    return list;
  }

  function wrong(s) {
    const [file, ...rest] = s.asks;
    if (file.at === 'through') return 'the file left unchecked';
    if (rest.some((r) => r.at === 'asked' || r.at === 'stopped')) return 'a page does not open';
    return rest.some((r) => r.at === 'through' && !r.checked && r.record !== 'disk') ? 'a page passed unchecked, without a record' : null;
  }

  return { start, moves, wrong };
}
