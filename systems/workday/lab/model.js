// Workday: somebody's pay is corrected late. Is the difference paid exactly once?
//
// One employee, and the pay days of April and May. The pay is 3 a month. At some moment people find out: it should be 4, since April.
// Every pay day has a run. It reads the data once, and pays some time later. From the fourth design on, people can also ask for
// an extra run, which pays only differences. There is no clock here, only what can happen next.
//
// Taken from docs/architecture/payroll-engine.md 4.1 (when a run may pay), 5.2 (what it keeps of what it has read), 7.1 and 7.2
// (which correction is noted, and how large the difference is), and from docs/decisions/0026 and 0028.
// Left out: tax and insurance. Tried on their own (docs/architecture/design-log.md, 2026-12-24) and also left out here:
// runs that are cancelled, amounts that are paid only once, people who have left, and the way to the bank.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  // The new value replaces the old one, and nobody looks back.
  { id: 'overwrite', holds: false },
  // Values have a start date. A later run pays for every change that is dated before its month.
  { id: 'dated', holds: false, later: true, always: true },
  // A later run pays what is missing, but only for a month that was already paid when the correction came. As the documents had it until 2026-12-23.
  { id: 'compared', holds: false, later: true, compares: true },
  // Every correction is noted, also for a month that is not paid yet.
  { id: 'noted', holds: false, later: true, compares: true, always: true, extra: true },
  // And a run pays only if no other run has paid since it read. Otherwise it reads again. As the documents have it now.
  { id: 'checked', holds: true, later: true, compares: true, always: true, extra: true, checks: true },
];

// How far `npm run lab` goes: also June, three corrections, and two extra runs.
export const deeper = { months: 3, turns: 3, extras: 2 };

// What was paid for a month so far, by all runs together.
export const paidFor = (s, m) => s.runs.reduce((sum, r) => sum + (r.paid ? r.read.amounts[m] : 0), 0);

export function model(design, { months = 2, turns = 1, extras = 1 } = {}) {
  const names = [...['April', 'May', 'June'].slice(0, months), ...['extra', 'second extra'].slice(0, design.extra ? extras : 0)];
  const all = [...Array(months).keys()];

  // pay: what every month since April should be, as people know it now. turns: how often it was corrected.
  // notes: for each month, the newest correction that a later run still has to look at (0: none).
  // runs: `read` has an amount for every month that the run looks at, the newest correction that it knows, and how many runs had paid by then.
  const start = { pay: 3, turns: 0, notes: all.map(() => 0), runs: names.map(() => ({ read: null, paid: false })) };

  // What a run adds for a month that was paid before. Without a comparison, it is the new value minus the old one.
  const difference = (s, m) => (design.later && s.notes[m] ? s.pay - (design.compares ? paidFor(s, m) : 3) : 0);

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const done = s.runs.filter((r) => r.paid).length;

    if (s.turns < turns) {
      const no = s.turns + 1;
      can('people correct the pay', { pay: s.pay + 1, turns: no, notes: s.notes.map((n, m) => (design.always || s.runs[m].paid ? no : n)) }, { outside: true });
    }

    s.runs.forEach((r, i) => {
      if (r.paid) return;
      const run = `the ${names[i]} run`;
      const set = (to) => s.runs.map((x, k) => (k === i ? { ...r, ...to } : x));
      // Its own month in full, and the differences of the months that were paid before. null: it does not look at this month.
      const amounts = all.map((m) => (m === i ? s.pay : s.runs[m].paid ? difference(s, m) : null));
      const read = { runs: set({ read: { amounts, no: s.turns, done } }) };

      if (!r.read) {
        const extra = i >= months;
        const ready = extra ? all.some((m) => s.runs[m].paid && s.notes[m]) : i === 0 || s.runs[i - 1].paid;
        if (ready) can(`${run} reads`, read, { outside: extra });
      } else if (design.checks && r.read.done !== done) {
        can(`${run} reads again`, read);
      } else {
        // The notes that it had read are done with. One that came later stays.
        // Without a comparison nobody wrote down what the run of a month had seen, so only a later run ends a note.
        const ends = (n, m) => n <= r.read.no && (design.compares ? r.read.amounts[m] !== null : i > 0);
        can(`${run} ${r.read.amounts.some(Boolean) ? 'pays' : 'has nothing to pay'}`, { runs: set({ paid: true }), notes: s.notes.map((n, m) => (ends(n, m) ? 0 : n)) });
      }
    });
    return list;
  }

  // Judged for every month: what was paid, and what the next run will add because it is noted.
  function wrong(s) {
    const off = all.map((m) => paidFor(s, m) + difference(s, m) - s.pay);
    if (off.some((n) => n < 0)) return 'a difference is forgotten';
    return off.some((n) => n > 0) ? 'a difference is paid twice' : null;
  }

  return { start, moves, wrong, difference };
}
