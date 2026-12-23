// CrowdStrike: an update of the protection can stop the PC it protects. Why does it not stop every PC of a company?
//
// Two PCs, A and B, get the update first. "The others" are all the other PCs: they get it when the next ring opens.
// The update is bad on some PCs. A PC that runs it may stop, and a PC that has stopped cannot say so.
// There is no clock and no network here, only what can happen next.
//
// Taken from docs/architecture/content-and-sensor-rollout.md 4.1 (rings and seats), 4.2 (saying "I am well", and asking before
// the update is loaded), 4.5 (when the next ring opens) and 4.6 (stopping and going back),
// docs/architecture/sensor-core-and-resilience.md 5.2 (how a PC goes back by itself), and docs/decisions/0004, 0005 and 0031.
// Left out: the second try after a stop (it may have been a power cut; the PC asks before that one, too), the minute between
// the answer and the load, an update that only cuts the PC off from the cloud, harm that shows after the ten minutes,
// and how many PCs are silent on a normal day.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  // Everybody gets the update at the same time.
  { id: 'once', holds: false },
  // A and B get it first. The others follow after a wait, if nobody has reported an error.
  { id: 'quiet', holds: false, rings: true },
  // The others follow only when A and B have both said "I am well". If one stays silent, the update is stopped.
  { id: 'well', holds: false, rings: true, well: true },
  // A PC writes "about to try" on its disk before it loads the update. If it stops, it finds the note at the next start and
  // goes back by itself. As the documents had it until 2026-12-23.
  { id: 'note', holds: false, rings: true, well: true, note: true },
  // Right before it loads the update, a PC asks whether it still may. As the documents have it now.
  { id: 'ask', holds: true, rings: true, well: true, note: true, ask: true },
];

// How far `npm run lab` goes: three PCs in the first ring, switched off three times.
export const deeper = { pcs: ['A', 'B', 'C'], offs: 3 };

export function model(design, { pcs = ['A', 'B'], offs = 1 } = {}) {
  // at: 'old' (the update is not loaded yet), 'new' (it runs, for less than ten minutes), 'well', 'down', 'back' (the old version again).
  // copy: the update was already on the disk when the PC was switched off. others: they have the update, too.
  // hurt: the update has stopped a PC. stopped: the cloud has stopped the update. late: a PC loaded it after that.
  const start = { pcs: pcs.map(() => ({ at: 'old', on: true, copy: false })), others: false, hurt: false, stopped: false, late: false, offs: 0 };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });

    if (!design.rings && !s.others) can('the others load it', { others: true });
    // A PC that is down says nothing. Only a cloud that waits for "I am well" can notice.
    if (design.well && s.hurt && !s.stopped) can('the update is stopped', { stopped: true });

    s.pcs.forEach((p, i) => {
      const id = pcs[i];
      const put = (to) => ({ pcs: s.pcs.map((q, k) => (k === i ? { ...q, ...to } : q)) });
      if (!p.on) return can(`${id} is switched on`, put({ on: true }));

      // Stopping the update means that nobody gets a seat any more. A PC with a copy on its disk had its seat before.
      if (p.at === 'old' && (!s.stopped || (p.copy && !design.ask))) can(`${id} loads it`, { ...put({ at: 'new' }), late: s.late || s.stopped });
      if (p.at === 'new') can(`${id} says: I am well`, put({ at: 'well' }));
      if (p.at === 'new') can(`${id} stops`, { ...put({ at: 'down' }), hurt: true }, { failure: true });
      if (p.at === 'down' && design.note) can(`${id} starts again`, put({ at: 'back' }));     // without the note it would load the update again
      if (s.stopped && ['new', 'well'].includes(p.at)) can(`${id} goes back`, put({ at: 'back' }));

      // Switched off with a copy on the disk, or before the ten minutes are over: then it starts from the beginning.
      const open = p.at === 'new' || (p.at === 'old' && !s.stopped);
      if (open && s.offs < offs) can(`${id} is switched off`, { ...put({ at: 'old', on: false, copy: true }), offs: s.offs + 1 }, { outside: true });
    });

    // The wait is over: every PC of the first ring has loaded it, and no error came. A PC that is down reports no error, either.
    const enough = design.well ? ['well'] : ['well', 'new', 'down'];
    if (design.rings && !s.others && !s.stopped && s.pcs.every((p) => enough.includes(p.at))) can('the next ring opens', { others: true });
    return list;
  }

  function wrong(s) {
    if (s.others && s.hurt) return 'the others stop, too';
    if (s.pcs.some((p) => p.at === 'down')) return 'a PC stays down';
    return s.late ? 'a PC loads the stopped update' : null;
  }

  return { start, moves, wrong };
}
