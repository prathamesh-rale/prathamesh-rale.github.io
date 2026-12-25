/* Supplier invoices: supplier portal to finance system. Money is held as whole cents. */
(function (root) {
  'use strict';
  const { same, statusOf, question } = root.DemoCore;

  const INVOICES = [
    { event: 'EV-61', ref: 'INV-7301', supplier: 'Northfield Paper', po: 'PO-410', cents: 86000, tax: 'HST' },
    { event: 'EV-62', ref: 'INV-1188', supplier: 'cobalt couriers ', po: 'PO-412', cents: 124000, tax: 'HST' },
    { event: 'EV-63', ref: 'inv 1188', supplier: 'Cobalt Couriers', po: 'PO-412', cents: 124000, tax: 'HST' },
    { event: 'EV-64', ref: 'INV-5520', supplier: 'Brightwater Office', po: 'PO-415', cents: 475000, tax: 'HST' },
    { event: 'EV-65', ref: 'INV-0932', supplier: 'Lumen Electrical', po: 'PO-418', cents: 98000, tax: '' },
    { event: 'EV-61', ref: 'INV-7301', supplier: 'Northfield Paper', po: 'PO-410', cents: 86000, tax: 'HST' },
  ];
  const SUPPLIERS = { 'northfield paper': ['V-104', 'Northfield Paper'], 'cobalt couriers': ['V-111', 'Cobalt Couriers'], 'brightwater office': ['V-118', 'Brightwater Office'], 'lumen electrical': ['V-126', 'Lumen Electrical'] };
  const ORDERED = { 'PO-410': 86000, 'PO-412': 123500, 'PO-415': 425000, 'PO-418': 98000 };
  const TAX = { HST: 13, EXEMPT: 0 };
  const TOLERANCE = 2; // percent
  const HOLD = ['hold', 'Hold this invoice'];
  const plain = (c) => Math.floor(c / 100) + '.' + String(c % 100).padStart(2, '0');
  const money = (c) => plain(c).replace(/\B(?=(\d{3})+\.)/g, ',');
  // "inv 1188" and "INV-1188" are the same invoice number.
  const tidyRef = (r) => r.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^INV/, 'INV-');

  function run(decisions) {
    const issues = [], payloads = [], seen = new Set(), earlier = new Map();
    const records = INVOICES.map((v) => {
      const lines = [], mine = [], ref = tidyRef(v.ref), [supplierId, supplier] = SUPPLIERS[same(v.supplier)];
      const add = (label, from, to, result, tone) => lines.push({ label, from, to, result, tone });
      const ask = (...args) => { const q = question(decisions, ...args); mine.push(q); return q.choice; };
      const record = (status) => { issues.push(...mine); return { id: v.event, name: supplier, status, lines }; };
      if (seen.has(v.event)) { add('Message', v.event, 'Not sent', 'Repeat message, ignored', 'same'); return record('none'); }
      seen.add(v.event);

      add('Supplier', v.supplier.trim(), `${supplier} (${supplierId})`, v.supplier === supplier ? 'Matched' : 'Matched and tidied', 'new');
      let ready = true;
      const key = supplierId + ref, first = earlier.get(key);
      if (first) {
        const a = ask('repeat-' + v.event, v.event, 'Possible duplicate invoice', `${supplier} already sent ${ref} for ${money(first)}. This one says "${v.ref}" for ${money(v.cents)}.`, [['skip', 'Skip the duplicate'], ['separate', 'It is a separate invoice']]);
        add('Invoice number', v.ref, ref, a === 'skip' ? 'Skipped by you' : a ? 'Kept by you' : 'Needs review', a === 'separate' ? 'new' : a ? 'same' : 'warn');
        if (a === 'skip') return record('none');
        if (!a) ready = false;
      } else {
        earlier.set(key, v.cents);
        add('Invoice number', v.ref, ref, 'First time received', 'same');
      }

      let net = v.cents;
      const ordered = ORDERED[v.po], gap = Math.abs(net - ordered);
      if (gap * 100 > ordered * TOLERANCE) {
        const a = ask('amount-' + v.event, v.event, 'Amount does not match the order', `The invoice is for ${money(net)}. ${v.po} was approved for ${money(ordered)}.`, [['order', 'Pay ' + money(ordered)], ['approve', 'Approve ' + money(net)], HOLD]);
        if (a === 'order') net = ordered;
        if (!a || a === 'hold') ready = false;
        const ok = a === 'order' || a === 'approve';
        add('Amount', money(v.cents), ok ? money(net) : money(ordered) + ' ordered', a === 'order' ? 'Reduced by you' : a === 'approve' ? 'Approved by you' : a ? 'On hold' : 'Needs review', ok ? 'new' : 'warn');
      } else add('Amount', money(net), money(net), gap ? `Within ${TOLERANCE}% of ${v.po}` : 'Matches ' + v.po, 'same');

      let tax = v.tax;
      if (!tax) {
        const a = ask('tax-' + v.event, v.event, 'Tax code is missing', `${supplier} did not say which tax applies to ${ref}.`, [['HST', 'HST, 13%'], ['EXEMPT', 'Tax exempt'], HOLD]);
        tax = a && a !== 'hold' ? a : '';
        if (!tax) ready = false;
        add('Tax code', 'Blank', tax || 'Not set', tax ? 'Added by you' : a ? 'On hold' : 'Needs review', tax ? 'new' : 'warn');
      } else add('Tax code', tax, tax, 'Valid', 'same');

      const taxCents = tax ? Math.round((net * TAX[tax]) / 100) : 0;
      add('Total to pay', 'Not sent', ready ? money(net + taxCents) : 'Not ready', ready ? 'Calculated with tax' : 'Waits for answers', ready ? 'new' : 'warn');
      if (ready) payloads.push({ id: v.event, name: supplier + ', ' + ref, method: 'PUT', path: '/finance/bills/' + v.event, body: { supplierId, invoiceNumber: ref, purchaseOrder: v.po, net: plain(net), taxCode: tax, tax: plain(taxCents), total: plain(net + taxCents), currency: 'CAD' }, done: 'Bill created' });
      return record(statusOf(mine, !ready, false));
    });
    return { records, issues, payloads };
  }

  root.Demos.invoices = {
    title: 'Supplier invoices', from: 'Supplier portal', to: 'Finance system', unit: 'invoice',
    intro: 'Check supplier invoices against approved orders before finance pays them.',
    note: 'All amounts are in Canadian dollars. Suppliers, orders and invoices are invented.',
    phases: {
      extract: 'Read new invoices from the supplier portal.',
      transform: 'Tidy supplier names, find duplicates, compare each amount with its purchase order (PO) and check tax.',
      load: 'Create one bill in the finance system for each approved invoice.',
    },
    columns: ['From supplier', 'For finance'],
    request: 'GET /supplier-portal/invoices?since=2026-12-17',
    source: { cols: ['Message', 'Invoice', 'Supplier', 'Purchase order', 'Before tax', 'Tax code'], rows: INVOICES.map((v) => [v.event, v.ref, v.supplier.trim(), v.po, money(v.cents), v.tax || 'Blank']) },
    sample: { event: 'EV-61', invoiceNumber: 'INV-7301', supplier: 'Northfield Paper', purchaseOrder: 'PO-410', amountBeforeTax: '860.00', taxCode: 'HST', currency: 'CAD' },
    mapping: [
      ['message ID', 'Ignore if already received', 'not sent'],
      ['supplier name', 'Tidy, then look up the supplier', 'supplier ID'],
      ['invoice number', 'Use one format, then look for duplicates', 'invoice number'],
      ['amount', 'Review if over ' + TOLERANCE + '% away from the order', 'net amount'],
      ['tax code', 'Must be set before tax is calculated', 'tax and total'],
    ],
    run,
  };
})(globalThis);
