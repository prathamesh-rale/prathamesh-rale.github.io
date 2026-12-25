/*
 * Payroll to General Ledger engine.
 * Pure functions, no page code, so the same file runs in the browser and in the tests.
 * All money is held as whole cents to avoid floating point rounding errors.
 */
(function (root) {
  'use strict';

  const COLUMNS = ['employee_id', 'employee', 'cost_centre', 'category', 'code', 'amount'];

  // How each payroll category behaves in the journal:
  //   EARNING    debit an expense account
  //   DEDUCTION  credit a liability account (withheld from the employee)
  //   TAX        credit a liability account (withheld from the employee)
  //   EMPLOYER   debit an expense AND credit a liability (never touches net pay)
  //   IMPUTED    debit an expense AND credit an offset (taxable, but never paid in cash)
  //   NET        credit cash, using the net pay the payroll system reported
  const CATEGORIES = {
    EARNING: { sides: ['debit'], net: 1 },
    DEDUCTION: { sides: ['credit'], net: -1 },
    TAX: { sides: ['credit'], net: -1 },
    EMPLOYER: { sides: ['debit', 'credit'], net: 0 },
    IMPUTED: { sides: ['debit', 'credit'], net: 0 },
    NET: { sides: ['credit'], net: 0 },
  };

  function parseCsv(text) {
    const rows = [];
    let row = [], field = '', quoted = false, line = 1, startLine = 1;
    const endRow = () => {
      row.push(field);
      if (row.some((f) => f.trim() !== '')) rows.push({ line: startLine, fields: row.map((f) => f.trim()) });
      row = []; field = '';
    };
    const src = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (c === '\n') line++;
      if (quoted) {
        if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { endRow(); startLine = line; }
      else field += c;
    }
    endRow();
    return rows;
  }

  // "1,234.50" -> 123450. Returns null for anything that is not a plain amount.
  function toCents(value) {
    const s = String(value).trim();
    const m = /^(-?)(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(s);
    if (!m) return null;
    const cents = Number(m[2].replace(/,/g, '')) * 100 + Number((m[3] || '').padEnd(2, '0'));
    if (!Number.isSafeInteger(cents)) return null;
    return m[1] && cents ? -cents : cents;
  }

  function formatCents(cents) {
    const abs = Math.abs(cents);
    const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (cents < 0 ? '-' : '') + whole + '.' + String(abs % 100).padStart(2, '0');
  }

  // Small stable fingerprint. Used to recognise a repeat posting, not for security.
  function fingerprint(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return h.toString(16).padStart(8, '0');
  }

  function buildJournal(csvText, mapping, accounts, period) {
    const issues = [];
    const add = (type, message, line, code) => issues.push({ type, message, line: line || null, code: code || null });
    const parsed = parseCsv(csvText);
    const header = parsed.length ? parsed[0].fields.map((h) => h.toLowerCase()) : [];
    const missing = COLUMNS.filter((c) => !header.includes(c));
    const empty = { issues, lines: [], debit: 0, credit: 0, balanced: false, ready: false, rowCount: 0, employeeCount: 0, key: null };
    if (missing.length) {
      add('File', 'Missing column' + (missing.length > 1 ? 's' : '') + ': ' + missing.join(', '), 1);
      return empty;
    }
    if (parsed.length === 1) {
      add('File', 'The file has headings but no payroll rows.', 1);
      return empty;
    }

    const seen = new Map();
    const employees = new Map();
    const totals = new Map();
    let debit = 0, credit = 0;

    const post = (accountNo, costCentre, side, cents) => {
      const account = accounts[accountNo];
      const centre = account.needsCostCentre ? costCentre : '';
      // A negative amount is a reversal, so it lands on the opposite side.
      const actual = cents < 0 ? (side === 'debit' ? 'credit' : 'debit') : side;
      const abs = Math.abs(cents);
      const key = accountNo + '|' + centre;
      if (!totals.has(key)) totals.set(key, { account: accountNo, name: account.name, costCentre: centre, debit: 0, credit: 0 });
      totals.get(key)[actual] += abs;
      if (actual === 'debit') debit += abs; else credit += abs;
    };

    for (const { line, fields } of parsed.slice(1)) {
      if (fields.length !== header.length) {
        add('File', 'Expected ' + header.length + ' values but found ' + fields.length + '.', line);
        continue;
      }
      const r = Object.fromEntries(header.map((h, i) => [h, fields[i]]));
      const category = r.category.toUpperCase();
      const code = r.code.toUpperCase();
      const who = r.employee || r.employee_id || 'Unknown employee';

      if (!r.employee_id) { add('Employee', 'Employee ID is blank.', line); continue; }
      const rule = Object.hasOwn(CATEGORIES, category) ? CATEGORIES[category] : null;
      if (!rule) { add('Category', 'Unknown category "' + r.category + '".', line); continue; }
      const cents = toCents(r.amount);
      if (cents === null) { add('Amount', '"' + r.amount + '" is not a valid amount for ' + who + '.', line); continue; }

      const dupKey = JSON.stringify([r.employee_id, r.cost_centre, category, code, cents]);
      if (seen.has(dupKey)) {
        add('Duplicate', who + ' has the same ' + code + ' row on line ' + seen.get(dupKey) + '.', line);
        continue;
      }
      seen.set(dupKey, line);

      if (!employees.has(r.employee_id)) employees.set(r.employee_id, { who, expected: 0, reported: null, line });
      const emp = employees.get(r.employee_id);
      emp.expected += rule.net * cents;
      if (category === 'NET') {
        if (emp.reported !== null) { add('Net pay', who + ' has more than one net pay row.', line); continue; }
        emp.reported = cents;
        emp.line = line;
      }

      const map = Object.hasOwn(mapping, code) ? mapping[code] : null;
      if (!map) { add('Unmapped code', code + ' has no GL account.', line, code); continue; }
      const bad = rule.sides.find((side) => !Object.hasOwn(accounts, map[side] || ''));
      if (bad) { add('Mapping', code + ' needs a valid ' + bad + ' account.', line, code); continue; }
      if (rule.sides.some((side) => accounts[map[side]].needsCostCentre) && !r.cost_centre) {
        add('Cost centre', who + ' has no cost centre for ' + code + '.', line);
        continue;
      }
      for (const side of rule.sides) post(map[side], r.cost_centre, side, cents);
    }

    for (const emp of employees.values()) {
      if (emp.reported === null) add('Net pay', emp.who + ' has no net pay row.', emp.line);
      else if (emp.reported !== emp.expected) {
        add('Net pay', emp.who + ': payroll reported ' + formatCents(emp.reported) + ' but the rows add up to ' + formatCents(emp.expected) + '.', emp.line);
      }
    }

    const lines = [...totals.values()].sort((a, b) =>
      a.account.localeCompare(b.account) || a.costCentre.localeCompare(b.costCentre));
    const balanced = lines.length > 0 && debit === credit;
    if (!balanced) add('Balance', 'Debits and credits differ by ' + formatCents(Math.abs(debit - credit)) + '.');
    return {
      issues, lines, debit, credit, balanced,
      ready: balanced && issues.length === 0,
      rowCount: parsed.length - 1,
      employeeCount: employees.size,
      key: 'PAY-' + period + '-' + fingerprint(JSON.stringify(lines)),
    };
  }

  function toPayload(result, period) {
    return {
      idempotencyKey: result.key,
      journalDate: period,
      currency: 'USD',
      lines: result.lines.map((l) => ({
        account: l.account,
        costCentre: l.costCentre || null,
        debit: (l.debit / 100).toFixed(2),
        credit: (l.credit / 100).toFixed(2),
      })),
    };
  }

  // Stand-in for the finance system. It checks again instead of trusting the caller.
  function createMockLedger() {
    const posted = new Set();
    return {
      post(result) {
        if (!result.ready) return { status: 422, message: 'Rejected: the journal still has issues.' };
        if (posted.has(result.key)) return { status: 409, message: 'Already posted. No second entry was created.' };
        posted.add(result.key);
        return { status: 201, message: 'Journal created.' };
      },
    };
  }

  const api = { COLUMNS, parseCsv, toCents, formatCents, buildJournal, toPayload, createMockLedger };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GLSync = api;
})(typeof window !== 'undefined' ? window : globalThis);
