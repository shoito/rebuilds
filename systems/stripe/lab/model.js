// Stripe: can a card stay charged while the shop is told "failed" or "canceled"?
//
// One payment, and a bank that always approves (a refusal leaves nothing to get wrong).
// There is no clock and no network here, only what can happen next.
// Taken from payments.md 3.1 (what may change into what), 4 (record, then send), 6.2 (3-D Secure)
// and 7.2 to 7.6 (unknown outcomes, and work that nobody is waiting for).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'plain', holds: false, timeoutFails: true },
  { id: 'written', holds: false },                 // as payments.md had it until 2026-12-23
  { id: 'swept', holds: false, sweeps: true },     // a job picks up every try that nobody waits for any more (7.6)
  { id: 'marked', holds: false, marks: true },     // "processing" is saved before sending (3.1)
  { id: 'both', holds: true, marks: true, sweeps: true }, // as payments.md has it now
];

// How far `npm run lab` goes.
export const deeper = { pays: 3, failures: 3 };

export function model(design, { pays = 2, failures = 2, kinds = ['cut', 'stop', 'cancel', 'check'] } = {}) {
  const start = { status: 'requires_confirmation', tries: [], failures: 0 };
  const over = (s) => ['succeeded', 'canceled'].includes(s.status);
  const open = (t) => ['pending', 'sent', 'unknown'].includes(t.state);

  // Change one try, and the payment with it. A payment that is over does not change (3.1).
  const change = (s, i, to, status = s.status) => ({ ...s, status: over(s) ? s.status : status, tries: s.tries.map((t, k) => (k === i ? { ...t, ...to } : t)) });

  function moves(s) {
    const list = [];
    const can = (name, i, next, kind) => list.push({ name, i, next, ...kind });
    const fail = (kind, name, i, next) => s.failures < failures && kinds.includes(kind) && can(name, i, { ...next, failures: s.failures + 1 }, { failure: true });

    // The customer pays, if no other try is open. The try is recorded before anything is sent.
    if (['requires_confirmation', 'requires_payment_method'].includes(s.status) && !s.tries.some(open) && s.tries.length < pays) {
      can('pay', s.tries.length, { ...s, tries: [...s.tries, { state: 'pending', waited: true, wire: null, held: false }] }, { outside: true });
    }
    // The shop may cancel in every requires_* status. A try that was not sent yet ends with it.
    if (kinds.includes('cancel') && s.status.startsWith('requires_')) {
      can('cancel', null, { ...s, status: 'canceled', tries: s.tries.map((t) => (t.state === 'pending' ? { ...t, state: 'failed', waited: false } : t)) }, { outside: true });
    }

    s.tries.forEach((t, i) => {
      const send = change(s, i, { state: 'sent', waited: true, wire: 'request' }, design.marks ? 'processing' : s.status);
      if (t.state === 'pending' && t.waited) {
        can('send', i, send);
        if (kinds.includes('check')) can('ask for a check', i, change(s, i, { waited: false }, 'requires_action'), { outside: true });
        fail('stop', 'stop', i, change(s, i, { waited: false }));
      }
      // 6.2: some cards ask for 3-D Secure first. After an hour without an answer the try fails.
      if (t.state === 'pending' && s.status === 'requires_action') can('check passed', i, send);
      if (open(t) && !t.waited && t.state !== 'unknown' && s.status === 'requires_action') can('check given up', i, change(s, i, { state: 'failed' }, 'requires_payment_method'));

      if (t.wire === 'request') {
        can('bank approves', i, change(s, i, { wire: 'answer', held: true }));
        fail('cut', 'request lost', i, change(s, i, { wire: null }));
      }
      if (t.state === 'sent' && t.waited) {
        const giveUp = design.timeoutFails
          ? change(s, i, { waited: false, state: 'failed' }, 'requires_payment_method')
          : change(s, i, { waited: false, state: 'unknown' }, 'processing');
        if (t.wire === 'answer') can('answer', i, change(s, i, { waited: false, wire: null, state: 'authorized' }, 'succeeded'));
        if (t.wire === null) can('timeout', i, giveUp);      // nothing is on its way any more
        else fail('cut', 'timeout', i, giveUp);              // the answer is late, or it was lost
        fail('stop', 'stop', i, change(s, i, { waited: false }));
      }
      // 7.6: nobody waits for this try. If it was not sent, it failed. If it was, the outcome is unknown.
      if (design.sweeps && !t.waited && s.status !== 'requires_action') {
        if (t.state === 'pending') can('sweep', i, change(s, i, { state: 'failed' }));
        if (t.state === 'sent') can('sweep', i, change(s, i, { state: 'unknown' }, 'processing'));
      }
      // 7.4: ask by the reference number, once the bank must have seen the request. If it knows nothing, undo it.
      // Asking is a job in a queue. It is repeated until there is an answer, so it has no way to fail here.
      if (t.state === 'unknown' && t.wire !== 'request') can('ask the bank', i, t.held
        ? change(s, i, { state: 'authorized' }, 'succeeded')
        : change(s, i, { state: 'reversed' }, 'requires_payment_method'));
    });
    return list;
  }

  function wrong(s) {
    const held = s.tries.filter((t) => t.held).length;
    if (held > 1) return 'charged twice';
    if (held && s.status !== 'succeeded') return `charged, but ${s.status}`;
    return s.tries.some(open) ? 'nobody asks' : null;
  }

  return { start, moves, wrong };
}
