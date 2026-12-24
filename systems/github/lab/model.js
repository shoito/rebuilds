// GitHub: any server can break at any moment. Why does a push stay once the answer was "success"?
//
// One branch on three servers, A, B and C, and one push. The front end sends the push to the servers and answers the person.
// The ledger, a row in the database, says whether the push is open, done or given up, and so which content is right.
// There is no clock and no network here, only what can happen next.
// Taken from git-storage.md 4.3 (who may answer a read), 5.2 (moving the branch) and 5.3 (a push that got stuck), and ADR-0006.
// Left out: a second push, repairing a server that is behind, forks, and two servers in trouble one after the other.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'one', holds: false },                                                  // success when A has it. B and C copy A later, and take over when A is lost
  { id: 'two', holds: false, two: true },                                       // success when two of the three have it. Any server answers a read
  { id: 'ledger', holds: false, two: true, ledger: true },                      // only a server that agrees with the ledger answers. The next push is refused while this one is open
  { id: 'tidy', holds: false, two: true, ledger: true, tidy: true },            // after 30 seconds the clean-up asks the servers and decides. As the documents had it until 2026-12-23
  { id: 'stop', holds: true, two: true, ledger: true, tidy: true, stop: true }, // it stops the push on a server before it asks. As the documents have it now
];

// How far `npm run lab` goes: the push arrives in any order, any server may be lost, and the clean-up asks one server after the other, which may not answer.
// On the page the push arrives at A, then B, then C, only A may be lost, and the clean-up asks and decides in one move.
export const deeper = { any: true, oneByOne: true };

const without = (set, x) => set.replace(x, '');

export function model(design, { any = false, oneByOne = false } = {}) {
  // way: servers the push is still travelling to. has: servers that have it. sender: the front end is at work. told: the person heard "success".
  // read: what somebody saw after that. asked: what the clean-up has heard. trouble: a server was lost or did not answer.
  const start = { way: design.two ? 'ABC' : 'A', has: '', alive: 'ABC', sender: true, ledger: 'open', told: false, read: null, asked: {}, trouble: false };

  const content = (s, x) => (s.has.includes(x) ? 'new' : 'old');
  const agrees = (s, x) => content(s, x) === (s.ledger === 'done' ? 'new' : 'old');

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const failure = { failure: true };
    if (s.read) return list;

    for (const x of any ? s.way : s.way.slice(0, 1)) can(`it reaches ${x}`, { way: without(s.way, x), has: [...s.has, x].sort().join('') });
    if (!design.two && s.has === 'A') can('B and C copy A', { has: s.alive });
    if (s.sender && s.ledger === 'open' && s.has.length >= (design.two ? 2 : 1)) can('success is answered', { ledger: 'done', told: true, asked: {} });

    // Somebody is sent to a server that the push has not reached. With the ledger, one that agrees with it answers instead.
    if (design.two && s.told) for (const x of s.alive) if (!s.has.includes(x)) {
      can(`someone reads from ${x}`, { read: content(s, design.ledger ? [...s.alive].find((y) => agrees(s, y)) : x) }, { outside: true });
    }

    // The push is still open after 30 seconds. The clean-up cannot tell a front end that stopped from a slow one.
    if (design.tidy && s.ledger === 'open') {
      const says = (x) => (oneByOne ? s.asked[x] : content(s, x));
      for (const x of s.alive) if (!says(x)) {
        can(`the clean-up asks ${x}`, { asked: { ...s.asked, [x]: content(s, x) }, ...(design.stop && { way: without(s.way, x) }) });
        if (!s.trouble) can(`${x} does not answer`, { asked: { ...s.asked, [x]: 'nothing' }, trouble: true }, failure);
      }
      if ([...s.alive].every(says)) {
        const keep = [...s.alive].filter((x) => says(x) === 'new').length >= 2;
        can(keep ? 'the clean-up keeps it' : 'the clean-up gives up', { ledger: keep ? 'done' : 'given up', asked: {}, ...(design.stop && !oneByOne && { way: '' }) });
      }
    }

    if (design.ledger && s.sender && s.ledger === 'open') can('the front end stops', { sender: false, way: '' }, failure);
    if (!s.trouble) for (const x of any ? 'ABC' : 'A') can(`${x} is lost`, { alive: without(s.alive, x), has: without(s.has, x), way: without(s.way, x), trouble: true }, failure);
    return list;
  }

  function wrong(s) {
    if (s.told && !s.has) return 'the push is gone';
    if (s.read === 'old') return 'the branch goes back';
    if (design.ledger && s.ledger === 'open') return 'nobody can push';
    if (design.ledger && ![...s.alive].some((x) => agrees(s, x))) return 'nobody can read';
    return null;
  }

  return { start, moves, wrong };
}
