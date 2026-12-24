// Notion: two people type in the same paragraph at the same time. Why do no letters disappear?
//
// One page, two people. Line 1 has words, line 2 is empty, line 3 has words.
// Each may write in line 2, or press Backspace at the start of line 2 or 3, which joins that line to the one above.
// A change is drawn on the own screen first, then sent. The server takes the changes one by one, in any order.
// Nobody deletes a word, so at the end every word has to be there, once.
// There is no clock and no network here, only what can happen next.
// Taken from collaboration.md 5.1 (a letter names the letter before it), 5.3 (splitting and joining lines)
// and 6 (what is not applied), and editor.md 3.2 (what Backspace sends).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'whole', holds: false },                             // a line is saved as one value, and the last one wins
  // Letters are added one by one, but Backspace writes the words again, one line up. As editor.md had it until 2026-12-23.
  { id: 'letters', holds: false, letters: true },
  // Backspace moves the letters themselves. As collaboration.md had it until 2026-12-23.
  { id: 'moved', holds: false, letters: true, moved: true },
  // But only if the line above is still the one that person saw. Beside the next idea, this is needed
  // when somebody deletes that line, which is not in this model.
  { id: 'above', holds: false, letters: true, moved: true, above: true },
  // And every line starts with a letter nobody sees, so an empty line can be found by a letter too. As the documents have it now.
  { id: 'first', holds: true, letters: true, moved: true, above: true, first: true },
];

// How far `npm run lab` goes: each of them does three things.
export const deeper = { acts: 3 };

export const words = (line) => line.text.filter((w) => w[0] !== '^');
const last = (list) => list[list.length - 1];

// What one change makes of a page. A page is a list of lines, and a line that was joined away is no longer in it.
function take(page, { line, saw, word, up }, design) {
  const holds = (letter) => page.findIndex((l) => l.text.includes(letter));
  const at = (id) => page.findIndex((l) => l.id === id);
  const put = (i, text) => page.map((l, k) => (k === i ? { ...l, text } : l));

  if (word && !design.letters) return at(line) < 0 ? page : put(at(line), [...saw, word]);
  if (word) {
    // It goes behind the letter it was written behind, wherever that letter was moved. A copied letter is a new letter,
    // and an empty line has none: then only the line itself can say where.
    const before = last(saw);
    const i = before && design.moved ? holds(before) : at(line);
    if (i < 0) return page;
    const k = page[i].text.indexOf(before) + 1;
    return put(i, [...page[i].text.slice(0, k), word, ...page[i].text.slice(k)]);
  }

  const from = at(line);
  const to = design.first ? holds(`^${up}`) : at(up);
  if (design.moved && from < 0) return page;                      // somebody has joined it already
  if (design.above && (to < 0 || to !== from - 1)) return null;   // not applied, and that person is told
  const text = design.moved ? page[from].text : saw;
  return (to < 0 ? page : put(to, [...page[to].text, ...text])).filter((l) => l.id !== line);
}

// What a person sees: the page, with the own changes that have not arrived yet on top.
export const seen = (s, who, design) => s.sent[who].reduce((page, change) => take(page, change, design) ?? page, s.page);

export function model(design, { acts = 1 } = {}) {
  const line = (id, ...text) => ({ id, text: design.first ? [`^${id}`, ...text] : text });
  // page: as the server has it. sent: on the way to the server. did: how often each of them did something.
  // told: whose Backspace was not applied.
  const start = { page: [line(1, 'x'), line(2), line(3, 'y')], sent: { A: [], B: [] }, did: { A: 0, B: 0 }, wrote: [], told: { A: false, B: false } };

  function moves(s) {
    const list = [];
    for (const who of ['A', 'B']) {
      const page = seen(s, who, design);
      const does = (name, i, change) => {
        const sent = { ...s.sent, [who]: [...s.sent[who], { line: page[i].id, saw: page[i].text, ...change }] };
        const wrote = change.word ? [...s.wrote, change.word].sort() : s.wrote;
        list.push({ name: `${who} ${name}`, next: { ...s, sent, wrote, did: { ...s.did, [who]: s.did[who] + 1 } }, outside: who === 'B' || s.did.A > 0 });
      };
      if (s.did[who] < acts) {
        // The first design is about writing only.
        for (const i of design.letters ? [2, 1] : []) if (page[i]) does(`joins line ${i + 1} to line ${i}`, i, { up: page[i - 1].id });
        if (page[1]) does('writes in line 2', 1, { word: `${who}${s.did[who] + 1}` });
      }
      const [first, ...rest] = s.sent[who];
      if (first) {
        const page = take(s.page, first, design);
        list.push({ name: `the change of ${who} arrives`, next: { ...s, page: page ?? s.page, sent: { ...s.sent, [who]: rest }, told: page ? s.told : { ...s.told, [who]: true } } });
      }
    }
    return list;
  }

  function wrong(s) {
    const there = s.page.flatMap(words);
    const lost = s.wrote.find((w) => !there.includes(w));
    if (lost) return `what ${lost[0]} wrote is gone`;
    if (['x', 'y'].some((w) => !there.includes(w))) return 'a line is gone';
    if (new Set(there).size < there.length) return 'words are there twice';
    return null;
  }

  return { start, moves, wrong };
}
