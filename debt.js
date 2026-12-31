// Debt & EMI rules, shared by the server (require) and the browser (<script>).
const Debt = (() => {
  const transfers = typeof module !== 'undefined' ? require('./lending') : Lending;
  const round = x => Math.round(x * 100) / 100;
  const sum = values => values.reduce((a, b) => a + b, 0);
  // "Bike loan" and "Bike loan EMI" are the same debt.
  const key = name => String(name).toLowerCase().replace(/\bemi\b/g, '').replace(/[^a-z0-9]/g, '');
  const linked = (state, loan) => state.rec.find(r => r.type === 'EMI' && key(r.n) === key(loan.n));
  const emiName = loan => /\bemi\b/i.test(loan.n) ? loan.n : loan.n + ' EMI';
  const paidIn = (loan, month) => (loan.history || []).some(h => h.d.slice(0, 7) === month);
  const isPaid = (state, rec, month) => rec.type === 'EMI' &&
    state.loans.some(l => key(l.n) === key(rec.n) && paidIn(l, month));
  const emiOf = (p, r, n) => r ? p * (r / 1200) / (1 - Math.pow(1 + r / 1200, -n)) : p / n;

  function check({p, r, e, day}) {
    if (!(p > 0)) throw new Error('Outstanding amount must be more than 0');
    if (!(r >= 0 && r <= 100)) throw new Error('Yearly rate must be between 0 and 100');
    if (!(e > 0)) throw new Error('EMI must be more than 0');
    if (!(Number.isInteger(day) && day >= 1 && day <= 31)) throw new Error('Due day must be from 1 to 31');
    if (e <= p * r / 1200) throw new Error('This EMI does not cover the monthly interest, so the loan would never be repaid');
  }

  // Keeps the autopay entry (reminders and cash flow) in step with the loan.
  function syncAutopay(state, loan) {
    if (!loan.day) return;
    const rec = linked(state, loan);
    if (rec) Object.assign(rec, {a: loan.e, day: loan.day, cancel: false});
    else state.rec.push({n: emiName(loan), a: loan.e, old: loan.e, day: loan.day, type: 'EMI', every: 1, mon: 1, used: true});
  }

  function add(state, input) {
    const loan = {n: String(input.n).trim(), p: input.p, r: input.r, e: input.e, day: input.day};
    if (!key(loan.n)) throw new Error('Enter a loan name');
    check(loan);
    const old = state.loans.find(l => key(l.n) === key(loan.n));
    // A loan detected from a statement has no balance yet, so fill it in.
    if (old && (old.p || old.closed)) throw new Error('A loan with this name already exists');
    const saved = old ? Object.assign(old, loan) : loan;
    if (!old) state.loans.push(loan);
    syncAutopay(state, saved);
    return saved;
  }

  function update(state, index, field, value) {
    const loan = state.loans[index];
    if (field === 'day') {
      if (!(Number.isInteger(value) && value >= 1 && value <= 31)) throw new Error('Due day must be from 1 to 31');
    } else if (!(value >= 0) || (field === 'r' && value > 100) || (field === 'e' && !value)) {
      throw new Error('Enter a valid amount');
    }
    loan[field] = value;
    syncAutopay(state, loan);
  }

  function remove(state, index) {
    const [loan] = state.loans.splice(index, 1);
    const rec = linked(state, loan);
    if (rec) state.rec.splice(state.rec.indexOf(rec), 1);
  }

  // Records this month's EMI: splits it into interest and principal and lowers the balance.
  function pay(state, index, date) {
    const loan = state.loans[index];
    const month = date.slice(0, 7);
    if (loan.closed) throw new Error('This loan is already closed');
    if (!(loan.p > 0)) throw new Error('Enter the outstanding amount first');
    if (paidIn(loan, month)) throw new Error('This month is already marked as paid');
    const interest = round(loan.p * loan.r / 1200);
    const amount = round(Math.min(loan.e, loan.p + interest));
    const principal = round(amount - interest);
    loan.p = Math.max(0, round(loan.p - principal));
    (loan.history ??= []).push({d: date, amount, interest, principal});
    // If an imported statement already has this EMI, don't deduct it twice.
    const recorded = state.tx.some(t => t.a < 0 && t.c === 'EMI' && !transfers.kind(t)
      && t.d.slice(0, 7) === month && key(t.n) === key(loan.n));
    if (!recorded) {
      state.tx.push({d: date, n: emiName(loan), a: -amount, c: 'EMI'});
      state.bal = round(state.bal - amount);
    }
    if (!loan.p) {
      loan.closed = true;
      const rec = linked(state, loan);
      if (rec) state.rec.splice(state.rec.indexOf(rec), 1);
    }
    return {amount, interest, principal, recorded};
  }

  // Reverses pay() when its transaction is deleted.
  function unpay(state, tx) {
    if (transfers.kind(tx)) return;
    for (const loan of state.loans) {
      const i = (loan.history || []).findIndex(h => h.d === tx.d && h.amount === -tx.a && key(loan.n) === key(tx.n));
      if (i < 0) continue;
      const [h] = loan.history.splice(i, 1);
      loan.p = round(loan.p + h.principal);
      loan.closed = false;
      syncAutopay(state, loan);
      return;
    }
  }

  // Month-by-month repayment. Money freed by a closed loan rolls on to the next one.
  function repay(loans, extra, order) {
    const list = loans.map(l => ({...l})).sort(order);
    const budget = sum(list.map(l => l.e)) + extra;
    let months = 0, interest = 0;
    while (list.some(l => l.p > 0.005)) {
      if (++months > 600) return {months: null, interest: null};
      let cash = budget;
      for (const l of list) {
        if (l.p <= 0) continue;
        const i = l.p * l.r / 1200;
        interest += i;
        l.p += i;
        const paid = Math.min(l.e, l.p, cash);
        l.p -= paid;
        cash -= paid;
      }
      for (const l of list) {
        const paid = Math.max(0, Math.min(l.p, cash));
        l.p -= paid;
        cash -= paid;
      }
    }
    return {months, interest: round(interest)};
  }

  function strategies(loans, extra) {
    const open = loans.filter(l => !l.closed && l.p > 0);
    const alone = open.map(l => repay([l], 0, () => 0));
    const never = alone.some(a => a.months === null);
    return [
      {name: 'Pay only the EMIs', months: never ? null : Math.max(0, ...alone.map(a => a.months)),
        interest: never ? null : round(sum(alone.map(a => a.interest)))},
      {name: 'Avalanche (highest rate first)', ...repay(open, extra, (a, b) => b.r - a.r)},
      {name: 'Snowball (smallest loan first)', ...repay(open, extra, (a, b) => a.p - b.p)}
    ];
  }

  // report comes from Finance.summarize
  function analyze(state, report, extra = Math.max(0, Number(state.extra) || 0)) {
    const open = state.loans.filter(l => !l.closed);
    const income = report.averages.inc;
    return {
      outstanding: round(sum(open.map(l => l.p))),
      monthlyEmi: report.emi,
      interestThisMonth: round(sum(open.map(l => l.p * l.r / 1200))),
      emiToIncome: income ? report.emi / income : null,
      loans: state.loans.map(l => ({name: l.n, outstanding: l.p, rate: l.r, emi: l.e, dueDay: l.day ?? null,
        closed: !!l.closed, ...(l.p > 0 ? repay([l], 0, () => 0) : {months: null, interest: null})})),
      strategies: strategies(state.loans, extra)
    };
  }

  // Effect of one more loan on disposable income. Nothing is saved.
  function impact(report, amount, rate, months) {
    if (!(amount > 0 && rate >= 0 && months >= 1)) throw new Error('Enter the loan amount, rate and number of months');
    const emi = round(emiOf(amount, rate, months));
    const {inc, left} = report.averages;
    return {emi, interest: round(emi * months - amount), before: round(left), after: round(left - emi),
      emiToIncome: inc ? (report.emi + emi) / inc : null};
  }

  return {key, linked, paidIn, isPaid, emiOf, add, update, remove, pay, unpay, repay, strategies, analyze, impact};
})();

if (typeof module !== 'undefined') module.exports = Debt;
