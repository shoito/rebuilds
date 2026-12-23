// Datadog: a monitoring service calls a person when something stops. Who notices when the service itself stops?
//
// The service has two parts: one takes the data in, one sends the alerts. Outside of it there may be a watcher, a road to
// the person on duty and a phone service that calls them. Any of these can stop, one after the other, in any order. A part
// that has stopped says nothing. A person who is told looks at everything and repairs it.
// There is no clock here: `a minute passes` is the next round of checks. Judged is what is left when nothing more happens.
//
// Taken from docs/architecture/observability.md 3 (the canary sends a value and waits for its alert) and 4 (the dead man's
// switches), and docs/decisions/0062. Left out: two parts that share one cause, repairs that fail, and who tells the customers.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'own', holds: false },                                                             // the service watches itself with its own alerts
  { id: 'outside', holds: false, watcher: true },                                          // a watcher outside sends a value, waits for its alert, and calls when none comes
  { id: 'silence', holds: false, watcher: true, silence: true, road: true },               // an alarm goes off when the watcher's signal stops. As the documents had it until 2026-12-23
  { id: 'far', holds: false, watcher: true, silence: true, road: true, far: true, phone: true }, // the phone service itself waits for the signal
  { id: 'person', holds: true, watcher: true, silence: true, road: true, far: true, phone: true, test: true }, // a person waits for a test call every morning. As the documents have it now
];

// How far `npm run lab` goes: every part stops up to twice.
export const deeper = { stops: 2 };

const names = {
  road: 'the road is cut', phone: 'the phone service stops', watcher: 'the watcher stops', intake: 'the intake stops', alerts: 'the alerts stop',
};

export function model(design, { stops = 1 } = {}) {
  // Every part: is it down, and how often did it stop? told: the person on duty knows that something is wrong.
  // round, morning: something changed since the last round of checks, and since the last test call.
  const parts = Object.keys(names).filter((p) => p === 'intake' || p === 'alerts' || design[p]);
  const start = { down: Object.fromEntries(parts.map((p) => [p, false])), stopped: Object.fromEntries(parts.map((p) => [p, 0])), told: false, round: false, morning: false };

  // Does the next round of checks end in a call?
  function called({ down }) {
    if (!design.watcher) return down.intake && !down.alerts;           // the alerts notice that no data comes, unless they are what stopped
    const back = !down.intake && !down.alerts;                         // the value came back as an alert
    if (!design.silence) return !down.watcher && !back;                // the watcher has to be there to complain
    const signal = !down.watcher && back;
    if (!design.far) return !signal && !down.road && !down.phone;      // the alarm goes off, and the call has to get through
    return !(signal && !down.road) && !down.phone;                     // the phone service misses the signal, whatever the reason
  }

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    if (s.told) can('the person repairs it', { down: start.down, told: false, round: false, morning: false });
    if (s.round && !s.told) can('a minute passes', { round: false, told: called(s) });
    if (design.test && s.morning && !s.told) can('the morning comes', { morning: false, told: s.down.road || s.down.phone }); // no test call came
    for (const p of parts) {
      if (s.down[p] || s.stopped[p] >= stops) continue;
      can(names[p], { down: { ...s.down, [p]: true }, stopped: { ...s.stopped, [p]: s.stopped[p] + 1 }, round: true, morning: true }, { failure: true });
    }
    return list;
  }

  const wrong = (s) => ((s.down.intake || s.down.alerts) && !s.told ? 'nobody knows' : null);
  return { start, moves, wrong };
}
