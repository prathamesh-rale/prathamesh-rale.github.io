/* Payroll to general ledger. The accounting rules live in ledger.js. */
(function (root) {
  'use strict';
  const GL = root.GLSync || require('./ledger.js');
  const DATA = root.GLData || require('./ledger-data.js');
  const { question } = root.DemoCore;
  const { ACCOUNTS, MAPPING, PERIOD, SCENARIOS } = DATA;

  // One pay run with three common problems in it.
  const FILE = SCENARIOS.unmapped.csv
    .replace('E104,Joel Varga,SALES,EARNING,REG', 'E104,Joel Varga,,EARNING,REG')
    .replace('E104,Joel Varga,SALES,EARNING,REIMB,242.18', 'E104,Joel Varga,SALES,EARNING,REIMB,242.18\nE104,Joel Varga,SALES,EARNING,REIMB,242.18');

  const cell = (v) => (/[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);

  function run(decisions, text) {
    const csv = text === undefined ? FILE : text;
    const base = GL.buildJournal(csv, MAPPING, ACCOUNTS, PERIOD);
    const rows = GL.parseCsv(csv);
    const head = rows.length ? rows[0].fields.map((h) => h.toLowerCase()) : [];
    const at = (line, col) => (rows.find((r) => r.line === line) || { fields: [] }).fields[head.indexOf(col)] || '';
    const centres = [...new Set(rows.slice(1).map((r) => r.fields[head.indexOf('cost_centre')]).filter(Boolean))].sort();

    const extra = {}, centreFor = new Map(), removed = new Set(), asked = new Map();
    for (const i of base.issues) {
      let q = null;
      if (i.type === 'Unmapped code' && at(i.line, 'category').toUpperCase() === 'EARNING') {
        if (asked.has(i.code)) continue;
        q = question(decisions, 'map-' + i.code, 'line ' + i.line, 'New pay code: ' + i.code, 'Finance has no account for it yet. Where should this cost go?', [['6020', '6020 Bonuses and awards'], ['6000', '6000 Salaries and wages'], ['6300', '6300 Reimbursements']]);
        asked.set(i.code, q);
        if (q.choice) extra[i.code] = { label: 'Added by you', debit: q.choice };
      } else if (i.type === 'Cost centre' && centres.length) {
        q = question(decisions, 'centre-' + i.line, 'line ' + i.line, 'Missing cost centre', i.message + ' Which team pays for it?', centres.map((c) => [c, c]));
        asked.set('c' + i.line, q);
        if (q.choice) centreFor.set(i.line, q.choice);
      } else if (i.type === 'Duplicate') {
        q = question(decisions, 'repeat-' + i.line, 'line ' + i.line, 'Repeated row', i.message, [['remove', 'Remove the repeat']]);
        asked.set('d' + i.line, q);
        if (q.choice) removed.add(i.line);
      }
    }
    const fixed = rows.map((r) => {
      if (removed.has(r.line)) return null;
      const fields = r.fields.slice();
      if (centreFor.has(r.line)) fields[head.indexOf('cost_centre')] = centreFor.get(r.line);
      return fields.map(cell).join(',');
    }).filter((l) => l !== null).join('\n');
    const journal = GL.buildJournal(fixed, { ...MAPPING, ...extra }, ACCOUNTS, PERIOD);

    // Problems that need a corrected file are shown without buttons.
    const questions = [...asked.values()];
    const askable = new Set(['Unmapped code', 'Cost centre', 'Duplicate', 'Balance']);
    const others = base.issues.filter((i) => !askable.has(i.type) || (i.type === 'Unmapped code' && !asked.has(i.code)) || (i.type === 'Cost centre' && !asked.has('c' + i.line)))
      .map((i, n) => ({ id: 'file-' + n, record: i.line ? 'line ' + i.line : 'file', title: i.type, why: i.message + ' Correct it in the payroll file.', options: [], choice: null }));
    const issues = [...questions, ...others];
    const payloads = journal.ready ? [{ id: PERIOD, once: true, name: 'Pay date ' + PERIOD, method: 'POST', path: '/finance/journals', body: GL.toPayload(journal, PERIOD), done: 'Journal posted' }] : [];
    return { records: [], issues, payloads, journal };
  }

  root.Demos.payroll = {
    title: 'Payroll to ledger', from: 'Payroll', to: 'General ledger',
    intro: 'Turn a pay run into a balanced journal entry that finance can post.',
    note: 'Sample taxes are placeholders, not real tax calculations.',
    phases: {
      extract: 'Read the pay run, with one row for each earning, deduction, tax and net payment.',
      transform: 'Give every row a ledger account and cost centre, then prove that debits equal credits.',
      load: 'Post one journal entry. It cannot be sent until everything balances, and cannot be posted twice.',
    },
    request: 'GET /payroll/runs/' + PERIOD + '/register.csv',
    file: FILE,
    mapping: [
      ['earning', 'Debit the matching expense account', 'expense'],
      ['deduction or tax', 'Credit the amount owed', 'liability'],
      ['employer cost', 'Debit expense and credit liability', 'both'],
      ['imputed income', 'Record as taxable, but never pay in cash', 'expense and offset'],
      ['net pay', 'Credit cash after checking it adds up', 'cash'],
    ],
    run,
  };
})(globalThis);
