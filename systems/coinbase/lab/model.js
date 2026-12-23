// Coinbase: coins sent over a blockchain cannot be called back. How is one withdrawal sent exactly once?
//
// One withdrawal. The company signs a transaction and hands it to the network. It enters a block later, or never.
// Two transactions that spend the same coins shut each other out. Two that spend different coins can both get in.
// Tokyo does the work. Osaka holds a copy that is a little behind, and takes over when Tokyo stops.
// There is no clock and no network here, only what can happen next.
// Taken from withdrawals.md 4.1 (what may change into what) and 8 (a transaction that is stuck),
// custody-and-keys.md 6.1 (what is on record before a signature leaves) and the runbook disaster-recovery.md.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'again', holds: false },                                                // no answer, or stuck: sign another one and send it
  { id: 'same', holds: false, same: true },                                     // no answer: send the very same transaction again
  { id: 'raise', holds: false, same: true, raise: true },                       // stuck: a higher fee, but the same coins. As the documents had it until 2026-12-23
  { id: 'both', holds: true, same: true, raise: true, both: true },             // on record in both places before it leaves, and Osaka reads the record first. As the documents have it now
];

// How far `npm run lab` goes: Tokyo may also only look dead, and go on working after Osaka took over.
export const deeper = { alive: true };

// A and A+ spend the same coins. B spends others.
const coins = (t) => t[0];

export function model(design, { alive = false } = {}) {
  // tokyo, copy, osaka: what each one has written down about the withdrawal ('asked' or 'sent').
  // record: does Osaka know what was signed? sent: transactions out in the network. block: those that got in.
  const start = { up: true, tokyo: 'asked', copy: 'asked', osaka: null, record: false, sent: [], block: [], answer: null, fees: 'normal' };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const send = (t) => ({ sent: s.sent.includes(t) ? s.sent : [...s.sent, t].sort(), answer: 'awaited' });
    const failure = { failure: true };
    const inCharge = s.osaka ? 'osaka' : 'tokyo';
    const waiting = s.sent.length > 0 && s.block.length === 0;

    // Tokyo signs once. Osaka's half of the record is written before the transaction leaves, or it does not leave.
    if (s.up && s.tokyo === 'asked') {
      if (design.both && s.osaka) can('Tokyo is refused', { tokyo: 'refused' });
      else can('Tokyo signs and sends A', { tokyo: 'sent', record: !!design.both, ...send('A') });
    }
    if (s.up && !s.osaka && s.copy !== s.tokyo) can('the copy catches up', { copy: s.tokyo, record: s.record || s.tokyo === 'sent' });

    // The network has taken it, but does the company hear so?
    if (s.answer === 'awaited') {
      can('the network answers', { answer: 'heard' });
      if (s.fees === 'normal' && !s.sent.includes('B')) can('the answer is lost', { answer: 'lost' }, failure);
    }
    if (s.answer === 'lost' && (s.osaka || s.up)) can('nobody answers, so send again', design.same ? { answer: 'heard' } : send('B'));

    // Everybody is in a hurry. A low fee waits, for as long as the rush lasts.
    if (s.fees === 'normal' && s.answer === 'heard' && waiting) can('fees go up', { fees: 'high' }, failure);
    if (s.fees === 'high' && waiting && !s.sent.includes('A+') && !s.sent.includes('B') && (s.osaka ? s.osaka === 'sent' : s.up)) {
      if (design.raise) can('raise the fee, same coins', send('A+'));
      else if (!design.same) can('it is stuck, so send another', send('B'));
    }
    if (s.fees === 'high') can('the rush is over', { fees: 'over' }, { outside: true });

    // Tokyo stops. Osaka goes on from what it knows.
    if (s.up && !s.osaka && s.fees === 'normal' && s.sent.length && !s.block.length) can('Tokyo stops', { up: false }, failure);
    if (!s.osaka && (!s.up || (alive && s.tokyo === 'asked'))) {
      can('Osaka takes over', { osaka: design.both && s.record ? 'sent' : s.copy }, s.up ? failure : undefined);
    }
    if (s.osaka === 'asked') can('Osaka signs and sends B', { osaka: 'sent', record: true, ...send('B') });

    // The chain. What spends coins that are already spent never gets in.
    for (const t of s.sent) {
      if (s.block.some((b) => coins(b) === coins(t)) || (t === 'A' && s.fees === 'high')) continue;
      can(`${t} enters a block`, { block: [...s.block, t].sort() });
    }
    return list;
  }

  function wrong(s) {
    if (s.block.length > 1) return 'sent twice';
    if (s.block.length === 0) return 'never arrives';
    return null;
  }

  return { start, moves, wrong };
}
