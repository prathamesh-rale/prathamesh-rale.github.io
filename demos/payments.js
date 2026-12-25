/* Supplier payments: finance system to bank. Money is held as whole cents. Nothing here moves real money. */
(function (root) {
  'use strict';
  const { statusOf, question } = root.DemoCore;

  // Accounts are shown by their last four digits only.
  const PAYMENTS = [
    { event: 'EV-81', id: 'PAY-801', supplier: 'Northfield Paper', bill: 'INV-7301', cents: 97180, due: '2026-12-18', account: '2210' },
    { event: 'EV-82', id: 'PAY-802', supplier: 'Cobalt Couriers', bill: 'INV-1188', cents: 140120, due: '2026-12-19', account: '7754' },
    { event: 'EV-83', id: 'PAY-803', supplier: 'Brightwater Office', bill: 'INV-5520', cents: 480250, due: '2026-12-18', account: '9032' },
    { event: 'EV-84', id: 'PAY-804', supplier: 'Lumen Electrical', bill: 'INV-0932', cents: 110740, due: '2026-12-21', account: '6148' },
    { event: 'EV-85', id: 'PAY-805', supplier: 'Alder Fit-Outs', bill: 'INV-2046', cents: 1850000, due: '2026-12-22', account: '3371' },
    { event: 'EV-81', id: 'PAY-801', supplier: 'Northfield Paper', bill: 'INV-7301', cents: 97180, due: '2026-12-18', account: '2210' },
  ];
  // The account used for each supplier's last payment, and any credit they owe us.
  const LAST_ACCOUNT = { 'Northfield Paper': '2210', 'Cobalt Couriers': '7754', 'Brightwater Office': '4417', 'Lumen Electrical': '6148', 'Alder Fit-Outs': '3371' };
  const CREDIT = { 'Lumen Electrical': 12000 };
  const LIMIT = 1000000;
  const HOLD = ['hold', 'Hold this payment'];
  const plain = (c) => Math.floor(c / 100) + '.' + String(c % 100).padStart(2, '0');
  const money = (c) => plain(c).replace(/\B(?=(\d{3})+\.)/g, ',');
  // Banks do not settle on weekends, so pay on the Friday before.
  function bankDay(date) {
    const d = new Date(date + 'T00:00:00Z'), day = d.getUTCDay();
    if (day === 6 || day === 0) d.setUTCDate(d.getUTCDate() - (day === 6 ? 1 : 2));
    return d.toISOString().slice(0, 10);
  }

  function run(decisions) {
    const issues = [], payloads = [], seen = new Set();
    const records = PAYMENTS.map((p) => {
      const lines = [], mine = [];
      const add = (label, from, to, result, tone) => lines.push({ label, from, to, result, tone });
      const ask = (...args) => { const q = question(decisions, ...args); mine.push(q); return q.choice; };
      if (seen.has(p.event)) {
        add('Message', p.event, 'Not sent', 'Repeat message, ignored', 'same');
        return { id: p.id, name: p.supplier, status: 'none', lines };
      }
      seen.add(p.event);
      let ready = true;

      const last = LAST_ACCOUNT[p.supplier];
      if (p.account !== last) {
        const a = ask('account-' + p.id, p.id, 'Bank account has changed', `${p.supplier} was last paid to the account ending ${last}. This payment uses one ending ${p.account}. Call the supplier on a number you already have.`, [['confirmed', 'Supplier confirmed it'], HOLD]);
        if (a !== 'confirmed') ready = false;
        add('Bank account', 'Ending ' + p.account, 'Was ending ' + last, a === 'confirmed' ? 'Confirmed by you' : a ? 'On hold' : 'Needs review', a === 'confirmed' ? 'new' : 'warn');
      } else add('Bank account', 'Ending ' + p.account, 'Ending ' + p.account, 'Same as last time', 'same');

      let amount = p.cents;
      const credit = CREDIT[p.supplier] || 0;
      if (credit) {
        const a = ask('credit-' + p.id, p.id, 'Supplier credit not used', `${p.supplier} owes a credit of ${money(credit)}. The payment is for the full ${money(p.cents)}.`, [['use', 'Use it, pay ' + money(p.cents - credit)], ['full', 'Pay ' + money(p.cents)], HOLD]);
        if (a === 'use') amount -= credit;
        const ok = a === 'use' || a === 'full';
        if (!ok) ready = false;
        add('Credit', 'Not used', money(credit) + ' available', a === 'use' ? 'Used by you' : a === 'full' ? 'Kept for later' : a ? 'On hold' : 'Needs review', ok ? 'new' : 'warn');
      }

      if (amount > LIMIT) {
        const a = ask('approval-' + p.id, p.id, 'Second approval needed', `${money(amount)} is above the ${money(LIMIT)} limit for one approver.`, [['approve', 'Approve ' + money(amount)], HOLD]);
        if (a !== 'approve') ready = false;
        add('Approval', 'One approver', 'Two needed', a === 'approve' ? 'Approved by you' : a ? 'On hold' : 'Needs review', a === 'approve' ? 'new' : 'warn');
      } else add('Approval', 'One approver', 'One needed', 'Within limit', 'same');

      const date = bankDay(p.due);
      add('Payment date', p.due, date, date === p.due ? 'Bank day' : 'Weekend, moved to Friday', date === p.due ? 'same' : 'new');
      add('Amount', money(p.cents), ready ? money(amount) : 'Not ready', ready ? 'Ready to pay' : 'Waits for answers', ready ? 'new' : 'warn');
      if (ready) payloads.push({ id: p.id, name: 'Payment to ' + p.supplier, method: 'PUT', path: '/bank/payments/' + p.id, body: { payee: p.supplier, accountEnding: p.account, amount: plain(amount), currency: 'CAD', payOn: date, reference: p.bill }, done: 'Payment scheduled' });
      issues.push(...mine);
      return { id: p.id, name: p.supplier, status: statusOf(mine, !ready, false), lines };
    });
    return { records, issues, payloads };
  }

  root.Demos.payments = {
    title: 'Supplier payments', from: 'Finance system', to: 'Bank', unit: 'payment',
    intro: 'Send approved payments to the bank, once each and to the right account.',
    note: 'This is a simulation, so no real money moves. All amounts are in Canadian dollars, and bank holidays are not included.',
    phases: {
      extract: 'Read payments that are due from the finance system.',
      transform: 'Check bank accounts, credits and approval limits, then choose a day the bank is open.',
      load: 'Schedule each payment with the bank once, even if the message is sent again.',
    },
    columns: ['From finance', 'For the bank'],
    request: 'GET /finance/payments?status=approved&dueBefore=2026-12-23',
    source: { cols: ['Message', 'Payment', 'Supplier', 'Amount', 'Due', 'Account'], rows: PAYMENTS.map((p) => [p.event, p.id, p.supplier, money(p.cents), p.due, 'Ending ' + p.account]) },
    sample: { event: 'EV-81', paymentId: 'PAY-801', supplier: 'Northfield Paper', invoiceNumber: 'INV-7301', amount: '971.80', currency: 'CAD', dueDate: '2026-12-18', accountEnding: '2210' },
    mapping: [
      ['message ID', 'Ignore if already received', 'not sent'],
      ['bank account', 'Review if different from the last payment', 'account'],
      ['amount', 'Offer any open credit, then check the limit', 'amount'],
      ['due date', 'Move weekends to the Friday before', 'pay on'],
      ['payment ID', 'Reuse it, so a retry never pays twice', 'payment ID'],
    ],
    run,
  };
})(globalThis);
