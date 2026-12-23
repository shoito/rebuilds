// Auth0: a token keeps a user logged in, and somebody else has a copy of it. How does the service find out?
//
// One login, two holders: the app of the user, and somebody with a copy. Each hands in the token it has, now and then, to stay
// logged in. The service cannot tell them apart. The answer to the app can get lost. The app then asks again at once.
// There is no clock and no network here, only what can happen next.
//
// Taken from docs/architecture/authentication-flows.md 7.2 (what a refresh token gets, and the grace) and
// docs/decisions/0003-token-formats-and-signing-keys.md (a used token ends all tokens of that login).
// Left out: an app that asks again only after the grace (it has to log in again), two tabs that ask at once (the same token comes
// twice, as after a lost answer), the end of a session, and the switch to another region.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'fixed', holds: false, fixed: true },                      // the token never changes
  { id: 'rotated', holds: false },                                 // every use gives a new token. A used one is refused
  { id: 'family', holds: false, family: true },                    // a used one ends all tokens of this login. As the documents had it until 2026-12-23, if nobody set a grace
  { id: 'another', holds: false, family: true, grace: 'another' }, // for a while, a used one gets another new token. As the documents had it until 2026-12-23, with a grace
  { id: 'same', holds: true, family: true, grace: 'same' },        // for a while, a used one gets the same next token again. As the documents have it now
];

// How far `npm run lab` goes: each holder asks up to three times, and two answers get lost.
export const deeper = { asks: 3, losses: 2 };

export function model(design, { asks = 2, losses = 1 } = {}) {
  // used: one entry for every token handed out, in this order: 0 not used, 1 used just now, 2 used, and the grace is over.
  // app: idle, waiting (the answer is on its way), lost (it knows that no answer came) or out (it was refused).
  // both: the app has asked since the copy was made.
  const start = { used: [0], ended: false, app: { token: 0, state: 'idle', answer: null, asks: 0 }, copy: { token: null, asks: 0, refused: false }, both: false, lost: 0 };

  // What the service does with a token, no matter who sends it. The answer is the token to use from now on, or null.
  function ask({ used, ended }, token) {
    const handOut = () => [{ used: [...used.map((u, i) => (i === token ? u || 1 : u)), 0], ended }, used.length];
    if (ended) return [{ used, ended }, null];
    if (design.fixed) return [{ used, ended }, token];
    if (used[token] === 0) return handOut();
    if (used[token] === 1 && design.grace === 'another' && token === used.length - 2) return handOut();
    if (used[token] === 1 && design.grace === 'same' && used[token + 1] === 0) return [{ used, ended }, token + 1];
    return [{ used, ended: Boolean(design.family) }, null];
  }
  const later = (s) => ({ ...s, used: s.used.map((u) => (u ? 2 : 0)) });

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const { app, copy } = s;
    const outside = { outside: true };

    if (copy.token === null && app.state !== 'out') can('somebody copies the token', { copy: { ...copy, token: app.token } }, outside);
    if (copy.token !== null && !copy.refused && copy.asks < asks) {
      const [service, answer] = ask(s, copy.token);
      can('the other one asks', { ...service, copy: { token: answer ?? copy.token, asks: copy.asks + 1, refused: answer === null } }, outside);
    }

    const send = (name, count, kind) => {
      const [service, answer] = ask(s, app.token);
      can(name, { ...service, app: { ...app, state: 'waiting', answer, asks: app.asks + count }, both: copy.token !== null }, kind);
    };
    if (app.state === 'idle' && app.asks < asks) send('the app asks', 1, outside);
    if (app.state === 'lost') send('the app asks again', 0);
    if (app.state === 'waiting') {
      can('the answer arrives', { app: { ...app, state: app.answer === null ? 'out' : 'idle', token: app.answer ?? app.token, answer: null } });
      if (s.lost < losses) can('the answer is lost', { app: { ...app, state: 'lost', answer: null }, lost: s.lost + 1 }, { failure: true });
    }
    // The app does not wait long before it asks again, so the grace never ends while an answer is missing.
    if (design.grace && s.used.includes(1) && ['idle', 'out'].includes(app.state)) can('time passes', later(s), outside);
    return list;
  }

  function wrong(s) {
    const { app, copy } = s;
    if (app.state === 'out' && !copy.asks) return 'logged out for nothing';
    if (app.state === 'out') return ask(later(s), copy.token)[1] === null ? null : 'the copy goes on alone';
    // Both have used it. Two more rounds, with time in between: if nobody is refused, nobody will ever notice.
    const goesOn = (order) => {
      const token = { app: app.token, copy: copy.token };
      let service = s;
      return order.every((who) => { [service, token[who]] = ask(later(service), token[who]); return token[who] !== null; });
    };
    return s.both && copy.asks && [['app', 'copy', 'app', 'copy'], ['copy', 'app', 'copy', 'app']].some(goesOn) ? 'nobody notices' : null;
  }

  return { start, moves, wrong };
}
