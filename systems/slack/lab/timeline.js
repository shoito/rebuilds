// One order out of all the possible ones: the order that a clock and one tunnel give.
// Uses the same rules as the full search. The delays are stretched so that they can be seen.
import { model } from './model.js';

export const clock = { posts: [16, 34, 52], send: 2, travel: 4, copy: 8, dial: 2, fetch: 6, compare: [26, 44, 62], tunnel: 10, end: 80 };

export function run(design, { enter = null, dropped = null } = {}) {
  const c = clock;
  const rules = model(design, { posts: c.posts.length, failures: 2 });
  const plan = [];
  const at = (t, name, n) => { plan.push({ t, name, n }); plan.sort((a, b) => a.t - b.t); };
  c.posts.forEach((t, i) => {
    const n = i + 1;
    at(t, 'post', n);
    at(t + c.send, dropped === n ? 'drop' : 'send', n);
    at(t + c.send + c.travel, 'arrive', n);
    at(t + c.copy, 'copy', n);
  });
  if (enter !== null) {
    at(enter, 'tunnel');
    at(enter + c.tunnel, 'dial');
    at(enter + c.tunnel + c.dial, 'back');
  }
  if (design.compares) for (const t of c.compare) at(t, 'compare');

  let s = rules.start;
  const log = [];
  while (plan.length) {
    const { t, name, n } = plan.shift();
    if (name === 'arrive' && s.flying[0] !== n) continue;       // it was lost on the way
    if (name === 'answer' && s.asking !== n) continue;          // that question was cut off
    const move = rules.moves(s).find((m) => m.name === name);
    if (!move) continue;
    const before = s;
    s = move.next;
    log.push({ t, name, n, before, after: s });
    if (s.asking && s.asking !== before.asking) at(t + c.fetch, 'answer', s.asking);
  }
  return { log, end: s, missing: c.posts.map((_, i) => i + 1).filter((n) => !s.screen.includes(n)), wrong: rules.wrong(s) };
}
