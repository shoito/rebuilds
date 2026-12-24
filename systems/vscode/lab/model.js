// VS Code: dozens of extensions written by other people run while you type. Why does no key ever wait for them?
//
// One person presses "a", "(" and "b". One extension wants two things: a "(" closes itself, so that "a(" becomes "a()",
// and the line is put in order, so that "a(" becomes "a (". There is no clock and no network here, only what can happen next.
// Taken from docs/decisions/0003 (nothing waits between the key and the screen; R3: what a key does comes from tables, not from code;
// R5: everything else is a later change of its own), docs/architecture/language-features.md DT-LSP-001 row 7 (an answer for an older
// text is not used, and is asked for once more; here only another key can make the second one old, too) and
// docs/architecture/extension-host-and-api.md 4.3 (no extension starts before the first letter is on the screen).
// Left out: more than one extension (the slowest one decides, so one is enough), an extension that is stopped and started again,
// and a new version of an extension that brings another table (it counts from the next window on, 4.9).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  // Every key goes to the extension first. The letter is drawn when it has answered.
  { id: 'wait', holds: false, waits: true },
  // The same, but only for a few milliseconds (ADR-0003, option 2).
  { id: 'limit', holds: false, waits: true, limit: true },
  // The letter is drawn at once. The answer is put in when it comes.
  { id: 'late', holds: false },
  // An answer is used only if the text is still the one it was made for. What "(" does is in a table of the extension,
  // which is read when the extension starts. As the documents had it until 2026-12-23.
  { id: 'version', holds: false, checks: true, table: 'at its start' },
  // The table is read before the first key can be pressed. As the documents have it now.
  { id: 'table', holds: true, checks: true, table: 'before the first key' },
];

// How far `npm run lab` goes: more keys, two brackets.
export const deeper = { keys: 'a(b(cd' };

export function model(design, { keys = 'a(b' } = {}) {
  // typed: the keys so far. drawn: how many of them are in the line. left, right: the line before and behind the cursor.
  // version: how often the line has changed. closes: the editor itself knows that "(" closes.
  // job: the line that the extension is working on, and its version.
  const start = { typed: '', drawn: 0, left: '', right: '', version: 0, extension: design.table ? 'asleep' : 'awake', closes: design.table === 'before the first key', job: null };

  const type = (s, key) => ({ left: s.left + key, right: (key === '(' && s.closes ? ')' : '') + s.right });
  // What the extension makes of a line. Without a table it has to close the bracket itself.
  const answer = ({ left, right, key }) => ({ left: left.replace(/([^ ])\(/g, '$1 ('), right: (key === '(' && !design.table ? ')' : '') + right });
  const draw = (s, line) => ({ ...s, ...line, drawn: s.drawn + 1, version: s.version + 1 });

  // Ask the extension, if it has started and has nothing else to do.
  function ask(s) {
    if (s.job || s.extension === 'asleep') return s;
    if (!design.waits) return { ...s, job: { left: s.left, right: s.right, key: s.typed.at(-1), version: s.version } };
    const key = s.typed[s.drawn];
    return key ? { ...s, job: { ...type(s, key), key, version: s.version } } : s;
  }

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next, ...kind });

    const key = keys[s.typed.length];
    if (key) {
      const more = { ...s, typed: s.typed + key };
      can(`press ${key}`, ask(design.waits ? more : draw(more, type(s, key))), { outside: true });
    }
    if (s.extension === 'asleep' && s.drawn > 0) can('the extension starts', ask({ ...s, extension: 'awake', closes: true }));
    if (!s.job) return list;

    const done = { ...s, job: null };
    if (s.extension === 'awake') {
      if (design.checks && s.job.version !== s.version) can('the answer is too old', ask(done));
      else if (design.waits) can('the extension answers', ask(draw(done, answer(s.job))));
      else can('the extension answers', { ...done, ...answer(s.job), version: s.version + 1 });
      can('the extension hangs', { ...s, extension: 'hangs' }, { failure: true });
    }
    // Draw what the key gives without the extension. Its answer comes too late and is thrown away.
    if (design.limit) can('the wait is over', ask(draw(done, { left: s.job.left, right: s.job.right })));
    return list;
  }

  function wrong({ typed, drawn, left, right }) {
    if (drawn < typed.length) return 'a letter is not on the screen';
    // The space only makes the line easier to read. It may come later, or not at all.
    const line = (left + right).replaceAll(' ', '');
    if (line.replaceAll(')', '') !== typed) return 'a typed letter is gone';
    return line === typed + ')'.repeat(typed.split('(').length - 1) ? null : 'the same keys, another text';
  }

  return { start, moves, wrong };
}
