// Kindle: the same book on two devices with different sizes of text. Why does it open at the line that was read last?
//
// One reader, one book. The phone shows a chapter on 15 pages and is always connected. The e-reader shows the same chapter
// on 30 pages and connects only now and then. Its clock is three days ahead. The server says where the book opens next.
// There is no clock here: `t` only counts what came first. Judged is what each device shows when the book is opened again.
//
// Taken from docs/architecture/position-model.md (a place in the text, not a page), docs/architecture/library-and-sync.md
// 4.2 (the time of a record), 4.3 (which record is the last) and 4.5 (asking), and docs/decisions/0004 and 0039.
// Left out: new versions of the book, reading it a second time, and an answer that comes while the book is open.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'page', holds: false, page: true },                           // the number of the page is sent. The record that arrives last wins
  { id: 'arrival', holds: false },                                    // the place in the text is sent. The record that arrives last still wins
  { id: 'furthest', holds: false, furthest: true },                   // the furthest place wins
  { id: 'elapsed', holds: false, elapsed: true },                     // what was read last wins: arrival minus the time since. After a restart the clock of the device counts. As the documents had it until 2026-12-23
  { id: 'ask', holds: true, elapsed: true, ask: true },               // the clock is never used. If nobody can know what came last, the reader is asked. As the documents have it now
];

// How far `npm run lab` goes: the reader reads on up to three times on each device.
export const deeper = { reads: 3 };

const perChapter = { phone: 15, reader: 30 };
const pageOf = (chapter, device) => (chapter - 1) * perChapter[device] + 1;
const chapterAt = (page, device) => Math.ceil(page / perChapter[device]);

// Where the book opens on a device: at one place, or the reader chooses from two. The e-reader knows what it heard last.
export function opens(s, device, design) {
  if (device === 'reader' && s.unsent) return [s.unsent.place];
  const [first, second] = device === 'phone' ? s.server : s.heard;
  if (design.ask && second && second.until > first.at) return [first.place, second.place];
  return [design.page && first.page ? chapterAt(first.page, device) : first.place];
}

export function model(design, { reads = 1 } = {}) {
  // last: what was read last. far: the furthest chapter so far. phoneAt: when the phone was read last.
  // server: the last record of each device, the winner first. heard: the same, as the e-reader heard it when it was connected last (synced).
  // unsent: what the e-reader has not sent. online: it was connected at least once since it was started.
  const both = [{ by: 'phone', place: 3, at: 0, until: 0 }];
  const start = { t: 0, last: { by: 'phone', place: 3 }, far: 3, phoneAt: 0, server: both, heard: both, unsent: null, synced: 0, online: true, phone: 0, reader: 0, back: 0, restarts: 0 };

  // A record reaches the server. It was read at `at` at the earliest and at `until` at the latest.
  function take(s, by, place, at, until) {
    const now = { by, place, page: pageOf(place, by), at, until };
    if (design.furthest) return place > s.server[0].place ? [now] : s.server;
    const other = s.server.find((r) => r.by !== by);
    return !other ? [now] : !design.elapsed || at > other.at ? [now, other] : [other, now];
  }

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const t = s.t + 1;
    const outside = { outside: true };

    const onPhone = (place) => ({ t, last: { by: 'phone', place }, far: Math.max(s.far, place), phoneAt: t, server: take(s, 'phone', place, t, t) });
    if (s.phone < reads) can('the phone reads on', { ...onPhone(s.far + 1), phone: s.phone + 1 }, outside);
    if (!s.back) can('the phone goes back', { ...onPhone(1), back: 1 }, outside);

    const place = s.far + 1;
    if (s.reader < reads) can('the e-reader reads on', { t, last: { by: 'reader', place }, far: place, reader: s.reader + 1, unsent: { place, at: t, after: s.synced, online: s.online, restarted: false } }, outside);
    if (design.elapsed && s.restarts < 2) can('the e-reader restarts', { restarts: s.restarts + 1, online: false, unsent: s.unsent && { ...s.unsent, restarted: true } }, { failure: true });

    if (s.unsent || s.phoneAt > s.synced || !s.online) {
      const u = s.unsent;
      let server = s.server;
      if (u) {
        // The time since is counted from the start of the device. A record keeps the time of the server, if the device had it then.
        const known = !u.restarted || (design.ask && u.online);
        const [at, until] = known ? [u.at, u.at] : design.ask ? [u.after, t] : [t, t]; // three days ahead, so it counts as read just now
        server = take(s, 'reader', u.place, at, until);
      }
      can('the e-reader connects', { t, server, heard: server, unsent: null, synced: t, online: true });
    }
    return list;
  }

  const wrong = (s) => (['phone', 'reader'].every((device) => opens(s, device, design).includes(s.last.place)) ? null : 'it opens somewhere else');
  return { start, moves, wrong };
}
