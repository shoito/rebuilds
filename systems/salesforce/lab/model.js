// Salesforce: can every company add fields of its own to one shared table, and does each value stay in its own field?
//
// One company has a field called "memo" for its own people, with a value in it. It removes that field, and gives the name to a new
// one, which its customers read. There is no clock and no network here, only what can happen next.
// Taken from ADR-0002 (one table for all companies), metadata-and-runtime.md 3.2 (a field is a number in that table), 4.3 (every
// server keeps a copy of the list of fields), 4.4 (what a save compares), 5.3 and 5.4 (a field is removed, its values are erased later).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
// The first two designs fail before anybody writes on a form. `form` brings that person in.
export const designs = [
  { id: 'columns', holds: false, columns: true },                         // every field is a column of the shared table
  { id: 'places', holds: false, reuses: true },                           // the table has numbered places, and a free place is used again
  { id: 'numbers', holds: false, form: true },                            // a number is never used again (ADR-0006)
  { id: 'version', holds: false, form: true, compares: true },            // a save compares the version of the list first: as 4.4 had it until 2026-12-23
  { id: 'now', holds: true, form: true, compares: true, sendsId: true },  // the form also says which field it showed: as 4.4 has it now
];

// How far `npm run lab` goes.
export const deeper = { forms: 3, changes: 3 };

export function model(design, { forms = 1, changes = 1 } = {}) {
  // Every field has an id, the first one is 1. `field` is the one that is called "memo" now, or null.
  // `map` is the same as the server believes it, `form` is the one that the person sees.
  // A cell says which field its value was meant `for`, and when it was saved: before all this, in time, or late (that field was gone).
  const start = {
    field: 1, next: 2, changes: 0, map: 1, cells: { 1: { for: 1, saved: 'before' } },
    columns: 0, lines: 0, locked: false,    // what another field adds: a column to the table, or only a line to the company's list
    others: 0, waited: false,               // another company
    form: null, told: null, forms: 0,       // the person who writes
  };
  const place = (id) => (design.reuses ? 1 : id);

  function save(s) {
    // The version is compared under the lock that a change of the list needs, so the server has the new list before it writes.
    const map = design.compares ? s.field : s.map;
    const to = design.sendsId && s.form !== map ? null : map;
    if (to === null) return { map, told: 'refused' };    // the person is told, and what was typed stays on the screen
    return { map, told: 'saved', cells: { ...s.cells, [place(to)]: { for: s.form, saved: to === s.field ? 'in time' : 'late' } } };
  }

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const outside = { outside: true };

    if (!design.form) {
      // A new column locks the table for everybody. A new line in the list locks nothing that another company uses.
      // (Not while a place is free: the other field would take it, and show the old value just as the new "memo" does.)
      const added = design.columns ? { columns: s.columns + 1, locked: true } : { lines: s.lines + 1 };
      if (s.field !== null && s.columns + s.lines < changes) can('add another field', added, outside);
      if (s.others < forms) can('another company saves', { others: s.others + 1, waited: s.waited || s.locked }, outside);
      if (s.locked) can('the table is ready', { locked: false });
      if (design.columns) return list;
    } else if (s.form !== null && s.told === null) {
      can('save the form', save(s), outside);
    } else if (s.map !== null && s.forms < forms) {
      can('open the form', { form: s.map, told: null, forms: s.forms + 1 }, outside);
    }

    // The field is removed for good, so that its name is free (5.3). Its values are erased later, by a job that is left out here.
    // Giving the field another name frees the old one too, and `version` then fails in the same way.
    if (s.field !== null && s.changes < changes) can('remove the field', { field: null, changes: s.changes + 1 }, outside);
    if (s.field === null) can('add a field with its name', { field: s.next, next: s.next + 1 }, outside);

    // A change of the list reaches the server a little later.
    if (s.map !== s.field) can('the server reads the list', { map: s.field });
    return list;
  }

  function wrong(s) {
    if (s.waited) return 'another company had to wait';
    const cell = s.field === null ? null : s.cells[place(s.field)];
    if (cell && cell.for !== s.field) return design.reuses ? 'an old value is in the new field' : 'a value is in another field';
    return Object.values(s.cells).some((c) => c.saved === 'late') ? 'a saved value is gone' : null;
  }

  return { start, moves, wrong, place };
}
