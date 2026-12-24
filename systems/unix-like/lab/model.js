// UNIX-like OS: the power can go at any moment. Why do files not break?
//
// A program saves one new file. Three places on the disk have to change: its text (body), the list of files (list),
// and the front page (front: how much space is left, and where everything is). What the system writes waits inside the disk
// for a moment and arrives in any order. Only waiting (a flush) makes sure that all of it is there.
// There is no clock here, only what can happen next.
//
// Taken from docs/architecture/filesystem.md 7.2 (the six steps of a commit) and 7.4 (what a machine looks at first),
// docs/decisions/0008-own-filesystem-with-metadata-journal.md, 0071 (its flushes) and 0073 (the start).
// note: the descriptor and the records in the journal. mark: the commit block. Erasing the mark empties the journal.
// Left out: the check values. With them, a mark that came without its note is not trusted (0071, option 3).
// The second design would still fail then, but only when the text is what did not arrive.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
// halves: the front page may arrive in two halves. It would break the first three as well, but each of them has a hole of its own.
export const designs = [
  { id: 'place', holds: false },                                                                      // write everything in its place, wait, say "saved"
  { id: 'note', holds: false, note: true },                                                           // first a note of the changes, and a mark. After a power cut, a mark means: do it again from the note
  { id: 'wait', holds: false, note: true, wait: true },                                               // wait for the note before the mark is written. As ADR-0008 had it at first
  { id: 'erase', holds: false, note: true, wait: true, erase: true, halves: true },                   // wait before the mark is erased, too. As the documents had it until 2026-12-23
  { id: 'first', holds: true, note: true, wait: true, erase: true, halves: true, noteFirst: true },   // the start looks at the note before the front page. As the documents have it now
];

// How far `npm run lab` goes: the power also goes while the machine does it again from the note.
export const deeper = { cuts: 3 };

export function model(design, { cuts = 1 } = {}) {
  // body, list, front, note, mark: what is on the disk. way: what was written, but has not arrived yet. next: what the system does next.
  // copy: what the machine takes out of the note after a power cut. It is junk if the note never arrived.
  const start = { body: false, list: 'old', front: 'old', note: false, mark: false, way: [], next: design.note ? 'note' : 'place', saved: false, on: true, cuts: 0, copy: 'new' };
  const home = design.halves ? ['list', 'half', 'other half'] : ['list', 'front'];

  const arrive = (s, x) => ({
    ...s,
    way: s.way.filter((w) => w !== x),
    ...(x === 'body' && { body: true }),
    ...(x === 'note' && { note: true }),
    ...(x === 'mark' && { mark: true }),
    ...(x === 'no mark' && { mark: false }),
    ...(x === 'half' && s.front !== s.copy && { front: 'half' }), // writing the same again changes nothing
    ...((x === 'front' || x === 'other half') && { front: s.copy }),
    ...(x === 'list' && { list: s.copy }),
  });
  const flush = (s) => s.way.reduce(arrive, s);

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const write = (name, things, next, now = s) => can(name, { ...now, way: [...now.way, ...things], next });

    if (!s.on) {
      if (s.front === 'half' && !(design.noteFirst && s.mark)) can('the machine starts', { on: true, front: 'broken' });
      else if (!s.mark) can('the machine starts', { on: true });
      else {
        const copy = s.note ? 'new' : 'junk';
        // While the power can still go, the machine goes through the same steps again. After the last cut, it just gets them done.
        can('the machine starts', { on: true, copy, ...(s.cuts < cuts ? { next: 'home' } : { list: copy, front: copy, mark: false }) });
      }
      return list;
    }

    if (s.next === 'place') write('everything is written', ['body', ...home], 'answer');
    if (s.next === 'note') write('the text and the note are written', ['body', 'note'], 'mark');
    if (s.next === 'mark') write('the mark is written', ['mark'], 'answer', design.wait ? flush(s) : s);
    if (s.next === 'answer') can('the answer: saved', { ...flush(s), saved: true, next: design.note ? 'home' : null });
    if (s.next === 'home' && design.erase) write('the list and the front page are written', home, 'erase');
    if (s.next === 'home' && !design.erase) write('the list and the front page are written, the mark is erased', [...home, 'no mark'], 'end');
    if (s.next === 'erase') write('the mark is erased', ['no mark'], 'end', flush(s));
    if (s.next === 'end') can('the rest arrives', { ...flush(s), next: null });

    for (const x of s.way) if (x !== 'other half' || !s.way.includes('half')) can(`arrives: ${x}`, arrive(s, x));
    if (s.next && s.cuts < cuts) can('the power goes', { on: false, way: [], next: null, cuts: s.cuts + 1 }, { failure: true });
    return list;
  }

  function wrong(s) {
    if (s.front === 'broken') return 'the machine does not start';
    if (s.list === 'junk') return 'the list is junk';
    if (s.list === 'new' && !s.body) return 'the file has a strange text';
    if (s.list !== s.front) return 'the list and the front page do not fit';
    if (s.saved && s.list === 'old') return 'the saved file is gone';
    return null;
  }

  return { start, moves, wrong };
}
