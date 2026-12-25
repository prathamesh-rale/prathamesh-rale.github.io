/* Candidate assessment sync: assessment tool to applicant tracking system (ATS).
 * It moves completion status and a report link. It never sends scores or ranks people. */
(function (root) {
  'use strict';
  const { date, same, statusOf, question } = root.DemoCore;

  const RESULTS = [
    { event: 'EV-1', id: 'AS-901', name: 'Noor Haddad', email: 'Noor.Haddad@Example.com', completed: '2026-12-14', status: 'Complete', consent: true },
    { event: 'EV-2', id: 'AS-907', name: 'Leo Marchetti', email: 'leo@example.com', completed: '2026-12-16', status: 'Complete', consent: true },
    { event: 'EV-3', id: 'AS-902', name: 'Leo Marchetti', email: 'leo@example.com', completed: '2026-12-02', status: 'Complete', consent: true },
    { event: 'EV-1', id: 'AS-901', name: 'Noor Haddad', email: 'Noor.Haddad@Example.com', completed: '2026-12-14', status: 'Complete', consent: true },
    { event: 'EV-4', id: 'AS-904', name: 'Imani Duarte', email: 'imani.d@example.net', completed: '2026-12-15', status: 'Complete', consent: true },
    { event: 'EV-5', id: 'AS-905', name: 'Soren Pike', email: 'soren@example.com', completed: '2026-12-15', status: 'Complete', consent: false },
    { event: 'EV-6', id: 'AS-908', name: 'Elias Brandt', email: 'elias@example.com', completed: '', status: 'In progress', consent: true },
  ];
  const CANDIDATES = [
    { id: 'C-701', name: 'Noor Haddad', email: 'noor.haddad@example.com' }, { id: 'C-702', name: 'Leo Marchetti', email: 'leo@example.com' },
    { id: 'C-704', name: 'Imani Duarte', email: 'imani@example.com' }, { id: 'C-705', name: 'Soren Pike', email: 'soren@example.com' },
    { id: 'C-706', name: 'Elias Brandt', email: 'elias@example.com' },
  ];

  function run(decisions) {
    const issues = [], payloads = [], seen = new Set();
    const records = RESULTS.map((r, index) => {
      const lines = [];
      const add = (label, from, to, result, tone) => lines.push({ label, from, to, result, tone });
      const record = (status) => ({ id: r.id, key: r.id + '-' + index, name: r.name, status, lines });

      if (seen.has(r.event)) { add('Event', r.event, 'Not sent', 'Repeat message, ignored', 'same'); return record('none'); }
      seen.add(r.event);
      if (r.status !== 'Complete') { add('Status', r.status, 'Not sent', 'Waits until complete', 'same'); return record('none'); }
      const newer = RESULTS.find((x) => x.status === 'Complete' && same(x.email) === same(r.email) && x.completed > r.completed);
      if (newer) { add('Completed', date(r.completed), date(newer.completed), 'Older result, skipped', 'same'); return record('none'); }

      const mine = [];
      const ask = (...args) => { const q = question(decisions, ...args); mine.push(q); return q.choice; };
      let person = CANDIDATES.find((c) => same(c.email) === same(r.email));
      if (person) add('Candidate', r.email, person.id, 'Matched by email', 'new');
      else {
        const named = CANDIDATES.filter((c) => same(c.name) === same(r.name));
        const one = named.length === 1 ? named[0] : null;
        const a = ask('person-' + r.id, r.id, 'Email address not found', one ? `${r.email} is not in the ATS. ${one.name} (${one.id}) has the same name but uses ${one.email}.` : 'No candidate matches this email address.', [...(one ? [['link', 'Link to ' + one.id]] : []), ['hold', 'Hold this result']]);
        person = a === 'link' ? one : null;
        add('Candidate', r.email, person ? person.id : one ? one.id + '?' : 'No match', person ? 'Linked by you' : a ? 'On hold' : 'Needs review', person ? 'new' : 'warn');
      }
      // Missing consent has no override: the only answer is to hold the result.
      if (!r.consent) {
        const a = ask('consent-' + r.id, r.id, 'Consent is missing', `${r.name} has not agreed to share this result, so it cannot be sent.`, [['hold', 'Hold until consent is given']]);
        add('Consent', 'Not given', 'Not sent', a ? 'On hold' : 'Needs review', 'warn');
      } else add('Consent', 'Given', 'Given', 'Confirmed', 'same');
      add('Completed', r.completed, date(r.completed), 'Date recorded', 'new');

      const ready = person && r.consent;
      if (ready) payloads.push({ id: r.id, name: r.name, method: 'PUT', path: `/ats/candidates/${person.id}/assessments/${r.id}`, body: { status: 'Complete', completedOn: r.completed, reportLink: 'https://assessments.example.com/' + r.id }, done: 'Result added to candidate' });
      issues.push(...mine);
      return record(statusOf(mine, !ready, false));
    });
    return { records, issues, payloads };
  }

  root.Demos.assessments = {
    title: 'Candidate assessments', from: 'Assessment tool', to: 'Applicant tracking', unit: 'message',
    intro: 'Add completed Predictive Index-style assessments to the right candidate.',
    note: 'Not affiliated with The Predictive Index. This demo sends completion status and a report link. It never sends scores, or ranks or rejects anyone.',
    phases: {
      extract: 'Receive completed assessment messages as they arrive, sometimes twice or out of order.',
      transform: 'Ignore repeats, keep the latest result, match the candidate and confirm consent.',
      load: 'Add each result to its candidate in the applicant tracking system (ATS).',
    },
    columns: ['From assessment tool', 'For ATS'],
    request: 'POST /webhooks/assessment-updates (7 messages received)',
    source: { cols: ['Event', 'Result', 'Name', 'Email', 'Completed', 'Consent'], rows: RESULTS.map((r) => [r.event, r.id, r.name, r.email, r.completed || r.status, r.consent ? 'Given' : 'Missing']) },
    sample: RESULTS[0],
    mapping: [
      ['event ID', 'Ignore if already received', 'not sent'],
      ['email', 'Match without caring about capital letters', 'candidate ID'],
      ['completed date', 'Keep only the latest result per person', 'completed on'],
      ['consent', 'Must be given, with no override', 'not sent'],
      ['scores', 'Never collected or sent', 'not sent'],
    ],
    run,
  };
})(globalThis);
