// Google Calendar: a country ends summer time. Why does the meeting stay at nine?
//
// One owner, one weekly meeting at nine in one city. The city was four hours ahead of UTC in summer. From now on it is three
// hours ahead, so nine in the city is 6:00 UTC, no longer 5:00. All meetings here lie after that change.
// `moment` is what the service computed from the meeting: the planned reminder and the busy times use it.
// There is no clock here, only what can happen next. Judged is what is left when the new rules have reached everything.
//
// Taken from docs/architecture/time-zones-and-holidays.md 6.3 (which meetings are computed again), docs/architecture/
// events-and-recurrence.md 3.3, 4.1 and 6.2 (how a series ends), docs/architecture/reminders-and-notifications.md 5.3
// and docs/decisions/0002, 0008 and 0012.
// Left out: phones with older rules, guests, rooms, meetings that were moved on one day only, and a reminder that is due
// before the job has reached its meeting (the job starts with the rules that come into force first). The first three
// designs leave out that a series can end, too, so that each design fails for one reason.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'moment', holds: false },                            // only the moment in UTC is stored
  { id: 'wall', holds: false, wall: true },                  // the hour on the wall and the city are stored. What was computed from them stays
  { id: 'again', holds: false, wall: true, again: true },    // a job reads the meeting, computes the moment again and writes the meeting back
  // Nobody comes in between. A series can end, and its end is a moment in UTC. As the documents had it until 2026-12-23.
  { id: 'locked', holds: false, wall: true, again: true, locked: true, ends: true },
  // The end is an hour on the wall, too. As the documents have it now.
  { id: 'end', holds: true, wall: true, again: true, locked: true, ends: true, wallEnd: true },
];

// How far `npm run lab` goes: the country changes its mind twice, and the owner makes up to three changes.
export const deeper = { changes: 3, edits: 3 };

// The last meeting is dropped when it starts after the end of the series.
export const lastIsGone = ({ hour, moment, end }, { wallEnd }) => end !== null && (wallEnd ? hour : moment) > end;

export function model(design, { changes = 1, edits = 2 } = {}) {
  // country: hours ahead of UTC in the city. rules: what the service believes. wanted: what the owner asked for last.
  // meeting: what is stored. end: the start of the last meeting, or null if the series goes on.
  // todo: the job has not come to the meeting yet. copy: the meeting as the job has read it.
  const start = {
    country: 4, rules: 4,
    wanted: { hour: 9, ended: false }, meeting: { hour: design.wall ? 9 : null, end: null, moment: 5 },
    todo: false, copy: null, changes: 0, edits: 0,
  };

  // The service saves a change with the rules it has now.
  function save(s, { hour, ended }) {
    const moment = hour - s.rules;
    const end = ended ? (design.wallEnd ? hour : moment) : null;
    return { wanted: { hour, ended }, meeting: { hour: design.wall ? hour : null, end, moment }, edits: s.edits + 1 };
  }

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const { wanted, meeting } = s;
    const outside = { outside: true };

    if (design.ends && !wanted.ended && s.edits < edits) can('the owner ends the series', save(s, { ...wanted, ended: true }), outside);
    if (s.changes < changes) can(s.country === 4 ? 'the country ends summer time' : 'the country brings summer time back', { country: 7 - s.country, changes: s.changes + 1 }, outside);
    if (s.rules !== s.country) can('the service takes the new rules', { rules: s.country, todo: Boolean(design.again) });

    // With `locked`, reading and writing are one step.
    if (s.todo && !design.locked && !s.copy) can('the job reads the meeting', { copy: meeting, todo: false });
    const read = design.locked ? s.todo && meeting : s.copy;
    if (read) can('the job computes it again and writes it back', { meeting: { ...read, moment: read.hour - s.rules }, copy: null, ...(design.locked && { todo: false }) });

    if (s.edits < edits) {
      const hour = wanted.hour === 9 ? 10 : 9;
      can(`the owner moves it to ${hour === 9 ? 'nine' : 'ten'}`, save(s, { ...wanted, hour }), outside);
    }
    return list;
  }

  function wrong({ country, wanted, meeting }) {
    if (!design.wall) return meeting.moment + country === wanted.hour ? null : 'the meeting is at another hour';
    if (meeting.hour !== wanted.hour || (meeting.end !== null) !== wanted.ended) return 'a change is gone';
    if (lastIsGone(meeting, design)) return 'the last meeting is gone';
    return meeting.moment + country === wanted.hour ? null : 'the reminder comes at another hour';
  }

  return { start, moves, wrong };
}
