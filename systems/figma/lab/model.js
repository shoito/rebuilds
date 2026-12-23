// Figma: two people change the same shape at the same moment. Do both screens end up the same, with nobody's finished change gone?
//
// One shape with a color and a place. A paints it red. B paints it blue, or moves it. Each sees the own change at once.
// One server holds the file. It puts the changes in order, writes them to a journal and tells both people.
// A's connection may drop, and the server may die. The next server knows only what is in the journal.
// There is no clock and no network here, only what can happen next.
// Taken from multiplayer.md 4.5 (order, then journal, then answer), 7.1 (own changes stay on top) and 9 (coming back),
// and file-storage-and-history.md 4.4 (the next server reads the journal).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'whole', holds: false, direct: true, replay: true, whole: true },     // each change saves the whole drawing, as that screen shows it
  { id: 'arrival', holds: false, direct: true, replay: true, arrival: true }, // only what changed is sent, and a screen draws whatever comes, when it comes
  { id: 'memory', holds: false, early: true, replay: true },                  // the order of the server counts, but it answers before the journal is written
  { id: 'number', holds: false },                                             // the journal first. A comes back and hears only the numbers of its own changes. As the documents had it until 2026-12-23
  { id: 'replay', holds: true, replay: true, wait: true },                    // A hears them again with their content, once all are in the journal. As the documents have it now
];

// How far `npm run lab` goes: A paints it twice, B does two things, and the connection of A drops twice.
export const deeper = { a: 2, b: 2, drops: 2 };

const blank = { color: 'white', place: 'left' };
const colors = { A: ['red', 'orange'], B: ['blue', 'green'] };
const draw = (shape, changes) => changes.reduce((now, [, , what]) => ({ ...now, ...what }), shape);

// What a screen shows: what came from the server, and on top of it the own changes without an answer.
export function shown(s, who, design) {
  if (who === 'server') return draw(blank, s.file);
  return design.arrival ? s[who].base : draw(s[who].base, s[who].mine);
}

export function model(design, { a = 1, b = 1, drops = 1, deaths = 1 } = {}) {
  // file: the changes in the order of the server, each [who, number, what]. saved: how many of them are in the journal.
  // base: what came from the server. heard: how many changes that covers. mine: own changes without an answer. up, down: on the way.
  const person = { on: true, base: blank, heard: 0, mine: [], made: 0, up: [], down: [] };
  const start = { file: [], saved: 0, A: person, B: person, painted: false, moved: false, drops: 0, deaths: 0 };

  // The server tells a person of some changes. For an own change the number is enough, unless it is played again.
  const tell = (p, who, file, from, to, again) => {
    const news = file.slice(from, to).map(([by, n, what], i) => [from + i + 1, by === who ? n : 0, by === who && !again ? null : what]);
    return { ...p, down: [...p.down, ...news] };
  };
  const off = (p) => ({ ...p, on: false, up: [], down: [] });

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });

    for (const who of ['A', 'B']) {
      const p = s[who];
      const change = (name, what, mark) => {
        const mine = [who, p.made + 1, design.whole ? { ...shown(s, who, design), ...what } : what];
        const base = design.arrival ? draw(p.base, [mine]) : p.base;
        can(name, { ...mark, [who]: { ...p, base, made: p.made + 1, mine: [...p.mine, mine], up: p.on ? [...p.up, mine] : p.up } }, { outside: true });
      };
      if (p.made < (who === 'A' ? a : b)) {
        change(`${who} paints it ${colors[who][p.made]}`, { color: colors[who][p.made] }, { painted: true });
        if (who === 'B' && !s.moved) change('B moves it', { place: 'right' }, { moved: true });
      }

      if (p.up.length) {
        const [first, ...up] = p.up;
        const file = [...s.file, first];
        const next = { ...s, file, saved: design.direct ? file.length : s.saved, [who]: { ...p, up } };
        if (design.direct || design.early) for (const each of ['A', 'B']) if (s[each].on) next[each] = tell(next[each], each, file, s.file.length, file.length);
        can(`${who}'s change arrives`, next);
      }

      if (p.down.length) {
        const [[heard, own, content], ...down] = p.down;
        const what = content ?? p.mine.find(([, n]) => n === own)?.[2];
        const base = own && design.arrival ? p.base : { ...p.base, ...what };
        can(`${who} hears from the server`, { [who]: { ...p, base, heard, down, mine: p.mine.filter(([, n]) => n !== own) } });
      }

      if (!p.on && !(design.wait && s.saved < s.file.length)) {
        const known = Math.max(0, ...s.file.filter(([by]) => by === who).map(([, n]) => n));
        const later = p.mine.filter(([, n]) => n > known);     // what the server does not have is sent again
        const back = { ...p, on: true, up: later, mine: design.replay ? p.mine : later };
        const sure = design.early ? s.file.length : s.saved;   // what may be told
        // Whoever has heard of more than the server knows loads the file again.
        const next = p.heard > sure ? { ...back, base: draw(blank, s.file.slice(0, sure)), heard: sure } : tell(back, who, s.file, p.heard, sure, design.replay);
        can(`${who} connects again`, { [who]: next });
      }
    }

    if (s.saved < s.file.length) {
      const next = { ...s, saved: s.file.length };
      if (!design.early) for (const who of ['A', 'B']) if (s[who].on) next[who] = tell(s[who], who, s.file, s.saved, s.file.length);
      can('the journal is written', next);
    }

    if (s.A.on && s.drops < drops) can("A's connection drops", { drops: s.drops + 1, A: off(s.A) }, { failure: true });
    if (s.deaths < deaths) can('the server dies', { deaths: s.deaths + 1, file: s.file.slice(0, s.saved), A: off(s.A), B: off(s.B) }, { failure: true });
    return list;
  }

  function wrong(s) {
    const end = shown(s, 'server', design);
    if ((s.painted && end.color === blank.color) || (s.moved && end.place === blank.place)) return 'a finished change is gone';
    if (['A', 'B'].some((who) => JSON.stringify(shown(s, who, design)) !== JSON.stringify(end))) return 'the screens differ';
    return null;
  }

  return { start, moves, wrong };
}
