// Tries every order in which a small model can unfold.
//
// A model is { start, moves(state), wrong(state) }.
//   moves  -> [{ name, next, failure?, outside? }]  what can happen next, and the state after it
//   wrong  -> null, or a word for what is wrong
// A state is at rest when nothing is left to happen except new failures or new input from outside.
// Only states at rest are judged: once the trouble has passed, did it end up right?
//
// The search goes breadth first, so the first wrong ending it meets is one of the shortest.
export function explore({ start, moves, wrong }) {
  const first = { state: start, from: null, name: null, out: [] };
  const seen = new Map([[JSON.stringify(start), first]]);
  const queue = [first];
  const endings = [];
  for (const node of queue) {
    let busy = false;
    for (const m of moves(node.state)) {
      if (!m.failure && !m.outside) busy = true;
      const key = JSON.stringify(m.next);
      let to = seen.get(key);
      if (!to) {
        to = { state: m.next, from: node, name: m.name, out: [] };
        seen.set(key, to);
        queue.push(to);
      }
      node.out.push(to);
    }
    if (!busy) endings.push(node);
    node.rest = !busy;
    node.wrong = busy ? null : wrong(node.state);
  }
  const bad = endings.filter((n) => n.wrong);
  return { states: queue.length, endings: endings.length, wrongEndings: bad.length, shortest: bad.length ? path(bad[0]) : null, ...countOrders(queue) };
}

function path(node) {
  const steps = [];
  for (let n = node; n.from; n = n.from) steps.unshift(n.name);
  return steps;
}

// How many different orders lead to an ending, and how many of those endings are wrong.
// Every move goes forward (a counter grows or a queue shrinks), so the graph has no cycles.
function countOrders(nodes) {
  const total = new Map();
  const stack = [nodes[0]];
  while (stack.length) {
    const n = stack[stack.length - 1];
    if (total.has(n)) { stack.pop(); continue; }
    const waiting = n.out.filter((c) => !total.has(c));
    if (waiting.length) { stack.push(...waiting); continue; }
    let orders = n.rest ? 1n : 0n;
    let wrongOrders = n.wrong ? 1n : 0n;
    for (const c of n.out) { orders += total.get(c).orders; wrongOrders += total.get(c).wrongOrders; }
    total.set(n, { orders, wrongOrders });
    stack.pop();
  }
  return total.get(nodes[0]);
}
