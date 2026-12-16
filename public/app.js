/* BBA Local demo — no CDN, no UI dependencies, no Superset network calls. */
'use strict';
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const number = v => v == null ? '—' : new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(v);
const pct = v => v == null ? '—' : `${number(v)}%`;
const metrics = { qty_orders_delivered:'Доставлено',qty_orders_declined:'Отменено',share_not_in_slot_all:'Вне слота · proxy',avg_check_rub:'Средний чек',revenue_rub:'Выручка' };
const state={shop:'7745',date:'',data:null,comparison:null,selectedZone:null,editing:false,activeView:'overview',working:false};
let toastTimer;
function toast(msg,isError=false){const el=$('toast');el.textContent=msg;el.classList.toggle('error',isError);el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),3800)}
async function api(path,method='GET',payload){
  const res=await fetch(path,{method,headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify(payload):undefined,cache:'no-store'});
  let parsed;try{parsed=await res.json()}catch{throw new Error(`HTTP ${res.status}: неверный JSON`)}
  if(!res.ok||!parsed.ok)throw new Error(parsed.message||parsed.code||`HTTP ${res.status}`);
  return parsed;
}
function activeZone(){return state.data?.zones.find(z=>z.id===state.selectedZone)||state.data?.zones[0]||null}
function navigate(view){
  const titles={overview:['Операционная диагностика','План, выход курьеров и качество доставки по микрозонам.'],zones:['Микрозонирование','Схематические зоны, показатели и редактирование контуров.'],slots:['Выход курьеров по слотам','Покрытие спроса, план смен и фактический выход.'],benchmarks:['Сравнение с эталонами','Пять ДС в одном контракте — достоверность прежде рейтинга.'],imports:['Источники данных','Локальный импорт DDS и darkStore без доступа к Superset.']};
  state.activeView=view;state.editing=false;
  document.querySelectorAll('.view').forEach(el=>el.classList.toggle('visible',el.id===`view-${view}`));
  document.querySelectorAll('.nav-item').forEach(el=>el.classList.toggle('active',el.dataset.view===view));
  $('page-title').textContent=titles[view][0];$('current-section').textContent=titles[view][0];$('page-description').textContent=titles[view][1];
  $('toggle-edit').textContent='✎ Редактировать';
  if(view==='zones')renderZones();if(view==='slots')renderSlots();if(view==='benchmarks')renderBenchmarks();if(view==='imports')showImportExample();
}
function kpi(title,value,sub,badge,color,warning=false){return `<article class="kpi" style="--kpi-color:${color}"><div class="k-label">${esc(title)}</div><div class="number">${esc(value)}</div><div class="meta">${esc(sub)}</div><div class="mini-badge ${warning?'warn':''}">${esc(badge)}</div></article>`}
function renderKpis(){const d=state.data,t=d.total;const demo=d.provenance==='DEMO_SYNTHETIC';$('kpis').innerHTML=[
  kpi('Заказов доставлено',number(t.ordersDelivered),'Сумма доставок в слотах','СЛОТОВАЯ МОДЕЛЬ','#4D7DEF'),
  kpi('Курьеров вышло',`${number(t.couriersActual)} / ${number(t.couriersPlanned)}`,'Сумма выходов по слотам, не люди','СМЕНЫ ЗА ИНТЕРВАЛЫ','#25A88F'),
  kpi('Выход / план',pct(d.attendancePct),'Вышло курьеров к запланированным',d.attendancePct<90?'ТРЕБУЕТ ПРОВЕРКИ':'СЦЕНАРИЙ','#E5A244',d.attendancePct<90),
  kpi('Доставка вовремя',pct(d.onTimePct),'Вовремя / доставлено','НЕ РАВНО OUTSIDE-SLOT PROXY','#916BCB',true)
].join('');
  $('global-notice').innerHTML=`<strong>${demo?'Демонстрационные данные':d.provenance==='OPERATOR_IMPORT'?'Операторский импорт': 'Сценарные / смешанные данные'}</strong><span>${demo?'Все цифры, контуры зон и смены сгенерированы для показа. Реальный источник не подключён.':'Не смешивайте показатели сценарных слотов с импортированными дневными фактами: они имеют разное происхождение.'}</span>`;
}
function renderAlerts(){const alerts=state.data.alerts;
  $('alerts-count').textContent=`${alerts.length} сигнала`;
  $('alerts').innerHTML=alerts.length?alerts.slice(0,6).map(a=>`<div class="alert ${esc(a.severity)}"><span class="alert-ico">${a.severity==='high'?'!':a.severity==='medium'?'◷':'i'}</span><div><strong>${esc(a.title)}</strong><p>${esc(a.detail)}</p></div></div>`).join(''):'<p class="hint">Сигналов нет для доступных данных.</p>';
}
function renderSlotBars(){const rows=state.data.bySlot;const max=Math.max(1,...rows.map(r=>r.ordersPlanned));
  $('overview-slot-bars').innerHTML=`<div class="hint" style="margin-bottom:13px">Синий — план заказов · зелёный — доставлено</div>`+rows.map(r=>`<div class="slot-row"><span class="slot-time">${esc(r.label)}</span><div class="track"><div class="bar" style="width:${100*r.ordersPlanned/max}%"></div><div class="bar actual" style="width:${100*r.ordersDelivered/max}%"></div></div><div class="slot-val">${number(r.ordersDelivered)} <small>из ${number(r.ordersPlanned)}</small></div></div>`).join('');
}
function renderDaily(){const facts=state.data.dailyFacts.filter(x=>x.provenance!=='DEMO_SYNTHETIC');
  $('daily-facts').innerHTML=facts.length?facts.map(f=>`<div class="fact"><small>${esc(metrics[f.metric]??f.metric)}</small><strong>${number(f.value)}</strong><em>${esc(f.unit)} · ${esc(f.semanticsStatus)}</em></div>`).join(''):'<div class="hint" style="grid-column:1/-1;padding:13px">Реальных импортированных фактов на выбранную дату нет. Сценарий слотов не подменяет источник. Перейдите к импорту, чтобы загрузить DDS CSV или darkStore JSON.</div>';
}
function mapSvg(zones,editable){
  const shapes=[];
  for(let i=8;i<100;i+=12){shapes.push(`<line class="gridline" x1="${i}" y1="0" x2="${i}" y2="100"/><line class="gridline" x1="0" y1="${i}" x2="100" y2="${i}"/>`)}
  const paths=zones.map(z=>{
    const coords=z.points.map(p=>p.join(',')).join(' ');
    const center=z.points.reduce((acc,p)=>[acc[0]+p[0],acc[1]+p[1]],[0,0]).map(n=>n/z.points.length);
    const chosen=state.selectedZone===z.id;
    const handles=editable&&chosen?z.points.map((p,i)=>`<circle class="handle" cx="${p[0]}" cy="${p[1]}" r="1.7" data-zone="${esc(z.id)}" data-point="${i}"/>`).join(''):'';
    return `<g><polygon data-zone="${esc(z.id)}" class="${chosen?'selected':''}" fill="${esc(z.color)}" fill-opacity="${chosen?'.63':'.43'}" points="${coords}"/><text x="${center[0]}" y="${center[1]}">${esc(z.name)}</text>${handles}</g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="Схематические зоны, не географическая карта">${shapes.join('')}<path class="outline" d="M 4 5 L 96 5 L 96 96 L 4 96 Z"/>${paths}<circle cx="51" cy="50" r="2" fill="#1F385B"/><circle cx="51" cy="50" r=".8" fill="white"/></svg>`;
}
function wireMap(containerId,editable){
  const root=$(containerId);root.innerHTML=mapSvg(state.data.zones,editable);
  root.querySelectorAll('polygon[data-zone]').forEach(p=>p.addEventListener('click',()=>{
    state.selectedZone=p.dataset.zone;
    if(state.activeView==='zones')renderZones();else{navigate('zones');renderZones()}
  }));
  if(editable)wireDrag(root);
}
function eventPoint(svg,event){
  const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;
  const matrix=svg.getScreenCTM();if(!matrix)return null;
  const q=p.matrixTransform(matrix.inverse());return [Math.max(0,Math.min(100,Math.round(q.x*10)/10)),Math.max(0,Math.min(100,Math.round(q.y*10)/10))];
}
function wireDrag(root){
  const svg=root.querySelector('svg');let moving=null;
  root.querySelectorAll('.handle').forEach(h=>{
    h.addEventListener('pointerdown',e=>{moving={id:h.dataset.zone,index:Number(h.dataset.point),target:h};h.setPointerCapture(e.pointerId);e.preventDefault()});
    h.addEventListener('pointermove',e=>{if(!moving||moving.target!==h)return;const pos=eventPoint(svg,e);if(!pos)return;const z=activeZone();if(!z||z.id!==moving.id)return;z.points[moving.index]=pos;const polygon=root.querySelector('polygon.selected');polygon.setAttribute('points',z.points.map(p=>p.join(',')).join(' '));h.setAttribute('cx',pos[0]);h.setAttribute('cy',pos[1]);});
    h.addEventListener('pointerup',()=>{moving=null;toast('Контур изменён локально. Нажмите «Сохранить зону», чтобы записать SQLite.')});
    h.addEventListener('pointercancel',()=>moving=null);
  });
}
function renderMap(){wireMap('overview-map',false)}
function renderZones(){if(!state.data)return;if(!activeZone())return;
  wireMap('editor-map',state.editing);
  const z=activeZone(),s=state.data.byZone.find(x=>x.id===z.id);
  $('selected-zone-title').textContent=z.name;
  $('zone-name').value=z.name;
  $('zone-help').textContent=state.editing?'Перетащите белые вершины выбранного контура. После правок нажмите «Сохранить зону». Контуры остаются схематическими.':'Нажмите на зону для выбора. Чтобы менять точки, включите редактирование.';
  $('zone-detail').innerHTML=s?[
    ['Доставлено заказов',number(s.ordersDelivered)],
    ['Курьеров план / факт',`${number(s.couriersPlanned)} / ${number(s.couriersActual)}`],
    ['Выход по слотам',pct(s.attendancePct)],
    ['Доставка вовремя',pct(s.onTimePct)],
    ['Дефицит смен по интервалам',number(s.shortfall)]
  ].map(([label,val])=>`<div class="zone-stat"><span>${esc(label)}</span><strong>${esc(val)}</strong></div>`).join(''):'<p class="hint">Данных по зоне ещё нет</p>';
  $('zone-comparison').innerHTML=`<table><thead><tr><th>Зона</th><th>Заказов</th><th>Курьеров план</th><th>Вышло</th><th>Дефицит</th><th>Выход</th><th>Вовремя</th></tr></thead><tbody>${state.data.byZone.map(r=>`<tr class="clickable" data-zone="${esc(r.id)}"><td><span class="small-dot" style="background:${esc(r.color)}"></span>${esc(r.name)}</td><td class="val">${number(r.ordersDelivered)}</td><td>${number(r.couriersPlanned)}</td><td>${number(r.couriersActual)}</td><td class="${r.shortfall>0?'bad':'good'}">${number(r.shortfall)}</td><td class="${r.attendancePct<90?'bad':'good'}">${pct(r.attendancePct)}</td><td class="${r.onTimePct<90?'warn-text':'good'}">${pct(r.onTimePct)}</td></tr>`).join('')}</tbody></table>`;
  $('zone-comparison').querySelectorAll('tr[data-zone]').forEach(row=>row.addEventListener('click',()=>{state.selectedZone=row.dataset.zone;renderZones()}));
}
function renderSlots(){const d=state.data;if(!d)return;
  $('slot-table').innerHTML=`<table><thead><tr><th>Интервал</th><th>Курьеры план</th><th>Курьеры вышли</th><th>Дефицит*</th><th>Выход %</th><th>Заказы план</th><th>Доставлено</th><th>Вовремя %</th></tr></thead><tbody>${d.bySlot.map(r=>`<tr class="clickable" data-slot="${esc(r.id)}"><td class="val">${esc(r.label)}</td><td>${number(r.couriersPlanned)}</td><td>${number(r.couriersActual)}</td><td class="${r.shortfall>0?'bad':'good'}">${number(r.shortfall)}</td><td class="${r.attendancePct<90?'bad':'good'}">${pct(r.attendancePct)}</td><td>${number(r.ordersPlanned)}</td><td class="val">${number(r.ordersDelivered)}</td><td class="${r.onTimePct<90?'warn-text':'good'}">${pct(r.onTimePct)}</td></tr>`).join('')}</tbody></table>`;
  $('slot-zone').innerHTML=d.zones.map(z=>`<option value="${esc(z.id)}">${esc(z.name)}</option>`).join('');
  $('slot-select').innerHTML=d.slots.map(s=>`<option value="${esc(s.id)}">${esc(s.label)}</option>`).join('');
  if(state.selectedZone && d.zones.some(z=>z.id===state.selectedZone)) $('slot-zone').value=state.selectedZone;
  const selectedSlot=d.slots.find(s=>s.id===$('slot-select').value)?.id;
  fillSlotForm(selectedSlot);
  $('slot-table').querySelectorAll('tr[data-slot]').forEach(tr=>tr.addEventListener('click',()=>{ $('slot-select').value=tr.dataset.slot;fillSlotForm(tr.dataset.slot);$('slot-form').scrollIntoView({behavior:'smooth',block:'center'})}));
}
function fillSlotForm(slotId){const form=$('slot-form');if(!form||!state.data)return;
  const zoneId=$('slot-zone').value;
  const slot=slotId || $('slot-select').value;
  const row=state.data.rows.find(x=>x.zoneId===zoneId&&x.slotId===slot);
  ['couriersPlanned','couriersActual','ordersPlanned','ordersDelivered','ordersOnTime'].forEach(key=>{form.elements[key].value=row?.[key]??0});
}
function renderBenchmarks(){const b=state.comparison;if(!b)return;
  const avg=b.benchmarkAverage;
  $('benchmark-summary').innerHTML=`<div class="bench-summary"><strong>${b.baselineReady?'Среднее четырёх эталонов: '+number(avg)+' заказов':'Сравнение не подтверждено'}</strong><span>${esc(b.note)}${b.baselineReady?` · Отклонение пилота: ${b.differencePct>0?'+':''}${pct(b.differencePct)}`:''} · Реальная верификация: ${b.verifiedRealComparison?'ДА':'НЕТ'}</span></div>`;
  $('bench-cards').innerHTML=b.rows.filter(r=>r.kind==='benchmark').map(r=>`<article class="bench-card"><small>BENCHMARK / ${esc(r.shopNo)}</small><h3>ДС ${esc(r.shopNo)}</h3><small>${esc(r.title)}</small><div class="bench-value">${r.delivered==null?'—':number(r.delivered)}</div><small>выполненных за ${esc(b.date)}</small><br/><span class="bench-status">${esc(r.deliveredOrigin??'NOT_CHECKED')}</span></article>`).join('');
}
const examples={
  darkstore:`<p><b>darkStore</b>: файл, который выдаёт <code>ds_snapshot.cjs</code> или Chrome MV3 Bridge. Показатели не заменяют курьерские слоты.</p><code>{"snapshot":{"shopno":"7745","date":"2026-12-15","orders_per_day":1200,"qty_orders_declined":25,"share_not_in_slot_pct":12.5}}</code>`,
  dds:`<p><b>DDS</b>: точная схема <code>canonical_daily_delivered_orders.csv</code>. Импортируется только <code>qty_orders_delivered</code> со статусом PROVISIONAL.</p><code>date,shop_no,metric,value,source_slice_id,source_dataset_id,source_run_id,quality_status<br/>2026-12-15,7745,qty_orders_delivered,1200,20624,3035,run-1,PASS</code>`,
  slots:`<p><b>Выход курьеров</b>: файл CSV по зоне и интервалу. Импорт помечается OPERATOR_IMPORT. Данные не запрашиваются у Superset.</p><code>date,shop_no,zone_id,slot_id,couriers_planned,couriers_actual,orders_planned,orders_delivered,orders_on_time<br/>2026-12-15,7745,7745:Z1,08-10,7,6,110,100,92</code>`
};
function showImportExample(){$('import-example').innerHTML=examples[$('import-type').value]}
function display(){if(!state.data)return;renderKpis();renderAlerts();renderSlotBars();renderMap();renderDaily();if(state.activeView==='zones')renderZones();if(state.activeView==='slots')renderSlots();if(state.activeView==='benchmarks')renderBenchmarks();$('status').textContent=`${state.data.shopNo} · ${state.date} · ${state.data.provenance}`}
async function load(){
  if(state.working)return;
  state.working=true;$('reload').disabled=true;
  try{
    const query=`shop=${encodeURIComponent(state.shop)}&date=${encodeURIComponent(state.date)}`;
    const [a,b]=await Promise.all([api(`/api/diagnostics?${query}`),api(`/api/benchmarks?${query}`)]);
    state.data=a.data;state.comparison=b.data;
    if(!state.selectedZone||!state.data.zones.some(z=>z.id===state.selectedZone))state.selectedZone=state.data.zones[0]?.id||null;
    display();
  }catch(e){toast(e.message,true);$('status').textContent='ОШИБКА ЗАГРУЗКИ'}finally{state.working=false;$('reload').disabled=false}
}
async function boot(){
  const d=new Date();d.setUTCDate(d.getUTCDate()-1);state.date=d.toISOString().slice(0,10);
  $('date-input').value=state.date;
  try {const response=await api('/api/shops');$('shop-select').innerHTML=response.shops.map(s=>`<option value="${esc(s.shopNo)}">${esc(s.title)}</option>`).join('');$('shop-select').value=state.shop;}catch(e){toast(e.message,true)}
  document.querySelectorAll('[data-view]').forEach(el=>el.addEventListener('click',()=>navigate(el.dataset.view)));
  document.querySelectorAll('[data-goto]').forEach(el=>el.addEventListener('click',()=>navigate(el.dataset.goto)));
  $('shop-select').addEventListener('change',()=>{state.shop=$('shop-select').value;state.selectedZone=null;load()});
  $('date-input').addEventListener('change',()=>{state.date=$('date-input').value;load()});
  $('reload').addEventListener('click',load);
  $('toggle-edit').addEventListener('click',()=>{state.editing=!state.editing;$('toggle-edit').textContent=state.editing?'Готово':'✎ Редактировать';renderZones()});
  $('save-zone').addEventListener('click',async()=>{
    const z=activeZone();if(!z)return;
    try{await api('/api/zone','PUT',{id:z.id,shopNo:state.shop,name:$('zone-name').value,color:z.color,points:z.points});toast('Контур и название сохранены в SQLite');await load()}catch(e){toast(e.message,true)}
  });
  $('slot-zone').addEventListener('change',()=>fillSlotForm());$('slot-select').addEventListener('change',()=>fillSlotForm());
  $('slot-form').addEventListener('submit',async e=>{
    e.preventDefault();const f=e.currentTarget;
    const fields=['couriersPlanned','couriersActual','ordersPlanned','ordersDelivered','ordersOnTime'];
    const input={shopNo:state.shop,date:state.date,zoneId:f.elements.zoneId.value,slotId:f.elements.slotId.value};
    fields.forEach(key=>input[key]=Number(f.elements[key].value));
    try{await api('/api/slot','PUT',input);toast('Сценарий слота сохранён. Источник: SCENARIO_EDITED');await load()}catch(err){toast(err.message,true)}
  });
  $('import-type').addEventListener('change',showImportExample);
  $('import-file').addEventListener('change',()=>{$('file-name').textContent=$('import-file').files?.[0]?.name||'Файл не выбран'});
  $('run-import').addEventListener('click',async()=>{
    const file=$('import-file').files?.[0];if(!file)return toast('Выберите JSON или CSV',true);
    if(file.size>5_000_000)return toast('Файл больше 5 МБ',true);
    $('run-import').disabled=true;
    try{const endpoint=$('import-type').value;const res=await api(`/api/import/${endpoint}`,'POST',{text:await file.text(),source:file.name});
      $('import-response').textContent=JSON.stringify(res.result,null,2);toast(`Импорт: ${res.result.status}, строк ${res.result.added}`);await load();
    }catch(e){$('import-response').textContent=`ОШИБКА: ${e.message}`;toast(e.message,true)}finally{$('run-import').disabled=false}
  });
  showImportExample();await load();
}
boot();
