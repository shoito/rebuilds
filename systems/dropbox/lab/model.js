// Dropbox: when two devices change the same file at the same time, which version stays?
//
// One file, two devices (A and B) and the service. Every save adds a letter: "ab" is a save on B on top of a save on A.
// There is no clock and no network here, only what can happen next.
// The promise: once all is quiet, every save is in some file of the service, and both devices show the file the service has.
//
// Taken from docs/decisions/0006-sync-conflict-model.md (the decision table, rows 1, 2 and 11),
// docs/architecture/sync-engine.md 7.1 (putting a file in its place) and 7.4 (a service that forgot something),
// and docs/decisions/0048-disaster-recovery-and-content-pending.md (the second region can miss the last change).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
// regions: another region can take over. That breaks the first three as well, but each of them has a hole of its own.
export const designs = [
  { id: 'last', holds: false },                            // the device that sends last wins
  { id: 'version', holds: false, base: true },             // a save on top of an old version is refused, and the device takes the new one
  { id: 'written', holds: false, base: true, copy: true }, // a refused save becomes a conflict copy. As the documents had it until 2026-12-23
  { id: 'aside', holds: false, base: true, copy: true, aside: true, regions: true },          // the old file is set aside before it is looked at
  { id: 'now', holds: true, base: true, copy: true, aside: true, regions: true, ask: true },  // and after a switch a device asks what was lost. As the documents have it now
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
      const lost = !at.kept.includes(me.rev);
      const missing = me.copies.filter((c) => !at.copies.includes(c));
      const theirs = { disk: at.file, was: at.file, rev: at.rev, copies: me.copies.filter((c) => at.copies.includes(c)) };
      const turn = (name, to, service) => can(`${who} ${name}`, { [who]: { ...me, ...to }, ...(service && { service: { ...at, ...service }, before: at, next: s.next + 1 }) });

      if (me.saved < saves) can(`${who} saves`, { [who]: { ...me, disk: me.disk + letters[who][me.saved], saved: me.saved + 1 } }, { outside: true });

      if (design.ask && me.epoch !== at.epoch && (lost || missing.length || me.get)) {
        // 7.4: the version of this device may be one that the service lost. Then the file here counts as a change that was never sent:
        // on top of what the service has or, if somebody has saved since the switch, as a new file next to it.
        const older = at.rev < me.rev;
        turn('asks what was lost', { epoch: at.epoch, get: null, ...(lost && { was: older ? at.file : null, rev: older ? at.rev : null }) });
      } else if (me.get && !me.looked && !design.aside) {
        turn('looks', edited ? { get: null } : { looked: true });
      } else if (me.get) {
        // 7.1: the documents move the old file out of the way, and look then. So a save up to this moment is found and kept.
        turn('replaces', { get: null, looked: false, ...(!(design.aside && edited) && me.get) });
      } else if (me.disk === at.file && !missing.length) {
        if (edited || me.rev !== at.rev) turn(edited ? 'sends' : 'receives', theirs);                               // row 1: the same on both sides
      } else if (design.ask && missing.length) {
        turn('sends', {}, { copies: [...at.copies, ...missing].sort() });                                           // a lost copy is sent again
      } else if (edited && (!design.base || me.rev === at.rev)) {
        turn('sends', { was: me.disk, rev: s.next }, { file: me.disk, rev: s.next, kept: [...at.kept, s.next] });   // the save is taken
      } else if (edited && design.copy) {
        turn('sends', { ...theirs, copies: [...me.copies, me.disk].sort() }, { copies: [...at.copies, me.disk].sort() }); // rows 2 and 11
      } else {
        turn(edited ? 'sends' : 'receives', design.copy ? { get: theirs } : theirs); // the simple designs put the new version in its place at once
      }
    }
    if (design.regions && s.before && at.epoch < losses) can('the region is lost', { service: { ...s.before, epoch: at.epoch + 1 }, before: null }, { failure: true });
    return list;
  }

  function wrong(s) {
    const there = [s.service.file, ...s.service.copies].join('');
    const gone = ['A', 'B'].find((who) => [...letters[who].slice(0, s[who].saved)].some((x) => !there.includes(x)));
    if (gone) return `a save on ${gone} is gone`;
    if (s.A.disk !== s.service.file || s.B.disk !== s.service.file) return 'the devices differ';
    return null;
  }

  return { start, moves, wrong };
}
