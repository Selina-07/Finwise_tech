// The Cash flow page: weekly bar chart, summary cards and payment list.
let cashDays = 90; // range: 30, 60 or 90 days
let cashView = 'balance'; // chart: 'balance' or 'flow'

const niceDate = d => shortDate(new Date(d + 'T00:00:00'));

// payments due on one date
function paymentsOn(date){
  const d = new Date(date + 'T00:00:00');
  const end = new Date(d.getFullYear(), d.getMonth()+1, 0).getDate(); // last day of month
  return S.rec.filter(r => {
    if (r.cancel) return false;
    if (d.getDate() !== Math.min(r.day, end)) return false;
    if (r.every !== 1 && d.getMonth()+1 !== r.mon) return false; // yearly: month must match
    return !Debt.isPaid(S, r, date.slice(0,7));
  }).map(r => ({date, n: r.n, a: r.a}));
}

// group the daily forecast into weeks
function weeksOf(points){
  const inc = averages().inc;
  const pays = S.tx.filter(t => t.a > 0).sort((a,b) => a.d.localeCompare(b.d));
  const payday = pays.length ? Number(pays[pays.length-1].d.slice(8)) : 1; // same rule as forecast()
  const weeks = [];
  let before = S.bal;
  points.forEach((p,i) => {
    if (i % 7 === 0) weeks.push({from: p.d, to: p.d, in: 0, out: 0, bal: 0, due: []});
    const w = weeks[weeks.length-1];
    const moneyIn = Number(p.d.slice(8)) === payday ? inc : 0;
    w.to = p.d;
    w.in += moneyIn;
    w.out += before + moneyIn - p.bal; // money that left that day
    w.bal = p.bal; // balance at week end
    w.due.push(...paymentsOn(p.d));
    before = p.bal;
  });
  return weeks;
}

function drawCashBars(weeks){
  const canvas = $('c3');
  if (!window.Chart) { // load Chart.js first, then draw again
    loadLibrary('Chart').then(() => {
      if (canvas === $('c3')) drawCashBars(weeks);
    }).catch(() => canvas.replaceWith('Connect to the internet to load this chart.'));
    return;
  }
  const lowest = Math.min(...weeks.map(w => w.bal));
  // red = below zero, orange = lowest week, purple = normal
  const colors = weeks.map(w => w.bal < 0 ? '#d75448' : w.bal === lowest ? '#ffa565' : '#7455ed');
  const sets = cashView === 'balance'
    ? [{label: 'Balance at week end', data: weeks.map(w => w.bal), backgroundColor: colors}]
    : [
        {label: 'Money in', data: weeks.map(w => Math.round(w.in)), backgroundColor: '#38c4ac'},
        {label: 'Money out', data: weeks.map(w => Math.round(w.out)), backgroundColor: '#ffa565'}
      ];
  charts.push(new Chart(canvas, {
    type: 'bar',
    data: {labels: weeks.map(w => niceDate(w.from)), datasets: sets},
    options: {
      maintainAspectRatio: false, // height comes from the box around the canvas
      interaction: {mode: 'index', intersect: false},
      elements: {bar: {borderRadius: 6}},
      plugins: {
        legend: {display: cashView === 'flow'},
        tooltip: {callbacks: {
          title: items => {
            const w = weeks[items[0].dataIndex];
            return niceDate(w.from) + ' to ' + niceDate(w.to);
          },
          label: c => c.dataset.label + ': ' + money(c.parsed.y),
          afterBody: items => weeks[items[0].dataIndex].due.map(x => x.n + ': ' + money(x.a))
        }}
      },
      scales: {
        x: {grid: {display: false}},
        y: {beginAtZero: true, ticks: {callback: v => compactMoney(v)}}
      }
    }
  }));
}

PAGES['Cash flow'] = () => {
  const f = forecast();
  const points = f.points.slice(0, cashDays);
  const weeks = weeksOf(points);
  const totalIn = sum(weeks.map(w => w.in));
  const totalOut = sum(weeks.map(w => w.out));
  const low = points.reduce((a,b) => b.bal < a.bal ? b : a); // lowest day
  const end = points[points.length-1].bal;
  const due = weeks.flatMap(w => w.due);
  const range = n => `<button class="${n === cashDays ? 'go' : ''}" onclick="cashDays=${n};render()">${n} days</button>`;
  const view = (key,label) => `<button class="${key === cashView ? 'go' : ''}" onclick="cashView='${key}';render()">${label}</button>`;

  $('main').innerHTML += `<div>${[30,60,90].map(range).join(' ')}</div>`
    + `<div class="grid">`
    + stat('Money coming in', money(Math.round(totalIn)), 'g')
    + stat('Money going out', money(Math.round(totalOut)), 'r')
    + stat('Balance after ' + cashDays + ' days', money(end), end < 0 ? 'r' : 'g')
    + stat('Lowest, on ' + niceDate(low.d), money(low.bal), low.bal < 0 ? 'r' : 'y')
    + `</div>`
    + card('Week by week', view('balance','Balance') + view('flow','Money in vs out') + '<div style="height:340px"><canvas id="c3"></canvas></div>')
    + card('Payments coming up', due.length
        ? table(['Date','Name','Amount'], due.map(x => [niceDate(x.date), esc(x.n), money(x.a)]))
        : '<p>No payments in this period.</p>')
    + card('What to watch', bullets(alerts()));
  drawCashBars(weeks);
};
