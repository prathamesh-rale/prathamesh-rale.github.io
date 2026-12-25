/* Job requisitions and accepted offers: applicant tracking system (ATS) to HR system. */
(function (root) {
  'use strict';
  const { date, statusOf, question } = root.DemoCore;

  const REQS = [
    { id: 'REQ-2048', title: 'Integration Developer', department: 'Engineering', openings: 2, position: 'P-310', status: 'Open' },
    { id: 'REQ-2051', title: 'Payroll Analyst', department: 'Finance Ops', openings: 1, position: 'P-318', status: 'Open' },
    { id: 'REQ-2053', title: 'Support Specialist', department: 'Support', openings: 3, position: 'P-322', status: 'Open' },
    { id: 'REQ-2055', title: 'Data Analyst', department: 'Operations', openings: 1, position: '', status: 'Open' },
    { id: 'REQ-2057', title: 'Office Coordinator', department: 'Operations', openings: 1, position: 'P-335', status: 'Cancelled' },
  ];
  const OFFERS = [
    { id: 'OF-81', req: 'REQ-2048', name: 'Noor Haddad', status: 'Accepted', start: '2027-01-18' },
    { id: 'OF-82', req: 'REQ-2048', name: 'Elias Brandt', status: 'Sent', start: '2027-02-01' },
    { id: 'OF-85', req: 'REQ-2053', name: 'Leo Marchetti', status: 'Accepted', start: '2027-01-11' },
  ];
  const POSITIONS = {
    'P-310': { title: 'Integration Developer', approved: 2 }, 'P-318': { title: 'Payroll Analyst', approved: 1 },
    'P-322': { title: 'Support Specialist', approved: 2 }, 'P-330': { title: 'Data Analyst', approved: 1 },
    'P-335': { title: 'Office Coordinator', approved: 1 },
  };
  const DEPARTMENTS = { Engineering: 'ENG', Operations: 'OPS', Finance: 'FIN', Support: 'SUP' };
  const HOLD = ['hold', 'Hold this requisition'];

  function run(decisions) {
    const issues = [], payloads = [];
    const records = REQS.map((r) => {
      const offers = OFFERS.filter((o) => o.req === r.id);
      if (r.status === 'Cancelled') {
        return { id: r.id, name: r.title, status: 'none', lines: [{ label: 'Status', from: 'Cancelled', to: 'Not sent', result: 'Skipped', tone: 'same' }] };
      }
      const mine = [];
      const ask = (...args) => { const q = question(decisions, ...args); mine.push(q); return q.choice; };
      const lines = [];
      const add = (label, from, to, result, tone) => lines.push({ label, from, to, result, tone });

      let position = r.position;
      if (!position) {
        const match = Object.keys(POSITIONS).find((p) => POSITIONS[p].title === r.title);
        const a = ask('position-' + r.id, r.id, 'No approved position attached', `HR has an approved ${r.title} position, ${match}. Should this requisition use it?`, [['link', 'Use ' + match], HOLD]);
        position = a === 'link' ? match : '';
        add('Position', 'Blank', position || match + '?', position ? 'Linked by you' : a ? 'On hold' : 'Needs review', position ? 'new' : 'warn');
      } else add('Position', position, position, 'Found in HR', 'same');

      let dept = DEPARTMENTS[r.department];
      if (!dept) {
        const a = ask('dept-' + r.id, r.id, 'Unknown department', `"${r.department}" is not a department in HR. Which one should it use?`, [['FIN', 'Finance (FIN)'], ['OPS', 'Operations (OPS)'], HOLD]);
        dept = a && a !== 'hold' ? a : '';
        add('Department', r.department, dept || 'No match', dept ? 'Mapped by you' : a ? 'On hold' : 'Needs review', dept ? 'new' : 'warn');
      } else add('Department', r.department, dept, 'Mapped to code', 'new');

      let openings = r.openings;
      const approved = position ? POSITIONS[position].approved : null;
      if (approved !== null && openings > approved) {
        const a = ask('openings-' + r.id, r.id, 'More openings than approved', `The ATS asks for ${openings}. HR has approved ${approved}.`, [['reduce', 'Reduce to ' + approved], HOLD]);
        openings = a === 'reduce' ? approved : 0;
        add('Openings', String(r.openings), openings ? String(openings) : approved + ' approved', openings ? 'Reduced by you' : a ? 'On hold' : 'Needs review', openings ? 'new' : 'warn');
      } else add('Openings', String(openings), String(openings), approved === null ? 'Waiting for position' : 'Within approval', 'same');

      const ready = position && dept && openings;
      for (const o of offers) {
        const accepted = o.status === 'Accepted';
        add('Offer: ' + o.name, o.status, accepted ? 'New hire, starts ' + date(o.start) : 'Not sent', accepted ? (ready ? 'Create new hire' : 'Waits for requisition') : 'Not accepted yet', accepted ? (ready ? 'new' : 'warn') : 'same');
      }
      if (ready) {
        payloads.push({ id: r.id, name: r.title, method: 'PUT', path: '/hr/requisitions/' + r.id, body: { positionId: position, title: r.title, departmentCode: dept, openings }, done: 'Requisition saved' });
        for (const o of offers.filter((x) => x.status === 'Accepted')) {
          payloads.push({ id: o.id, name: o.name, method: 'PUT', path: '/hr/new-hires/' + o.id, body: { name: o.name, requisitionId: r.id, positionId: position, startDate: o.start }, done: 'New hire created' });
        }
      }
      issues.push(...mine);
      return { id: r.id, name: r.title, status: statusOf(mine, !ready, false), lines };
    });
    return { records, issues, payloads };
  }

  root.Demos.requisitions = {
    title: 'Job requisitions', from: 'Applicant tracking', to: 'HR system',
    intro: 'Move approved jobs and accepted offers from recruiting into HR.',
    phases: {
      extract: 'Read job requisitions and their offers from the applicant tracking system (ATS).',
      transform: 'Check each job against an approved position, department and headcount.',
      load: 'Save approved requisitions, then create a new hire for each accepted offer.',
    },
    columns: ['From ATS', 'For HR'],
    request: 'GET /ats/requisitions?include=offers',
    source: { cols: ['ID', 'Job title', 'Department', 'Openings', 'Position', 'Status', 'Offers'], rows: REQS.map((r) => [r.id, r.title, r.department, String(r.openings), r.position || 'Blank', r.status, OFFERS.filter((o) => o.req === r.id).map((o) => `${o.name} (${o.status.toLowerCase()})`).join(', ') || 'None']) },
    sample: { ...REQS[2], offers: OFFERS.filter((o) => o.req === 'REQ-2053') },
    mapping: [
      ['position', 'Must be an approved position in HR', 'position ID'],
      ['department name', 'Look up the HR code', 'department code'],
      ['openings', 'Cannot be higher than approved headcount', 'openings'],
      ['accepted offer', 'Create only after its requisition is saved', 'new hire'],
      ['cancelled job', 'Skip', 'not sent'],
    ],
    run,
  };
})(globalThis);
