// App Store: an app that passed the review turns out to be harmful, and people decide to stop it.
// Does it stop on a phone that already has it? And if the stop was a mistake, can the app be used again?
//
// One app, one phone, and the store. From the fourth design on, Osaka takes over when Tokyo stops.
// There is no clock here, only what can happen next. Judged is the phone, when it is in range and has nothing more to fetch.
//
// Taken from docs/decisions/0002 (phones come and get a list of what is stopped, and a stop is taken back with a new list),
// 0046 (the number on the list) and 0098 step 3 (the first list from Osaka), and docs/architecture/enforcement.md 6 and 7.
// Left out: who decides, the test phones that get every list before the others do (so a decision could still be on its way out
// when Tokyo stops), and the measures that only change what the store hands out (A0 to A3), which are not in the list.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'shelf', holds: false },                               // the app leaves the shelf, and no phone hears of it
  { id: 'message', holds: false, message: true },              // all phones are told, once
  { id: 'list', holds: false, list: true },                    // the store keeps a list of what is stopped, and phones come and get it
  { id: 'numbered', holds: false, list: true, numbers: true }, // a phone never goes back to a smaller number. As ADR-0098 had it until 2026-12-23
  { id: 'base', holds: true, list: true, numbers: true, same: true }, // Osaka starts with the newest list that went out. As ADR-0098 has it now
];

// How far `npm run lab` goes: five decisions, three more asks, out of range three times.
export const deeper = { turns: 5, asks: 3, offs: 3 };

export function model(design, { turns = 2, asks = 1, offs = 1 } = {}) {
  // stopped: what people want now. out: the newest list (or message) that went out.
  // copy: the list as the database of Osaka has it. air: what is on its way to the phone, in the order in which it was sent.
  // phone: has it the app, is it in range, the largest number that it ever got, and does it stop the app?
  // From the second design on, the app is there from the start: this is the phone that the first design forgets.
  const hears = Boolean(design.message || design.list);
  const first = { no: 1, stop: false };
  const start = {
    stopped: false, turns: 0, out: first, copy: first, osaka: false,
    phone: { app: hears, on: true, no: 1, stop: false }, air: [], asks: 0, offs: 0,
  };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const { out, copy, phone, air } = s;
    const outside = { outside: true };
    const room = air.length < 2;    // at most two things are on their way at once

    if (!phone.app && !out.stop) can('you get the app', { phone: { ...phone, app: true } }, outside);

    // People decide. A stop makes a list with a new, larger number, and so does taking it back.
    if (s.turns < turns && (room || !design.message)) {
      const next = { no: out.no + 1, stop: !s.stopped };
      can(next.stop ? 'people stop the app' : 'people take it back', {
        stopped: next.stop, turns: s.turns + 1, out: next, copy: s.osaka ? next : copy,
        air: design.message && phone.on ? [...air, next] : air,    // a phone that is out of range never hears of it
      }, outside);
    }

    // The database of Osaka follows a little later, one change at a time. No phone waits for it.
    if (design.numbers && !s.osaka) {
      if (copy.no < out.no) can('the copy in Osaka gets one change', { copy: { no: copy.no + 1, stop: !copy.stop } }, outside);
      // Osaka goes on with a number that nobody has used. What is in its first list?
      // Until 2026-12-23: what its own database has, and what only the newest list has. Now: the newest list as it is.
      const next = { no: out.no + 1000, stop: design.same ? out.stop : copy.stop || out.stop };
      can('Tokyo stops and Osaka takes over', { osaka: true, out: next, copy: next }, { failure: true });
    }

    if (hears && phone.on && s.offs < offs) can('the phone goes out of range', { phone: { ...phone, on: false }, air: [], offs: s.offs + 1 }, outside);
    if (!phone.on) can('the phone is back in range', { phone: { ...phone, on: true } });

    // Messages stay in order here. What a late one can do is the trouble of the next design.
    if (design.message && air.length) can('the message arrives', { air: air.slice(1), phone: { ...phone, ...air[0] } });

    // A phone asks until it has got the newest list once: a signal, or its own look every 4 hours, makes it ask.
    // It can also ask when there is nothing new.
    if (design.list && phone.on && room && !air.some((a) => a.no === out.no)) {
      const behind = phone.no < out.no;
      if (behind || s.asks < asks) can('the phone asks for the list', { air: [...air, out], asks: s.asks + (behind ? 0 : 1) }, { outside: !behind });
    }
    // One list can overtake another. With numbers, an older one changes nothing. Without them it counts until the phone looks again.
    if (design.list) for (const a of air) {
      const older = a.no < Math.max(phone.no, ...air.map((b) => b.no));
      const next = a.no > phone.no ? a : { no: phone.no, stop: design.numbers ? phone.stop : a.stop };
      can(older ? 'the older list arrives' : 'the list arrives', { air: air.filter((b) => b !== a), phone: { ...phone, ...next } });
    }
    return list;
  }

  function wrong({ stopped, phone }) {
    if (!phone.app || phone.stop === stopped) return null;
    if (!stopped) return 'the freed app cannot be used';
    return design.list ? 'the phone forgot the stop' : 'the harmful app still runs';
  }

  return { start, moves, wrong };
}
