/*
 * Shared pieces for every demo.
 *
 * Each demo has a run(decisions) function that returns:
 *   records   what the visitor sees in the Transform phase
 *   issues    questions only a person should answer, with the allowed answers
 *   payloads  messages that are safe to send in the Load phase
 * No demo talks to a real system. All names and records are invented.
 */
(function (root) {
  'use strict';
  const TODAY = '2026-12-18';
  const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  const date = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? Number(m[3]) + ' ' + MONTHS[m[2] - 1] + ' ' + m[1] : iso || '';
  };
  const same = (s) => String(s).trim().toLowerCase();

  // A stand-in for the receiving system. It remembers what it has accepted,
  // so sending the same message twice never creates a second record.
  function createDestination() {
    const stored = new Map();
    return {
      send(p) {
        const body = JSON.stringify(p.body);
        const before = stored.get(p.path + '|' + p.id);
        if (before === body) return { status: p.once ? 409 : 200, text: p.once ? 'Already posted, no second entry made' : 'Already loaded, nothing changed' };
        if (before !== undefined && p.once) return { status: 409, text: 'Refused: this pay run is already posted' };
        stored.set(p.path + '|' + p.id, body);
        if (before !== undefined) return { status: 200, text: 'Updated again with your latest decision' };
        return { status: p.method === 'PATCH' ? 200 : 201, text: p.done };
      },
    };
  }

  // status: 'review' while a question is open, 'held' if the person chose to hold it.
  function statusOf(issues, held, idle) {
    if (issues.some((i) => !i.choice)) return 'review';
    if (held) return 'held';
    return idle ? 'none' : 'ready';
  }

  // Only accept an answer that the issue actually offers.
  function question(decisions, id, record, title, why, options) {
    const choice = options.some(([v]) => v === decisions[id]) ? decisions[id] : null;
    return { id, record, title, why, options, choice };
  }

  root.Demos = root.Demos || {};
  root.DemoCore = { TODAY, date, same, createDestination, statusOf, question };
})(globalThis);
