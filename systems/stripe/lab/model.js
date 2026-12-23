// Stripe: can a card stay charged while the shop is told "failed" or "canceled"?
//
// One payment, and a bank that always approves (a refusal leaves nothing to get wrong).
// There is no clock and no network here, only what can happen next.
// Taken from payments.md 3.1 (what may change into what), 6.2 (3-D Secure) and 7.2 to 7.6 (unknown outcomes).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'plain', holds: false, timeoutFails: true },
  { id: 'written', holds: false },                 // as payments.md had it until 2026-12-23
  { id: 'marked', holds: false, marks: true },     // "processing" is saved before sending (3.1)
  { id: 'swept', holds: false, sweeps: true },     // a job asks about a request that nobody waits for any more (7.6)
  { id: 'both', holds: true, marks: true, sweeps: true }, // as payments.md has it now
];

// How far `npm run lab` goes.
export const deeper = { pays: 3, failures: 3 };

export function model(design, { pays = 2, failures = 2 } = {}) {
  const start = { status: 'requires_confirmation', tries: [], failures: 0 };
  const over = (s) => ['succeeded', 'canceled'].includes(s.status);

  // Change one try, and the payment with it. A payment that is over does not change (3.1).
  const change = (s, i, to, status = s.status) => ({ ...s, status: over(s) ? s.status : status, tries: s.tries.map((t, k) => (k === i ? { ...t, ...to } : t)) });
  const sending = { state: 'sent', waited: true, wire: 'request' };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next, ...kind });
    const fail = (name, next) => s.failures < failures && can(name, { ...next, failures: s.failures + 1 }, { failure: true });

    // The customer pays, if no other try is open. Some cards ask for 3-D Secure first.
    const open = s.tries.some((t) => ['checking', 'sent', 'unknown'].includes(t.state));
    if (['requires_confirmation', 'requires_payment_method'].includes(s.status) && !open && s.tries.length < pays) {
      const add = (t, status) => ({ ...s, status, tries: [...s.tries, { waited: false, wire: null, held: false, ...t }] });
      can('pay', add(sending, design.marks ? 'processing' : s.status), { outside: true });
      can('pay, with a check', add({ state: 'checking' }, 'requires_action'), { outside: true });
    }
    // The shop may cancel in every requires_* status. Unless the design marks, that includes "a request is on its way".
    if (s.status.startsWith('requires_')) can('cancel', { ...s, status: 'canceled', tries: s.tries.map((t) => (t.state === 'checking' ? { ...t, state: 'failed' } : t)) }, { outside: true });

    s.tries.forEach((t, i) => {
      if (t.state === 'checking') can('check passed', change(s, i, sending, design.marks ? 'processing' : s.status));
      if (t.wire === 'request') can('bank approves', change(s, i, { wire: 'answer', held: true }));
      if (t.state === 'sent' && t.waited) {
        if (t.wire === 'answer') can('answer', change(s, i, { waited: false, wire: null, ...(!over(s) && { state: 'authorized' }) }, 'succeeded'));
        fail('timeout', design.timeoutFails
          ? change(s, i, { waited: false, state: 'failed' }, 'requires_payment_method')
          : change(s, i, { waited: false, state: 'unknown' }, 'processing'));
        fail('crash', change(s, i, { waited: false }));
      }
      if (design.sweeps && t.state === 'sent' && !t.waited) can('sweep', change(s, i, { state: 'unknown' }, 'processing'));
      // 7.4: ask by the reference number, once the bank must have seen the request.
      if (t.state === 'unknown' && t.wire !== 'request') can('ask the bank', t.held
        ? change(s, i, { state: 'authorized' }, 'succeeded')
        : change(s, i, { state: 'reversed' }, 'requires_payment_method'));
    });
    // 6.2: after an hour in requires_action the try fails. Whoever still waits for an answer gives up long before.
    if (s.status === 'requires_action' && !s.tries.some((t) => t.waited)) {
      can('check given up', { ...s, status: 'requires_payment_method', tries: s.tries.map((t) => (['checking', 'sent'].includes(t.state) ? { ...t, state: 'failed' } : t)) });
    }
    return list;
  }

  function wrong(s) {
    const held = s.tries.filter((t) => t.held).length;
    if (held > 1) return 'charged twice';
    if (held && s.status !== 'succeeded') return `charged, but ${s.status}`;
    return s.tries.some((t) => t.state === 'sent') ? 'nobody asks' : null;
  }

  return { start, moves, wrong };
}
