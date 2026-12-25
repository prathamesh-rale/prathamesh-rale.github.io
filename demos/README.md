# Integration demos

Six working examples of extract, transform and load (ETL) between business systems. Every person, record and system response is invented. Built with Claude Code.

Open `index.html` in a browser. There is nothing to install. Run the tests with Node 20 or later:

    node --test

| Demo | File | What it shows |
|---|---|---|
| Supplier invoices | `invoices.js` | Duplicate invoices, purchase order matching, tax codes, repeat messages |
| Supplier payments | `payments.js` | Changed bank accounts, supplier credits, approval limits, weekend dates |
| Employee details | `employee.js` | Field-by-field comparison, blank protection, holding doubtful changes |
| Job requisitions | `requisitions.js` | Approved positions and headcount, new hires released after their job |
| Candidate assessments | `assessments.js` | Repeat and out-of-order messages, matching, consent |
| Payroll to ledger | `payroll.js`, `ledger.js` | Account mapping, balanced journals, posting once |

## How it fits together

1. **Extract:** each demo file holds its sample source records.
2. **Transform:** `run(decisions)` applies the rules and returns records, open questions and messages that are safe to send. It has no page code, so it can be tested alone.
3. **Load:** `core.js` contains a pretend destination that remembers what it accepted. Repeats change nothing.

`app.js` draws the same three phases for every demo.

## Limits

- Nothing connects to a real system. Destinations live in the page and reset on refresh.
- The assessment demo is not affiliated with The Predictive Index. It never handles scores.
- Payroll taxes are placeholders. Supplier invoices cover one currency (CAD).
