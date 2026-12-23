// Gmail: why is a mail that looks like spam not thrown straight back?
//
// One mail for one person, and one server that has just answered "accepted". The mail is an invoice from a real customer,
// or spam that carries the address of a stranger as its sender. The filter can be wrong about both.
// Judged is what is left in the end: can the reader find the invoice, once, and was the stranger left alone?
//
// Taken from docs/architecture/inbound-smtp.md 11.2 (a mail that a server did not finish is picked up again) and 11.4
// (the mark against a second copy), docs/architecture/spam-and-abuse-filtering.md 5.3 (what a verdict does), and
// docs/decisions/0002 (accept first, then filter) and 0011 (stored before "accepted").
// Left out: refusing before the answer (the sender's own server then tells the sender), the loss of the mark (it gives a
// second copy, and the documents prefer that to a lost mail), several readers, and the quarantine of an organization.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'back', holds: false, spam: 'sent back' },               // spam is sent back to the address on the envelope
  { id: 'drop', holds: false, spam: 'dropped' },                 // spam is thrown away, and nobody is told
  { id: 'box', holds: false, spam: 'spam box' },                 // spam goes into a box that the reader can open
  { id: 'mark', holds: false, spam: 'spam box', mark: 'any' },   // a mark is set before the delivery, and a mail that finds one is a copy. As inbound-smtp.md had it until 2026-12-23
  { id: 'own', holds: true, spam: 'spam box', mark: 'own' },     // the mark says whose it is, and a mail that finds its own goes on. As inbound-smtp.md has it now
];

// How far `npm run lab` goes: the sender sends it up to four times, and a server stops up to three times.
export const deeper = { losses: 3, stops: 3 };

const nth = ['the first', 'the second', 'the third', 'the fourth'];

export function model(design, { losses = 1, stops = 1 } = {}) {
  // mails: where each copy is, in the order in which they were accepted. mark: the copy that set the mark.
  // answer: what became of the last "accepted" (coming, arrived, lost).
  const start = { kind: null, mails: [], mark: null, answer: null, losses: 0, stops: 0 };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const put = (i, place) => s.mails.map((m, k) => (k === i ? place : m));
    const accepted = { mails: [...s.mails, 'queue'], answer: 'coming' };

    if (!s.kind) {
      can('an invoice comes in', { kind: 'invoice', ...accepted }, { outside: true });
      can('a forged mail comes in', { kind: 'forged', ...accepted }, { outside: true });
    }

    // A sender that does not hear "accepted" has to send the mail again. To the server that is a new mail.
    if (s.answer === 'coming') can('the answer arrives', { answer: 'arrived' });
    if (s.answer === 'coming' && s.losses < losses) can('the answer is lost', { answer: 'lost', losses: s.losses + 1 }, { failure: true });
    if (s.answer === 'lost') can('the sender sends it again', accepted);

    s.mails.forEach((at, i) => {
      if (at === 'queue') {
        const marked = design.mark && s.mark !== null;
        const copy = marked && !(design.mark === 'own' && s.mark === i);
        can(`${nth[i]} is picked up`, copy ? { mails: put(i, 'copy') } : { mails: put(i, 'desk'), mark: design.mark ? i : null });
      }
      // The verdict, the delivery and the record of it are one step. After it a stop changes nothing.
      if (at === 'desk') {
        can(`${nth[i]} is judged as spam`, { mails: put(i, design.spam) });
        can(`${nth[i]} is judged as fine`, { mails: put(i, 'inbox') });
        if (s.stops < stops) can(`the server stops at ${nth[i]}`, { mails: put(i, 'queue'), stops: s.stops + 1 }, { failure: true });
      }
    });
    return list;
  }

  // An invoice that is sent back reaches its real sender, who can call. A second copy of spam does no harm.
  function wrong(s) {
    const back = s.mails.includes('sent back');
    if (s.kind !== 'invoice') return back ? 'a stranger got the refusal' : null;
    const found = s.mails.filter((m) => m === 'inbox' || m === 'spam box').length;
    if (found > 1) return 'the invoice came twice';
    return found || back ? null : 'the invoice is gone';
  }

  return { start, moves, wrong };
}
