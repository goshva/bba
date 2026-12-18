'use strict';
const demandPalette=['#e3f4f2','#a3e0d6','#59c4bc','#148692','#075a72'];
function demandMap(g){
  const [sw,se,ne]=g.areas[0].ring;
  const xy=([x,y])=>[500*(x-sw[0])/(se[0]-sw[0]),500*(ne[1]-y)/(ne[1]-sw[1])];
  const cells=g.areas.slice(1);
  const max=Math.max(1,...cells.map(a=>g.samples[a.id]?.orders||0));
  const svg=['<svg viewBox="-25 -28 540 545" aria-label="Спрос в ячейках, север сверху">',
    '<defs><pattern id="g-missing" width="9" height="9" patternUnits="userSpaceOnUse"><rect width="9" height="9" fill="#f3f5f8"/><path d="M0 9L9 0" stroke="#d4dce6"/></pattern>',
    '<clipPath id="g-extent"><rect width="500" height="500"/></clipPath></defs>'];
  for(let i=0;i<5;i++){
    svg.push('<text x="'+(50+i*100)+'" y="-9">'+(i+1)+'</text><text x="-14" y="'+(55+i*100)+'">'+'ABCDE'[i]+'</text>');
  }
  const labels=[];
  const divider=[];
  for(const area of cells){
    const sample=g.samples[area.id];
    const [x,y]=xy(area.ring[3]);
    const bin=sample?Math.min(4,Math.floor(5*sample.orders/max)):-1;
    const color=sample?demandPalette[bin]:'url(#g-missing)';
    svg.push('<rect x="'+x+'" y="'+y+'" width="100" height="100" fill="'+color+'" stroke="#fff" stroke-width="2"/>');
    if(g.plan){
      const zone=g.plan.parts.findIndex(p=>p.cells.includes(area.id));
      const part=g.plan.parts[zone];
      const via=part.via.includes(area.id);
      svg.push('<g class="micro-layer"><rect x="'+x+'" y="'+y+'" width="100" height="100" fill="'+(zone?'#ffdda0':'#a0e3de')+'" fill-opacity="'+(sample?1:.42)+'" stroke="white" stroke-width="2"/>'+
        (via?'<text x="'+(x+50)+'" y="'+(y+57)+'" fill="#733611" font-size="21">'+area.id+' ?</text>':'')+'</g>');
      const i=cells.indexOf(area);
      if(i%5<4&&!part.cells.includes(cells[i+1].id))divider.push('M'+(x+100)+' '+y+'v100');
      if(i<20&&!part.cells.includes(cells[i+5].id))divider.push('M'+x+' '+(y+100)+'h100');
    }
    const title=area.id+' · '+(sample?number(sample.orders)+' заказов · '+number(sample.minutes)+' мин':'нет данных');
    const text=sample?'<text class="g-value" y="39" x="50">'+number(sample.orders)+'</text>'+
      (sample.minutes==null?'':'<text class="g-time" x="50" y="74">'+number(sample.minutes)+' мин</text>'):'';
    labels.push('<g transform="translate('+x+' '+y+')" class="g-cell '+(bin>=3?'g-dark':'')+'" role="button" aria-label="'+esc(title)+'" tabindex="0" data-cell="'+area.id+'"><title>'+esc(title)+'</title><rect x="3" y="3" width="94" height="94" rx="5" fill="transparent"/>'+text+'</g>');
  }
  svg.push('<g id="g-boundaries" clip-path="url(#g-extent)">');
  for(const z of g.zones){
    const shade=geoColors[z.minutes]||'#27365e';
    svg.push('<g data-zone="'+z.minutes+'">');
    for(const poly of z.polygons){
      const path=poly.map(r=>'M'+r.map(p=>xy(p).map(v=>v.toFixed(2)).join(',')).join('L')+'Z').join('');
      svg.push('<path d="'+path+'" stroke="#fff" stroke-width="4" fill="none"/><path d="'+path+'" stroke="'+shade+'" stroke-width="2" fill="none"/>');
    }
    svg.push('</g>');
  }
  svg.push('</g>','<path class="micro-layer" d="'+divider.join('')+'" stroke="#112c49" stroke-width="5" stroke-linecap="round" fill="none"/>',...labels,'<circle cx="250" cy="250" r="5" stroke="white" fill="#17243c" stroke-width="2" pointer-events="none"/></svg>');
  return svg.join('');
}

async function showGrid(day){
  const root=$('grid-body');
  try{
    const {grid:g}=await api('/api/grid'+(typeof day==='string'?'?day='+encodeURIComponent(day):''));
    root.replaceChildren();
    if(!g?.samples.total){root.textContent='Снимка спроса пока нет. Выполните bun run demand.';return;}
    const s=g.summary,t=g.samples.total;
    const metric=(name,value)=>'<div><small>'+esc(name)+'</small><b>'+esc(value)+'</b></div>';
    const minutes=n=>n==null?'—':n.toLocaleString('ru-RU',{maximumFractionDigits:2})+' мин';
    const missing=g.requests.filter(r=>r.status===404).map(r=>r.id);
    const plan=g.plan,ops=g.operations,ev=ops?.evidence||g.standalone;
    function readiness(i){
      if(!ops)return '';
      const b=ops.parts[i].blockers;
      return b.length?'<span class="op-status">Пилот заблокирован</span><p class="hint">'+esc(b.join('. '))+'</p>':
        '<span class="op-status review">К проверке супервайзером</span>';
    }
    const report=plan?'<article class="card micro-layer"><div class="card-kicker">ПРОЕКТ · '+plan.candidates+' ВАРИАНТОВ ПО ОБЪЁМУ</div>'+
      plan.parts.map((p,i)=>'<div class="micro-summary"><h2>Зона '+(i+1)+' · '+p.orders+' заказов</h2>'+readiness(i)+'<div class="g-kpi">'+
        metric('Среднее за день',minutes(p.minutes))+metric('Курьеры · 12 ч',p.couriers)+
        metric('Заказов на курьера',number(p.orders/p.couriers))+metric('Загрузка',number(p.load)+' %')+'</div>'+
        '<p class="hint">Ячеек на границах SLA с данными · '+p.boundary.length+'.</p></div>').join('')+
      '<p class="hint">План по 50 заказов за смену с загрузкой до 95%. Проверка ходок и эталоны под картой.</p></article>':'';
    const zoneButtons=g.zones.map(z=>z.minutes).filter((m,i,a)=>a.indexOf(m)===i).map(m=>
      '<label style="border-color:'+geoColors[m]+'"><input type="checkbox" checked value="'+m+'"> '+m+' мин</label>').join('');
    root.classList.toggle('micro-active',!!plan);
    root.classList.remove('show-evidence','show-standalone');
    root.innerHTML=(plan?'<div class="micro-toggle"><button aria-pressed="true">Микрозоны</button><button aria-pressed="false">Плотность</button>'+(ops?.evidence?'<button aria-pressed="false">Эталоны и опоздания</button>':'')+'</div>':'')+
      '<div class="grid-report"><div style="min-width:0"><article class="card"><div class="card-header"><div><div class="card-kicker">GEOHEAT · '+esc(g.day)+'</div><h2>Онлайн-заказы · ДС 7745</h2></div><b>С ↑</b></div>'+
      '<div class="g-zones">Зоны доставки '+zoneButtons+'</div><div id="g-map">'+demandMap(g)+'</div>'+
      '<div class="g-legend">Меньше '+demandPalette.map(c=>'<i style="background:'+c+'"></i>').join('')+' Больше</div>'+
      (plan?'<div class="micro-layer"><div class="g-legend"><i style="background:#a0e3de"></i> Зона 1 · <i style="background:#ffdda0"></i> Зона 2</div>'+
      '<p class="g-check">Общая граница · '+number(plan.dividerMeters)+' м. Участки с данными · '+plan.groups.join(' / ')+' заказов. '+(plan.parts.some(p=>p.via.length)?'Знак «?» отмечает один из вариантов соединения через пропуски. Проходимость требует проверки.':'')+'</p></div>':'')+
      '<p class="hint">В ячейке указаны заказы и среднее время доставки. Точка в центре обозначает ДС. Штриховка — нет данных. Контуры Geoheat показывают границы зон доставки.</p></article>'+operationView(ops)+'</div>'+
      '<div>'+report+'<article class="card"><div class="card-kicker">ВЫБРАННАЯ ЯЧЕЙКА</div><div id="g-focus" aria-live="polite"></div></article>'+
      '<article class="card"><h2>Проверка суммы</h2><div class="g-kpi">'+metric('Целый квадрат',number(t.orders))+metric('Сумма по '+s.loaded+' ячейкам',number(s.sum))+
      metric('Время по квадрату',minutes(t.minutes))+metric('Средневзвешенное',minutes(s.weighted))+'</div>'+
      '<p class="g-check">'+(s.difference===0?'Сумма совпадает':s.checked?'Разность · '+number(s.difference):'Сбор не завершён')+' · данные для '+s.loaded+' из 25</p>'+
      (missing.length?'<p class="hint">HTTP 404 · '+missing.join(', ')+'. Эти ячейки исключены из расчётов.</p>':'')+
      '<p class="hint">Границы Geoheat от '+new Date(g.zoneTime).toLocaleDateString('ru-RU')+'. Дата показателей · '+esc(g.day)+'.</p></article>'+
      '<article class="card"><h2>Весь ДС за день</h2><div class="g-kpi">'+metric('Geoheat · онлайн',number(t.online))+metric('Superset · доставлено',number(g.superset))+'</div>'+
      '<p class="hint">'+(g.superset!=null?'Разница (онлайн минус доставлено) · '+number(t.online-g.superset)+'. Сопоставимость показателей не подтверждена. ':'')+'Географическая разбивка Superset недоступна.</p></article>'+
      '<article class="card"><h2>Нагрузка на Geoheat</h2><div class="g-kpi">'+metric('Запросы полигонов',s.calls)+metric('Сбор с паузами',number(g.elapsed/1000)+' с')+
      metric('Средний ответ',number(s.meanMs)+' мс')+metric('95-й процентиль',number(s.p95Ms)+' мс')+'</div><p class="hint">Снимок в SQLite. Просмотр не запрашивает Geoheat.</p></article></div></div>';
    if(g.days?.length>1){
      root.insertAdjacentHTML('afterbegin','<label>Снимок <select id="grid-day">'+g.days.map(d=>'<option '+(d===g.day?'selected':'')+'>'+esc(d)+'</option>').join('')+'</select></label>');
      root.querySelector('#grid-day').onchange=e=>showGrid(e.target.value);
    }
    if(g.hex){root.querySelector('.grid-report').insertAdjacentHTML('beforebegin','<section class="hx"></section>');mountHex(root.querySelector('.hx'),g.hex)}
    if(g.hex&&typeof mountShifts==='function'){
      const box=document.createElement('section');box.className='shift8 hx';
      root.querySelector('.hx').before(box);
      mountShifts(box,g.day,async(pool,back,basis)=>(await api('/api/shifts?day='+encodeURIComponent(g.day)+'&pool='+pool+'&back='+back+'&basis='+basis)).plan);
    }
    if(g.hex&&typeof mountReview==='function'){
      const box=document.createElement('section');box.className='shift8 hx';
      root.querySelector('.hx').before(box);
      mountReview(box,g.day,async back=>(await api('/api/review?day='+encodeURIComponent(g.day)+'&back='+back)).plans);
    }
    if(g.hex&&typeof mountDispatch==='function'){
      const box=document.createElement('section');box.className='shift8 hx';
      root.querySelector('.hx').before(box);
      mountDispatch(box,async()=>(await api('/api/dispatch?day='+encodeURIComponent(g.day))).report);
    }
    if(g.hex&&typeof mountHybrid==='function'){
      const box=document.createElement('section');box.className='hx hb11';
      root.querySelector('.hx').before(box);
      mountHybrid(box,async()=>(await api('/api/hybrid?day='+encodeURIComponent(g.day))).report);
    }
    if(g.slotGrid)root.querySelector('.grid-report').insertAdjacentHTML('beforebegin',slotView(g.slotGrid,g.day));
    if(ev){
      root.insertAdjacentHTML('beforeend',benchmarkView(ev,g.day));
      if(!plan)root.classList.add('show-standalone');
    }
    const picker=root.querySelector('#slot-picker');
    if(picker)picker.onchange=()=>{
      const slot=g.slotGrid.slots[Number(picker.value)];
      root.querySelector('#slot-map').innerHTML=slotCells(slot);
    };
    const buttons=root.querySelectorAll('.micro-toggle button');
    buttons.forEach((b,i)=>b.onclick=()=>{
      root.classList.toggle('micro-active',i===0);
      root.classList.toggle('show-evidence',i===2);
      buttons.forEach(btn=>btn.setAttribute('aria-pressed',String(btn===b)));
    });
    function select(id){
      const sample=g.samples[id];
      for(const node of root.querySelectorAll('[data-cell]'))node.setAttribute('aria-pressed',String(node.dataset.cell===id));
      $('g-focus').innerHTML='<h2>'+esc(id)+' · 200 × 200 м</h2>'+
        (plan?'<p class="hint">Проект · зона '+(plan.parts.findIndex(p=>p.cells.includes(id))+1)+(plan.borders[id].length?' · границы '+plan.borders[id].join(', ')+' мин':'')+'</p>':'')+(sample?'<div class="g-kpi">'+
        metric('Заказы',number(sample.orders))+metric('Доставка',minutes(sample.minutes))+
        metric('Заказов на км²',number(sample.orders*25))+metric('Доля в квадрате',t.orders?number(100*sample.orders/t.orders)+' %':'—')+'</div>':'<p class="hint">Нет данных Geoheat</p>');
    }
    for(const n of root.querySelectorAll('[data-cell]')){
      n.onclick=()=>select(n.dataset.cell);
      n.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();select(n.dataset.cell)}};
    }
    for(const input of root.querySelectorAll('.g-zones input')){
      input.onchange=()=>{for(const zone of root.querySelectorAll('[data-zone="'+input.value+'"]'))zone.style.display=input.checked?'':'none'};
    }
    select('C3');
  }catch{root.textContent='Не удалось открыть снимок пилотной сетки.'}
}

function operationView(o){
  if(!o)return '';
  const n=v=>v==null?'—':number(v);
  const slot=h=>h==null?'Без часа':[h,h+2].map(v=>String(v).padStart(2,'0')+':00').join('–');
  const table=(headers,rows)=>'<div class="op-scroll"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const breakdown=items=>items.map(g=>g.sla+' мин · '+n(g.count)+' зак.').join(' / ');
  const card=(title,body)=>'<article class="card"><h2>'+title+'</h2>'+body+'</article>';
  const note=text=>'<p class="hint">'+esc(text)+'</p>';
  const parts=o.parts.map((p,i)=>{
    const rows=p.scenarios.map(s=>[s.pool,s.minimum,...s.cycles.map(c=>c.staff)]);
    return card('Зона '+(i+1)+' · проверка ходок',
      (p.demand?note('Спрос по SLA · '+breakdown(p.demand)):'')+
      (p.spatial.length?note('Внутри одного контура Geoheat · '+breakdown(p.spatial)):'')+
      note('Без однозначного контура · '+p.unclassified+'. Геометрия не подтверждает SLA заказа.')+
      table(['Пул','Мин. ходок','Курьеры · 40 мин','Курьеры · 75 мин'],rows)+
      note('Цикл 75 мин, пул 5 · '+p.planned+' чел. могут доставить до '+p.slowCapacity+' заказов за смену. '+
        (p.scenarios[2].cycles[1].staff>p.planned?'Планового состава не хватит при таком цикле.':'Это верхняя граница при полном пуле.'))+
      note('Минимум ходок по объёму. Два сценария на 12 ч при одном цикле для всей зоны, без перерывов и резерва. Цикл включает возврат. 40 мин дают 18 ходок, 75 мин — 9.')+
      note('SLA 20 мин · '+(o.cycle20?'цикл с возвратом '+n(o.cycle20)+' мин':'цикл с возвратом неизвестен'))+
      p.scenarios.map(s=>s.model?'<details><summary>Пул '+s.pool+' · '+s.model.trips+' ходок · пик курьеров '+n(s.model.peak)+'</summary>'+
        table(['Слот','SLA · заказы','Ходки','Курьеры'],s.model.slots.map(t=>[slot(t.hour),breakdown(t.groups),t.trips,n(t.staff)]))+'</details>':'').join('')+
      (p.comparisons.length?note('План заказов на курьера минус выработка эталона за курьеро-день · '+p.comparisons.map(c=>c.shop+' '+(c.delta>0?'+':'')+n(c.delta)).join(' / ')):''));
  }).join('');
  const store=o.profile;
  const reg=items=>items.map(x=>(x.value==null?'нет значения':x.value)+' → '+n(x.count)).join(' · ');
  return '<div class="micro-layer op-view">'+parts+(store?card('Весь ДС 7745 · Superset 3035',
    note('Регламент всего заказа → доставлено · '+reg(store.order))+
    note('Регламент доставки → доставлено · '+reg(store.delivery))+
    note('Значения регламента не сопоставлены с контурами 20 / 30 / 60 мин.')+
    table(['Начало интервала','Доставлено','Экв. курьеров'],store.slots.map(s=>[slot(s.value),n(s.count),n(s.equivalent)]))+
    note('По часу начала интервала date_supply. Оценка по средней выработке 47,5 за 12 ч при равномерной работе. Фактический выход и длительность ходок неизвестны.')):'')+
    (o.stores.length?card('ДС и эталоны · тот же день',table(['Точка','Доставлено','На курьера','Вне слота, %'],o.stores.map(s=>[s.shop,n(s.total),n(s.productivity),n(s.late)]))+
    note('Только точки с данными Superset. Вне слота — косвенный показатель. Выработка целой точки и план микрозоны различаются по охвату.')):'')+'</div>';
}

function benchmarkView(e,day){
  const n=v=>v==null?'—':v.toLocaleString('ru-RU',{maximumFractionDigits:2});
  const table=(cols,rows)=>'<div class="op-scroll"><table><thead><tr>'+cols.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const card=(title,body)=>'<article class="card"><h2>'+esc(title)+'</h2>'+body+'</article>';
  const hint=t=>'<p class="hint">'+esc(t)+'</p>';
  const pair=e.matched,r=e.rules,stores=e.stores;
  const ratio=a=>a?n(a.late)+' / '+n(a.total):'—';
  return '<section class="ev-view op-view"><div class="card-kicker">SUPERSET 3035 · GEOHEAT · '+esc(day)+'</div>'+
    (e.comparisons?card('Опоздания с весами ДС 7745',
      hint('Курьеры · совпадают час начала обещанного интервала, SLA заказа и признак slots. Вес равен числу заказов пилота. Разница в п. п. — пилот минус эталон. Положительное значение означает больше опозданий у пилота.')+
      table(['Эталон','Совпало / пилот','Покрытие, %','7745, %','Эталон, %','Δ, п. п.','Общий срез · заказов','7745, % · общий','Эталон, % · общий','Общий срез · Δ, п. п.'],
       e.comparisons.map(c=>[c.shop,c.pair?n(c.pair.volume)+' / '+n(c.baseline):c.available?'Нет совпадений':'Нет проверенных данных · '+(c.type||'тип неизвестен'),n(c.pair?.coverage),n(c.pair?.pilot),n(c.pair?.adjusted),n(c.pair?.delta),n(c.common?.volume),n(c.common?.pilot),n(c.common?.adjusted),n(c.common?.delta)]))+
      hint('Для сопоставления между точками используйте общий срез. В нём участвуют только эталоны с совпадениями. Пропуски не заменяются нулём.')+
      e.comparisons.filter(c=>c.pair).map(c=>'<details><summary>ДС '+esc(c.shop)+' · по двухчасовым слотам</summary>'+
        table(['Слот','Заказы пилота','Совпало','Покрытие, %','7745, %','Эталон, %','Δ, п. п.'],c.slots.map(({hour,base,result:v})=>[slotName(hour),n(base),n(v?.volume),n(v?.coverage),n(v?.pilot),n(v?.adjusted),n(v?.delta)]))+'</details>').join('')):'')+
    card('Когда заказы вышли за границы интервала',table(['ДС','Всего','Вне слота','Раньше','Позже','Позже, %','Позже / всего · 16–18','Сборка позже · 16–18'],
      stores.map(s=>[s.shop,n(s.all.total),n(s.all.outside),n(s.all.early),n(s.all.late),n(100*s.all.late/s.all.total),ratio(s.peak),n(s.peak?.assembly)]))+
      hint('Все каналы. Для типов 0 и 6 Superset сравнивает со слотом завершение сборки, для остальных — доставку. Время группировки — начало обещанного интервала.'))+
    card('Курьерская доставка · среднее время в минутах',table(['ДС','Заказы','Курьеры','Заказов на курьеро-день','Ожидание доставки','Доставка','Весь заказ','Задания'],
      stores.map(s=>[s.shop,n(s.courier.total),n(s.couriers),s.couriers?n(s.courier.total/s.couriers):'—',n(s.wait),n(s.delivery),n(s.duration),n(s.jobs)]))+
      hint('Успешные заказы группы «Курьеры». Уникальные задания близки по числу к заказам. Для восстановления ходок нужны связи заказов с пулом и события возврата.'))+
    (pair?card('Сравнение в одинаковые часы · регламент заказа 60 · slots = 0',
      '<p class="g-check">7745 · '+n(pair.late)+' из '+n(pair.volume)+' поздних ('+n(pair.rate)+' %). У 6028 с часовыми весами 7745 · '+n(pair.adjusted)+' %.</p>'+
      table(['Час','Позже / всего · 7745','Позже / всего · 6028','Ожидание · 7745','Ожидание · 6028','Доставка · 7745','Доставка · 6028'],
        pair.pairs.map(({hour,pilot:a,ref:b})=>[hour+':00',a.late+' / '+a.n,b.late+' / '+b.n,n(a.wait),n(b.wait),n(a.delivery),n(b.delivery)]))+
      hint('Только общие часы курьерской доставки. Стандартизованная доля 6028 учитывает объём 7745 в каждом часу. Ожидание доставки — avg_wait2. По этим данным нельзя отделить нехватку курьеров от задержки назначения или ожидания пула.')):'')+
    card('Плотность спроса и связь с контурами',table(['ДС','Заказов на км²','Контуры Geoheat','Регламент всего заказа','Значений zone_cluster'],
      stores.map(s=>[s.shop,n(s.density),s.zones?.join(' / ')||'—',s.levels.join(' / '),n(s.clusters)]))+
      hint('Онлайн-заказы в центральном квадрате 1 × 1 км за день. Контуры на '+new Date(e.geometryAt).toLocaleDateString('ru-RU')+'. Совпадение чисел не связывает заказ с полигоном.'))+
    (r?card('Правила для следующего варианта границ',
      hint('Ориентиры по медиане эталонов за один день. Требуется проверка на других датах.')+
      (r.checkQueue?hint('Ожидание выше '+n(r.wait)+' мин. До переноса границ проверить доступность курьеров, очередь и назначение в проблемный час.'):'')+
      (r.checkRoute?hint('Доставка дольше '+n(r.delivery)+' мин. Сравнить время пути и возврата для соседних ячеек. Не объединять разные SLA в одну ходку.'):'')+
      (r.refine?hint('Плотность выше '+n(r.density)+' заказов/км². Уточнить границы в плотных ячейках и проверить объём 180–220 заказов и загрузку 85–95% для каждой части.'):'')):'')+
    card('Курьеры с вручениями по часам',hint('Число уникальных курьеров по часу фактического вручения. Один курьер может попасть в несколько часов. Для выхода на смену нужны начало и конец работы.')+
      table(['Час',...stores.map(s=>s.shop)],Array.from({length:24},(_,h)=>[h+':00',...stores.map(s=>n(s.activity.find(a=>a.hour===h)?.count))]).filter(row=>row.slice(1).some(x=>x!=='—'))))+'</section>';
}
function slotName(h){return [h,h+2].map(x=>String(x).padStart(2,'0')+':00').join('–')}
function slotCells(slot){
 const peak=Math.max(1,...Object.values(slot.counts).filter(v=>v!=null));
 return Object.entries(slot.counts).map(([id,v])=>{
   const bin=v==null?-1:Math.min(4,Math.floor(5*v/peak));
   return '<div style="background:'+(bin<0?'#edf0f3':demandPalette[bin])+';color:'+(bin>=3?'white':'#153552')+'"><small>'+esc(id)+'</small><b>'+esc(v??'—')+'</b></div>';
 }).join('');
}
function slotView(s,day){
 const peak=s.slots.reduce((a,b)=>(b.total??-1)>(a.total??-1)?b:a);
 const show=v=>esc(v??'—');
 return '<section class="card slot-panel"><div class="card-kicker">GEOHEAT · '+esc(day)+' · 7745</div>'+
 '<h2>Центральный квадрат · спрос по двухчасовым слотам</h2><p class="hint">'+(s.balanced?'Суммы по слотам и ячейкам совпали с дневным контролем.':'Нет полной сверки. Получено '+s.received+' из '+s.expected+' ответов.')+
 ' Время указано как в запросе Geoheat. Часовой пояс источника не подтверждён. Это онлайн-заказы в квадрате 1 км², без разбивки по SLA.</p>'+
 '<div class="slot-layout"><div><label>Слот <select id="slot-picker">'+s.slots.map((x,i)=>'<option value="'+i+'"'+(x===peak?' selected':'')+'>'+slotName(x.hour)+'</option>').join('')+'</select></label>'+
 '<div id="slot-map">'+slotCells(peak)+'</div><p class="hint">Ячейка 200 × 200 м. Прочерк означает отсутствие измерения. Цвет зависит от максимума выбранного слота.</p></div>'+
 '<div class="op-scroll"><table><thead><tr><th>Слот</th><th>Контроль</th><th>Ячеек с данными</th>'+peak.zones.map((_,i)=>'<th>Зона '+(i+1)+'</th>').join('')+
 '</tr></thead><tbody>'+s.slots.map(x=>'<tr><td>'+slotName(x.hour)+'</td><td>'+show(x.total)+'</td><td>'+show(x.known)+' / 25</td>'+x.zones.map(v=>'<td>'+show(v)+'</td>').join('')+'</tr>').join('')+
 '</tbody></table></div></div><p class="hint">Суммы зон учитывают только полученные значения после сверки. Дневные данные есть для '+s.measured+' из 25 ячеек. Эти объёмы не подтверждают выходы курьеров.</p></section>';
}
