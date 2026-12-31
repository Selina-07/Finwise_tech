// Spending blind spots, shown on the Spending page and used by the Assistant.
function blindSpots() {
  const out = [];
  const months = monthly();
  const keys = Object.keys(months).sort();
  const cur = keys.pop();
  const recent = keys.slice(-3); // compare with up to three earlier months
  if (cur && recent.length) {
    for (const [c, v] of Object.entries(months[cur].cats)) {
      const usual = sum(recent.map(k => months[k].cats[c] || 0)) / recent.length;
      if (usual && v > usual * 1.3) out.push(`Unusual rise in ${c}: ${money(v)} against a usual ${money(usual)}`);
      else if (!usual && v >= 1000) out.push(`New spending in ${c}: ${money(v)}`);
    }
  }

  const same = {};
  const fixed = {};
  for (const t of S.tx.filter(t => t.a < 0 && !Lending.kind(t)).sort((a, b) => a.d.localeCompare(b.d))) {
    const name = t.n.trim().toLowerCase();
    (same[t.d + '|' + name + '|' + t.a] ??= []).push(t);
    if (/Subscriptions|EMI|Bills/.test(t.c)) (fixed[name] ??= []).push(t);
  }
  for (const list of Object.values(same)) {
    const [t] = list;
    if (list.length > 1) out.push(`Possible duplicate charge: ${t.n} ${money(-t.a)} appears ${list.length} times on ${t.d}`);
  }

  for (const list of Object.values(fixed)) {
    const [before, prev, last] = [list.at(-3), list.at(-2), list.at(-1)];
    if (!prev) continue;
    if (last.d.slice(0, 7) === prev.d.slice(0, 7)) {
      if (last.d !== prev.d) out.push(`${last.n} was charged more than once in ${formatMonth(last.d.slice(0, 7))}`);
    } else if (Math.abs(last.a - prev.a) > 1 && (!before || Math.abs(before.a - prev.a) <= 1)) {
      // Only a price that was steady and then moved, so changing bills are not flagged every month.
      out.push(`${last.n} changed from ${money(-prev.a)} to ${money(-last.a)}`);
    }
  }

  for (const r of S.rec.filter(r => !r.cancel && !r.used)) {
    out.push(`You marked ${r.n} as unused. Cancelling saves ${money(Finance.annualCost(r, ymd(new Date())))} over the next year`);
  }
  return out.map(esc);
}
