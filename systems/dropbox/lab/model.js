// Dropbox: when two devices change the same file at the same time, which version stays?
//
// One file, two devices (A and B) and the service. Every save adds a letter: "ab" is a save of B on top of a save of A.
// There is no clock and no network here, only what can happen next.
// The promise: once all is quiet, every save is in some file of the service, and both devices show the file the service has.
//
// Taken from docs/decisions/0006-sync-conflict-model.md (the decision table, rows 1, 2 and 11),
// docs/architecture/sync-engine.md 7.1 (putting a file in its place) and 7.4 (reading the tree again),
// and docs/decisions/0048-disaster-recovery-and-content-pending.md (the second region can miss the last change).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'last', holds: false },                                       // the last device to sync wins
  { id: 'version', holds: false, base: true },                        // a save on top of an old version is refused, and the device takes the new one
  { id: 'written', holds: false, base: true, copy: true },            // a refused save becomes a conflict copy. As the documents had it until 2026-12-23
  { id: 'aside', holds: false, base: true, copy: true, aside: true }, // the old file is set aside and looked at again before the new one takes its place
  { id: 'now', holds: true, base: true, copy: true, aside: true, ask: true }, // and after a switch a device asks what was lost. As the documents have it now
];

// How far `npm run lab` goes: both save twice, and the region is lost twice.
export const deeper = { saves: 2, losses: 2 };

const letters = { A: 'ac', B: 'bd' };

export function model(design, { saves = 1, losses = 1 } = {}) {
  // disk: the file on the device. was, rev: what the device and the service last agreed on. copies: the conflict copies it made.
  // get: a newer version that is here, but not in its place yet. looked: the file on the disk was compared with `was`.
  const device = { disk: '', was: '', rev: 0, copies: [], get: null, looked: false, epoch: 0, saved: 0 };
  // kept: every version the service holds. epoch: how often another region took over.
  // before: the service without its last change. This is all that the other region has.
  const start = { A: device, B: device, service: { file: '', rev: 0, copies: [], kept: [0], epoch: 0 }, before: null, next: 1 };

  function moves(s) {
    const list = [];
    const at = s.service;
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });

    for (const who of ['A', 'B']) {
      const me = s[who];
      const edited = me.disk !== me.was;
      const missing = me.copies.filter((c) => !at.copies.includes(c));
      const theirs = { disk: at.file, was: at.file, rev: at.rev, copies: me.copies.filter((c) => at.copies.includes(c)) };
      const turn = (name, to, service) => can(`${who} ${name}`, { [who]: { ...me, ...to }, ...(service && { service: { ...at, ...service }, before: at, next: s.next + 1 }) });

      if (me.saved < saves) can(`${who} saves`, { [who]: { ...me, disk: me.disk + letters[who][me.saved], saved: me.saved + 1 } }, { outside: true });

      if (me.epoch !== at.epoch && (!at.kept.includes(me.rev) || missing.length || me.get)) {
        // 7.4: the version of this device may be one that the service lost. Then the file here counts as a change that was never sent:
        // on top of what the service has or, if somebody has saved since the switch, as a new file next to it.
        const lost = design.ask && !at.kept.includes(me.rev);
        const older = at.rev < me.rev;
        turn('reads the tree again', { epoch: at.epoch, get: null, looked: false, ...(lost && { was: older ? at.file : null, rev: older ? at.rev : null }) });
      } else if (me.get && !me.looked) {
        turn('checks the file', edited ? { get: null } : { looked: true });
      } else if (me.get) {
        // 7.1: the documents look once more, after the old file is out of the way. A save in between is found and kept.
        turn('replaces the file', { get: null, looked: false, ...(!(design.aside && edited) && me.get) });
      } else if (me.disk === at.file && !missing.length) {
        if (edited || me.rev !== at.rev) turn('syncs', theirs);                                                    // row 1: the same on both sides
      } else if (design.ask && missing.length) {
        turn('syncs', {}, { copies: [...at.copies, ...missing].sort() });                                          // a lost copy is sent again
      } else if (edited && (!design.base || me.rev === at.rev)) {
        turn('syncs', { was: me.disk, rev: s.next }, { file: me.disk, rev: s.next, kept: [...at.kept, s.next] });  // the save is taken
      } else if (edited && design.copy) {
        turn('syncs', { ...theirs, copies: [...me.copies, me.disk].sort() }, { copies: [...at.copies, me.disk].sort() }); // rows 2 and 11
      } else {
        turn('syncs', design.copy ? { get: theirs } : theirs); // the simple designs put the new version in its place at once
      }
    }
    if (s.before && at.epoch < losses) can('the region is lost', { service: { ...s.before, epoch: at.epoch + 1 }, before: null }, { failure: true });
    return list;
  }

  function wrong(s) {
    const made = letters.A.slice(0, s.A.saved) + letters.B.slice(0, s.B.saved);
    const there = [s.service.file, ...s.service.copies].join('');
    if ([...made].some((x) => !there.includes(x))) return 'a save is gone';
    if (s.A.disk !== s.service.file || s.B.disk !== s.service.file) return 'the devices differ';
    return null;
  }

  return { start, moves, wrong };
}
