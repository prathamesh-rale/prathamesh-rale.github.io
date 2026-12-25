// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
for (const f of ['core', 'employee', 'requisitions', 'assessments', 'payroll', 'invoices', 'payments']) require('./' + f + '.js');
const { employee, requisitions, assessments, payroll, invoices, payments } = globalThis.Demos;
const { createDestination } = globalThis.DemoCore;
const ids = (r) => r.payloads.map((p) => p.id);
const open = (r) => r.issues.filter((i) => !i.choice).map((i) => i.id);
const body = (r, id) => r.payloads.find((p) => p.id === id)?.body;

test('employee: safe fields go, doubtful ones wait', () => {
  const r = employee.run({});
  assert.deepEqual(open(r), ['start-E101', 'name-E103', 'link-E106']);
  assert.deepEqual(body(r, 'E101'), { address: '402 Birch Avenue', department: 'ENG' });
  assert.deepEqual(body(r, 'E104'), { address: '230 Kingfisher Court' }, 'a blank phone must not be sent');
  assert.deepEqual(ids(r), ['E101', 'E104'], 'formatting differences are not changes');
});
test('employee: decisions change exactly what is sent', () => {
  const yes = employee.run({ 'start-E101': 'accept', 'name-E103': 'accept', 'link-E106': 'link' });
  assert.equal(body(yes, 'E101').start, '2042-01-12');
  assert.deepEqual(body(yes, 'E103'), { name: 'Priya Castellan-Moore' });
  assert.deepEqual(body(yes, 'E160'), { department: 'SUP' });
  const no = employee.run({ 'start-E101': 'keep', 'name-E103': 'keep', 'link-E106': 'hold' });
  assert.deepEqual(open(no), []);
  assert.deepEqual(ids(no), ['E101', 'E104']);
  assert.equal(no.records[4].status, 'held');
});
test('employee: unknown people and departments are not sent', () => {
  const r = employee.run({}, [{ id: 'X', name: 'A', email: 'nobody@example.com', phone: '', address: '', department: 'Nope', start: '' }]);
  assert.deepEqual(r.payloads, []);
  assert.equal(r.records[0].status, 'review');
});
test('requisitions: only approved jobs and accepted offers go', () => {
  const r = requisitions.run({});
  assert.deepEqual(ids(r), ['REQ-2048', 'OF-81']);
  assert.deepEqual(open(r), ['dept-REQ-2051', 'openings-REQ-2053', 'position-REQ-2055']);
});
test('requisitions: fixing a job releases its new hire', () => {
  const r = requisitions.run({ 'dept-REQ-2051': 'FIN', 'openings-REQ-2053': 'reduce', 'position-REQ-2055': 'link' });
  assert.deepEqual(ids(r), ['REQ-2048', 'OF-81', 'REQ-2051', 'REQ-2053', 'OF-85', 'REQ-2055']);
  assert.equal(body(r, 'REQ-2053').openings, 2);
  assert.equal(body(r, 'REQ-2055').positionId, 'P-330');
  assert.ok(!ids(requisitions.run({ 'openings-REQ-2053': 'hold' })).includes('OF-85'));
});
test('assessments: repeats, older and unfinished results are skipped', () => {
  const r = assessments.run({});
  assert.deepEqual(ids(r), ['AS-901', 'AS-907']);
  assert.deepEqual(open(r), ['person-AS-904', 'consent-AS-905']);
});
test('assessments: nothing can override missing consent, and scores never appear', () => {
  for (const answer of ['hold', 'link', 'send', 'accept']) {
    assert.ok(!ids(assessments.run({ 'consent-AS-905': answer })).includes('AS-905'));
  }
  const r = assessments.run({ 'person-AS-904': 'link' });
  assert.match(r.payloads.find((p) => p.id === 'AS-904').path, /C-704/);
  assert.ok(!/score/i.test(JSON.stringify(r.payloads)));
});
test('payroll: three fixes make it balance', () => {
  const r = payroll.run({});
  assert.equal(r.payloads.length, 0);
  assert.equal(open(r).length, 3);
  const answers = Object.fromEntries(r.issues.map((i) => [i.id, i.id.startsWith('centre') ? 'SALES' : i.options[0][0]]));
  const done = payroll.run(answers);
  assert.deepEqual(open(done), []);
  assert.equal(done.payloads.length, 1);
  assert.equal(done.journal.debit, 1617916);
  assert.equal(done.journal.debit, done.journal.credit);
});
test('payroll: a broken file is explained and never sent', () => {
  for (const text of ['', 'a,b', payroll.file.replace('4200.00', 'abc'), payroll.file.replace('3145.17', '3154.17')]) {
    const r = payroll.run({}, text);
    assert.equal(r.payloads.length, 0);
    assert.ok(open(r).length > 0);
  }
});
test('answers that were not offered are ignored', () => {
  assert.equal(open(employee.run({ 'link-E106': 'delete' })).length, 3);
});
test('destination: repeats do nothing, new decisions update, journals post once', () => {
  const d = createDestination();
  const p = { id: '1', method: 'PATCH', path: '/x', body: { a: 1 }, done: 'ok' };
  assert.equal(d.send(p).text, 'ok');
  assert.match(d.send(p).text, /Already loaded/);
  assert.match(d.send({ ...p, body: { a: 2 } }).text, /Updated again/);
  const j = { ...p, id: '2', once: true };
  d.send(j);
  assert.equal(d.send(j).status, 409);
  assert.equal(d.send({ ...j, body: { a: 9 } }).status, 409);
});
test('invoices: matching invoices go, repeats and doubtful ones do not', () => {
  const r = invoices.run({});
  assert.deepEqual(ids(r), ['EV-61', 'EV-62'], 'a gap within 2% of the order is allowed');
  assert.deepEqual(open(r), ['repeat-EV-63', 'amount-EV-64', 'tax-EV-65']);
  assert.equal(body(r, 'EV-61').total, '971.80');
  assert.equal(body(r, 'EV-62').supplierId, 'V-111');
});
test('invoices: answers set the amount and tax', () => {
  const r = invoices.run({ 'repeat-EV-63': 'skip', 'amount-EV-64': 'order', 'tax-EV-65': 'HST' });
  assert.deepEqual(open(r), []);
  assert.deepEqual(ids(r), ['EV-61', 'EV-62', 'EV-64', 'EV-65']);
  assert.equal(body(r, 'EV-64').total, '4802.50');
  assert.equal(body(r, 'EV-65').total, '1107.40');
  assert.equal(body(invoices.run({ 'amount-EV-64': 'approve' }), 'EV-64').total, '5367.50');
  assert.equal(body(invoices.run({ 'tax-EV-65': 'EXEMPT' }), 'EV-65').total, '980.00');
});
test('invoices: holds are respected, and a separate invoice can be kept', () => {
  assert.deepEqual(ids(invoices.run({ 'amount-EV-64': 'hold', 'tax-EV-65': 'hold' })), ['EV-61', 'EV-62']);
  assert.equal(body(invoices.run({ 'repeat-EV-63': 'separate' }), 'EV-63').invoiceNumber, 'INV-1188');
});
test('payments: safe payments go, repeats and doubtful ones do not', () => {
  const r = payments.run({});
  assert.deepEqual(ids(r), ['PAY-801', 'PAY-802']);
  assert.deepEqual(open(r), ['account-PAY-803', 'credit-PAY-804', 'approval-PAY-805']);
  assert.equal(body(r, 'PAY-801').payOn, '2026-12-18');
  assert.equal(body(r, 'PAY-802').payOn, '2026-12-18', 'Saturday moves to Friday');
});
test('payments: answers release the rest with the right amounts', () => {
  const r = payments.run({ 'account-PAY-803': 'confirmed', 'credit-PAY-804': 'use', 'approval-PAY-805': 'approve' });
  assert.deepEqual(open(r), []);
  assert.deepEqual(ids(r), ['PAY-801', 'PAY-802', 'PAY-803', 'PAY-804', 'PAY-805']);
  assert.equal(body(r, 'PAY-803').accountEnding, '9032');
  assert.equal(body(r, 'PAY-804').amount, '987.40');
  assert.equal(body(r, 'PAY-805').amount, '18500.00');
  assert.equal(body(payments.run({ 'credit-PAY-804': 'full' }), 'PAY-804').amount, '1107.40');
});
test('payments: held payments are never sent', () => {
  assert.deepEqual(ids(payments.run({ 'account-PAY-803': 'hold', 'credit-PAY-804': 'hold', 'approval-PAY-805': 'hold' })), ['PAY-801', 'PAY-802']);
});
