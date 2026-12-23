// Salesforce: can every company add fields of its own to one shared table, and each value still stay in its field?
//
// One company has a field called "memo", with a value in it. An administrator removes the field and gives its name to a new one,
// while a person has the form open. There is no clock and no network here, only what can happen next.
// Taken from ADR-0002 (one table for all companies), metadata-and-runtime.md 3.2 (a field is a number in that table), 4.3 (every
// server keeps a copy of the map from names to numbers), 4.4 (what a save compares) and 5.3 (removing a field).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'columns', holds: false, columns: true },             // every field is a column of the shared table
  { id: 'places', holds: false, reuses: true },               // the table has numbered places, and a free place is used again
  { id: 'numbers', holds: false },                            // a number is never used again (ADR-0006)
  { id: 'version', holds: false, compares: true },            // a save compares the version of the map first: as 4.4 had it until 2026-12-23
  { id: 'now', holds: true, compares: true, sendsId: true },  // the form also says which field it showed: as 4.4 has it now
];

// How far `npm run lab` goes.
export const deeper = { forms: 3, changes: 3 };

export function model(design, { forms = 1, changes = 1 } = {}) {
  // Every field has an id, the first one is 1. `field` is the one that is called "memo" now, or null.
  // `map` is the same as the server believes it, `form` is the one that the person sees.
  // A cell says which field its value was meant `for`, and which one the server took it `to`.
  const start = {
    field: 1, next: 2, map: 1, form: null, told: null, cells: { 1: { for: 1, to: 1, late: false } },
    changes: 0, forms: 0, changing: false, others: 0, waited: false,
  };
  const place = (id) => (design.reuses ? 1 : id);

  function save(s) {
    // The version is compared under the lock that a change of the map needs, so the server has the new map before it writes.
    const map = design.compares ? s.field : s.map;
    const to = design.sendsId && s.form !== map ? null : map;
    const next = { ...s, map, form: null };
    if (to === null) return { ...next, told: 'refused' };    // the person is told, and what was typed stays on the screen
    return { ...next, told: 'saved', cells: { ...s.cells, [place(to)]: { for: s.form, to, late: to !== s.field } } };
  }

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next, ...kind });
    const outside = { outside: true };

    // A new column locks the table for everybody. This design fails before anybody opens a form, so the rest is left out.
    if (design.columns) {
      if (s.changes < changes) can('add a field', { ...s, changes: s.changes + 1, changing: true }, outside);
      if (s.others < forms) can('another company saves', { ...s, others: s.others + 1, waited: s.waited || s.changing }, outside);
      if (s.changing) can('the table is ready', { ...s, changing: false });
      return list;
    }

    if (s.form === null && s.map !== null && s.forms < forms) can('open the form', { ...s, form: s.map, told: null, forms: s.forms + 1 }, outside);
    if (s.form !== null) can('save the form', save(s), outside);

    // The field is removed for good, so that its name is free (5.3). Its values are erased later, by a job that is left out here.
    // Giving the field another name frees the old one too, and ends the same way.
    if (s.field !== null && s.changes < changes) can('remove the field', { ...s, field: null, changes: s.changes + 1 }, outside);
    if (s.field === null) can('add a field with its name', { ...s, field: s.next, next: s.next + 1 }, outside);

    // A change of the map reaches the server a little later.
    if (s.map !== s.field) can('the server reads the map', { ...s, map: s.field });
    return list;
  }

  function wrong(s) {
    if (s.waited) return 'another company had to wait';
    if (Object.values(s.cells).some((c) => c.late)) return 'a saved value is gone';
    const cell = s.field === null ? null : s.cells[place(s.field)];
    if (!cell || cell.for === s.field) return null;
    return cell.to === s.field ? 'a value is in another field' : 'an old value is in the new field';
  }

  return { start, moves, wrong };
}
