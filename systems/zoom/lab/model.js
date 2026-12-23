// Zoom: one person in the meeting has a bad line. Why does nobody else's picture get worse?
//
// Ann sends her picture. Bob and Carl watch. Bob has a good line. Carl's line gets thin, and later good again.
// The server in the middle does not open the pictures. It can only pass on what Ann sends.
// Most pictures only say what has changed since the last one. So whoever starts in the middle needs one full picture first,
// and Ann makes one only when she is asked. There is no clock and no network here, only what can happen next.
//
// Taken from docs/architecture/codecs-and-bandwidth-adaptation.md 5.2 (which sizes Ann sends), 5.4 (a full picture before every
// change) and 6.3 (who gets which size), docs/architecture/media-server-sfu.md 5.5 and 7 (asking again), and docs/decisions/0011.
// Left out: the sound. The middle size, how large the windows are (a size that no window can show is not sent, 5.2), and somebody
// who connects again were tried on their own (docs/architecture/design-log.md, 2026-12-24).

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  // Ann sends one picture, as large as the thinnest line allows.
  { id: 'weakest', holds: false },
  // Ann sends a large and a small one, and the server picks for each person. It changes over at once.
  { id: 'at-once', holds: false, sizes: 2 },
  // The server asks Ann for a full picture first. Until it is there, the old size goes on.
  { id: 'once', holds: false, sizes: 2, asks: 1 },
  // If nothing comes, it asks once more. A size that nobody has watched for 5 seconds is not sent, to save Ann's line.
  // As the documents had it until 2026-12-23.
  { id: 'written', holds: false, sizes: 2, asks: 2, saves: true },
  // It asks until the change is done. Ann always sends the small one, too, also when nobody watches it. As the documents have it now.
  { id: 'now', holds: true, sizes: 2, asks: Infinity },
];

// How far `npm run lab` goes: the line changes eight times, and six requests are lost.
export const deeper = { changes: 8, losses: 6 };

export function model(design, { changes = 2, losses = 1 } = {}) {
  // line: Carl's line. known: what the server knows of it. sends: the sizes that Ann sends. carl: the size that is passed on to him.
  // broken: he was put into the middle of a row. request: what the server asked Ann for ("on its way" or "lost"). asked: how often.
  const start = { line: 'good', known: 'good', sends: design.sizes ? ['large', 'small'] : ['large'], carl: 'large', broken: false, request: null, asked: 0, changes: 0, losses: 0 };
  const fits = (line) => (line === 'thin' ? 'small' : 'large');

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => list.push({ name, next: { ...s, ...next }, ...kind });
    const size = fits(s.known);

    // Ann sends it again as soon as somebody gets it. But nobody can get what is not sent.
    if (design.saves && s.sends.includes('small') && s.carl === 'large' && !s.request) can('nobody has watched the small one for 5 seconds', { sends: ['large'] });

    if (s.changes < changes) {
      if (s.line === 'good') can("Carl's line gets thin", { line: 'thin', changes: s.changes + 1 }, { failure: true });
      else can("Carl's line gets good again", { line: 'good', changes: s.changes + 1 }, { outside: true });
    }

    if (s.known !== s.line) {
      const known = { known: s.line, request: null, asked: 0 };
      const better = fits(s.line);
      const ask = { ...known, request: 'on its way', asked: 1 };
      if (!design.sizes) can('the server tells Ann to change the size', ask);
      else if (!design.asks) can('the server changes the size for Carl', { ...known, carl: better, broken: true });
      else if (better === s.carl) can('the server has nothing to change', known);
      else if (s.sends.includes(better)) can('the server asks Ann for a full picture', ask);
      else can('the server looks for the small one, but Ann does not send it', known);
    }

    if (s.request === 'on its way') {
      if (!design.sizes) can('Ann changes the size for everybody', { sends: [size], carl: size, request: null });
      else {
        can('the full picture arrives: Carl gets the other size', { carl: size, request: null });
        if (s.losses < losses) can('the request gets lost', { request: 'lost', losses: s.losses + 1 }, { failure: true });
      }
    }
    if (s.request === 'lost' && s.asked < design.asks) can('nothing comes: the server asks again', { request: 'on its way', asked: s.asked + 1 });
    return list;
  }

  // What the two of them see.
  const sees = (s) => ({
    Bob: s.sends.includes('large') ? 'fine' : 'coarse',
    Carl: s.broken ? 'broken' : s.carl === 'small' ? 'coarse' : s.line === 'thin' ? 'still' : 'fine',
  });

  // Judged when nothing is on its way any more. A coarse picture is right for Carl as long as his line is thin.
  function wrong(s) {
    const { Bob, Carl } = sees(s);
    if (Bob === 'coarse') return 'Bob sees a coarse picture, too';
    if (Carl === 'broken') return "Carl's picture is broken";
    if (Carl === 'still') return "Carl's picture stands still";
    return Carl === 'coarse' && s.line === 'good' ? "Carl's picture stays coarse" : null;
  }

  return { start, moves, wrong, sees };
}
