// X: one author, one reader who follows them. How does a post reach ten million people?
//
// A writes, V reads. A has few followers or many. The database has every post, but it cannot be asked on every visit.
// So two things are kept in memory: the home of V, with copies of posts, and one list of the recent posts of A.
// Memory can be lost, the database cannot. Judged is what V sees on opening the home once nothing is on its way.
//
// Taken from docs/architecture/timeline-fanout.md 4.2 (from where on a list is complete), 5.1 (the list first, then the
// copies), 5.5 (an author who crosses the line), 6.1 and 6.4 (reading) and 11 (a lost node), and docs/decisions/0003 and 0015.
// Left out: V stops following A (decided at the same place as a deletion), a home that is lost or made anew, a replica that takes
// over without the last posts (section 7: the last five minutes are handled again), the loss of the record that A is mixed in
// (5.5), posts that are older than a week, and how long all of this takes.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  // Each post is copied into the home of every follower.
  { id: 'copy', holds: false },
  // What V may see is decided when the home is read, not when the post is copied.
  { id: 'check', holds: false, check: true },
  // The posts of an author with many followers are not copied. The list is mixed in when the home is read.
  { id: 'mixed', holds: false, check: true, mixed: true },
  // The list stays mixed in after the followers have left, and a post that is in both places is shown once.
  // As the documents had it until 2026-12-23.
  { id: 'both', holds: false, check: true, mixed: true, both: true },
  // The list says from which post on it is complete. If that is too late, the database is asked. As the documents have it now.
  { id: 'since', holds: true, check: true, mixed: true, both: true, since: true },
];

// How far `npm run lab` goes: three posts, the followers come and go four times, the list is lost twice.
export const deeper = { posts: 3, turns: 4, losses: 2 };

const everyPost = (s) => Array.from({ length: s.posts }, (_, i) => i + 1);

// The posts that V sees, by number. Without `since`, a list that is there is taken for a complete one.
export function home(s, design) {
  const recent = s.list && (s.whole || !design.since) ? s.list : everyPost(s);
  const all = (design.both ? s.skipped : design.mixed && s.many) ? [...s.copies, ...recent] : s.copies;
  return (design.both ? [...new Set(all)] : all).filter((p) => !(design.check && p === s.deleted)).sort();
}

export function model(design, { posts = 2, turns = 2, losses = 1 } = {}) {
  // many: A has many followers now. skipped: a post of A was not copied, because there were many. deleted: the post that A took back.
  // sending: posts on their way to the home of V, `long` if they go to many. copies: the posts that are there.
  // list: the recent posts of A, or null when it is lost. whole: it starts with the first post.
  const start = { many: false, skipped: false, turns: 0, posts: 0, deleted: 0, sending: [], copies: [], list: [], whole: true, losses: 0 };

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const outside = { outside: true };

    // The list gets a post first, then it is copied. If the list is gone, the post starts a new one.
    if (s.posts < posts) {
      const post = s.posts + 1;
      const kept = { posts: post, list: [...(s.list ?? []), post], whole: Boolean(s.list) && s.whole };
      can('A posts', design.mixed && s.many ? { ...kept, skipped: true } : { ...kept, sending: [...s.sending, { post, long: s.many }] }, outside);
    }
    if (s.posts && !s.deleted) can('A deletes the first post', { deleted: 1 }, outside);
    if (s.turns < turns) can(s.many ? 'most followers leave A' : 'A gets ten million followers', { many: !s.many, turns: s.turns + 1 }, outside);

    // To few followers it is one short job, repeated until it is done. To ten million it is a long one, and in the first
    // two designs nobody knows where it stopped.
    const [first, ...rest] = s.sending;
    if (first) can('the post is copied to V', { sending: rest, copies: [...s.copies, first.post] });
    if (first?.long) can('the copying stops before V', { sending: rest }, { failure: true });

    if (design.mixed && s.list?.length && s.losses < losses) can('the list of A is lost', { list: null, losses: s.losses + 1 }, { failure: true });
    return list;
  }

  function wrong(s) {
    const seen = home(s, design);
    if (seen.includes(s.deleted)) return 'a deleted post is shown';
    if (new Set(seen).size < seen.length) return 'a post is shown twice';
    return everyPost(s).every((p) => p === s.deleted || seen.includes(p)) ? null : 'a post is missing';
  }

  return { start, moves, wrong };
}
