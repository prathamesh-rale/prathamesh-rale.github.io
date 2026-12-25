/* Employee details sync: HR system to payroll. */
(function (root) {
  'use strict';
  const { TODAY, date, same, statusOf, question } = root.DemoCore;

  const HR = [
    { id: 'E101', name: 'Maya Lindqvist', email: 'maya@example.com', phone: '416-555-0142', address: '402 Birch Avenue', department: 'Engineering', start: '2042-01-12' },
    { id: 'E102', name: 'Tomas Okoro', email: 'tomas@example.com', phone: '(647) 555-0118', address: '77 Harbour Lane', department: 'Engineering', start: '2022-06-06' },
    { id: 'E103', name: 'Priya Castellan-Moore', email: 'priya@example.com', phone: '416-555-0177', address: '9 Quarry Road', department: 'Operations', start: '2021-03-15' },
    { id: 'E104', name: 'Joel Varga', email: 'joel@example.com', phone: '', address: '230 Kingfisher Court', department: 'Sales', start: '2023-09-05' },
    { id: 'E106', name: 'Anika Bauer', email: 'anika@example.com', phone: '416-555-0163', address: '15 Orchard Mews', department: 'Support', start: '2025-02-10' },
  ];
  const PAYROLL = [
    { id: 'E101', name: 'Maya Lindqvist', email: 'maya@example.com', phone: '4165550142', address: '18 Alder Street', department: 'SUP', start: '2024-01-12' },
    { id: 'E102', name: 'Tomas Okoro', email: 'tomas@example.com', phone: '6475550118', address: '77 Harbour Lane', department: 'ENG', start: '2022-06-06' },
    { id: 'E103', name: 'Priya Castellan', email: 'priya@example.com', phone: '4165550177', address: '9 Quarry Road', department: 'OPS', start: '2021-03-15' },
    { id: 'E104', name: 'Joel Varga', email: 'joel@example.com', phone: '4165550129', address: '61 Mill Street', department: 'SAL', start: '2023-09-05' },
    { id: 'E160', name: 'Anika Bauer', email: 'anika@example.com', phone: '4165550163', address: '15 Orchard Mews', department: 'ENG', start: '2025-02-10' },
  ];
  const DEPARTMENTS = { Engineering: 'ENG', Operations: 'OPS', Sales: 'SAL', Support: 'SUP' };
  const FIELDS = [['name', 'Legal name'], ['email', 'Work email'], ['phone', 'Phone'], ['address', 'Address'], ['department', 'Department'], ['start', 'Start date']];

  // Put both systems' values into payroll's format before comparing them.
  function toPayroll(field, value) {
    if (field === 'phone') return value.replace(/\D/g, '');
    if (field === 'department') return DEPARTMENTS[value] || '';
    return value.trim();
  }
  const show = (field, value) => (field === 'start' ? date(value) : value || 'Blank');
  const latestStart = String(Number(TODAY.slice(0, 4)) + 1) + TODAY.slice(4);

  function run(decisions, hrRows) {
    const issues = [], payloads = [];
    const records = (hrRows || HR).map((hr) => {
      const mine = [];
      const ask = (...args) => { const q = question(decisions, ...args); mine.push(q); return q.choice; };
      let pay = PAYROLL.find((p) => p.id === hr.id);
      let held = false;
      if (!pay) {
        pay = PAYROLL.find((p) => same(p.email) === same(hr.email));
        const answer = pay
          ? ask('link-' + hr.id, hr.id, 'Employee ID does not match', `HR has ${hr.id}. Payroll has ${pay.id} with the same email address. Are they the same person?`, [['link', 'Yes, link to ' + pay.id], ['hold', 'Hold this record']])
          : ask('link-' + hr.id, hr.id, 'Not found in payroll', 'No employee has this ID or email address.', [['hold', 'Hold this record']]);
        held = answer !== 'link';
      }
      const body = {};
      const lines = !pay ? [] : FIELDS.map(([f, label]) => {
        const next = toPayroll(f, hr[f]), now = pay[f];
        const line = (result, tone) => ({ label, from: show(f, now), to: show(f, f === 'department' && next ? `${hr[f]} (${next})` : hr[f]), result, tone });
        if (!next) return line(hr[f] ? 'No matching code, kept payroll value' : 'Blank in HR, kept payroll value', 'same');
        if (next === now) return line(hr[f] === now || f === 'department' || f === 'start' ? 'No change' : 'Same, different format', 'same');
        if (!held && f === 'start' && next > latestStart) {
          const a = ask('start-' + hr.id, hr.id, 'Start date looks wrong', `HR sent ${date(next)}. Payroll has ${date(now)}.`, [['keep', 'Keep ' + date(now)], ['accept', 'Use ' + date(next)]]);
          if (a === 'keep') return line('Kept payroll value', 'same');
          if (!a) return line('Needs review', 'warn');
        }
        if (!held && f === 'name') {
          const a = ask('name-' + hr.id, hr.id, 'Legal name changed', `${now} would become ${next}. A name change can affect tax forms, so a person confirms it.`, [['accept', 'Approve new name'], ['keep', 'Keep current name']]);
          if (a === 'keep') return line('Kept payroll value', 'same');
          if (!a) return line('Needs review', 'warn');
        }
        if (!held) body[f] = next;
        return line(held ? 'Waiting for match' : 'Update', held ? 'warn' : 'new');
      });
      const idle = !Object.keys(body).length;
      if (!held && !idle) payloads.push({ id: pay.id, name: hr.name, method: 'PATCH', path: '/payroll/employees/' + pay.id, body, done: 'Employee updated' });
      issues.push(...mine);
      return { id: hr.id, name: hr.name, status: statusOf(mine, held, idle), lines };
    });
    return { records, issues, payloads };
  }

  root.Demos.employee = {
    title: 'Employee details', from: 'HR system', to: 'Payroll',
    intro: 'Keep payroll up to date when someone moves, changes teams or changes their name.',
    phases: {
      extract: 'Read the latest employee records from the HR system.',
      transform: 'Match each person, convert values to payroll\'s format, and stop anything that looks wrong.',
      load: 'Send only the fields that changed. Fields waiting for review stay behind.',
    },
    columns: ['Payroll now', 'From HR'],
    request: 'GET /hr/employees?changed_since=2026-12-17',
    source: { cols: ['ID', 'Name', 'Phone', 'Address', 'Department', 'Start date'], rows: HR.map((r) => [r.id, r.name, r.phone || 'Blank', r.address, r.department, r.start]) },
    sample: HR[0],
    mapping: [
      ['employee ID', 'Match on ID, then on email if the ID is missing', 'employee ID'],
      ['phone', 'Keep digits only', 'phone'],
      ['department name', 'Look up the payroll code', 'department code'],
      ['start date', 'Review if more than a year ahead', 'start date'],
      ['any blank value', 'Never overwrite payroll with a blank', 'not sent'],
    ],
    run,
  };
})(globalThis);
