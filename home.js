/* The workflow map. Choosing a source system changes the highlighted route and the panel below it. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const LEFT = [['Supplier portal', 'Supplier invoices'], ['Finance system', 'Approved payments'], ['Applicant tracking', 'Requisitions and offers'], ['Assessments', 'Candidate results'], ['HR system', 'Employee details'], ['Payroll', 'Pay and deductions']];
  const RIGHT = [['Finance system', 'Approved bills'], ['Bank', 'Scheduled payments'], ['HR system', 'Approved positions'], ['Payroll', 'Employee updates'], ['Hiring team', 'Results on file'], ['General ledger', 'Balanced journal']];
  const STEPS = ['Cleansed', 'Standardized', 'Enriched', 'Reshaped'];
  // Row styles: n is a new value, o is unchanged, w needs review. One flow per source, in the same order as LEFT.
  const FLOWS = [
    { id: 'invoices', to: 0, title: 'Supplier invoice: Brightwater Office', note: '1 amount needs review', cols: ['Field', 'From supplier', 'For finance', 'Result'],
      rows: [['Supplier', 'Brightwater Office', 'n:V-118', 'Matched'], ['Tax code', 'o:HST', 'o:HST', 'o:Valid'], ['Amount', '4,750.00', 'n:4,250.00 ordered', 'w:Review']] },
    { id: 'payments', to: 1, title: 'Supplier payment: Brightwater Office', note: '1 bank account needs review', cols: ['Field', 'From finance', 'For the bank', 'Result'],
      rows: [['Amount', 'o:4,802.50', 'o:4,802.50', 'o:Within limit'], ['Payment date', 'o:18 Dec 2026', 'o:18 Dec 2026', 'o:Bank day'], ['Bank account', 'Ending 9032', 'n:Was ending 4417', 'w:Review']] },
    { id: 'requisitions', to: 2, title: 'Job requisition: Support Specialist', note: '1 change needs review', cols: ['Field', 'From recruiting', 'For HR', 'Result'],
      rows: [['Department', 'Support', 'n:SUP', 'Mapped to code'], ['Position', 'o:P-322', 'o:P-322', 'o:Found in HR'], ['Openings', '3', 'n:2 approved', 'w:Review']] },
    { id: 'assessments', to: 4, title: 'Assessment result: Imani Duarte', note: '1 match needs review', cols: ['Field', 'From assessments', 'Hiring team has', 'Result'],
      rows: [['Email', 'imani.d@example.net', 'n:imani@example.com', 'w:Review'], ['Consent', 'o:Given', 'o:Given', 'o:Confirmed'], ['Completed', '15 Dec 2026', 'n:15 Dec 2026', 'Record']] },
    { id: 'employee', to: 3, title: 'Employee sync: Maya Lindqvist', note: '1 change needs review', cols: ['Field', 'Payroll now', 'From HR', 'Result'],
      rows: [['Address', '18 Alder Street', 'n:402 Birch Avenue', 'Update'], ['Work email', 'o:maya@example.com', 'o:maya@example.com', 'o:No change'], ['Start date', '12 Jan 2024', 'n:12 Jan 2042', 'w:Review']] },
    { id: 'payroll', to: 5, title: 'Pay run: 18 Dec 2026', note: '1 pay code needs an account', cols: ['Item', 'From payroll', 'For the ledger', 'Result'],
      rows: [['Regular pay', 'REG', 'n:6000 Salaries and wages', 'Mapped'], ['Net pay', 'NETPAY', 'n:1000 Payroll cash', 'Mapped'], ['Referral award', 'REFER', 'n:No account yet', 'w:Review']] },
  ];
  // At 1200 wide this is the full-size map. On narrower screens the curves get shorter,
  // so the text stays readable and all three phases stay side by side.
  let g, picked = 0;
  const MID = 275; // the hub sits level with the middle of the rows
  function measure() {
    const w = Math.max(640, Math.min(1200, $('map').clientWidth));
    const roomy = w >= 900, node = roomy ? 225 : 190, hub = roomy ? 150 : 124, pad = Math.max(1, 25 * (w - 640) / 560);
    g = { w, node, hub, mid: w / 2, left: pad, right: w - pad - node, inL: w / 2 - hub / 2, inR: w / 2 + hub / 2 };
  }
  const y = (i) => 50 + i * 90;
  const curve = (x1, y1, x2, y2) => `M${x1} ${y1}C${x1 + (x2 - x1) * 0.55} ${y1} ${x1 + (x2 - x1) * 0.55} ${y2} ${x2} ${y2}`;
  const inPath = (i) => curve(g.left + g.node, y(i), g.inL, MID);
  const outPath = (i) => curve(g.inR, MID, g.right, y(i));
  const box = ([t, s], i, x, attrs) => `<g ${attrs}><rect x="${x}" y="${15 + i * 90}" width="${g.node}" height="70" rx="12"/><text x="${x + 20}" y="${45 + i * 90}">${t}</text><text class="s" x="${x + 20}" y="${67 + i * 90}">${s}</text></g>`;
  const label = (n, x, title, sub) => `<circle cx="${x + 22}" cy="34" r="21"/><text class="k" x="${x + 22}" y="40" text-anchor="middle">${n}</text><text class="t" x="${x + 57}" y="33">${title}</text><text class="s" x="${x + 57}" y="54">${sub}</text>`;

  function draw() {
    measure();
    const had = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.i;
    $('svg').setAttribute('viewBox', `0 0 ${g.w} 630`);
    $('labels').innerHTML = label(1, g.left, 'Extract', 'Read from the source') + label(2, g.mid - 76, 'Transform', 'Make it correct') + label(3, Math.min(g.right, g.w - 200), 'Load', 'Send to the destination');
    $('nodes').innerHTML = LEFT.map((n, i) => box(n, i, g.left, `role="button" tabindex="0" data-i="${i}"`)).join('') + RIGHT.map((n, i) => box(n, i, g.right, `data-to="${i}"`)).join('')
      + `<rect class="hub" x="${g.inL}" y="${MID - 70}" width="${g.hub}" height="140" rx="18"/>` + STEPS.map((s, i) => `<text class="d" x="${g.mid}" y="${MID - 33 + i * 26}" text-anchor="middle">${s}</text>`).join('');
    route();
    if (had) $('nodes').querySelector(`[data-i="${had}"]`).focus({ preventScroll: true });
  }
  function route() {
    const f = FLOWS[picked];
    $('lines').innerHTML = `<path d="${LEFT.map((_, k) => inPath(k)).join('') + RIGHT.map((_, k) => outPath(k)).join('')}"/><path class="run" d="${inPath(picked)}"/><path class="run two" d="${outPath(f.to)}"/>`;
    for (const n of document.querySelectorAll('[data-i]')) { n.setAttribute('aria-pressed', String(+n.dataset.i === picked)); n.classList.toggle('on', +n.dataset.i === picked); }
    for (const n of document.querySelectorAll('[data-to]')) n.classList.toggle('on', +n.dataset.to === f.to);
  }

  const cell = (v) => { const m = /^([now]):(.*)$/.exec(v); return m ? `<span class="${m[1]}">${m[2]}</span>` : `<span>${v}</span>`; };
  function pick(i) {
    picked = i;
    const f = FLOWS[i];
    route();
    $('panel').innerHTML = `<div class="bar"><h2>${f.title}</h2><span class="w">${f.note}</span></div><div class="r h">${f.cols.map(cell).join('')}</div>${f.rows.map((r) => `<div class="r">${r.map(cell).join('')}</div>`).join('')}<div class="foot"><span class="o">Choose another source system above to change this example.</span><a class="b main" href="demos/index.html#${f.id}/transform">Solve it in the demo</a></div>`;
  }
  const target = (e) => e.target.closest('[data-i]');
  $('nodes').addEventListener('click', (e) => { if (target(e)) pick(+target(e).dataset.i); });
  $('nodes').addEventListener('keydown', (e) => { if (target(e) && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(+target(e).dataset.i); } });
  draw();
  pick(picked);
  let last = $('map').clientWidth;
  const watch = new ResizeObserver(() => { if ($('map').clientWidth !== last) { last = $('map').clientWidth; draw(); } });
  watch.observe($('map'));
})();
