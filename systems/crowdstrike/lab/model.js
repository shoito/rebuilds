// CrowdStrike: an update of the protection can freeze the PC it protects. Why does it not freeze the PCs of a whole company?
//
// Two PCs, A and B, and "the others": all the other PCs of the company. An update does not suit every PC. One that it does not
// suit freezes, and a frozen PC cannot say so. If A or B freezes, some of the others would freeze, too.
// There is no clock and no network here, only what can happen next. The story is over as soon as the harm is done.
//
// Taken from docs/architecture/content-and-sensor-rollout.md 4.1 (who gets an update first), 4.2 (saying "I am well", and asking
// before the update is loaded), 4.5 (when it goes on to more PCs) and 4.6 (stopping and going back),
// docs/architecture/sensor-core-and-resilience.md 5.2 (how a PC goes back by itself), and docs/decisions/0004, 0005 and 0031.
// Left out: who switches a frozen PC on again, the second try after that (it may have been a power cut; the PC asks before that
// one, too), the minute between the answer and the load, a PC that is switched off after it has said "I am well" (it starts with
// the update again, and goes back when it is told to), an update that only cuts a PC off from the cloud, harm that shows after
// the ten minutes, a kind of PC that is only among the others, and how many PCs are silent on a normal day.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  // Everybody gets the update at the same time.
  { id: 'once', holds: false },
  // A and B get it first. The others follow after a wait, if no error was reported.
  { id: 'quiet', holds: false, rings: true },
  // The others follow only when A and B have both said "I am well". If one of them does not, the update is stopped.
  { id: 'well', holds: false, rings: true, well: true },
  // A PC writes "about to try" on its disk before it loads the update. After a freeze it finds the note at the next start, and
  // goes back by itself. As the documents had it until 2026-12-23.
  { id: 'note', holds: false, rings: true, well: true, note: true },
  // Right before it loads the update, a PC asks whether it still may. As the documents have it now.
  { id: 'ask', holds: true, rings: true, well: true, note: true, ask: true },
];

// How far `npm run lab` goes: three PCs get it first, and they are switched off three times.
export const deeper = { pcs: ['A', 'B', 'C'], offs: 3 };

export function model(design, { pcs = ['A', 'B'], offs = 1 } = {}) {
  // at: 'old' (it has not got the update), 'off' (switched off, with the update on its disk), 'new' (it runs the update, for less than
  // ten minutes), 'well', 'frozen', 'back' (the old version again), 'kept' (it asked, and did not load the update).
  // others: they have the update, too. hurt: the update has frozen a PC. stopped: the cloud has stopped the update.
  // late: a PC has loaded it after that.
  const start = { at: pcs.map(() => 'old'), others: false, hurt: false, stopped: false, late: false, offs: 0 };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const { at, others, hurt, stopped, late } = s;
    if (late || (others && hurt)) return list;    // the story is over

    at.forEach((is, i) => {
      const id = pcs[i];
      const put = (to) => ({ at: at.map((x, k) => (k === i ? to : x)) });
      if (is === 'old' && !stopped) can(`${id} loads it`, put('new'));
      if (is === 'new' && design.well) can(`${id} says: I am well`, put('well'));
      if (is === 'new') can(`${id} freezes`, { ...put('frozen'), hurt: true }, { failure: true });
      // Without the note it would load the update again, and freeze again.
      if (is === 'frozen' && design.note) can(`${id} starts again`, put('back'));

      // Switched off after it got the update, and before the ten minutes were over. At the next start it begins again.
      // This is the trouble of the fourth design, so the three before it leave it out.
      if (design.note && ['old', 'new'].includes(is) && !stopped && s.offs < offs) can(`${id} is switched off`, { ...put('off'), offs: s.offs + 1 }, { outside: true });
      if (is === 'off') can(`${id} is switched on`, stopped && design.ask ? put('kept') : { ...put('new'), late: stopped });
    });

    // To stop the update means: nobody new gets it, and the PCs that run it are told to go back.
    if (design.well && hurt && !stopped) can('the update is stopped', { stopped: true, at: at.map((x) => (['new', 'well'].includes(x) ? 'back' : x)) });

    if (others || stopped) return list;
    if (!design.rings) can('the others load it', { others: true });
    // The wait is over, so a PC that has not frozen by now runs well. A frozen PC reports no error, either.
    else if (!design.well && at.every((x) => ['new', 'frozen'].includes(x))) can('no error came, so the others get it', { others: true, at: at.map((x) => (x === 'new' ? 'well' : x)) });
    else if (at.every((x) => x === 'well')) can('all are well, so the others get it', { others: true });
    return list;
  }

  function wrong({ at, others, hurt, late }) {
    if (others && hurt) return 'the others freeze, too';
    if (late) return 'a PC loads the stopped update';
    return at.includes('frozen') ? 'a PC stays frozen' : null;
  }

  return { start, moves, wrong };
}
