/* The shared workspace. Every demo uses the same three phases, so visitors learn it once. */
(function () {
  'use strict';
  const { createDestination } = DemoCore;
  const PHASES = [['extract', 'Extract'], ['transform', 'Transform'], ['load', 'Load']];
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const names = Object.keys(Demos);
  const order = ['invoices', 'payments', 'employee', 'requisitions', 'assessments', 'payroll'].filter((n) => names.includes(n));
  const fresh = () => ({ decisions: {}, destination: createDestination(), results: new Map(), picked: 0, text: undefined, drop: false, busy: false, turn: 0 });
  const states = Object.fromEntries(order.map((n) => [n, fresh()]));
  let name, phase, demo, state, result;

  // Text always goes in as text, never as HTML.
  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'on') node.addEventListener('click', v);
      else if (k in node && k !== 'list') node[k] = v;
      else node.setAttribute(k, v);
    }
    node.append(...kids.filter((x) => x !== null && x !== undefined && x !== false));
    return node;
  }
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
  const say = (text) => { $('live').textContent = text; };
  const compute = () => { result = demo.run(state.decisions, state.text); };
  const openCount = () => result.issues.filter((i) => !i.choice).length;
  const isLoaded = (p) => state.results.get(p.path + p.id)?.body === JSON.stringify(p.body);
  const sourceRows = () => (demo.file ? GLSync.parseCsv(state.text === undefined ? demo.file : state.text) : null);

  function table(cols, rows, opts = {}) {
    const right = opts.right || [];
    const cell = (v, i) => el('td', { className: (right.includes(i) ? 'r ' : '') + (/^[\d(][\d ()-]+$/.test(v) ? 'nw ' : '') + ((v && v.tone) || ''), 'data-l': cols[i] }, v && v.text !== undefined ? v.text : String(v));
    return el('div', { className: 'scroll ' + (opts.className || ''), tabIndex: 0, role: 'region', 'aria-label': opts.label || 'Table' },
      el('table', null,
        el('thead', null, el('tr', null, ...cols.map((c, i) => el('th', { scope: 'col', className: right.includes(i) ? 'r' : '' }, c)))),
        el('tbody', null, ...rows.map((r) => el('tr', null, ...r.map(cell)))),
        opts.foot ? el('tfoot', null, el('tr', null, ...opts.foot.map(cell))) : null));
  }
  const more = (title, ...kids) => el('details', null, el('summary', null, title), ...kids);
  const code = (value) => el('pre', { tabIndex: 0 }, typeof value === 'string' ? value : JSON.stringify(value, null, 2));
  const nextButton = (label, to) => el('button', { className: 'main', on: () => go(name, to) }, label);

  const views = {
    extract() {
      $('next').replaceChildren(nextButton('Next: Transform', 'transform'));
      if (demo.file) {

        const edit = el('textarea', { id: 'file', spellcheck: false, value: state.text === undefined ? demo.file : state.text, 'aria-label': 'Payroll file' });
        const holder = el('div');
        const draw = () => {
          const r = sourceRows();
          holder.replaceChildren(r.length > 1 ? table(r[0].fields.map((f) => f.replace(/_/g, ' ')), r.slice(1).map((x) => r[0].fields.map((_, i) => x.fields[i] || { text: 'Blank', tone: 'warn' })), { className: 'tall', right: [r[0].fields.indexOf('amount')], label: 'Payroll rows' }) : el('p', { className: 'wait' }, 'The file has no payroll rows.'));
        };
        edit.addEventListener('input', () => { state.text = edit.value; state.decisions = {}; compute(); draw(); steps(); });
        draw();
        return [holder, more('Edit the payroll file', el('p', { className: 'soft', style: 'margin-bottom:12px' }, 'Try breaking something. Your answers in Transform start again when the file changes.'), edit), more('See the request', code(demo.request))];
      }
      return [table(demo.source.cols, demo.source.rows.map((r) => r.map((c) => (/^(Blank|Missing)$/.test(c) ? { text: c, tone: 'warn' } : c))), { className: 'stack', label: 'Source records' }),
        more('See the message behind the first example', code(demo.request + '\n\n' + JSON.stringify(demo.sample, null, 2)))];
    },

    transform() {
      const left = openCount();
      $('next').replaceChildren(nextButton('Next: Load', 'load'));
      const out = result.issues.map(issue);
      if (!left) out.unshift(el('p', { className: 'wait' }, result.issues.length ? 'Every question is answered. The data is ready to load.' : 'Nothing needs a decision.'));
      if (result.journal) {
        const f = GLSync.formatCents, j = result.journal;
        out.push(el('h3', { style: 'margin:28px 0 12px' }, j.ready ? 'Balanced journal entry' : 'Journal entry so far'),
          table(['Account', 'Cost centre', 'Debit', 'Credit'], j.lines.map((l) => [l.account + ' ' + l.name, l.costCentre, l.debit ? f(l.debit) : '', l.credit ? f(l.credit) : '']),
            { right: [2, 3], foot: ['Total', { text: j.balanced ? 'Balanced' : 'Off by ' + f(Math.abs(j.debit - j.credit)), tone: j.balanced ? 'new' : 'warn' }, f(j.debit), f(j.credit)], className: 'journal', label: 'Journal entry' }));
      } else out.push(records());
      out.push(more('See the mapping rules', table(['Comes in as', 'Rule', 'Goes out as'], demo.mapping, { className: 'stack', label: 'Mapping rules' })));
      return out;
    },

    load() {
      const waiting = openCount(), todo = result.payloads.filter((p) => !isLoaded(p));
      const send = el('button', { className: 'main', id: 'send', disabled: state.busy || !result.payloads.length, on: load },
        state.busy ? 'Sending…' : todo.length || !result.payloads.length ? 'Load into ' + demo.to : 'Send again');
      $('next').replaceChildren(send);
      const out = [];
      if (waiting) out.push(el('div', { className: 'wait row' }, el('span', { style: 'flex:1 1 280px' }, result.payloads.length ? plural(waiting, 'question is', 'questions are') + ' still open. You can load the safe changes now and the rest later.' : plural(waiting, 'question', 'questions') + ' must be answered before anything can be loaded.'), el('button', { on: () => go(name, 'transform') }, 'Go to Transform')));
      out.push(el('div', null, ...result.payloads.map((p) => {
        const res = state.results.get(p.path + p.id);
        const current = res && (res.body === JSON.stringify(p.body) || res.trying);
        return el('div', { className: 'send' }, el('div', null, el('b', null, p.name), el('code', null, p.method + ' ' + p.path)),
          el('div', { className: 'res ' + (current ? (res.status < 300 ? 'g' : 'w') : 'same') }, current ? (res.trying ? '' : res.status + ' ') + res.text : 'Ready to send'));
      })));
      if (result.payloads.length) {
        const box = el('input', { type: 'checkbox', id: 'drop', checked: state.drop, disabled: state.busy });
        box.addEventListener('change', () => { state.drop = box.checked; });
        out.push(el('label', { className: 'check' }, box, 'Drop the connection once, to see the retry'));
        out.push(more(result.payloads.length === 1 ? 'See the message' : 'See the messages', code(result.payloads.map((p) => p.method + ' ' + p.path + '\n' + JSON.stringify(p.body, null, 2)).join('\n\n'))));
      }
      return out;
    },
  };

  function issue(i) {
    if (i.choice) {
      const label = i.options.find(([v]) => v === i.choice)[1];
      return el('div', { className: 'ask ok' }, el('div', null, el('h3', null, i.title + ', ' + i.record), el('p', null, label)), el('button', { on: () => decide(i, null) }, 'Change'));
    }
    return el('div', { className: 'ask', id: 'q-' + i.id }, el('div', null, el('h3', null, i.title + ', ' + i.record), el('p', null, i.why)),
      el('div', { className: 'row' }, ...(i.options.length ? i.options.map(([v, label]) => el('button', { on: () => decide(i, v) }, label)) : [el('button', { on: () => go(name, 'extract') }, 'Go to the file')])));
  }

  function decide(i, value) {
    if (value === null) delete state.decisions[i.id]; else state.decisions[i.id] = value;
    const at = result.records.findIndex((r) => r.id === i.record);
    if (at >= 0) state.picked = at;
    compute();
    render();
    const left = openCount();
    say(left ? plural(left, 'question') + ' left' : 'Every question is answered');
    const target = value === null ? document.querySelector('[id="q-' + i.id + '"] button') : document.querySelector('.ask:not(.ok) button') || $('next').querySelector('button');
    if (target) target.focus({ preventScroll: true });
  }

  const LABEL = { ready: 'Ready', review: 'Review', held: 'On hold', none: 'Nothing to send' };
  function records() {
    const r = result.records[state.picked] || result.records[0];
    return el('div', { className: 'split' },
      el('div', { className: 'recs', role: 'group', 'aria-label': 'Records' }, ...result.records.map((x, n) => el('button', { 'aria-pressed': String(x === r), on: () => { state.picked = n; render(); document.querySelectorAll('.recs button')[n].focus({ preventScroll: true }); } },
        el('span', null, x.name, el('small', null, x.id)), el('span', { className: 'st ' + x.status }, LABEL[x.status])))),
      table(['Field', ...demo.columns, 'Result'], r.lines.map((l) => [l.label, l.from, { text: l.to, tone: l.tone }, { text: l.result, tone: l.tone }]), { className: 'stack', label: 'Changes for ' + r.name }));
  }

  // Sends messages one at a time, and retries once when the connection drops.
  async function load() {
    const s = state, d = demo, list = result.payloads.slice(), turn = ++s.turn;
    const pause = (ms) => new Promise((ok) => setTimeout(ok, calm.matches ? 0 : ms));
    const show = () => { if (state === s && phase === 'load') render(); else if (state === s) steps(); };
    let drop = s.drop;
    s.busy = true;
    show();
    for (const p of list) {
      const key = p.path + p.id, body = JSON.stringify(p.body);
      if (drop) {
        drop = false;
        s.results.set(key, { trying: true, status: 503, text: 'No reply, trying again…' });
        show();
        await pause(1300);
        if (s.turn !== turn) return;
      }
      const res = s.destination.send(p);
      s.results.set(key, { ...res, body });
      show();
      await pause(260);
      if (s.turn !== turn) return;
    }
    s.busy = false;
    s.drop = false;
    show();
    if (state === s) { say(plural(list.length, 'message') + ' processed by ' + d.to); if (phase === 'load') $('send').focus({ preventScroll: true }); }
  }

  function steps() {
    const count = demo.file ? Math.max(0, sourceRows().length - 1) + ' rows' : plural(demo.source.rows.length, demo.unit || 'record');
    const left = openCount(), done = result.payloads.filter(isLoaded).length, all = result.payloads.length;
    const info = {
      extract: [count + ' from ' + demo.from, ''],
      transform: left ? [plural(left, 'question') + ' to answer', 'w'] : ['All checks done', 'g'],
      load: !all ? ['Not ready yet', ''] : done === all ? [plural(done, 'message') + ' loaded', 'g'] : [plural(all - done, 'message') + ' ready', ''],
    };
    const had = document.activeElement && document.activeElement.dataset.step;
    $('steps').replaceChildren(...PHASES.map(([id, label], n) => {
      const b = el('button', { 'data-step': id, on: () => go(name, id) }, el('i', { 'aria-hidden': 'true' }, String(n + 1)), el('span', null, el('b', null, label), el('small', { className: info[id][1] }, info[id][0])));
      if (id === phase) b.setAttribute('aria-current', 'step');
      return el('li', null, b);
    }));
    if (had) $('steps').querySelector('[data-step=' + had + ']').focus({ preventScroll: true });
  }

  function render() {
    const open = [...$('body').querySelectorAll('details')].map((d) => d.open);
    steps();
    $('ptitle').textContent = { extract: 'Extract from ' + demo.from, transform: 'Transform and check', load: 'Load into ' + demo.to }[phase];
    $('pwhat').textContent = demo.phases[phase];
    $('body').replaceChildren(...views[phase]().filter(Boolean));
    if (render.last === name + phase) $('body').querySelectorAll('details').forEach((d, i) => { d.open = !!open[i]; });
    render.last = name + phase;
  }

  const go = (n, p) => { location.hash = n + '/' + p; };
  function route() {
    const [n, p] = location.hash.slice(1).split('/');
    const first = !name, changed = n !== name;
    name = order.includes(n) ? n : order[0];
    phase = PHASES.some(([id]) => id === p) ? p : 'extract';
    demo = Demos[name];
    state = states[name];
    compute();
    document.title = demo.title + ' demo, Prathamesh Rale';
    $('title').textContent = demo.title;
    $('intro').textContent = demo.intro;
    $('note').textContent = demo.note || '';
    $('list').replaceChildren(...order.map((id) => {
      const a = el('a', { href: '#' + id + '/extract' }, Demos[id].title, el('small', null, Demos[id].from + ' to ' + Demos[id].to));
      if (id === name) a.setAttribute('aria-current', 'page');
      return a;
    }));
    render();
    if (!first) {
      $('ptitle').focus({ preventScroll: true });
      const box = (changed ? $('title') : $('steps')).getBoundingClientRect();
      if (box.top < 0 || changed) scrollTo({ top: Math.max(0, scrollY + box.top - 16) });
    }
  }
  $('reset').addEventListener('click', () => {
    state.turn++;
    states[name] = fresh();
    if (phase === 'extract') route(); else go(name, 'extract');
    say('Demo reset');
  });
  addEventListener('hashchange', route);
  route();
})();
