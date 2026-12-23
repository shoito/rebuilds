// Uber: why does everybody wait longer when the nearest car is called first?
//
// Two people ask for a car, and two cars are free. Car 1 is two minutes from both people. Car 2 is three minutes from A and
// nine minutes from B. The service asks a driver, and the driver says yes or no.
// There is no clock here, only what can happen next. Two people asked at about the same time if the two seconds in which the
// first one asked were not over yet. (`nearest` does not count seconds: read its orders as lying within two seconds.)
// Judged is what is left when every offer has ended.
//
// Taken from docs/architecture/dispatch-and-matching.md 3 (requests are collected for two seconds), 6.1 (the pairs with the
// smallest sum) and 8.1 (one driver at a time, and how an offer ends), docs/architecture/trips-lifecycle.md 3.3 (rows 6 to
// 10) and docs/decisions/0004 (why not the nearest car, and why not several drivers at once).
// Left out: people who cancel, drivers who cancel later or take somebody from the street, the end of the search after three
// minutes, two people who ask just before and just after the two seconds are over, and how the minutes are computed.

// `holds` is our claim. `npm run lab` tries every order and fails if a claim is wrong, either way.
export const designs = [
  { id: 'nearest', holds: false, nearest: true },   // every request goes to the nearest free car at once
  { id: 'several', holds: false, several: true },   // the requests of two seconds are paired together. A car that is still free is asked, too, and the first yes wins
  { id: 'any', holds: false, any: true },           // one car at a time, and the next one when the time is over. A yes counts whenever it arrives
  { id: 'lone', holds: false, lone: true },         // a yes counts only in time. A request that is alone does not wait for the two seconds. As the documents had it until 2026-12-23
  { id: 'now', holds: true },                       // that one waits, too. As the documents have it now
];

// How far `npm run lab` goes: a third car, eight minutes from both people.
export const deeper = { cars: 3 };

export const minutes = { A: [2, 3, 8], B: [2, 9, 8] };

export function model(design, { cars = 2 } = {}) {
  // round: how often two seconds were over. asked: the round in which each person asked.
  // car: what each car does, and for whom. out: the cars that said no to this person, or did not answer in time.
  const start = { round: 0, asked: { A: null, B: null }, car: Array(cars).fill({ is: 'free', who: null }), out: { A: [], B: [] } };

  const coming = (s, p) => s.car.flatMap((c, i) => (c.who === p && c.is === 'comes' ? [i] : []));
  const options = (s, p) => s.car.flatMap((c, i) => (c.is === 'free' && !s.out[p].includes(i) ? [i] : []));
  // Who has asked, has neither a car nor an open offer, and could still get a car?
  const waiting = (s) => ['A', 'B'].filter((p) => s.asked[p] !== null && options(s, p).length
    && !s.car.some((c) => c.who === p && c.is !== 'late'));

  // One car for each person: first as many people as possible, then as few minutes in total as possible.
  const total = (pairs) => pairs.reduce((sum, { p, i }) => sum + minutes[p][i], 0);
  function pair(s, people) {
    let ways = [[]];
    for (const p of people) ways = ways.flatMap((w) => [w, ...options(s, p).filter((i) => !w.some((x) => x.i === i)).map((i) => [...w, { p, i }])]);
    return ways.sort((x, y) => y.length - x.length || total(x) - total(y))[0];
  }

  function ask(s, people) {
    const pairs = [...pair(s, people)];
    if (design.several) for (const i of options(s, people[0])) if (!pairs.some((x) => x.i === i)) pairs.push({ p: people[0], i });
    return { ...s, car: s.car.map((c, i) => { const x = pairs.find((y) => y.i === i); return x ? { is: 'asked', who: x.p } : c; }) };
  }

  function moves(s) {
    const list = [];
    const can = (name, next, kind) => {
      let to = { ...s, ...next };
      if (design.nearest) for (const p of waiting(to)) to = ask(to, [p]);
      list.push({ name, next: to, ...kind });
    };
    const outside = { outside: true };
    for (const p of ['A', 'B']) if (s.asked[p] === null) can(`${p} asks`, { asked: { ...s.asked, [p]: s.round } }, outside);

    const people = waiting(s);
    if (design.lone && people.length === 1) can('half a second passes', ask(s, people));
    if (!design.nearest && people.length) can('the two seconds are over', ask({ ...s, round: s.round + 1 }, people));

    s.car.forEach(({ is, who }, i) => {
      const car = `car ${i + 1}`;
      const set = (what) => ({ car: s.car.map((c, k) => (k === i ? { is: what, who: what === 'free' ? null : who } : c)) });
      const never = () => ({ out: { ...s.out, [who]: [...s.out[who], i].sort() } });
      const yes = design.several && coming(s, who).length ? 'for nothing' : 'comes';
      if (is === 'asked') {
        can(`${car} says yes`, set(yes), outside);
        can(`${car} says no`, { ...set('free'), ...never() }, outside);
        can(`the yes of ${car} is held up`, set('held up'), { failure: true });
      }
      // The service cannot tell a driver who does not answer from a yes that is still on its way.
      if (is === 'asked' || is === 'held up') can(`the time for ${car} is over`, { ...set(is === 'asked' ? 'free' : 'late'), ...never() });
      if (is === 'held up' || is === 'late') can(`the yes of ${car} arrives`, set(is === 'held up' || design.any ? yes : 'free'));
    });
    return list;
  }

  function wrong(s) {
    const [a, b] = [coming(s, 'A'), coming(s, 'B')];
    if (a.length > 1 || b.length > 1) return 'two cars for one person';
    if (s.car.some((c) => c.is === 'for nothing')) return 'a driver said yes for nothing';
    // The minutes are judged only for people who asked at about the same time, and only if every driver said yes in time.
    if (!a.length || !b.length || s.asked.A !== s.asked.B || s.out.A.length || s.out.B.length) return null;
    const best = total(pair(start, ['A', 'B']));
    return minutes.A[a[0]] + minutes.B[b[0]] > best ? 'they wait longer than they have to' : null;
  }

  return { start, moves, wrong };
}
