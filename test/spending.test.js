const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const Finance = require('../finance');
const Lending = require('../lending');
const Debt = require('../debt');

function spots(tx) {
  const S = {...Finance.empty(), tx};
  const context = vm.createContext({S, Finance, Lending, sum: a => a.reduce((x, y) => x + y, 0),
    monthly: () => Finance.summarize(S, '2026-12-31').months, money: v => '₹' + v, esc: String,
    ymd: () => '2026-12-31', formatMonth: m => m});
  vm.runInContext(readFileSync(join(__dirname, '..', 'spending.js'), 'utf8'), context);
  return vm.runInContext('blindSpots()', context).join('\n');
}
const tx = (d, n, a, c) => ({d, n, a, c});

test('finds duplicates, a price rise and a new category', () => {
  const text = spots([
    tx('2026-11-08', 'Netflix', -499, 'Subscriptions'),
    tx('2026-12-08', 'Netflix', -649, 'Subscriptions'),
    tx('2026-12-22', 'Amazon', -2500, 'Shopping'),
    tx('2026-12-22', 'amazon', -2500, 'Shopping')
  ]);
  assert.match(text, /Netflix changed from ₹499 to ₹649/);
  assert.match(text, /appears 2 times/);
  assert.match(text, /New spending in Shopping/);
});

test('a bill that varies every month is not reported as a price change', () => {
  const text = spots([10, 11, 12].map((m, i) => tx(`2026-${m}-15`, 'Electricity bill', -1400 - i * 90, 'Bills')));
  assert.doesNotMatch(text, /changed from/);
});

test('spending alerts ignore detected and manually classified transfers', () => {
  const normal = tx('2026-11-01', 'Sam', -500, 'Bills');
  const personal = tx('2026-12-01', 'Sam', -1500, 'Bills');
  assert.equal(spots([normal, {...personal, note:'Lend'},
    {...personal, transfer:{kind:'Repaid',person:'Sam'}}]), '');
});

test('deleting a marked EMI payment puts the loan back', () => {
  const s = Finance.empty();
  Debt.add(s, {n: 'Car loan', p: 1000, r: 12, e: 1100, day: 5});
  Debt.pay(s, 0, '2026-12-05');
  assert.equal(s.loans[0].closed, true);
  Debt.unpay(s, s.tx[0]);
  assert.equal(s.loans[0].p, 1000);
  assert.equal(s.loans[0].closed, false);
  assert.equal(s.loans[0].history.length, 0);
  assert.equal(s.rec.length, 1);
});
