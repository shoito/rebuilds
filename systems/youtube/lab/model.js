// YouTube: why can the number of views go down later? Is every real view counted once, and is exactly that paid?
//
// One video, two devices, and two days with a midnight in between. A is a person who watches the video. B turns out not to be a
// real viewer: that is given here, and found by the check that makes a day final. How it is found is left out on purpose.
// A device keeps its message until it hears "received". If the answer is lost, it sends the same message again.
//
// Taken from docs/architecture/view-counting-and-analytics.md 4.2 (when the service says "received"), 5.2 (the running number, the
// final number, and to which day a view belongs), docs/architecture/monetization-and-payouts.md 7.1 (only final numbers are paid)
// and docs/decisions/0007. Left out: the hours between midnight and the final number, views that last over midnight, new rules for a
// day that was already paid, and the split of the money. They were tried on their own (docs/architecture/design-log.md, 2026-12-24).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  // Every message adds one. Nobody looks at it again, so the number never goes down.
  { id: 'adds', holds: false },
  // Every day is checked before it is paid. What is not real is taken out, so the number can go down.
  { id: 'checked', holds: false, checks: true },
  // The same view counts once. It belongs to the day when it was watched, so a late one opens that day again.
  { id: 'watched', holds: false, checks: true, once: true, by: 'watched' },
  // It belongs to the day when it arrived, and every day is judged alone. As the documents had it until 2026-12-23.
  { id: 'arrived', holds: false, checks: true, once: true },
  // The same, but a day is compared with the days before, and leaves out what they have counted. As the documents have it now.
  { id: 'compared', holds: true, checks: true, once: true, before: true },
];

// How far `npm run lab` goes: three days, and three answers that are lost.
export const deeper = { days: 3, failures: 3 };

export function model(design, { days = 2, failures = 1 } = {}) {
  const all = [...Array(days).keys()];

  // began: the day when it started watching. waits: it has not heard "received" yet. came: the days on which its message arrived.
  // finals: who is counted on each day, once the day is final. paid: how many views were paid for each day.
  const nobody = { began: null, waits: false, came: [] };
  const start = { day: 0, A: nobody, B: nobody, finals: all.map(() => null), paid: all.map(() => 0), changed: false, failures: 0 };

  // Who counts on a day, from what has arrived so far.
  function count(s, d, checks) {
    return ['A', 'B'].filter((v) => !(checks && v === 'B')).flatMap((v) => {
      const { began, came } = s[v];
      if (design.by === 'watched') return began === d && came.length ? [v] : [];
      if (design.before && came.some((c) => c < d)) return [];
      const times = came.filter((c) => c === d).length;
      return Array(design.once ? Math.min(times, 1) : times).fill(v);
    });
  }

  // What everybody sees: the final numbers, and the running number of the days that are not final yet.
  const shown = (s) => all.reduce((sum, d) => sum + (s.finals[d] ?? count(s, d, false)).length, 0);

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const put = (old, d, x) => old.map((o, i) => (i === d ? x : o));
    const last = s.day === days - 1;

    for (const v of ['A', 'B']) {
      const { began, waits, came } = s[v];
      if (began === null && !s.finals[days - 1]) can(`${v} starts watching`, { [v]: { ...nobody, began: s.day, waits: true } }, { outside: true });
      if (!waits) continue;
      // A message that is slow and one that is lost are the same here: it is sent until the answer is there.
      const arrived = { began, came: [...came, s.day] };
      can(`the message of ${v} arrives`, { [v]: { ...arrived, waits: false } });
      if (s.failures < failures) can(`it arrives, but the answer to ${v} is lost`, { [v]: { ...arrived, waits: true }, failures: s.failures + 1 }, { failure: true });
    }

    if (!last) can('midnight', { day: s.day + 1 });

    for (const d of all) {
      const no = `day ${d + 1}`;
      const now = count(s, d, design.checks);
      // A day is over at midnight. The last one is over when nobody waits for an answer any more.
      const over = d < s.day || (last && !s.A.waits && !s.B.waits);
      if (!s.finals[d] && over && (d === 0 || s.finals[d - 1])) can(`${no} is made final`, { finals: put(s.finals, d, now) });
      if (s.finals[d] && now.length !== s.finals[d].length) can(`${no} is made final again`, { finals: put(s.finals, d, now), changed: true });
      if (s.finals[d] && s.finals[d].length !== s.paid[d]) can(`${no} is paid`, { paid: put(s.paid, d, s.finals[d].length) });
    }
    return list;
  }

  // Judged when every day is final and paid.
  function wrong(s) {
    if (s.changed) return 'a final number has changed';
    const counted = s.finals.flat();
    if (counted.includes('B')) return 'paid for a view that is not real';
    const times = s.finals.map((f) => f.filter((v) => v === 'A').length);
    if (times.some((n) => n > 1)) return 'one view is counted twice';
    if (counted.length > 1) return 'one view is counted on two days';
    return s.A.began !== null && !counted.length ? 'a real view is not counted' : null;
  }

  return { start, moves, wrong, shown };
}
