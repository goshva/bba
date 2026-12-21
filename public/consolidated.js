function renderConsolidated(data, shop, date) {
  const panel = $('consol-panel');
  const body = $('consol-body');
  $('consol-title').textContent = 'Точка ' + shop + ' · ' + date.split('-').reverse().join('.');
  const rows = data.rows.filter(row => row.deliveredOrigin === 'SUPERSET_3035' && Number.isFinite(row.delivered));
  const selected = rows.find(row => row.shopNo === shop);
  const items = [['Доставлено · ' + shop, number(selected?.delivered)],
    ['Среднее эталонов', number(data.benchmarkAverage)],
    ['Отклонение от эталонов', data.differencePct == null ? '—' : number(data.differencePct) + ' %']];
  for (const row of rows.filter(row => row.kind === 'benchmark')) {
    items.push(['Эталон ' + row.shopNo, number(row.delivered)]);
  }
  body.innerHTML = '<div class="kpis">' + items.map(([label, value]) =>
    '<div class="kpi"><small>' + esc(label) + '</small><strong>' + esc(value) + '</strong></div>').join('') + '</div>';
  panel.hidden = false;
}
