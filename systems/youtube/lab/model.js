// YouTube: why can the number of views go down later? Is every real view counted once, and is exactly that paid?
//
// One video, two people, and midnight on New Year's Eve. Both pressed play at 23:50. A really watched. B turns out not to be a real
// viewer: that is given here, and found by the check just before a day is paid. How it is found is left out on purpose.
// A device keeps its record of the view until it hears "received". If the answer is lost, it sends the same record again.
//
// Taken from docs/architecture/view-counting-and-analytics.md 4.2 (when the service says "received"), 5.2 (the number at once, the
// final number, and to which day a view belongs), docs/architecture/monetization-and-payouts.md 7.1 (only final numbers are paid) and
// docs/decisions/0007. Here a day is checked and paid in one step. Left out: the check after every hour, views that last over
// midnight, new rules for a day that was already paid, and the split of the money (docs/architecture/design-log.md, 2026-12-24).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  // Every record adds one, and the sum is paid. Nobody looks at a record again, so the number never goes down.
  { id: 'adds', holds: false },
  // The records of a day are checked before the day is paid. What is not real is taken out, so the number can go down.
  { id: 'checked', holds: false, checks: true },
  // Every playback has a number of its own, which counts once: on the day when play was pressed.
  { id: 'watched', holds: false, checks: true, once: true, watched: true },
  // It counts on the day when the record arrived, and every day is judged alone. The documents until 2026-12-23 said only: judge all
  // records of the day again. They did not name the day of a late record, and did not look at the day before.
  { id: 'arrived', holds: false, checks: true, once: true },
  // The same, but a day leaves out what the days before have counted. As the documents have it now.
  { id: 'compared', holds: true, checks: true, once: true, before: true },
];

// How far `npm run lab` goes: three days, three lost answers, and the record of B can be late or sent again, too.
export const deeper = { midnights: 2, failures: 3, waiting: ['A', 'B'] };

export function model(design, { midnights = 1, failures = 1, waiting = ['A'] } = {}) {
  // waiting: whose device has not heard "received" yet. today: how many midnights have passed.
  // days: the records that were put into each day, and who was paid for (null: not paid yet).
  // fell: what everybody saw before the number went down, until it goes up again.
  const start = {
    waiting, today: 0, fell: null, failures: 0,
    days: Array.from({ length: midnights + 1 }, (_, d) => ({ records: d || waiting.includes('B') ? [] : ['B'], paid: null })),
  };

  // Who counts on a day. Before the check, B looks like everybody else.
  function counted({ days }, d, checked = days[d].paid !== null) {
    let who = days[d].records.filter((v) => !(design.checks && checked && v === 'B'));
    if (design.once) who = [...new Set(who)];
    if (design.before) who = who.filter((v) => !days.slice(0, d).some((x) => x.records.includes(v)));
    return who;
  }

  // What everybody sees: the days together, checked or not.
  const shown = (s) => s.days.reduce((sum, _, d) => sum + counted(s, d).length, 0);

  function moves(s) {
    const list = [];
    const put = (d, x) => ({ days: s.days.map((old, i) => (i === d ? { ...old, ...x } : old)) });
    function can(name, next, kind) {
      const to = { ...s, ...next };
      const more = shown(to) - shown(s);
      if (more) to.fell = more < 0 ? shown(s) : null;
      list.push({ name, next: to, ...kind });
    }

    for (const v of s.waiting) {
      const d = design.watched ? 0 : s.today;
      const again = s.days.some((x) => x.records.includes(v)) ? ' again' : '';
      const came = put(d, { records: [...s.days[d].records, v] });
      can(`the record of ${v} arrives${again}`, { ...came, waiting: s.waiting.filter((w) => w !== v) });
      if (s.failures < failures) can(`it arrives${again}, but the answer to ${v} is lost`, { ...came, failures: s.failures + 1 }, { failure: true });
    }

    if (s.today < midnights) can('midnight', { today: s.today + 1 });

    s.days.forEach(({ records, paid }, d) => {
      // A day is over at midnight. The last one is over when nobody waits any more. The days are paid one after the other.
      const over = d < s.today || (s.today === midnights && !s.waiting.length);
      const next = s.days.slice(0, d).every((x) => x.paid || !x.records.length);
      if (records.length && !paid && over && next) can(`day ${d + 1} is paid`, put(d, { paid: counted(s, d, true) }));
    });
    return list;
  }

  // Judged when every record is in and every day is paid. A watched once: one view has to be paid, and everybody has to see one.
  function wrong(s) {
    const paid = s.days.flatMap((x) => x.paid ?? []);
    if (paid.includes('B')) return 'a view that is not real is paid';
    if (paid.length > 1) return 'one view is paid twice';
    if (!paid.length) return 'a real view is not paid';
    return shown(s) === 1 ? null : 'everybody sees a wrong number';
  }

  return { start, moves, wrong, counted, shown };
}
