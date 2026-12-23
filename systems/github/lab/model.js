// GitHub: any server can break at any moment. Why does a push stay once the answer was "success"?
//
// One branch on three servers, A, B and C, and one push. All three have received the commits and hold them ready.
// What still travels is the word to move the branch. A front end sends it, counts who has moved, and answers the person.
// There is no clock and no network here, only what can happen next.
// Taken from git-storage.md 4.3 (who may answer a read), 5.2 (moving the branch), 5.3 (a push that got stuck) and 6.1 (repair),
// and ADR-0006, which also says why it is not the first design here (option 2 there).
// Left out: a second push, moving copies to other servers, forks, two servers in trouble at once, and reading while the database is down.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'one', holds: false },                                                    // success when A has it. B and C copy it from A later
  { id: 'two', holds: false, two: true },                                         // success when two of the three have it. Any server may answer a read
  { id: 'record', holds: false, two: true, record: true },                        // the database says which value is right, and only a server that has it may answer. As the documents had it until 2026-12-23
  { id: 'stop', holds: false, two: true, record: true, stop: true },              // the clean-up stops the push on every server before it counts
  { id: 'fresh', holds: true, two: true, record: true, stop: true, fresh: true }, // and every read asks the database again. As the documents have it now
];

// How far `npm run lab` goes: any server may be lost, not only A. The clean-up asks one server after the other, and one may not answer.
export const deeper = { any: true, oneByOne: true };

const without = (set, x) => set.replace(x, '');
const plus = (set, x) => [...without(set, x), x].sort().join('');

export function model(design, { any = false, oneByOne = false } = {}) {
  // has: servers whose branch has moved. way: servers the word is still travelling to. good: servers the database trusts.
  // push: 'open' until somebody decides. right: the value the database says is right. kept: what the front ends still believe it to be.
  const start = { push: 'none', sender: true, way: '', has: '', good: 'ABC', alive: 'ABC', silent: false, right: 'old', kept: 'old', asked: {}, answer: null, read: null };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const failure = { failure: true };
    const outside = { outside: true };
    const value = (x) => (s.has.includes(x) ? 'new' : 'old');

    // The push. In the first design only A hears it from the front end, and the others copy A.
    if (s.push === 'none') can('the push starts', { push: 'open', way: 'ABC' }, outside);
    for (const x of s.way) if (design.two || x === 'A' || s.has.includes('A')) can(`it reaches ${x}`, { way: without(s.way, x), has: plus(s.has, x) });
    const moved = [...s.has].filter((x) => s.good.includes(x)).join('');
    if (s.push === 'open' && s.sender && moved.length >= (design.two ? 2 : 1)) {
      can('success is answered', { push: 'done', answer: 'success', right: 'new', good: design.record ? moved : s.good, asked: {} });
    }

    // A push is still open after 30 seconds, so the clean-up steps in. It cannot tell a dead front end from a slow one.
    if (design.record && s.push === 'open') {
      const begin = s.sender && !Object.keys(s.asked).length ? failure : undefined;
      const says = (x) => (oneByOne ? s.asked[x] : value(x));
      if (oneByOne) for (const x of s.good) if (!says(x)) {
        can(`the clean-up asks ${x}`, { asked: { ...s.asked, [x]: value(x) }, ...(design.stop && { way: without(s.way, x) }) }, begin);
        if (!s.silent && s.alive === 'ABC') can(`${x} does not answer`, { asked: { ...s.asked, [x]: 'nothing' }, silent: true }, failure);
      }
      if ([...s.good].every(says)) {
        const keep = [...s.good].filter((x) => says(x) === 'new').length >= 2;
        // From now on the database trusts only who is known to have the right value. Without `stop`: who is not known to have the wrong one.
        const trusted = [...s.good].filter((x) => (keep ? says(x) === 'new' : design.stop ? says(x) === 'old' : says(x) !== 'new')).join('');
        const next = { push: 'done', right: keep ? 'new' : 'old', good: trusted, asked: {}, ...(design.stop && !oneByOne && { way: '' }) };
        can(keep ? 'the clean-up keeps it' : 'the clean-up gives up', next, oneByOne ? undefined : begin);
      }
      if (s.sender) can('the front end stops', { sender: false, way: '' }, failure);
    }

    // Repair: copy the branch from a server that is trusted and has the right value.
    if (design.record && [...s.good].some((x) => value(x) === s.right)) {
      for (const x of s.alive) if (!s.good.includes(x)) can(`${x} is repaired`, { has: s.right === 'new' ? plus(s.has, x) : without(s.has, x), way: without(s.way, x), good: plus(s.good, x) });
    }

    // Reading. Without `fresh`, the front ends go on for a few seconds with what the database said before.
    if (s.answer === 'success' && !s.read) {
      const wanted = design.fresh ? s.right : s.kept;
      if (!design.record) for (const x of s.alive) can(`someone reads from ${x}`, { read: value(x) }, outside);
      else if ([...s.alive].some((x) => value(x) === wanted)) can('someone reads the branch', { read: wanted }, outside);
      if (design.record && !design.fresh && s.kept !== s.right) can('a few seconds pass', { kept: s.right }, outside);
    }
    if (s.alive === 'ABC' && !s.silent) for (const x of any ? 'ABC' : 'A') {
      can(`${x} is lost`, { alive: without(s.alive, x), has: without(s.has, x), way: without(s.way, x), good: without(s.good, x) }, failure);
    }
    return list;
  }

  function wrong(s) {
    if (s.answer === 'success' && !s.has) return 'the push is gone';
    if (s.read === 'old') return 'the branch goes back';
    if (design.record && ![...s.good].some((x) => s.has.includes(x) === (s.right === 'new'))) return 'nobody can read the branch';
    return null;
  }

  return { start, moves, wrong };
}
