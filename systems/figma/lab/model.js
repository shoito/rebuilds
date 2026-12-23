// Figma: two people change the same shape at the same moment. Who wins, and does it stay that way on both screens?
//
// One shape with a color and a place. A paints it red. B paints it blue, or moves it. Each sees the own change at once.
// One server holds the file. It takes the changes one after the other, writes them to a record (the journal) and tells both people.
// The server may die, and the connection of A may drop. The next server knows only what is in the record.
// There is no clock here, only what can happen next.
//
// Taken from docs/architecture/multiplayer.md 4.5 (order, then journal, then answer), 7.1 (own changes stay on top) and 9 (coming back),
// docs/architecture/file-storage-and-history.md 4.4 (the next server reads the journal) and docs/decisions/0002 (the server decides the order).
// Left out: changes that the server refuses. Because of them, the documents answer a returning person only when the journal is written (4.3).
// Here the answer counts only what is in the record, so nobody has to wait for it.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
// dies, drops: the trouble a design has to live with. It comes in one by one, to show one hole at a time.
export const designs = [
  { id: 'whole', holds: false, whole: true },                                           // each change sends the whole drawing, as that screen shows it
  { id: 'arrival', holds: false, arrival: true },                                       // only what changed is sent, and a screen draws whatever comes, when it comes
  { id: 'order', holds: false, dies: true },                                            // every screen follows the order of the server. It answers at once and writes the record later
  { id: 'record', holds: false, dies: true, drops: true, record: true },                // the record first, then the answer. Who comes back only hears that the own change is in it. As the documents had it until 2026-12-23
  { id: 'content', holds: true, dies: true, drops: true, record: true, content: true }, // who comes back gets the own change with its content. As the documents have it now
];

// How far `npm run lab` goes: B paints it and moves it, the connection of A drops twice, and what the server tells people takes its time.
export const deeper = { each: 2, drops: 2, slow: true };

// A change is named after the value it sets.
const choices = { A: ['red'], B: ['blue', 'right'] };
const part = (change) => (change === 'right' ? 'place' : 'color');
export const by = (change) => (change === 'red' ? 'A' : 'B');
const blank = { color: 'white', place: 'left' };
const draw = (s, shape, changes) => changes.reduce((now, c) => ({ ...now, ...s.says[c] }), shape);

// What a screen shows: what came from the server, and on top of it the own changes without an answer.
export function shown(s, who, design) {
  if (who === 'server') return draw(s, blank, s.file);
  if (who === 'record') return draw(s, blank, s.file.slice(0, s.saved));
  return design.arrival ? s[who].base : draw(s, s[who].base, s[who].mine);
}

export function model(design, { each = 1, drops = 1, slow = false } = {}) {
  // says: what each change says. file: what the server has taken, in order. saved: how many of these are in the record.
  // promised: what the shape has to look like, going by the answers. base: what came from the server. mine: own changes without an answer.
  // heard: how many changes of the file a person knows. news: more of them, on their way.
  const person = { on: true, base: blank, heard: 0, mine: [], news: [] };
  const start = { says: {}, file: [], saved: 0, promised: blank, alive: true, A: person, B: person, drops: 0, died: false };
  const off = (p) => ({ ...p, on: false, news: [] });

  // A person hears of one change. An own change is drawn from what is still at hand, unless its content comes along.
  function hear(s, who, [heard, change, content]) {
    const p = s[who];
    const draws = by(change) !== who || (!design.arrival && (content || p.mine.includes(change)));
    return { ...s, [who]: { ...p, heard, base: draws ? draw(s, p.base, [change]) : p.base, mine: p.mine.filter((c) => c !== change) } };
  }
  function tell(s, who, from, to, content) {
    const news = s.file.slice(from, to).map((change, i) => [from + i + 1, change, content]);
    return slow ? { ...s, [who]: { ...s[who], news: [...s[who].news, ...news] } } : news.reduce((now, n) => hear(now, who, n), s);
  }
  function answer(s, from) {
    const promised = s.file.slice(from).reduce((now, c) => ({ ...now, [part(c)]: c }), s.promised);
    return ['A', 'B'].filter((who) => s[who].on).reduce((now, who) => tell(now, who, from, s.file.length), { ...s, promised });
  }
  function back(s, who) {
    const p = { ...s[who], on: true };
    // Whoever has heard of more than the server knows loads the file again.
    if (p.heard > s.saved) return { ...s, [who]: { ...p, heard: s.saved, base: shown(s, 'record') } };
    const mine = p.mine.filter((c) => design.content || !s.file.slice(0, s.saved).includes(c));
    return tell({ ...s, [who]: { ...p, mine } }, who, p.heard, s.saved, design.content);
  }

  function moves(s) {
    const list = [];
    const move = (name, next, kind) => list.push({ name, next, ...kind });

    for (const who of ['A', 'B']) {
      const p = s[who];
      const left = choices[who].filter((c) => !(c in s.says));
      if (choices[who].length - left.length < each) for (const c of left) {
        const what = { [part(c)]: c };
        const says = { ...s.says, [c]: design.whole ? { ...shown(s, who, design), ...what } : what };
        const base = design.arrival ? { ...p.base, ...what } : p.base;
        move(c === 'right' ? 'B moves it' : `${who} paints it ${c}`, { ...s, says, [who]: { ...p, base, mine: [...p.mine, c] } }, { outside: true });
      }

      // What the server does not have is on its way, for as long as the person is connected.
      const next = p.on && p.mine.find((c) => !s.file.includes(c));
      if (next) {
        const taken = { ...s, file: [...s.file, next] };
        move(`${who}'s change arrives`, design.record ? taken : answer(taken, s.file.length));
      }
      if (p.news.length) move(`${who} hears from the server`, hear({ ...s, [who]: { ...p, news: p.news.slice(1) } }, who, p.news[0]));
    }

    if (s.alive && design.dies && s.saved < s.file.length) {
      const written = { ...s, saved: s.file.length };
      if (design.record) move('the server writes the record', answer(written, s.saved));
      else move('the server writes the record', written, { outside: true }); // nobody waits for it
    }
    if (!s.alive) move('both connect to the next server', ['A', 'B'].reduce(back, { ...s, alive: true }));
    else if (!s.A.on) move('A connects again', back(s, 'A'));

    if (s.alive && Object.keys(s.says).length) {
      if (design.drops && s.A.on && s.drops < drops) move("A's connection drops", { ...s, drops: s.drops + 1, A: off(s.A) }, { failure: true });
      if (design.dies && !s.died) move('the server dies', { ...s, died: true, alive: false, file: s.file.slice(0, s.saved), A: off(s.A), B: off(s.B) }, { failure: true });
    }
    return list;
  }

  function wrong(s) {
    const same = (x, y) => x.color === y.color && x.place === y.place;
    const end = shown(s, 'server');
    if (!same(end, s.promised)) return 'a saved change is gone';
    if (!same(shown(s, 'A', design), end) || !same(shown(s, 'B', design), end)) return 'the screens differ';
    return null;
  }

  return { start, moves, wrong };
}
