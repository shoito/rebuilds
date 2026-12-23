// Bitwarden: everything on the servers is stolen. What opens the copy?
//
// One owner with a laptop and a phone, one service, and somebody who copies everything that is on the servers: once, at any
// moment. The phone saves a password while it has no connection and sends it later. The laptop changes the master password.
// Two things are judged. Only the master password that was in use on the day of the theft may open the copy, and the owner still
// has every saved password. There is no clock and no network here, only what can happen next.
// If that master password is easy to guess, the copy is open. That is so in every design, and no later change helps.
//
// Taken from docs/decisions/0002-key-hierarchy-and-server-knowledge.md (a key of its own that the servers get only wrapped),
// docs/architecture/login-and-sessions.md 4.6 (what a change of the master password does to the other devices) and
// docs/architecture/data-model/device-stores.md 5 (what a device deletes, and when).
// Left out: a copy of only one of the two stores (nobody can even start to guess), the backups (they keep an old wrapping for 14
// more days), a second theft (the wrapped key stays the same until the owner changes that too), a phone that the owner removes
// (it does wipe itself, and the screen says what that costs), an app that stops halfway, sharing, recovery, and wrappings that open
// with something else (a passkey, the recovery code).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'beside', holds: false, key: 'beside' },                   // the passwords are encrypted, and the key is on the servers too
  { id: 'direct', holds: false, key: 'master' },                   // the master password is the key. After a change, all that is on the servers is encrypted again
  { id: 'kept', holds: false, key: 'wrapped' },                    // a key of its own, wrapped with the master password. A change adds a wrapping, so that every device can go on
  { id: 'wiped', holds: false, key: 'wrapped', others: 'wipe' },   // the old wrapping is deleted, and the other devices wipe themselves. As the documents had it until 2026-12-23
  { id: 'asked', holds: true, key: 'wrapped', others: 'ask' },     // the other devices keep what they have, and ask for the new master password. As the documents have it now
];

// How far `npm run lab` goes: three passwords are saved and the master password changes three times, instead of twice each.
export const deeper = { saves: 3, changes: 3 };

export function model(design, { saves = 2, changes = 2 } = {}) {
  // Master passwords are numbered: 0 is the first one, `master` is the one in use.
  // vault: one entry for every saved password on the servers. It says what opens it: the key, or the master password with that number.
  // wraps: the master passwords that open a wrapping of the key on the servers.
  // phone: the master password it last logged in with, and what it has saved but not sent.
  // copy: everything that was on the servers when it was stolen. gone: a saved password was deleted before it was sent.
  const start = { master: 0, vault: [], wraps: design.key === 'wrapped' ? [0] : [], phone: { login: 0, unsent: [] }, copy: null, gone: false, saved: 0 };

  // The master passwords that open something in what is, or was, on the servers. None is needed if the key is there too.
  const opens = ({ vault, wraps }) => [...new Set([...vault, ...wraps])].filter((n) => n !== 'key').sort();

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const { master, vault, wraps, phone } = s;
    const outside = { outside: true };

    if (s.saved < saves) {
      const sealed = design.key === 'master' ? phone.login : 'key';
      can('the phone saves a password', { phone: { ...phone, unsent: [...phone.unsent, sealed] }, saved: s.saved + 1 }, outside);
    }
    if (master < changes) {
      can('the laptop changes the master password', {
        master: master + 1,
        vault: vault.map((n) => (n === master ? master + 1 : n)),    // the laptop can only read what today's master password opens
        wraps: design.key === 'wrapped' ? [...(design.others ? [] : wraps), master + 1] : [],
      }, outside);
    }
    if (!s.copy && vault.length) can('everything on the servers is copied', { copy: { master, vault, wraps } }, { failure: true });

    // Where the old wrapping is gone, the phone finds out about the change before it can send anything.
    const loggedOut = Boolean(design.others) && phone.login < master;
    if (loggedOut && design.others === 'wipe') can('the phone wipes itself', { phone: { login: master, unsent: [] }, gone: s.gone || phone.unsent.length > 0 });
    if (loggedOut && design.others === 'ask') can('the phone asks for the new master password', { phone: { ...phone, login: master } });
    if (!loggedOut && phone.unsent.length) can('the phone sends what it saved', { vault: [...vault, ...phone.unsent], phone: { ...phone, unsent: [] } });
    return list;
  }

  function wrong({ master, vault, copy, gone }) {
    if (gone) return 'a saved password is gone';
    if (vault.some((n) => n !== 'key' && n !== master)) return 'a saved password does not open';
    if (copy && design.key === 'beside') return 'the copy opens at once';
    return copy && opens(copy).some((n) => n < copy.master) ? 'the copy opens with an old master password' : null;
  }

  return { start, moves, wrong, opens };
}
