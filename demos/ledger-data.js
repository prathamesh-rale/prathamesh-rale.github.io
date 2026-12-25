/* Invented sample data. No real people, companies, account codes or tax calculations. */
(function (root) {
  'use strict';
  const PERIOD = '2026-12-18';

  const ACCOUNTS = {
    1000: { name: 'Payroll cash' },
    2100: { name: 'Payroll taxes payable' },
    2200: { name: 'Health benefits payable' },
    2230: { name: '401(k) payable' },
    2290: { name: 'Imputed income offset' },
    6000: { name: 'Salaries and wages', needsCostCentre: true },
    6010: { name: 'Overtime', needsCostCentre: true },
    6020: { name: 'Bonuses and awards', needsCostCentre: true },
    6100: { name: 'Employer payroll taxes', needsCostCentre: true },
    6200: { name: 'Employer benefits', needsCostCentre: true },
    6300: { name: 'Employee reimbursements', needsCostCentre: true },
  };

  const MAPPING = {
    REG: { label: 'Regular pay', debit: '6000' },
    OT: { label: 'Overtime', debit: '6010' },
    BONUS: { label: 'Bonus', debit: '6020' },
    REIMB: { label: 'Reimbursement', debit: '6300' },
    MED: { label: 'Medical', credit: '2200' },
    DEN: { label: 'Dental', credit: '2200' },
    VIS: { label: 'Vision', credit: '2200' },
    '401K': { label: '401(k)', credit: '2230' },
    FIT: { label: 'Federal income tax', credit: '2100' },
    FICA: { label: 'Social Security and Medicare', credit: '2100' },
    ER_FICA: { label: 'Employer FICA', debit: '6100', credit: '2100' },
    ER_401K: { label: 'Employer 401(k) match', debit: '6200', credit: '2230' },
    GTL: { label: 'Group term life (imputed)', debit: '6200', credit: '2290' },
    NETPAY: { label: 'Net pay', credit: '1000' },
  };

  const ROWS = `E101,Maya Lindqvist,ENG,EARNING,REG,4200.00
E101,Maya Lindqvist,ENG,EARNING,REIMB,85.40
E101,Maya Lindqvist,ENG,DEDUCTION,MED,140.00
E101,Maya Lindqvist,ENG,DEDUCTION,401K,210.00
E101,Maya Lindqvist,ENG,TAX,FIT,612.35
E101,Maya Lindqvist,ENG,TAX,FICA,321.30
E101,Maya Lindqvist,ENG,EMPLOYER,ER_FICA,321.30
E101,Maya Lindqvist,ENG,EMPLOYER,ER_401K,126.00
E101,Maya Lindqvist,ENG,IMPUTED,GTL,11.50
E101,Maya Lindqvist,ENG,NET,NETPAY,3001.75
E102,Tomas Okoro,ENG,EARNING,REG,3650.00
E102,Tomas Okoro,ENG,EARNING,BONUS,500.00
E102,Tomas Okoro,ENG,DEDUCTION,MED,95.00
E102,Tomas Okoro,ENG,DEDUCTION,DEN,18.25
E102,Tomas Okoro,ENG,TAX,FIT,574.10
E102,Tomas Okoro,ENG,TAX,FICA,317.48
E102,Tomas Okoro,ENG,EMPLOYER,ER_FICA,317.48
E102,Tomas Okoro,ENG,NET,NETPAY,3145.17
E103,Priya Castellan,OPS,EARNING,REG,2480.00
E103,Priya Castellan,OPS,EARNING,OT,348.75
E103,Priya Castellan,OPS,DEDUCTION,MED,95.00
E103,Priya Castellan,OPS,DEDUCTION,VIS,6.50
E103,Priya Castellan,OPS,TAX,FIT,301.22
E103,Priya Castellan,OPS,TAX,FICA,216.40
E103,Priya Castellan,OPS,EMPLOYER,ER_FICA,216.40
E103,Priya Castellan,OPS,NET,NETPAY,2209.63
E104,Joel Varga,SALES,EARNING,REG,3100.00
E104,Joel Varga,SALES,EARNING,REIMB,242.18
E104,Joel Varga,SALES,DEDUCTION,401K,155.00
E104,Joel Varga,SALES,TAX,FIT,418.90
E104,Joel Varga,SALES,TAX,FICA,237.15
E104,Joel Varga,SALES,EMPLOYER,ER_FICA,237.15
E104,Joel Varga,SALES,EMPLOYER,ER_401K,93.00
E104,Joel Varga,SALES,NET,NETPAY,2531.13`;
  const HEADER = 'employee_id,employee,cost_centre,category,code,amount\n';
  const clean = HEADER + ROWS;

  const SCENARIOS = {
    unmapped: {
      label: 'New pay code',
      note: 'Payroll added a referral award, but nobody told finance. Choose an account for it below.',
      csv: clean
        .replace('E103,Priya Castellan,OPS,DEDUCTION,MED', 'E103,Priya Castellan,OPS,EARNING,REFER,250.00\nE103,Priya Castellan,OPS,DEDUCTION,MED')
        .replace('NETPAY,2209.63', 'NETPAY,2459.63'),
    },
    clean: { label: 'Clean run', note: 'Every check passes. Post it, then try posting it again.', csv: clean },
    centre: {
      label: 'Missing cost centre',
      note: 'One salary row arrived without a cost centre. Edit the payroll file to add SALES.',
      csv: clean.replace('E104,Joel Varga,SALES,EARNING,REG', 'E104,Joel Varga,,EARNING,REG'),
    },
    net: {
      label: 'Wrong net pay',
      note: 'The net pay sent by payroll does not match its own rows. It should be 3,145.17.',
      csv: clean.replace('NETPAY,3145.17', 'NETPAY,3154.17'),
    },
    duplicate: {
      label: 'Duplicate row',
      note: 'The export repeated a reimbursement. The repeat is held back until someone removes it.',
      csv: clean.replace('E104,Joel Varga,SALES,EARNING,REIMB,242.18', 'E104,Joel Varga,SALES,EARNING,REIMB,242.18\nE104,Joel Varga,SALES,EARNING,REIMB,242.18'),
    },
  };

  const api = { PERIOD, ACCOUNTS, MAPPING, SCENARIOS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GLData = api;
})(typeof window !== 'undefined' ? window : globalThis);
