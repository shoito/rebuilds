// Primer pages: document view / slide view, glossary popovers, steppers, tabs, quizzes, Mermaid.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const main = $('main');
  const sections = $$('main > section.s');
  const content = sections.filter((s) => !s.classList.contains('cover'));
  const homeHref = $('meta[name="primer-home"]')?.content || null;
  const subject = (location.pathname.match(/\/systems\/([^/]+)\/docs\/primer\//) || [])[1];
  // Reading events for Google Analytics (ADR-0011). Only the subject ids and the kind of action are sent.
  const track = (name, params = {}) => {
    if (typeof window.gtag === 'function') window.gtag('event', name, { subject: subject || 'common', ...params });
  };
  const h1 = $('main h1');
  const title = h1 ? h1.textContent.trim() : document.title;

  // Section ids and numbers
  content.forEach((s, i) => {
    if (!s.id) s.id = 'sec-' + (i + 1);
    const h = s.querySelector(':scope > h2');
    if (h && !h.querySelector('.num')) h.insertAdjacentHTML('afterbegin', `<span class="num">${String(i + 1).padStart(2, '0')}</span>`);
  });
  sections.forEach((s, i) => { if (!s.id) s.id = 'slide-' + (i + 1); });

  // Top bar
  const bar = document.createElement('header');
  bar.className = 'bar';
  bar.innerHTML = `
    ${homeHref ? `<a class="home" href="${homeHref}" aria-label="題材の一覧へ戻る">← <span>題材の一覧</span></a>` : ''}
    <div class="title">${title}<span class="where" aria-live="off"></span></div>
    <div class="controls">
      <button class="btn toc-btn" aria-expanded="false" aria-controls="toc">目次</button>
      <button class="btn" id="view-btn" title="表示を切り替える（S キー）">スライド表示</button>
    </div>`;
  document.body.prepend(bar);
  // Skip link for keyboard users: straight to the first section
  main.id = main.id || 'main';
  document.body.insertAdjacentHTML('afterbegin', `<a class="skip" href="#${main.id}">本文へ移る</a>`);
  const progress = document.createElement('div');
  progress.className = 'progress';
  document.body.prepend(progress);

  // Layout with table of contents
  const layout = document.createElement('div');
  layout.className = 'layout';
  main.before(layout);
  const toc = document.createElement('nav');
  toc.className = 'toc';
  toc.setAttribute('aria-label', '目次');
  toc.id = 'toc';
  toc.innerHTML = `<button class="toc-head" aria-expanded="false">目次</button><ol>${content.map((s) => {
    const h = s.querySelector(':scope > h2');
    const text = h ? [...h.childNodes].filter((n) => !n.classList?.contains('num')).map((n) => n.textContent).join('').trim() : s.id;
    return `<li><a href="#${s.id}">${text}</a></li>`;
  }).join('')}</ol>`;
  layout.append(toc, main);
  // On narrow screens the table of contents is closed; the bar's 目次 button opens it as a drawer.
  const tocBtn = $('.toc-btn', bar);
  const setToc = (open) => {
    toc.classList.toggle('open', open);
    [tocBtn, $('.toc-head', toc)].forEach((b) => b.setAttribute('aria-expanded', String(open)));
  };
  $('.toc-head', toc).addEventListener('click', () => setToc(!toc.classList.contains('open')));
  tocBtn.addEventListener('click', () => {
    const open = !toc.classList.contains('open');
    setToc(open);
    if (open) toc.querySelector('a.active, a')?.focus();
  });
  toc.addEventListener('click', (e) => { if (e.target.closest('a') && matchMedia('(max-width: 860px)').matches) setToc(false); });
  const foot = document.createElement('footer');
  foot.className = 'foot';
  foot.innerHTML = 'S キーでスライド表示に切り替え。スライドでは ← → で進む、Esc で資料表示に戻る。';
  document.body.append(foot);

  // Deck navigation
  const deck = document.createElement('nav');
  deck.className = 'deck-nav';
  deck.setAttribute('aria-label', 'スライドの操作');
  deck.innerHTML = '<button class="btn" data-go="prev" aria-label="前へ">←</button><span class="count"></span><button class="btn" data-go="next" aria-label="次へ">→</button>';
  document.body.append(deck);

  // Glossary popovers: <a class="t" href="#g-xxx">term</a> pointing at <dt id="g-xxx">
  let pop = null;
  const closePop = () => { pop?.remove(); pop = null; };
  const openPop = (el) => {
    const id = (el.getAttribute('href') || '').slice(1) || el.dataset.term;
    const dt = id && document.getElementById(id);
    if (!dt) return;
    const dd = dt.nextElementSibling;
    closePop();
    pop = document.createElement('div');
    pop.className = 'pop';
    pop.setAttribute('role', 'tooltip');
    pop.innerHTML = `<strong>${dt.textContent}</strong>${dd ? dd.innerHTML : ''}`;
    document.body.append(pop);
    const r = el.getBoundingClientRect();
    const w = pop.offsetWidth;
    const left = Math.max(16, Math.min(r.left + scrollX, scrollX + innerWidth - w - 16));
    let top = r.bottom + scrollY + 6;
    if (r.bottom + pop.offsetHeight + 12 > innerHeight) top = r.top + scrollY - pop.offsetHeight - 6;
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  };
  $$('.t').forEach((el) => {
    el.addEventListener('mouseenter', () => openPop(el));
    el.addEventListener('mouseleave', closePop);
    el.addEventListener('focus', () => openPop(el));
    el.addEventListener('blur', closePop);
    el.addEventListener('click', (e) => { e.preventDefault(); pop ? closePop() : openPop(el); });
  });
  addEventListener('scroll', closePop, { passive: true });

  // Steppers
  const steppers = $$('.stepper').map((box) => {
    const items = $$(':scope > ol > li', box);
    let i = 0;
    const nav = document.createElement('div');
    nav.className = 'nav';
    nav.innerHTML = '<button class="btn" data-s="prev">← 前</button><button class="btn" data-s="next">次 →</button><button class="btn" data-s="all">全部</button><span></span>';
    box.append(nav);
    const label = $('span', nav);
    const paint = () => {
      items.forEach((li, k) => { li.classList.toggle('on', k <= i); li.classList.toggle('cur', k === i); });
      label.textContent = `${i + 1} / ${items.length}`;
    };
    const api = {
      box,
      done: () => i >= items.length - 1,
      next: () => { if (i < items.length - 1) { i++; paint(); } },
      prev: () => { if (i > 0) { i--; paint(); } },
      reset: () => { i = 0; paint(); },
      finish: () => { i = items.length - 1; paint(); },
    };
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.s === 'next') api.next();
      if (b.dataset.s === 'prev') api.prev();
      if (b.dataset.s === 'all') api.finish();
    });
    paint();
    return api;
  });

  // Shared arrow markers for hand-drawn SVGs (<svg class="viz">): marker-end="url(#v-arrow)" etc.
  if ($('svg.viz')) {
    const kinds = { 'v-arrow': 'var(--muted)', 'v-arrow-accent': 'var(--accent)', 'v-arrow-ok': 'var(--ok)', 'v-arrow-ng': 'var(--ng)', 'v-arrow-warn': 'var(--warn)' };
    const defs = Object.entries(kinds).map(([id, c]) =>
      `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" style="fill:${c}"/></marker>`).join('');
    document.body.insertAdjacentHTML('beforeend', `<svg class="viz-defs" aria-hidden="true" width="0" height="0"><defs>${defs}</defs></svg>`);
  }

  // Step-by-step SVG: <figure class="diagram viz-steps"><svg class="viz">…<g data-step="2">…</g></svg>
  // <ol class="viz-cap"><li>step 1</li>…</ol></figure>. Shares the stepper API, so slides advance it too.
  $$('figure.viz-steps').forEach((box) => {
    const parts = $$('[data-step]', box).filter((el) => el.closest('svg'));
    const caps = $$(':scope > ol.viz-cap > li', box);
    const n = Math.max(caps.length, ...parts.map((el) => Number(el.dataset.step) || 1));
    if (n < 2) return;
    let i = 0;
    let timer = null;
    const nav = document.createElement('div');
    nav.className = 'nav';
    nav.innerHTML = '<button class="btn" data-s="prev">← 前</button><button class="btn" data-s="next">次 →</button><button class="btn" data-s="play">▶ 再生</button><button class="btn" data-s="all">全部</button><span></span>';
    box.append(nav);
    const label = $('span', nav);
    const playBtn = $('[data-s="play"]', nav);
    const stop = () => { clearInterval(timer); timer = null; playBtn.textContent = '▶ 再生'; };
    const paint = () => {
      parts.forEach((el) => {
        const k = Number(el.dataset.step) - 1;
        el.classList.toggle('later', k > i);
        el.classList.toggle('now', k === i && i > 0);
      });
      caps.forEach((li, k) => { li.classList.toggle('on', k <= i); li.classList.toggle('cur', k === i); });
      label.textContent = `${i + 1} / ${n}`;
    };
    const api = {
      box,
      done: () => i >= n - 1,
      next: () => { if (i < n - 1) { i++; paint(); } },
      prev: () => { if (i > 0) { i--; paint(); } },
      reset: () => { stop(); i = 0; paint(); },
      finish: () => { stop(); i = n - 1; paint(); },
    };
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.s === 'next') { stop(); api.next(); }
      if (b.dataset.s === 'prev') { stop(); api.prev(); }
      if (b.dataset.s === 'all') api.finish();
      if (b.dataset.s === 'play') {
        if (timer) { stop(); return; }
        if (api.done()) { i = 0; paint(); }
        playBtn.textContent = '❚❚ 止める';
        timer = setInterval(() => { api.next(); if (api.done()) stop(); }, 1600);
      }
    });
    paint();
    steppers.push(api);
  });

  // Declared before tabs: selecting the first tab renders Mermaid
  const mermaidBlocks = $$('pre.mermaid');
  mermaidBlocks.forEach((b) => { b.dataset.src = b.textContent; });
  let mermaidLib = null;

  // Tabs: <div class="tabs"><div data-tab="Label">...</div>...</div>
  $$('.tabs').forEach((box, n) => {
    const panels = $$(':scope > [data-tab]', box);
    const list = document.createElement('div');
    list.setAttribute('role', 'tablist');
    panels.forEach((p, k) => {
      const b = document.createElement('button');
      b.setAttribute('role', 'tab');
      b.id = `tab-${n}-${k}`;
      b.textContent = p.dataset.tab;
      p.id = p.id || `tabpanel-${n}-${k}`;
      b.setAttribute('aria-controls', p.id);
      p.setAttribute('role', 'tabpanel');
      p.setAttribute('aria-labelledby', b.id);
      b.addEventListener('click', () => select(k));
      list.append(b);
    });
    box.prepend(list);
    // Arrow keys move between tabs (WAI-ARIA tabs pattern)
    list.addEventListener('keydown', (e) => {
      const tabs = $$('[role="tab"]', list);
      const k = tabs.indexOf(document.activeElement);
      if (k < 0) return;
      const to = { ArrowRight: k + 1, ArrowLeft: k - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      const j = (to + tabs.length) % tabs.length;
      select(j);
      tabs[j].focus();
    });
    const select = (k) => {
      $$('[role="tab"]', list).forEach((b, j) => {
        b.setAttribute('aria-selected', String(j === k));
        b.tabIndex = j === k ? 0 : -1;
      });
      panels.forEach((p, j) => { p.hidden = j !== k; });
      renderMermaid();
    };
    select(0);
  });

  // Quizzes: <div class="quiz" data-answer="2"> (1-based). The result is shown in words, not only in color.
  // A wrong option may carry data-why: shown first, so the explanation answers the reader's own pick.
  // "Which would you pick" (.quiz.choice) has no wrong answer: it marks the reader's pick and the design's pick.
  $$('.quiz').forEach((q) => {
    const answer = Number(q.dataset.answer) - 1;
    const opts = $$('.opts button', q);
    const choice = q.classList.contains('choice');
    const why = $('.why', q);
    if (why) why.setAttribute('role', 'status');
    opts.forEach((b, k) => b.addEventListener('click', () => {
      opts.forEach((o) => { o.classList.remove('right', 'wrong', 'picked'); $('.mark', o)?.remove(); });
      $('.why-pick', q)?.remove();
      const label = (o, text) => o.insertAdjacentHTML('afterbegin', `<span class="mark">${text}</span>`);
      if (choice) {
        b.classList.add('picked');
        opts[answer].classList.add('right');
        if (k === answer) label(b, 'あなたの選択・この設計の選択');
        else { label(b, 'あなたの選択'); label(opts[answer], 'この設計の選択'); }
      } else {
        b.classList.add(k === answer ? 'right' : 'wrong');
        label(b, k === answer ? '○ 正解' : '× ちがいます');
        if (k !== answer) { opts[answer].classList.add('right'); label(opts[answer], '○ 正解'); }
        if (k !== answer && b.dataset.why && why) why.insertAdjacentHTML('beforebegin', `<p class="why-pick" role="status">${b.dataset.why}</p>`);
      }
      if (!q.classList.contains('done')) track('quiz_answer', { kind: choice ? 'choice' : 'quiz', correct: k === answer });
      q.classList.add('done');
    }));
  });

  // Wide figures scroll sideways on narrow screens: say so, and shade the cut edge.
  const markScroll = () => $$('figure.diagram, .table-wrap').forEach((f) => {
    const wide = f.scrollWidth > f.clientWidth + 4;
    f.classList.toggle('scrolls', wide);
    if (wide && !$(':scope > .scroll-hint', f)) f.insertAdjacentHTML('afterbegin', '<p class="scroll-hint" aria-hidden="true">← 横にスクロールできます →</p>');
  });
  addEventListener('resize', markScroll, { passive: true });
  addEventListener('load', markScroll);

  // On touch screens, the slide cover says "swipe" instead of the arrow keys.
  if (matchMedia('(pointer: coarse)').matches) $$('.s.cover .hint').forEach((h) => { h.textContent = '左右にスワイプで進む'; });

  // Mermaid, rendered lazily so hidden slides do not break layout

  async function renderMermaid() {
    const todo = mermaidBlocks.filter((b) => !b.dataset.processed && b.offsetParent !== null);
    if (!todo.length) return;
    if (!mermaidLib) {
      mermaidLib = (await import('https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs')).default;
      mermaidLib.initialize({
        startOnLoad: false,
        theme: 'base',
        fontFamily: getComputedStyle(document.body).fontFamily,
        themeVariables: {
          primaryColor: '#edf3fa', primaryBorderColor: '#1f4e8c', primaryTextColor: '#1b2430',
          secondaryColor: '#f4f6f9', tertiaryColor: '#ffffff', lineColor: '#5b6573',
          noteBkgColor: '#fdf7e8', noteBorderColor: '#9a6a00',
          actorBkg: '#edf3fa', actorBorder: '#1f4e8c', signalColor: '#1b2430',
          attributeBackgroundColorOdd: '#ffffff', attributeBackgroundColorEven: '#f4f6f9',
        },
      });
    }
    // A block hidden while it renders (the reader moved to another slide) gets a broken size.
    // Skip it, or put its source back, so that it renders when it is shown again.
    const nodes = todo.filter((b) => !b.dataset.processed && b.offsetParent !== null);
    if (!nodes.length) return;
    const sources = nodes.map((b) => b.textContent);
    await mermaidLib.run({ nodes });
    nodes.forEach((b, k) => {
      if (b.offsetParent !== null) return;
      b.textContent = sources[k];
      delete b.dataset.processed;
    });
    markScroll();
  }

  // Scrollspy for the document view
  const tocLinks = new Map($$('a', toc).map((a) => [a.getAttribute('href').slice(1), a]));
  let activeId = content[0]?.id;
  const where = $('.where', bar);
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) activeId = e.target.id; });
    tocLinks.forEach((a, id) => a.classList.toggle('active', id === activeId));
    const k = content.findIndex((s) => s.id === activeId);
    if (where && k >= 0 && !document.body.classList.contains('slides')) where.textContent = `${k + 1} / ${content.length}`;
  }, { rootMargin: '-80px 0px -65% 0px' });
  content.forEach((s) => spy.observe(s));

  // Slide view
  let cur = 0;
  const frags = (s) => $$('[data-frag]', s);
  function show(n, { fromBack = false } = {}) {
    cur = Math.max(0, Math.min(sections.length - 1, n));
    sections.forEach((s, k) => s.classList.toggle('cur', k === cur));
    const s = sections[cur];
    frags(s).forEach((f) => f.classList.toggle('shown', fromBack));
    steppers.filter((st) => s.contains(st.box)).forEach((st) => (fromBack ? st.finish() : st.reset()));
    s.scrollTop = 0;
    $('.count', deck).textContent = `${cur + 1} / ${sections.length}`;
    progress.style.width = `${((cur + 1) / sections.length) * 100}%`;
    history.replaceState(null, '', `${location.search}#${s.id}`);
    renderMermaid();
  }
  function next() {
    const s = sections[cur];
    const hidden = frags(s).find((f) => !f.classList.contains('shown'));
    if (hidden) { hidden.classList.add('shown'); return; }
    const st = steppers.find((x) => s.contains(x.box) && !x.done());
    if (st) { st.next(); return; }
    if (cur < sections.length - 1) show(cur + 1);
  }
  function prev() { if (cur > 0) show(cur - 1, { fromBack: true }); }

  const viewBtn = $('#view-btn');
  function setView(view, { keepPlace = true } = {}) {
    const slides = view === 'slides';
    const target = keepPlace ? (slides ? activeId : sections[cur]?.id) : null;
    document.body.classList.toggle('slides', slides);
    viewBtn.textContent = slides ? '資料表示' : 'スライド表示';
    const url = new URL(location.href);
    if (slides) url.searchParams.set('view', 'slides'); else url.searchParams.delete('view');
    history.replaceState(null, '', url);
    closePop();
    if (slides) {
      const k = sections.findIndex((s) => s.id === target);
      show(k >= 0 ? k : 0, { fromBack: false });
    } else {
      sections.forEach((s) => s.classList.remove('cur'));
      $$('[data-frag]').forEach((f) => f.classList.add('shown'));
      renderMermaid();
      if (target && content.some((s) => s.id === target)) document.getElementById(target).scrollIntoView();
    }
  }
  viewBtn.addEventListener('click', () => setView(document.body.classList.contains('slides') ? 'doc' : 'slides'));
  deck.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (b) (b.dataset.go === 'next' ? next : prev)();
  });

  addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
    const slides = document.body.classList.contains('slides');
    if (e.key === 's' || e.key === 'S') { setView(slides ? 'doc' : 'slides'); e.preventDefault(); return; }
    if (!slides) return;
    // Enter and Space act on the focused control (quiz option, link, tab), not on the deck.
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('button, a, summary, [role="tab"]')) return;
    if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { next(); e.preventDefault(); }
    else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { prev(); e.preventDefault(); }
    else if (e.key === 'Home') { show(0); e.preventDefault(); }
    else if (e.key === 'End') { show(sections.length - 1, { fromBack: true }); e.preventDefault(); }
    else if (e.key === 'Escape') { setView('doc'); }
  });

  addEventListener('hashchange', () => {
    if (!document.body.classList.contains('slides')) return;
    const k = sections.findIndex((s) => s.id === location.hash.slice(1));
    if (k >= 0 && k !== cur) show(k);
  });

  let touchX = null;
  addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  addEventListener('touchend', (e) => {
    if (touchX === null || !document.body.classList.contains('slides')) return;
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 60) (dx < 0 ? next : prev)();
    touchX = null;
  });

  // Reading paths: the same chains as the "読む順の道筋" cards on the top page
  const SUBJECTS = {
    slack: 'Slack', stripe: 'Stripe', github: 'GitHub', notion: 'Notion', auth0: 'Auth0', figma: 'Figma',
    zoom: 'Zoom', uber: 'Uber', linear: 'Linear', salesforce: 'Salesforce', servicenow: 'ServiceNow',
    workday: 'Workday', x: 'X', 'google-calendar': 'Google カレンダー', dropbox: 'Dropbox', datadog: 'Datadog',
    shopify: 'Shopify', youtube: 'YouTube', gmail: 'Gmail', mercari: 'メルカリ', airbnb: 'Airbnb', coinbase: 'Coinbase',
    netskope: 'Netskope',
    'vscode': 'VS Code',
    'app-store': 'App Store',
    'browser-run': 'Browser Run',
    'bitwarden': 'Bitwarden',
    'kindle': 'Kindle',
    'crowdstrike': 'CrowdStrike',
    'unix-like': 'UNIX 系 OS',
  };
  const PATHS = [
    ['はじめの一歩', ['slack', 'stripe', 'github']],
    ['お金', ['stripe', 'mercari', 'airbnb', 'shopify', 'coinbase']],
    ['共同編集と同期', ['figma', 'notion', 'linear', 'dropbox', 'kindle', 'google-calendar']],
    ['大量のイベント', ['x', 'datadog', 'youtube']],
    ['業務のプラットフォーム', ['salesforce', 'servicenow', 'workday']],
    ['リアルタイムと位置', ['slack', 'zoom', 'uber']],
    ['信頼と安全', ['auth0', 'bitwarden', 'netskope', 'crowdstrike', 'browser-run', 'app-store', 'gmail', 'x', 'mercari']],
    ['落ちても壊れない', ['dropbox', 'vscode', 'datadog', 'unix-like']],
  ];
  const base = homeHref ? homeHref.replace(/index\.html$/, '') : null;
  const primerHref = (id) => `${base}systems/${id}/docs/primer/index.html`;
  const last = content[content.length - 1];
  if (subject && SUBJECTS[subject] && base && last) {
    const rows = PATHS.filter(([, ids]) => ids.includes(subject)).map(([name, ids]) => {
      const i = ids.indexOf(subject);
      const chain = ids.map((id) => (id === subject
        ? `<strong>${SUBJECTS[id]}</strong>`
        : `<a href="${primerHref(id)}">${SUBJECTS[id]}</a>`)).join(' → ');
      const nextId = ids[i + 1];
      const nextLink = nextId
        ? `<a class="btn" href="${primerHref(nextId)}">次は ${SUBJECTS[nextId]} →</a>`
        : '<span class="hint">この道筋の最後の題材です</span>';
      return `<div class="card"><h3>${name}</h3><p class="chain">${chain}</p><p>${nextLink}</p></div>`;
    });
    if (rows.length) {
      last.insertAdjacentHTML('beforeend', `<nav class="next-read" aria-label="次に読む題材"><h3>次に読む題材</h3><p class="hint">この題材を含む読む順の道筋です（<a href="${base}index.html">題材の一覧</a>）。</p><div class="cards">${rows.join('')}</div></nav>`);
    }
  }

  // Read marks: remember finished primers in this browser so the top page can show them
  const READ_KEY = 'rebuilds-read';
  const markRead = () => {
    if (!subject) return;
    try {
      const done = new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]'));
      if (!done.has(subject)) { done.add(subject); localStorage.setItem(READ_KEY, JSON.stringify([...done])); }
    } catch { /* storage may be unavailable */ }
  };
  if (last) {
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      markRead();
      track('primer_complete');
      io.disconnect();
    });
    io.observe(last);
  }

  // Clicks that lead to another subject: the next one on a reading path, or a cross-subject link
  document.addEventListener('click', (e) => {
    const a = e.target.closest('.next-read a, .crosslink a');
    if (!a) return;
    const to = (a.getAttribute('href').match(/systems\/([^/]+)\/docs\/primer\//) || [])[1];
    if (to) track(a.closest('.crosslink') ? 'crosslink_click' : 'next_read_click', { to });
  });

  // Initial view comes from the URL so shared links open the same way
  const initial = new URLSearchParams(location.search).get('view') === 'slides' ? 'slides' : 'doc';
  const hashId = location.hash.slice(1);
  if (hashId) activeId = hashId;
  if (initial === 'slides') {
    document.body.classList.add('slides');
    const k = sections.findIndex((s) => s.id === hashId);
    viewBtn.textContent = '資料表示';
    show(k >= 0 ? k : 0);
  } else {
    $$('[data-frag]').forEach((f) => f.classList.add('shown'));
    renderMermaid();
  }
})();
