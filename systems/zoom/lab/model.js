// Zoom: one person in the meeting has a bad line. Why does nobody else's picture get worse?
//
// Sato sends a picture. Suzuki and Tanaka watch. Suzuki has a good line. Tanaka's line gets thin, and later good again.
// The server in the middle does not open the pictures. It can only pass on what Sato sends.
// Most pictures only say what has changed since the last one. So whoever starts in the middle needs one full picture first,
// and Sato makes one only when asked. There is no clock and no network here, only what can happen next.
//
// Taken from docs/architecture/codecs-and-bandwidth-adaptation.md 5.2 (which sizes Sato sends), 5.4 (a full picture before every
// change) and 6.3 (who gets which size), docs/architecture/media-server-sfu.md 5.5 and 7 (asking again), and docs/decisions/0011.
// Left out: the sound. The middle size, how large the windows are (a size that no window can show is not sent, 5.2), and somebody
// who connects again were tried on their own (docs/architecture/design-log.md, 2026-12-24).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  // Sato sends one picture, as large as the thinnest line allows.
  { id: 'weakest', holds: false },
  // Sato sends a large and a small one, and the server picks for each person. It changes over at once.
  { id: 'at-once', holds: false, sizes: 2 },
  // The server asks Sato for a full picture first. Until it is there, the old size goes on.
  { id: 'once', holds: false, sizes: 2, asks: 1 },
  // If nothing comes, it asks once more. A size that nobody has watched for 5 seconds is not sent, to save Sato's line.
  // As the documents had it until 2026-12-23.
  { id: 'written', holds: false, sizes: 2, asks: 2, saves: true },
  // It asks until the change is done. Sato always sends the small one, too, also when nobody watches it. As the documents have it now.
  { id: 'now', holds: true, sizes: 2, asks: Infinity },
];

// How far `npm run lab` goes: the line changes eight times, and six requests are lost.
export const deeper = { changes: 8, losses: 6 };

export function model(design, { changes = 2, losses = 1 } = {}) {
  // line: Tanaka's line. known: what the server knows of it. sends: the sizes that Sato sends. gets: the size that is passed on to Tanaka.
  // broken: Tanaka was put into the middle of a row. request: what the server asked Sato for ("on its way" or "lost"). asked: how often.
  const start = { line: 'good', known: 'good', sends: design.sizes ? ['large', 'small'] : ['large'], gets: 'large', broken: false, request: null, asked: 0, changes: 0, losses: 0 };
  const fits = (line) => (line === 'thin' ? 'small' : 'large');

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const size = fits(s.known);

    // Sato sends it again as soon as somebody gets it. But nobody can get what is not sent.
    if (design.saves && s.sends.includes('small') && s.gets === 'large' && !s.request) can('nobody has watched the small one for 5 seconds', { sends: ['large'] });

    if (s.changes < changes) {
      if (s.line === 'good') can("Tanaka's line gets thin", { line: 'thin', changes: s.changes + 1 }, { failure: true });
      else can("Tanaka's line gets good again", { line: 'good', changes: s.changes + 1 }, { outside: true });
    }

    if (s.known !== s.line) {
      const known = { known: s.line, request: null, asked: 0 };
      const better = fits(s.line);
      const ask = { ...known, request: 'on its way', asked: 1 };
      if (!design.sizes) can('the server tells Sato to change the size', ask);
      else if (!design.asks) can('the server changes the size for Tanaka', { ...known, gets: better, broken: true });
      else if (better === s.gets) can('the server has nothing to change', known);
      else if (s.sends.includes(better)) can('the server asks Sato for a full picture', ask);
      else can('the server looks for the small one, but Sato does not send it', known);
    }

    if (s.request === 'on its way') {
      if (!design.sizes) can('Sato changes the size for everybody', { sends: [size], gets: size, request: null });
      else {
        can('the full picture arrives: Tanaka gets the other size', { gets: size, request: null });
        if (s.losses < losses) can('the request gets lost', { request: 'lost', losses: s.losses + 1 }, { failure: true });
      }
    }
    if (s.request === 'lost' && s.asked < design.asks) can('nothing comes: the server asks again', { request: 'on its way', asked: s.asked + 1 });
    return list;
  }

  // What the two of them see.
  const sees = (s) => ({
    Suzuki: s.sends.includes('large') ? 'fine' : 'coarse',
    Tanaka: s.broken ? 'broken' : s.gets === 'small' ? 'coarse' : s.line === 'thin' ? 'still' : 'fine',
  });

  // Judged when nothing is on its way any more. A coarse picture is right for Tanaka as long as that line is thin.
  function wrong(s) {
    const { Suzuki, Tanaka } = sees(s);
    if (Suzuki === 'coarse') return 'Suzuki sees a coarse picture, too';
    if (Tanaka === 'broken') return "Tanaka's picture is broken";
    if (Tanaka === 'still') return "Tanaka's picture stands still";
    return Tanaka === 'coarse' && s.line === 'good' ? "Tanaka's picture stays coarse" : null;
  }

  return { start, moves, wrong, sees };
}
