const test = require('node:test');
const assert = require('node:assert/strict');
const Lending = require('../lending');
const Finance = require('../finance');

function tx(d, n, a, extra) {
  return {d, n, a, c:'Food', ...extra};
}

test('scans saved text with whole words and correct directions without changing original records', () => {
  const state = {...Finance.empty(), bal:4000, tx:[
    tx('2026-01-03','UPI to Anu',-1200,{note:'LEND'}),
    tx('2026-01-04','UPI from Anu',800,{narration:'lend'}),
    tx('2026-02-01','Anu',-500,{Remarks:'RePaY'}),
    tx('2026-03-02','Anu',300,{description:'repay'}),
    tx('2026-01-01','Salary',6000),
    tx('2026-01-02','Blender',-300),
    tx('2026-01-02','Prepayment',-200)
  ]};
  const snapshot = JSON.stringify(state);
  const report = Finance.summarize(state,'2026-04-01');
  assert.deepEqual(report.lending.entries.map(e => e.kind), ['Lent','Borrowed','Repaid','Recovered']);
  assert.deepEqual([report.lending.receive,report.lending.pay,report.lending.net], [900,300,600]);
  assert.deepEqual(report.averages, {inc:6000, exp:500, left:5500});
  assert.deepEqual(report.window, ['2026-01']);
  assert.equal(report.months['2026-01'].cats.Food, 500);
  assert.deepEqual(report.health, Finance.summarize({...state,tx:state.tx.slice(4)},'2026-04-01').health);
  assert.equal(JSON.stringify(state), snapshot);
});

test('allocates partial recoveries oldest first across months without crossing people or using future loans', () => {
  const items = [
    tx('2026-04-10','UPI from Ria - Repay',150.10),
    tx('2026-03-10','UPI to Ria - Lend',-100.35),
    tx('2026-02-10','UPI to RIA - Lend',-100.15),
    tx('2026-03-10','Lend to Sam',-250),
    tx('2026-01-10','Repay from Ria',90)
  ];
  const ledger = Lending.analyze(items);
  assert.equal(ledger.receive,300.40);
  assert.deepEqual(ledger.entries.map(e => e.status), ['Unmatched','Settled','Partial','Open','Applied']);
  assert.deepEqual(ledger.entries.at(-1).matches.map(m => m.amount), [100.15,49.95]);
  items.push(tx('2026-05-02','Repay from Ria',75));
  const after = Lending.analyze(items);
  assert.equal(after.entries.at(-1).unmatched,24.6);
  assert.equal(after.receive,250);
  assert.equal(after.pay,0);
});

test('conflicting keywords and missing names stay unresolved and never settle each other', () => {
  const transactions = [tx('2026-01-01','Lend',-300,{remarks:'school fees'}),
    tx('2026-01-02','Repay',300,{remarks:'school fees'}),
    tx('2026-01-01','Lend Pat',-80,{note:'repay'})];
  const ledger = Lending.analyze(transactions);
  assert.ok(ledger.entries.every(e => e.review));
  assert.equal(ledger.receive,300);
  assert.equal(ledger.entries.at(-1).unmatched,300);
  assert.equal(Finance.summarize({...Finance.empty(), tx:transactions},'2026-02-01').health.score,0);
});

test('rejects wrong directions and invalid due dates without relaxing legacy validation', () => {
  const transfer = {kind:'Lent',person:'Ria',due:'2026-02-02'};
  const s = {...Finance.empty(),tx:[tx('2026-01-01','Ria',-100,{transfer})]};
  assert.equal(Finance.validState(s),true);
  for (const due of ['2026-02-31','2025-12-31','tomorrow']) {
    transfer.due = due;
    assert.equal(Finance.validState(s),false);
  }
  delete transfer.due;
  transfer.kind = 'Recovered';
  assert.equal(Finance.validState(s),false);
});
