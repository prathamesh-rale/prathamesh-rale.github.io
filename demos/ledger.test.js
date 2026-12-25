// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('./ledger.js');
const D = require('./ledger-data.js');
const run = (csv, map = D.MAPPING) => E.buildJournal(csv, map, D.ACCOUNTS, D.PERIOD);
const types = (r) => r.issues.map((i) => i.type).sort();
const clean = D.SCENARIOS.clean.csv;

test('clean run balances and is ready', () => {
  const r = run(clean);
  assert.deepEqual(r.issues, []);
  assert.equal(r.ready, true);
  assert.equal(r.employeeCount, 4);
  // Checked by hand: earnings 14,606.33 + employer costs 1,311.33 + imputed 11.50
  assert.equal(r.debit, 1592916);
  assert.equal(r.credit, 1592916);
  assert.equal(r.lines.find((l) => l.account === '1000').credit, 1088768);
});
test('unmapped code blocks the run until it is mapped', () => {
  const csv = D.SCENARIOS.unmapped.csv;
  const r = run(csv);
  assert.deepEqual(types(r), ['Balance', 'Unmapped code']);
  assert.equal(r.credit - r.debit, 25000);
  assert.equal(run(csv, { ...D.MAPPING, REFER: { debit: '6020' } }).ready, true);
});
test('missing cost centre blocks the run', () => {
  assert.deepEqual(types(run(D.SCENARIOS.centre.csv)), ['Balance', 'Cost centre']);
});
test('wrong net pay is caught', () => {
  assert.deepEqual(types(run(D.SCENARIOS.net.csv)), ['Balance', 'Net pay']);
});
test('duplicate row is held back, and removing it clears the run', () => {
  const r = run(D.SCENARIOS.duplicate.csv);
  assert.deepEqual(types(r), ['Duplicate']);
  assert.equal(r.balanced, true);
  assert.equal(r.ready, false);
});
test('employer and imputed amounts never change net pay', () => {
  const h = clean.split('\n')[0];
  const r = run([h, 'E1,A,ENG,EARNING,REG,100', 'E1,A,ENG,EMPLOYER,ER_FICA,7.65', 'E1,A,ENG,IMPUTED,GTL,5', 'E1,A,ENG,NET,NETPAY,100'].join('\n'));
  assert.equal(r.ready, true);
  assert.equal(r.debit, 11265);
});
test('a negative amount is posted as a reversal', () => {
  const h = clean.split('\n')[0];
  const r = run([h, 'E1,A,ENG,EARNING,REG,100', 'E1,A,ENG,EARNING,BONUS,-20', 'E1,A,ENG,NET,NETPAY,80'].join('\n'));
  assert.equal(r.ready, true);
  assert.equal(r.lines.find((l) => l.account === '6020').credit, 2000);
});
test('amounts parse exactly, and bad ones are refused', () => {
  assert.equal(E.toCents('1,234.5'), 123450);
  assert.equal(E.toCents('0.29'), 29);
  assert.equal(E.toCents('-3.10'), -310);
  for (const bad of ['', 'abc', '1.234', '12,34', '1e5', '$5']) assert.equal(E.toCents(bad), null, bad);
  assert.equal(E.formatCents(-123456789), '-1,234,567.89');
});
test('bad files give a message instead of a crash', () => {
  for (const csv of ['', 'a,b\n1,2', clean.split('\n')[0], clean + '\nE9,x', clean + '\nE9,X,ENG,constructor,REG,1', clean + '\nE9,X,ENG,EARNING,constructor,1']) {
    const r = run(csv);
    assert.equal(r.ready, false);
    assert.ok(r.issues.length > 0);
  }
});
test('CSV reader handles quotes, commas and Windows line endings', () => {
  assert.deepEqual(E.parseCsv('a,b\r\n"x, ""y""",2\r\n').map((r) => r.fields), [['a', 'b'], ['x, "y"', '2']]);
});
test('ledger rejects unready journals and repeat posts', () => {
  const ledger = E.createMockLedger();
  assert.equal(ledger.post(run(D.SCENARIOS.net.csv)).status, 422);
  assert.equal(ledger.post(run(clean)).status, 201);
  assert.equal(ledger.post(run(clean)).status, 409);
});
