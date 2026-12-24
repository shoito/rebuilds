// Linear: every screen changes at once, before the server has answered. Why do they all end up the same, and right?
//
// One issue, two people. A sets its priority to high, and may change it to low right after. B may set it to medium.
// A change is drawn on the own screen first, then sent. Nobody waits for an answer before sending the next one.
// The server takes each change and tells the other person. When it is busy, it sends one back, to be sent again.
// There is no clock and no network here, only what can happen next.
// Taken from sync-engine.md 4.4 (sent in order, up to four without an answer), 5.2 (a busy writer) and 6 (own changes stay on top).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'arrival', holds: false },                         // draw whatever comes, when it comes
  { id: 'clock', holds: false, clock: true },              // the newest time wins, and each device has its own clock
  { id: 'number', holds: false, number: true },            // the order in which the server took them. As the documents had it until 2026-12-23
  { id: 'chain', holds: true, number: true, chain: true }, // and a change is not taken before the one sent before it. As the documents have it now
];

// How far `npm run lab` goes: the server is busy three times, and B changes it twice as well.
export const deeper = { busy: 3, again: true };

// What each change says, and the time on the device it was made on. The clock of A runs fast.
export const says = { A1: 'high', A2: 'low', B1: 'medium', B2: 'urgent' };
export const time = { A1: 5, A2: 6, B1: 2, B2: 3 };
const other = { A: 'B', B: 'A' };
const last = (list) => list[list.length - 1] ?? null;

// Which change a screen shows. Own changes without an answer lie on top of everything else.
export function shown(s, who, design) {
  const newest = (list) => (design.clock ? [...list].sort((a, b) => time[a] - time[b]) : list);
  if (who === 'server') return last(newest(s.log));
  if (!design.clock && !design.number) return s.drawn[who];
  if (s.sent[who].length) return last([...s.sent[who]].sort());
  return last(newest(s.log.filter((c) => c[0] === who || s.heard[who].includes(c))));
}

export function model(design, { busy = 1, again = false } = {}) {
  // sent: on the way to the server, in the order they get there. log: what the server took, in order.
  // inbox, heard: what the other person did, on its way and received. over: what a change was meant to replace.
  const start = { sent: { A: [], B: [] }, log: [], inbox: { A: [], B: [] }, heard: { A: [], B: [] }, drawn: { A: null, B: null }, over: {}, busy: 0 };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const put = (part, who, value) => ({ ...s[part], [who]: value });

    for (const who of ['A', 'B']) {
      const mine = Object.keys(says).filter((c) => c[0] === who);
      const next = mine.find((c) => !s.over[c]);
      if (next && (next !== 'B2' || again)) {
        const before = [...mine.filter((c) => s.over[c]), shown(s, who, design)].filter(Boolean);
        can(`${who} sets ${says[next]}`, { sent: put('sent', who, [...s.sent[who], next]), drawn: put('drawn', who, next), over: { ...s.over, [next]: before } }, next === 'A1' ? undefined : { outside: true });
      }

      const [first, ...rest] = s.sent[who];
      const missing = design.chain && rest.some((c) => c < first);
      if (missing) can(`the server waits for the earlier change of ${who}`, { sent: put('sent', who, [...rest, first]) });
      else if (first) {
        can(`the server takes ${says[first]}`, { log: [...s.log, first], sent: put('sent', who, rest), inbox: put('inbox', other[who], [...s.inbox[other[who]], first]) });
        if (rest.length && s.busy < busy) can(`the server is busy and sends ${says[first]} back`, { sent: put('sent', who, [...rest, first]), busy: s.busy + 1 }, { failure: true });
      }

      if (s.inbox[who].length) {
        const [news, ...later] = s.inbox[who];
        can(`${who} hears of ${says[news]}`, { inbox: put('inbox', who, later), heard: put('heard', who, [...s.heard[who], news]), drawn: put('drawn', who, news) });
      }
    }
    return list;
  }

  function wrong(s) {
    const end = shown(s, 'server', design);
    if (shown(s, 'A', design) !== end || shown(s, 'B', design) !== end) return 'the screens differ';
    if (Object.values(s.over).some((before) => before.includes(end))) return 'an older choice comes back';
    return null;
  }

  return { start, moves, wrong };
}
