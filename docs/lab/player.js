// Lets a reader play a small model (ADR-0012): pick what happens next, watch the state, try every order.
//
// A subject's page.js exports `page`:
//   subject, designs, model         the id, and what model.js exports
//   stages   [{ id, name, text, hint, why: { [wrong]: text } }]   one for each design, in the same order
//   moves    { [name]: label }      a label for everything that can happen
//   wrongs   { [wrong]: text }      what the reader sees when it went wrong
//   fine     (state) => text        what the reader sees when it went right
//   cards    (state, design) => [{ title, rows: [[label, value, 'good' | 'bad' | undefined]] }]
//   promise  text                   what holds in every order of the last design
// scripts/lab.mjs checks that no word is missing.
import { explore } from './explore.js';

const $ = (s) => document.querySelector(s);
const label = (i) => (i ? `工夫 ${i}` : 'なし');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
export const count = (n) => (n < 1000000n ? n.toLocaleString('ja') : `約 ${new Intl.NumberFormat('ja', { notation: 'compact' }).format(n)}`);

export function play({ subject, designs, model, stages, moves, wrongs, fine, cards, promise }) {
  $('#play').insertAdjacentHTML('afterbegin', `
    <div class="tabs" role="group" aria-label="工夫を選ぶ">${stages.map((s, i) => `<button type="button" aria-label="${label(i)}：${s.name}">${label(i)}</button>`).join('')}</div>
    <h2 id="name"></h2>
    <p id="text"></p>
    <div id="cards"></div>
    <p id="verdict" role="status"></p>
    <div id="why"></div>
    <div class="turn">
      <div><h3 id="ask"></h3><div id="choices"></div><div class="undo"><button type="button" id="back">1 つ戻す</button><button type="button" id="reset">はじめから</button></div></div>
      <div class="actions"><button type="button" id="sweep">すべての順番を試す</button><button type="button" id="next"></button></div>
      <div><h3>ここまでに起きたこと</h3><ol id="log"></ol></div>
    </div>`);

  const results = designs.map((d) => explore(model(d)));
  const seen = designs.map(() => ({}));    // per stage: broke (by hand), swept, failing (the last order that failed)
  let stage, rules, steps, before, playing = false;
  const now = () => steps.at(-1).state;
  const event = (name) => window.gtag?.('event', name, { subject, step: stage });

  function show() {
    const s = stages[stage];
    const list = rules.moves(now());
    const rest = list.every((m) => m.failure || m.outside);
    const wrong = rest ? rules.wrong(now()) : null;
    const started = steps.length > 1;

    const rows = cards(now(), designs[stage]);
    $('#cards').innerHTML = rows.map((c, i) => `<div><h3>${c.title}</h3><dl>${c.rows.map(([k, v, tone], j) => `<div class="${tone ?? ''}${before && v !== '—' && before[i]?.rows[j]?.[1] !== v ? ' new' : ''}"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></div>`).join('');

    const verdict = wrong ? `失敗。${wrongs[wrong]}` : rest && started ? `成功。${fine(now())}` : `ヒント：${s.hint}`;
    if ($('#verdict').textContent !== verdict) $('#verdict').textContent = verdict;
    $('#verdict').className = wrong ? 'ng' : rest && started ? 'ok' : '';

    if (wrong) {
      seen[stage].failing = steps.slice(1).map((x) => x.name);
      if (!playing && !seen[stage].broke) { seen[stage].broke = true; event('lab_break'); }
    }
    const r = results[stage];
    const tried = seen[stage].swept && !playing && (wrong || !r.wrongEndings)
      ? `起こりうる順番は ${count(r.orders)} 通り。${r.wrongEndings ? `そのうち ${count(r.wrongOrders)} 通りで失敗します。いま再生したのは、一番短い失敗です。` : `全部試しましたが、失敗は 1 つもありません。${promise}`}` : '';
    seen[stage].swept = seen[stage].swept && (playing || Boolean(tried));
    $('#why').innerHTML = [tried, wrong ? s.why[wrong] : !tried && rest && started ? 'この順番では失敗しません。ほかの順番も試してください。' : ''].filter(Boolean).map((x) => `<p>${x}</p>`).join('');

    $('#ask').textContent = !rest || !started ? '次に起こること' : list.length ? 'さらに起こるかもしれないこと' : 'もう何も起こりません';
    const had = document.activeElement?.closest('#play button');
    const again = !started && !playing && stage && seen[stage - 1].failing;
    $('#choices').innerHTML = list.map((m) => `<button type="button" data-name="${m.name}"${m.failure ? ' class="trouble"' : ''}>${moves[m.name]}</button>`).join('')
      + (again ? '<button type="button" class="same">さっき失敗した順番を、もう一度</button>' : '');
    $('#log').innerHTML = steps.slice(1).map((x) => `<li>${moves[x.name]}</li>`).join('') || '<li class="none">まだ何も起きていません</li>';
    $('#log').scrollTop = $('#log').scrollHeight;
    for (const b of document.querySelectorAll('#play button')) b.disabled = playing;
    if (!playing) { $('#back').disabled = $('#reset').disabled = !started; }
    if (had && !playing && (had.disabled || !had.isConnected)) ($('#choices button') ?? $('#reset')).focus({ preventScroll: true });
    $('#next').className = seen[stage].failing || !r.wrongEndings ? 'go' : '';
  }

  function step(name) {
    const m = rules.moves(now()).find((x) => x.name === name);
    if (!m) return false;
    before = cards(now(), designs[stage]);
    steps.push({ name, state: m.next });
    return true;
  }

  function reset() { steps = [{ state: rules.start }]; before = null; }

  function go(to) {
    stage = to;
    rules = model(designs[stage]);
    reset();
    $('#name').textContent = `${stage ? `工夫 ${stage}` : '工夫なし'}：${stages[stage].name}`;
    $('#text').textContent = stages[stage].text;
    $('#next').textContent = stage < stages.length - 1 ? `工夫 ${stage + 1} を足す` : 'はじめに戻る';
    document.querySelectorAll('.tabs button').forEach((b, i) => (i === stage ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
    show();
  }

  // Play an order step by step. Steps that this design does not have are left out.
  async function replay(names) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const had = document.activeElement;
    playing = true;
    reset();
    show();
    $('#play').scrollIntoView({ block: 'start' });
    for (const name of names) {
      if (!still) {
        await wait(350);
        $(`#choices [data-name="${name}"]`)?.classList.add('picked');
        await wait(350);
      }
      if (step(name)) show();
    }
    playing = false;
    show();
    (had.isConnected ? had : $('#reset')).focus({ preventScroll: true });
  }

  $('#play').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || playing) return;
    if (b.dataset.name) { step(b.dataset.name); show(); }
    else if (b.className === 'same') replay(seen[stage - 1].failing);
    else if (b.id === 'back') { steps.pop(); before = null; show(); }
    else if (b.id === 'reset') { reset(); show(); }
    else if (b.id === 'sweep') {
      event('lab_sweep');
      seen[stage].swept = true;
      if (results[stage].shortest) replay(results[stage].shortest); else show();
    } else if (b.id === 'next') { go((stage + 1) % stages.length); event('lab_stage'); $('#play').scrollIntoView({ block: 'start' }); }
    else go([...b.parentNode.children].indexOf(b));
  });
  go(0);

  // Every order of every design, worked out here and now.
  const share = (r) => (r.wrongEndings ? Math.max(2, Number((r.wrongOrders * 100n) / r.orders)) : 0);
  $('#orders').innerHTML = `<table class="grid"><thead><tr><th>入れた工夫</th><th>失敗する順番</th></tr></thead><tbody>${stages.map((s, i) => `<tr><th scope="row"><b>${label(i)}</b>${s.name}</th><td><span class="bar"><i style="width:${share(results[i])}%"></i></span>${results[i].wrongEndings ? `${count(results[i].orders)} 通りのうち <b class="x">${count(results[i].wrongOrders)}</b>` : `<b class="o">なし</b>（${count(results[i].orders)} 通りすべて）`}</td></tr>`).join('')}</tbody></table>
    <p class="small">いま、あなたの端末で数えました。赤い帯は、順番の数の割合です。起きる確率ではありません。</p>`;
}
