// ServiceNow: by when does somebody have to fix a problem that came on Friday evening?
//
// One case, reported on Friday at 17. The desk closes at 18 and opens again on Monday at 9. The promise is two working hours,
// and the time stands still while the person on duty waits for an answer. So without a question the deadline is Monday at 10.
// There is no clock and no network here. Only the hours that matter are listed, and one move goes to the next one.
// The person on duty asks and solves only while the desk is open. The reporter may answer at any time.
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
export const deeper = { hours: 11, asks: 4 };

// 0 is Friday 17, 1 is Friday 18, 2 is Friday 19, 3 is Monday 9, 4 is Monday 10, and so on.
export const clock = (at) => (at < 3 ? ['Friday', at + 17] : ['Monday', at + 6]);
export const works = (at) => at === 0 || at > 2;    // is the desk open in the hour that starts now?
const promised = 2;

export function model(design, { hours = 5, asks = 1 } = {}) {
  // The time when so many working hours are used up (addBusinessTime in 4.2).
  const end = (working) => {
    let at = 0;
    for (let n = 0; n < working; at++) if (design.wall || works(at)) n++;
    return at;
  };
  // What the record says: `deadline`, `paused` (working hours that we waited) and `blamed` (the deadline that was missed).
  // What really happened: `used` (the working hours that were ours) and `missed` (when they were used up).
  const start = { now: 0, state: 'open', deadline: end(promised), timers: [end(promised)], asks: 0, since: null, paused: 0, blamed: null, used: [], missed: null };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    if (s.state === 'solved') return list;

    // 7: a timer rings some time after the deadline, never exactly at it. Anything can come first.
    const due = s.timers.filter((at) => at <= s.now);
    if (due.length) {
      const at = Math.min(...due);
      const counts = s.state === 'open' || design.forgets; // while we wait for an answer, a timer changes nothing (DT-SLA-002)
      can('the timer rings', { timers: s.timers.filter((x) => x !== at), blamed: s.blamed ?? (counts ? at : null) });
      if (design.exact) return list;
    }
    if (s.now < hours) {
      const now = s.now + 1;
      const used = s.state === 'open' && works(s.now) ? [...s.used, s.now] : s.used;
      can(`it is ${clock(now).join(' ')}`, { now, used, missed: s.missed ?? (used.length === promised ? now : null) });
    }

    // 6.4: the deadline has passed, but its timer has not rung. The save writes down the miss before it does anything else.
    const late = design.looks && s.deadline !== null && s.deadline <= s.now ? { blamed: s.blamed ?? s.deadline } : {};
    if (s.state === 'open' && s.asks < asks && works(s.now)) {
      const stop = design.forgets ? {} : { deadline: null, timers: design.leaves ? s.timers : [] };
      can('the person on duty asks', { ...late, ...stop, state: 'waiting', since: s.now, asks: s.asks + 1 }, { outside: true });
    }
    if (s.state === 'waiting') {
      let paused = s.paused;
      for (let at = s.since; at < s.now; at++) if (works(at)) paused++;
      const deadline = end(promised + paused);
      const go = design.forgets ? {} : { paused, deadline, timers: s.blamed === null ? [...s.timers, deadline] : s.timers };
      can('the reporter answers', { ...go, state: 'open', since: null }, { outside: true });
    }
    if (works(s.now)) can('the person on duty solves it', { ...late, state: 'solved', timers: [] }, { outside: true });
    return list;
  }

  // The record must tell the same story as what really happened.
  function wrong({ blamed, missed }) {
    if (blamed === missed) return null;
    if (blamed === null) return 'a miss is hidden';
    return missed === null || blamed < missed ? 'blamed too early' : 'a miss is written too late';
  }

  return { start, moves, wrong };
}
