// One order out of all the possible ones: the order that a clock and the reader's three troubles give.
// Uses the same rules as the full search. The delays are stretched so that they can be seen.
import { model } from './model.js';

export const clock = { press: 8, send: 4, travel: 7, think: 2, patience: 19, ask: 2, again: 8, look: 35, every: 12, cut: 8, end: 80 };

export function run(design, { cut = null, stop = null, cancel = null } = {}) {
  const c = clock;
  const rules = model(design, { pays: 3, failures: 9 });
  const plan = [];
  const at = (t, name, i = null, extra) => { plan.push({ t, name, i, ...extra }); plan.sort((a, b) => a.t - b.t); };
  const lost = (from) => cut !== null && from + c.travel / 2 >= cut && from + c.travel / 2 <= cut + c.cut;
  at(c.press, 'pay', 0);
  if (stop !== null) at(stop, 'stop');
  if (cancel !== null) at(cancel, 'cancel');
  if (design.sweeps) for (let t = c.look; t < 300; t += c.every) at(t, 'sweep');   // long after the picture ends

  let s = rules.start;
  const log = [];
  const trips = [];   // what goes between the server and the bank: { from, down, lost, i, ask }
  while (plan.length) {
    const { t, name, i } = plan.shift();
    const move = rules.moves(s).find((m) => m.name === name && (i === null || m.i === i));
    if (!move) { if (name === 'cancel') log.push({ t, name: 'refused', before: s, after: s }); continue; }
    const before = s;
    s = move.next;
    const k = move.i;
    log.push({ t, name, i: k, before, after: s });
    if (name === 'pay') at(t + c.send, 'send', k);
    if (name === 'send') {
      const gone = lost(t);
      trips.push({ from: t, down: true, lost: gone, i: k });
      at(t + (gone ? c.travel / 2 : c.travel + c.think), gone ? 'request lost' : 'bank approves', k);
      at(t + c.patience, 'timeout', k);
    }
    if (name === 'bank approves') {
      const gone = lost(t);
      trips.push({ from: t, down: false, lost: gone, i: k });
      if (!gone) at(t + c.travel, 'answer', k);
    }
    // Ask, and ask again until an answer comes back. A stop loses the answer too.
    const unknown = s.tries.findIndex((v, n) => v.state === 'unknown' && before.tries[n]?.state !== 'unknown');
    for (let from = t + c.ask, heard = false; unknown >= 0 && !heard; from += c.every) {
      const back = from + c.travel + c.think;
      const deaf = stop !== null && stop >= from && stop <= back + c.travel;
      trips.push({ from, down: true, lost: lost(from), i: unknown, ask: true });
      if (!lost(from)) trips.push({ from: back, down: false, lost: lost(back), deaf, i: unknown, ask: true });
      heard = !lost(from) && !lost(back) && !deaf;
      if (heard) at(back + c.travel, 'ask the bank', unknown);
    }
    if (s.status === 'requires_payment_method' && before.status !== s.status) at(t + c.again, 'pay', s.tries.length);
    if (name === 'sweep' && s.status === 'requires_confirmation') at(t + c.again, 'pay', s.tries.length);
  }
  return { log, trips, end: s, wrong: rules.wrong(s) };
}
