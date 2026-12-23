// Runs every lab model over all orders (ADR-0012). Usage: node scripts/lab.mjs
// A model file exports `designs` ([{ id, holds }]), `deeper` (limits) and `model(design, limits)`.
// A page that uses docs/lab/player.js also has a page.js, whose words must cover every state a reader can reach.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { explore } from '../docs/lab/explore.js';
import { listFiles, read, root } from './lib.mjs';

export async function labProblems({ report = () => {} } = {}) {
  const problems = [];
  for (const file of listFiles(['systems/*/lab/model.js'])) {
    const { designs, deeper, model } = await import(path.join(root, file));
    if (designs.every((d) => d.holds)) problems.push(`${file}:1: no design is expected to fail, so nothing shows that the search can find a failure`);
    for (const d of designs) {
      const r = explore(model(d, deeper));
      report(`${file}  ${d.id}: ${r.wrongEndings ? `fails (${r.shortest.join(' > ')})` : `holds in all ${r.orders.toLocaleString()} orders`}`);
      if (d.holds && r.wrongEndings) problems.push(`${file}:1: "${d.id}" is said to hold, but fails: ${r.shortest.join(' > ')}`);
      if (!d.holds && !r.wrongEndings) problems.push(`${file}:1: "${d.id}" is said to fail, but no order makes it fail`);
    }
    const page = path.join(path.dirname(file), 'index.html');
    if (!existsSync(path.join(root, page))) continue;
    if (!read(page).includes('id="limits"')) problems.push(`${page}:1: missing the section on what the model cannot tell (id="limits")`);
    if (read(page).includes('docs/lab/player.js')) {
      const words = path.join(path.dirname(file), 'page.js');
      problems.push(...wordProblems((await import(path.join(root, words))).page).map((p) => `${words}:1: ${p}`));
    }
  }
  return problems;
}

// Walks through every state the page can show and looks for a missing word or a card that changes its shape.
function wordProblems({ designs, model, stages, moves, wrongs, fine, cards, promise }) {
  const problems = new Set();
  const need = (text, what) => { if (typeof text !== 'string' || !/[ぁ-んァ-ヶ一-龠]/.test(text)) problems.add(`no Japanese text for ${what}`); };
  if (stages.map((s) => s.id).join() !== designs.map((d) => d.id).join()) return ['stages and designs differ'];
  need(promise, 'promise');
  designs.forEach((d, i) => {
    for (const k of ['name', 'text', 'hint']) need(stages[i][k], `${d.id}: ${k}`);
    const { start, moves: next, wrong } = model(d);
    const queue = [start];
    const seen = new Set([JSON.stringify(start)]);
    let shape;
    for (const s of queue) {
      const list = next(s);
      for (const m of list) {
        need(moves[m.name], `the move "${m.name}"`);
        const key = JSON.stringify(m.next);
        if (!seen.has(key)) { seen.add(key); queue.push(m.next); }
      }
      if (new Set(list.map((m) => m.name)).size !== list.length) problems.add(`${d.id}: two moves with the same name at once`);
      if (list.every((m) => m.failure || m.outside)) {
        const bad = wrong(s);
        if (bad) { need(wrongs[bad], `the failure "${bad}"`); need(stages[i].why[bad], `${d.id}: why "${bad}"`); } else if (s !== start) need(fine(s), `${d.id}: a right ending ${JSON.stringify(s)}`);
      }
      const board = cards(s, d);
      if (/undefined|null|NaN/.test(JSON.stringify(board.map((c) => [c.title, c.rows.map((r) => [String(r[0]), String(r[1])])])))) problems.add(`${d.id}: a card shows undefined at ${JSON.stringify(s)}`);
      const form = board.map((c) => `${c.title}×${c.rows.length}`).join(' ');
      if (form !== (shape ??= form)) problems.add(`${d.id}: the cards change their shape (${shape} / ${form}), so the buttons below would jump`);
    }
  });
  return [...problems];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const problems = await labProblems({ report: console.log });
  problems.forEach((p) => console.error(p));
  process.exit(problems.length ? 1 : 0);
}
