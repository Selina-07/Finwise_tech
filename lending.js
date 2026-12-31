// Personal transfers stay on the original transaction. The ledger can be rebuilt
// after an import, correction or deletion without touching the bank balance.
const Lending = (() => {
  const kinds = ['Lent', 'Borrowed', 'Repaid', 'Recovered'];
  const principal = kind => kind === 'Lent' || kind === 'Borrowed';
  const debit = kind => kind === 'Lent' || kind === 'Repaid';
  const normalize = value => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const fields = ['note','notes','description','narration','remark','remarks'];
  function details(t, includeManual = true) {
    return [...new Set(Object.keys(t).filter(k => fields.includes(k.toLowerCase()) || (includeManual && k === 'manualNote'))
      .map(k => t[k]).filter(v => typeof v === 'string' && v && v !== t.n))];
  }

  function kind(t) {
    if (t.transfer) return t.transfer.kind === 'Regular' ? '' : t.transfer.kind;
    const text = [t.n, ...details(t)].join(' ').replaceAll('_',' ');
    const lend = /\blend\b/i.test(text);
    const repay = /\brepay\b/i.test(text);
    if (lend && repay) return 'Review';
    if (lend) return t.a < 0 ? 'Lent' : 'Borrowed';
    if (repay) return t.a < 0 ? 'Repaid' : 'Recovered';
    return '';
  }

  function person(t) {
    if (t.transfer?.person) return t.transfer.person;
    if (t.counterparty) return t.counterparty.trim();
    // Free-form remarks such as "school fees" alone can't identify a person.
    const candidates = [t.n, ...details(t).filter(text => /\b(?:lend|repay|to|from)\b|^UPI\//i.test(text))];
    for (const text of candidates) {
      const upi = text.match(/^UPI\/(?:(?:DR|CR)\/)?\d+\/([^/]+)/i);
      const name = (upi ? upi[1] : text).replaceAll('_',' ')
        .replace(/\s+-\s+(?:borrow|return)$/i, '')
        .replace(/\b(?:lend|repay)\b/gi, ' ')
        .replace(/^[\s:|/-]*(?:(?:upi|gpay|payment|pay|transfer|paid|sent|received|money|to|from|dr|cr|debit|credit)\b[\s:|/-]*)+/i, '')
        .replace(/^[\s:|/-]+|[\s:|/-]+$/g, '').replace(/\s+/g,' ');
      if (/\p{L}/u.test(name) && !/^(?:unknown|cash|bank|other|transaction|imps|neft|online)$/i.test(name)) return name;
    }
    return '';
  }

  function valid(t, validDate) {
    if (t.counterparty !== undefined && typeof t.counterparty !== 'string') return false;
    if (t.transfer === undefined) return true;
    const x = t.transfer;
    if (!x || typeof x !== 'object') return false;
    if (x.kind === 'Regular') return !x.due;
    return kinds.includes(x.kind) && t.a !== 0 && debit(x.kind) === (t.a < 0)
      && typeof x.person === 'string' && !!x.person.trim()
      && (x.due === undefined || (principal(x.kind) && validDate(x.due) && x.due >= t.d));
  }

  function analyze(transactions) {
    const entries = [];
    transactions.forEach((t, index) => {
      const type = kind(t);
      if (!type) return;
      const who = person(t);
      entries.push({index, date:t.d, person:who, kind:type, due:t.transfer?.due || '',
        amount:Math.round(Math.abs(t.a) * 100), matches:[]});
    });
    // A statement may be newest first. On a shared date open principal first.
    entries.sort((a,b) => a.date.localeCompare(b.date) || Number(principal(b.kind)) - Number(principal(a.kind)));
    const queues = new Map();
    let receive = 0, pay = 0;
    for (const e of entries) {
      if (e.kind === 'Review') continue;
      const receivable = e.kind === 'Lent' || e.kind === 'Recovered';
      const key = (receivable ? 'in:' : 'out:') + normalize(e.person);
      if (principal(e.kind)) {
        e.remaining = e.amount;
        if (!e.person) continue; // Never match two unknown people.
        if (!queues.has(key)) queues.set(key, {loans:[], next:0});
        queues.get(key).loans.push(e);
      } else {
        e.unmatched = e.amount;
        const q = queues.get(key);
        while (q && e.unmatched && q.next < q.loans.length) {
          const loan = q.loans[q.next];
          const paid = Math.min(e.unmatched, loan.remaining);
          loan.remaining -= paid;
          e.unmatched -= paid;
          e.matches.push({index:loan.index, date:loan.date, amount:paid/100});
          if (!loan.remaining) q.next++;
        }
      }
    }
    // Only convert from integer paise after allocating all payments.
    for (const e of entries) {
      if (principal(e.kind)) {
        if (e.kind === 'Lent') receive += e.remaining;
        else pay += e.remaining;
        e.status = !e.remaining ? 'Settled' : e.remaining < e.amount ? 'Partial' : 'Open';
        e.remaining /= 100;
      } else if (e.kind !== 'Review') {
        e.status = e.unmatched ? 'Unmatched' : 'Applied';
        e.unmatched /= 100;
      }
      e.amount /= 100;
      e.review = !e.person || e.kind === 'Review' || !!e.unmatched;
      if (!e.person || e.kind === 'Review') e.status = 'Needs review';
    }
    return {receive:receive/100, pay:pay/100, net:(receive-pay)/100, entries};
  }

  return {kinds, principal, debit, normalize, details, kind, person, valid, analyze};
})();
if (typeof module !== 'undefined') module.exports = Lending;
