// App Store: an app that passed the review turns out to be harmful, and people agree to stop it.
// Does it stop on a phone that already has it? And does it start again when they take the stop back?
//
// One app, one phone that has it, a store in a main city, and a spare city that takes over when the main one is gone.
// There is no clock and no network here, only what can happen next. Approvals and canary phones are left out: a decision goes out at once.
// Taken from ADR-0002 (stop levels, how a phone gets the list), enforcement.md 5 and 6, ADR-0046 (the numbered list)
// and ADR-0098 step 3 (the first list after the switch to the spare city).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'shelf', holds: false },                               // the app leaves the shelf, and phones hear nothing
  { id: 'message', holds: false, message: true },              // every phone is told once
  { id: 'list', holds: false, list: true },                    // the store keeps a list of what is stopped, and phones come and get it
  { id: 'numbered', holds: false, list: true, numbers: true }, // a phone never goes back to a smaller number. As ADR-0098 had it until 2026-12-23
  { id: 'base', holds: true, list: true, numbers: true, same: true }, // the spare city starts with the newest list that went out. As ADR-0098 has it now
];

// How far `npm run lab` goes.
export const deeper = { turns: 5, asks: 3, offs: 2 };

export function model(design, { turns = 2, asks = 1, offs = 1 } = {}) {
  // stopped: what people want now. out: the newest list that went out. Phones can get it even when a city is gone.
  // spare: what the database of the spare city has. air: what is on its way to the phone. heard: the largest number the phone ever got.
  const start = {
    stopped: false, turns: 0, city: 'main', out: { no: 0, stop: false }, spare: { no: 0, stop: false },
    phone: { on: true, heard: 0, stop: false }, air: [], asks: 0, offs: 0,
  };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const { phone, out, air } = s;
    const room = air.length < 2; // at most two things are on their way to the phone at once

    // People decide. A stop gets a new, larger number, and so does taking it back (ADR-0002).
    if (s.city !== 'none' && s.turns < turns && (room || !design.message)) {
      const next = { no: out.no + 1, stop: !s.stopped };
      can(s.stopped ? 'people take it back' : 'people stop the app', {
        stopped: next.stop, turns: s.turns + 1, out: next, spare: s.city === 'spare' ? next : s.spare,
        air: design.message && phone.on ? [...air, next] : air, // a phone that is off never hears a message
      }, { outside: true });
    }

    // The database of the spare city follows a little later, one change at a time. No phone waits for that.
    if (s.city === 'main' && s.spare.no < out.no) can('the spare city hears of it', { spare: { no: s.spare.no + 1, stop: !s.spare.stop } }, { outside: true });
    if (s.city === 'main') can('the main city is gone', { city: 'none' }, { failure: true });
    if (s.city === 'none') {
      // It jumps to a number that nobody has used. What does its first list say?
      // Until 2026-12-23: its own database, plus what only the newest list has. Now: the newest list as it is.
      const first = { no: out.no + 10, stop: design.same ? out.stop : s.spare.stop || out.stop };
      can('the spare city takes over', { city: 'spare', out: first, spare: first });
    }

    if (phone.on && s.offs < offs) can('the phone goes off', { phone: { ...phone, on: false }, air: [], offs: s.offs + 1 }, { outside: true });
    if (!phone.on) can('the phone is on again', { phone: { ...phone, on: true } });

    // A phone asks until it has got the newest list once: a signal, or its own look every 4 hours, makes it ask (ADR-0002).
    // It may also ask at any other time.
    if (design.list && phone.on && room && !air.some((a) => a.no === out.no)) {
      const behind = phone.heard < out.no;
      if (behind || s.asks < asks) can('the phone asks', { air: [...air, out], asks: s.asks + (behind ? 0 : 1) }, { outside: !behind });
    }
    // Two answers can overtake each other on the way.
    const newest = Math.max(phone.heard, ...air.map((a) => a.no));
    for (const a of air) {
      const stop = design.numbers && a.no < phone.heard ? phone.stop : a.stop; // with numbers, an older list changes nothing
      can(`the ${a.no < newest ? 'older ' : ''}${design.message ? 'message' : 'answer'} arrives`, {
        air: air.filter((b) => b !== a), phone: { ...phone, heard: Math.max(phone.heard, a.no), stop },
      });
    }
    return list;
  }

  function wrong({ stopped, phone, out }) {
    if (stopped && !phone.stop) return phone.heard === out.no ? 'the phone forgot the stop' : 'the harmful app still runs';
    if (!stopped && phone.stop) return 'the freed app does not start';
    return null;
  }

  return { start, moves, wrong };
}
