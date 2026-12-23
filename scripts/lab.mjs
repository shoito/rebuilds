// Runs every lab model over all orders (ADR-0012). Usage: node scripts/lab.mjs
// A model file exports `designs` ([{ id, holds }]), `deeper` (limits) and `model(design, limits)`.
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
    if (existsSync(path.join(root, page)) && !read(page).includes('id="limits"')) problems.push(`${page}:1: missing the section on what the model cannot tell (id="limits")`);
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const problems = await labProblems({ report: console.log });
  problems.forEach((p) => console.error(p));
  process.exit(problems.length ? 1 : 0);
}
