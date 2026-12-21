/* Superset is accessed only through the local BBA server. */
'use strict';
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const number = v => v == null ? '—' : new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(v);
const metrics = {qty_not_in_slot_all:'Вне слота',sum_with_bonuses:'Сумма с бонусами',sum_without_bonuses:'Сумма без бонусов',avg_check:'Средний чек',avg_collection:'Среднее время сборки',avg_delivery:'Среднее время доставки',avg_distance:'Среднее расстояние',qty_couriers:'Уникальные курьеры',avg_qty_delivered_per_1_courier:'Доставок на курьера', qty_orders_delivered:'Доставлено',qty_orders_declined:'Отменено',share_not_in_slot_all:'Вне слота · proxy',avg_check_rub:'Средний чек',revenue_rub:'Выручка' };
let toastTimer;
function toast(msg,isError=false){const el=$('toast');el.textContent=msg;el.classList.toggle('error',isError);el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),3800)}
async function api(path,method='GET',payload){
  const res=await fetch(path,{method,headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify(payload):undefined,cache:'no-store'});
  let parsed;try{parsed=await res.json()}catch{throw new Error(`HTTP ${res.status}: неверный JSON`)}
  if(!res.ok||!parsed.ok)throw new Error(parsed.message||parsed.code||`HTTP ${res.status}`);
  return parsed;
}
let statusTimer;
async function showConnection(check=false){
  clearTimeout(statusTimer);
  const badge=$('superset'), details=$('superset-details'), button=$('check-superset');
  button.disabled=true;
  badge.dataset.state='pending';
  badge.textContent='Superset · проверка…';
  details.textContent='';
  try{
    const {connection:c}=await api('/api/superset',check?'POST':'GET',check?{}:undefined);
    const stages={storage:'SQLite',login:'Вход',dataset:'Метаданные',schema:'Схема',csrf:'CSRF',chart:'Агрегаты',config:'Конфигурация'};
    const status=c?.http[c.stage];
    const label=!c?'не проверен':c.ok?'доступен':c.stage==='config'?'нет настроек':status>=300?'HTTP '+status:'ошибка';
    badge.textContent='Superset · '+label;
    badge.dataset.state=!c?'idle':c.ok?'online':'failed';
    if(!c) return;
    const expire=()=>{
      badge.dataset.state='idle';
      badge.textContent='Superset · обновить';
    };
    const remaining=c.checkedAt+60000-Date.now();
    if(remaining>0) statusTimer=setTimeout(expire,remaining);
    else expire();
    const lines=['Последняя проверка · '+new Date(c.checkedAt).toLocaleString('ru-RU')];
    if(!c.ok) lines.push(stages[c.stage]+' · '+label);
    if(c.ok && c.partial) lines.push('Проверены только магазины с неполными данными');
    if(c.ok && !c.partial) lines.push(c.day+' · магазины с данными ('+c.found.length+'/5) · '+(c.found.join(', ')||'нет'));
    if(c.ok && !c.partial && c.found.length<5) lines.push('Без строк за день · '+[7745,6028,8958,8471,9493].filter(id=>!c.found.includes(id)).join(', '));
    if(c.columns.length) lines.push('Поля · '+c.columns.join(', '));
    if(c.metrics.length) lines.push('Метрики в каталоге · '+c.metrics.join(', '));
    details.textContent=lines.join('\n');
  }catch{
    badge.textContent='Superset · нет статуса';
    details.textContent='Не удалось получить статус от BBA.';
  }finally{button.disabled=false}
}
const sections={
  pilot:['Зоны пилота','Контуры доставки и расчётные микрозоны выбранной точки и эталонов.'],
  consol:['Консолидация','Дневные показатели и доступные эталоны.'],
  grid:['Карта спроса · ДС 7745','Пилот Geoheat · 1 км² вокруг даркстора · 25 ячеек по 200 × 200 м'],
  overview:['Операционная диагностика','Дневные показатели из Superset 3035.'],
  benchmarks:['Эталоны','Доставленные заказы за выбранную дату.'],
  geoheat:['Карта Geoheat','Расположение точек и зоны доставки по времени. Снимок на момент загрузки.'],
  imports:['Источники данных','Поля заказов, география и состав эталонов.']
};

function navigate(view){
  if(['pilot','grid'].includes(view)||['#pilot','#grid'].includes(location.hash))history.replaceState(null,'',['pilot','grid'].includes(view)?'#'+view:location.pathname+location.search);
  for(const section of document.querySelectorAll('.view')) section.classList.toggle('visible',section.id==='view-'+view);
  for(const button of document.querySelectorAll('[data-view]')) button.classList.toggle('active',button.dataset.view===view);
  $('current-section').textContent=document.querySelector('[data-view="'+view+'"]').textContent;
  $('page-title').textContent=sections[view][0];
  $('page-description').textContent=sections[view][1];
  document.querySelector('.filters').hidden=['imports','geoheat','grid','pilot'].includes(view);
  if(view==='pilot') showPilot();
  if(view==='grid') showGrid();
  if(view==='geoheat') openGeoheat($('shop-select').value||'7745');
  if(view==='imports'){showAudit();showSpatial()}
}

let revision=0;
async function load(){
  const request=++revision;
  $('consol-panel').hidden=true;
  $('daily-panel').hidden=true;
  $('daily-facts').replaceChildren();
  $('bench-cards').replaceChildren();
  const shop=$('shop-select').value,date=$('date-input').value;
  if(!date || !shop) return;
  const query=new URLSearchParams({shop,date});
  try{
    const [a,b]=await Promise.all([api('/api/diagnostics?'+query),api('/api/benchmarks?'+query)]);
    if(request!==revision) return;
    renderConsolidated(b.data,shop,date);
    const facts=a.data.dailyFacts.filter(f=>f.provenance==='SUPERSET_3035' && Number.isFinite(f.value));
    if(facts.length){
      $('daily-title').textContent='Точка '+shop+' · '+date.split('-').reverse().join('.');
      $('daily-facts').innerHTML=facts.map(f=>
        '<div class="fact"><small>'+esc(metrics[f.metric]??f.metric)+'</small><strong>'+number(f.value)+
        '</strong><em>'+esc(f.unit)+' · '+esc(f.semanticsStatus)+'</em></div>').join('');
      $('daily-panel').hidden=false;
    }
    $('bench-cards').innerHTML=b.data.rows.filter(r=>r.kind==='benchmark' && r.deliveredOrigin==='SUPERSET_3035' && Number.isFinite(r.delivered))
      .map(r=>'<article class="bench-card"><h3>Точка '+esc(r.shopNo)+'</h3><div class="bench-value">'+number(r.delivered)+
        '</div><small>Доставлено · '+esc(date)+'</small><p><button class="link" data-map="'+esc(r.shopNo)+'">На карте →</button></p></article>').join('');
  }catch(error){if(request===revision) toast(error.message,true)}
}

async function boot(){
  $('check-superset').addEventListener('click',()=>showConnection(true));
  for(const button of document.querySelectorAll('[data-view],[data-goto]')){
    button.addEventListener('click',()=>navigate(button.dataset.view||button.dataset.goto));
  }
  $('shop-select').addEventListener('change',load);
  $('date-input').addEventListener('change',load);
  $('reload').addEventListener('click',load);
  try{
    const [{shops},{day}]=await Promise.all([api('/api/shops'),api('/api/startup')]);
    for(const shop of shops) $('shop-select').add(new Option(shop.shopNo+(shop.kind==='target'?' · пилот':' · эталон'),shop.shopNo));
    $('shop-select').value='7745';
    $('date-input').value=day;
    await load();
  }catch(error){toast(error.message,true)}
  showConnection();
}
boot();
document.addEventListener('DOMContentLoaded',()=>{if(['#pilot','#grid'].includes(location.hash))navigate(location.hash.slice(1))});
window.addEventListener('hashchange',()=>{if(['#pilot','#grid'].includes(location.hash))navigate(location.hash.slice(1))});
