// Share images for the subject primers (ADR-0011): systems/<id>/docs/primer/og.png, 1200x630.
// Each image shows the genre and name (from the card on index.html) and the question (summary.json).
// The inputs' hash is stored in a PNG tEXt chunk, so `npm run check` can tell a stale image without Chrome.
// Usage: node scripts/og.mjs [subject-id ...]   (all subjects when none is given; needs Chrome)
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { listFiles, read, root } from './lib.mjs';

const KEY = 'rebuilds-og';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const ogFile = (id) => `systems/${id}/docs/primer/og.png`;
export const ogUrl = (id) => `https://shoito.github.io/rebuilds/${ogFile(id)}`;

export function ogSubjects() {
  return listFiles(['systems/*/docs/primer/summary.json']).map((f) => f.split('/')[1]);
}

// Genre and name from the subject card on the top page, question from summary.json.
export function ogInputs(id) {
  const index = read('index.html');
  const card = index.match(new RegExp(`<div class="genre">([^<]+)</div>\\s*<h3><a href="systems/${id}/docs/primer/index\\.html">([^<]+)</a>`));
  if (!card) throw new Error(`index.html: no subject card for ${id}`);
  const question = JSON.parse(read(`systems/${id}/docs/primer/summary.json`)).question;
  if (!question) throw new Error(`systems/${id}/docs/primer/summary.json: question is missing (used by the share image)`);
  return { genre: card[1], name: card[2], question };
}

const TEMPLATE_VERSION = 2;
export const ogHash = (inputs) =>
  createHash('sha256').update(JSON.stringify({ v: TEMPLATE_VERSION, ...inputs })).digest('hex').slice(0, 16);

// Read the tEXt chunk with our key, or null.
export function storedHash(file) {
  const abs = path.join(root, file);
  if (!existsSync(abs)) return null;
  const b = readFileSync(abs);
  for (let i = 8; i + 8 <= b.length;) {
    const len = b.readUInt32BE(i);
    const type = b.toString('latin1', i + 4, i + 8);
    if (type === 'tEXt') {
      const [k, v] = b.toString('latin1', i + 8, i + 8 + len).split('\0');
      if (k === KEY) return v;
    }
    if (type === 'IEND') break;
    i += 12 + len;
  }
  return null;
}

export function ogProblems() {
  const problems = [];
  for (const id of ogSubjects()) {
    let hash;
    try {
      hash = ogHash(ogInputs(id));
    } catch (e) {
      problems.push(`scripts/og.mjs:1: ${e.message}`);
      continue;
    }
    if (storedHash(ogFile(id)) !== hash) problems.push(`${ogFile(id)}:1: missing or out of date; run \`node scripts/og.mjs ${id}\``);
  }
  return problems;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const x of buf) c = CRC_TABLE[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

// Insert a tEXt chunk right after IHDR.
function withText(png, key, value) {
  const data = Buffer.from(`${key}\0${value}`, 'latin1');
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write('tEXt', 4, 'latin1');
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + data.length)), 8 + data.length);
  const ihdrEnd = 8 + 12 + png.readUInt32BE(8);
  return Buffer.concat([png.subarray(0, ihdrEnd), chunk, png.subarray(ihdrEnd)]);
}

function pageHtml({ genre, name, question }) {
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>
  * { margin: 0; box-sizing: border-box; }
  body { width: 1200px; height: 630px; background: #fff; color: #1b2430; border-top: 12px solid #1f4e8c;
    font-family: "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif; position: relative; }
  .stage { position: absolute; left: 80px; right: 80px; top: 0; bottom: 64px; display: flex; align-items: center; }
  .main { padding-left: 52px; border-left: 16px solid #1f4e8c; }
  .genre { font-size: 30px; font-weight: 700; color: #5b6573; letter-spacing: .04em; }
  .name { font-size: 92px; font-weight: 800; color: #163a69; line-height: 1.15; margin: 8px 0 26px; }
  .q { font-size: 52px; font-weight: 700; line-height: 1.4; text-wrap: balance; word-break: auto-phrase; }
  .foot { position: absolute; left: 0; right: 0; bottom: 0; height: 64px; background: #edf3fa; color: #1f4e8c;
    font-size: 28px; padding: 0 132px; display: flex; align-items: center; justify-content: space-between; }
  .foot b { color: #163a69; }
</style></head><body>
  <div class="stage"><div class="main"><p class="genre">${esc(genre)}</p><p class="name">${esc(name)}</p><p class="q">${esc(question)}</p></div></div>
  <div class="foot"><span>shoito.github.io/rebuilds</span><b>作り直すなら、どう設計するか</b></div>
</body></html>`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { CHROME_CANDIDATES } = await import('./mermaid.mjs');
  const { default: puppeteer } = await import('puppeteer-core');
  const chrome = CHROME_CANDIDATES.find((p) => existsSync(p));
  if (!chrome) throw new Error('Chrome not found (set CHROME_PATH)');
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : ogSubjects();
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
    for (const id of ids) {
      const inputs = ogInputs(id);
      await page.setContent(pageHtml(inputs), { waitUntil: 'load' });
      // The question must fit: at most 2 lines of the 52px text.
      const h = await page.$eval('.q', (e) => e.getBoundingClientRect().height);
      if (h > 52 * 1.4 * 2 + 2) throw new Error(`${id}: the question takes more than 2 lines in the share image`);
      const png = Buffer.from(await page.screenshot({ type: 'png' }));
      writeFileSync(path.join(root, ogFile(id)), withText(png, KEY, ogHash(inputs)));
      console.error(`wrote ${ogFile(id)}`);
    }
  } finally {
    await browser.close();
  }
}
