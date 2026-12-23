// ServiceNow: by when does somebody have to act on a problem that came on Friday evening?
//
// One case, reported on Friday at 17. The desk closes at 18 and opens again on Monday at 9. The promise is two working hours,
// and the time stands still while the person on duty waits for an answer. So without a question the deadline is Monday at 10.
// There is no clock and no network here. Time is a short row of hours, and one move goes to the next one.
// Taken from sla-and-calendars.md 4 (counting working time), 6.4 (DT-SLA-001: what a save does to the clock),
// 6.6 (a pause) and 7 (the timer that rings at the deadline).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
// The first three fail even with a timer that is never late.
export const designs = [
  { id: 'wall', holds: false, exact: true, wall: true, forgets: true }, // adds two hours to the clock on the wall
  { id: 'hours', holds: false, exact: true, forgets: true }, // counts working hours, but not that we wait for an answer
  { id: 'moved', holds: false, exact: true, leaves: true },  // moves the deadline after the answer, but the old timer stays set
  { id: 'written', holds: false },            // takes the old timer away, as the documents had it until 2026-12-23
  { id: 'now', holds: true, looks: true },    // every save first looks whether the deadline has passed (6.4)
];

// How far `npm run lab` goes.
export const deeper = { hours: 12, asks: 4 };

// The row: 0 is Friday 17 to 18, 1 is Friday 18 to 19, 2 is the rest until Monday 9, 3 is Monday 9 to 10, and so on.
const promised = 2;
const works = (hour) => hour === 0 || hour > 2;

export function model(design, { hours = 7, asks = 1 } = {}) {
  // The end of the hour in which so many working hours are used up (addBusinessTime in 4.2).
  const end = (working) => {
    let hour = 0;
    for (let n = 0; n < working; hour++) if (design.wall || works(hour)) n++;
    return hour;
  };
  // What the record says: `deadline`, `paused` (working hours that we waited) and `blamed` (the deadline that was missed).
  // What really happened: `used` (working hours that were ours) and `missed` (when they were used up).
  const start = { now: 0, state: 'open', deadline: end(promised), timers: [end(promised)], asks: 0, since: null, paused: 0, blamed: null, used: 0, missed: null };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    if (s.state === 'solved') return list;

    // 7: a timer rings a few seconds after its time, or an hour later when the database had to move. Anything can come first.
    const due = s.timers.filter((at) => at <= s.now);
    if (due.length) {
      const at = Math.min(...due);
      const counts = s.state === 'open' || design.forgets; // while we wait for an answer, a timer changes nothing (DT-SLA-002)
      can('the timer rings', { timers: s.timers.filter((x) => x !== at), blamed: s.blamed ?? (counts ? at : null) });
      if (design.exact) return list;
    }
    if (s.now < hours) {
      const used = s.used + (s.state === 'open' && works(s.now) ? 1 : 0);
      can(s.now === 2 ? 'the weekend passes' : 'an hour passes', { now: s.now + 1, used, missed: s.missed ?? (used === promised ? s.now + 1 : null) });
    }

    // 6.4: the deadline has passed, but its timer has not rung. The save writes down the miss before it does anything else.
    const late = design.looks && s.deadline !== null && s.deadline <= s.now ? { blamed: s.blamed ?? s.deadline } : {};
    if (s.state === 'open' && s.asks < asks) {
      const stop = design.forgets ? {} : { deadline: null, timers: design.leaves ? s.timers : [] };
      can('the person on duty asks', { ...late, ...stop, state: 'waiting', since: s.now, asks: s.asks + 1 }, { outside: true });
    }
    if (s.state === 'waiting') {
      let paused = s.paused;
      for (let hour = s.since; hour < s.now; hour++) if (works(hour)) paused++;
      const deadline = end(promised + paused);
      const go = design.forgets ? {} : { paused, deadline, timers: s.blamed === null ? [...s.timers, deadline] : s.timers };
      can('the reporter answers', { ...go, state: 'open', since: null }, { outside: true });
    }
    can('the person on duty solves it', { ...late, state: 'solved', timers: [] }, { outside: true });
    return list;
  }

  function wrong(s) {
    if (s.blamed !== null && (s.missed === null || s.blamed < s.missed)) return 'blamed too early';
    if (s.missed !== null && (s.blamed === null || s.blamed > s.missed)) return 'a miss is hidden';
    return null;
  }

  return { start, moves, wrong };
}
