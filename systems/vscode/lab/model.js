// VS Code: dozens of extensions written by other people run while you type. Why does no key ever wait for them?
//
// One person presses "a", "(" and "b". One extension wants two things: a "(" closes itself, so that "a(" becomes "a()",
// and the line is put in order, so that "a(" becomes "a (". There is no clock and no network here, only what can happen next.
// Taken from docs/decisions/0003 (nothing waits between the key and the screen; R3: what a key does comes from tables, not from code;
// R5: everything else is a later change of its own), docs/architecture/language-features.md DT-LSP-001 row 7 (an answer for an older
// text is not used, and is asked for once more) and docs/architecture/extension-host-and-api.md 4.3 (no extension starts before
// the first letter is on the screen).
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
  // pressed, drawn: how many keys. left, right: the line before and behind the cursor. version: how often the line has changed.
  // closes: the editor itself knows that "(" closes. job: the line that the extension is working on, and its version.
  const start = { pressed: 0, drawn: 0, left: '', right: '', version: 0, extension: design.table ? 'asleep' : 'awake', closes: design.table === 'before the first key', job: null, tries: 0 };

  const type = (s, key) => ({ left: s.left + key, right: (key === '(' && s.closes ? ')' : '') + s.right });
  // What the extension makes of a line. Without a table it has to close the bracket itself.
  const answer = ({ left, right, key }) => ({ left: left.replace(/([^ ])\(/g, '$1 ('), right: (key === '(' && !design.table ? ')' : '') + right });

  // Ask the extension, if it has started and has nothing else to do.
  function ask(s) {
    if (s.job || s.extension === 'asleep') return s;
    if (!design.waits) return { ...s, job: { left: s.left, right: s.right, key: keys[s.drawn - 1], version: s.version } };
    return s.drawn < s.pressed ? { ...s, job: { ...type(s, keys[s.drawn]), key: keys[s.drawn], version: s.version } } : s;
  }

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next, ...kind });
    const draw = (line) => ({ ...s, ...line, version: s.version + 1, drawn: s.drawn + 1, job: null });

    if (s.pressed < keys.length) {
      const key = keys[s.pressed];
      can(`press ${key}`, ask({ ...(design.waits ? s : { ...draw(type(s, key)), job: s.job }), pressed: s.pressed + 1, tries: 0 }), { outside: true });
    }
    if (s.extension === 'asleep' && s.drawn > 0) can('the extension starts', ask({ ...s, extension: 'awake', closes: true }));
    if (!s.job) return list;

    if (s.extension === 'awake') {
      const old = design.checks && s.job.version !== s.version;
      if (old) can('the answer is too old', s.tries < 1 ? ask({ ...s, job: null, tries: s.tries + 1 }) : { ...s, job: null });
      else if (design.waits) can('the extension answers', ask(draw(answer(s.job))));
      else can('the extension answers', { ...s, ...answer(s.job), version: s.version + 1, job: null });
      can('the extension hangs', { ...s, extension: 'hangs' }, { failure: true });
    }
    // Draw what the key gives without the extension. Its answer comes too late and is thrown away.
    if (design.limit) can('the wait is over', ask(draw({ left: s.job.left, right: s.job.right })));
    return list;
  }

  function wrong(s) {
    if (s.drawn < s.pressed) return 'a letter is not on the screen';
    const typed = keys.slice(0, s.pressed);
    const line = (s.left + s.right).replaceAll(' ', '');
    if (line.replaceAll(')', '') !== typed) return 'a typed letter is gone';
    return line === typed + ')'.repeat(typed.split('(').length - 1) ? null : 'the same keys, another text';
  }

  return { start, moves, wrong };
}
