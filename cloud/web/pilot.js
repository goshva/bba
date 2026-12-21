'use strict';
let pilotRevision=0;
// Geographic bounds and plot rectangle printed in the 19 December SVG.
function pilotPoint([lon,lat]){
  return [45.92593+(lon-37.48570)*1148.14815/(37.54749-37.48570),
    25.62963+(55.73210-lat)*640.74074/(55.73210-55.69763)];
}
function pilotTerritory(g){
  const plan=g.hex;
  if(!plan)return '<img class="pilot-polygon" src="/zone-7745.svg" alt="Контуры доставки ДС 7745"><p>Для этой даты нет сверенного расчёта всей территории. Загрузить его можно командой <code>bun src/hex-plan.ts '+esc(g.day)+'</code>.</p>';
  const hh=h=>String(h).padStart(2,'0')+':00';
  const options=plan.slots.map((n,i)=>'<option value="'+i+'">'+hh(2*i)+'–'+hh(2*i+2)+' · '+number(n)+' зак.</option>').join('');
  return '<p>Geoheat · '+number(plan.area)+' км² · '+number(plan.control)+' онлайн-заказов внутри объединённого контура. Границы получены '+new Date(plan.at).toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'})+'.</p>'+
    '<div class="pilot-controls"><label>Слой <select id="pilot-layer"><option value="base">Было · контуры доставки</option><option value="plan" selected>Предложение · '+plan.zones.length+' микрозон</option></select></label>'+
    '<label>Период спроса <select id="pilot-period"><option value="-1">За день</option>'+options+'</select></label></div>'+
    '<svg class="pilot-polygon" viewBox="0 0 1240 692" role="img" aria-label="Вся территория доставки ДС 7745"><image href="/zone-7745.svg" width="1240" height="692"/><g id="pilot-proposal"></g></svg>'+
    '<p id="pilot-map-note"></p><div id="pilot-zones"></div>';
}
function paintTerritory(plan,evidence){
  const period=Number($('pilot-period').value), proposal=$('pilot-layer').value==='plan';
  const value=z=>period<0?z.n:z.slots[period];
  const fmt=n=>n==null?'—':number(n);
  const path=poly=>poly.map(r=>'M'+r.map(p=>pilotPoint(p).map(n=>n.toFixed(2)).join(',')).join('L')+'Z').join('');
  const colors=['#188477','#ba6515','#445c9f','#973c73','#387743','#7052a5','#177f9d','#ac584c','#5a6680'];
  const shapes=[],labels=[];
  for(const z of plan.zones){
    const c=colors[(z.id-1)%colors.length];
    const label='М'+z.id+' · '+fmt(value(z));
    shapes.push('<path fill="'+c+'" fill-opacity=".4" stroke="'+c+'" stroke-width="2.6" fill-rule="evenodd" d="'+path(z.poly)+'"><title>'+label+' заказов</title></path>');
    const cell=z.members.map(i=>plan.cells[i]).sort((a,b)=>(b.n??-1)-(a.n??-1))[0];
    const ring=cell.poly[0].slice(0,-1).map(pilotPoint);
    const [x,y]=[0,1].map(k=>ring.reduce((sum,p)=>sum+p[k],0)/ring.length);
    labels.push('<g transform="translate('+x+' '+y+')"><rect x="-37" y="-11" width="74" height="22" rx="6" fill="#20354a"/><text text-anchor="middle" y="4" fill="white" font-size="13">'+label+'</text></g>');
  }
  $('pilot-proposal').innerHTML=proposal?shapes.concat(labels).join(''):'';
  const total=period<0?plan.control:plan.slots[period];
  const measured=plan.cells.filter(cell=>cell.n!=null).length;
  $('pilot-map-note').textContent=(proposal?'Цвет — проект микрозоны, подпись — измеренный спрос. ':'Исходные контуры доставки на карте Geoheat. ')+
    'Во всём контуре за выбранный период — '+fmt(total)+' заказов. Дневной объём получен для '+measured+' из '+plan.cells.length+' фрагментов. Сумма измерений сверена с целым полигоном. Эффект переноса границ на SLA пока не измерен.';
  const hour=period<0?2*plan.slots.indexOf(Math.max(...plan.slots)):2*period;
  const comparisons=(evidence?.comparisons||[]).map(c=>({shop:c.shop,r:c.slots.find(s=>s.hour===hour)?.result})).filter(c=>c.r);
  const peak=plan.zones.filter(z=>z.slots[hour/2]!=null).sort((a,b)=>b.slots[hour/2]-a.slots[hour/2])[0];
  const lag=comparisons.filter(c=>c.r.delta>0);
  $('pilot-zones').innerHTML=(proposal?'<table><thead><tr><th>Микрозона</th><th>За день</th><th>За период</th><th>Пиковый слот</th><th>Доставка, мин · '+(period<0?'в пик зоны':'в слоте')+'</th></tr></thead><tbody>'+
    plan.zones.map(z=>'<tr><td>М'+z.id+'</td><td>'+fmt(z.n)+'</td><td>'+fmt(value(z))+'</td><td>'+z.peakHour+':00 · '+fmt(z.peak)+' зак.</td><td>'+fmt(z.slotMinutes?.[period<0?z.peakHour/2:period])+'</td></tr>').join('')+'</tbody></table>':'')+
    '<h3>Проверка нагрузки · '+hour+':00–'+(hour+2)+':00</h3><p>'+
    (peak?'Geoheat: самый большой объём в этом слоте у М'+peak.id+' — '+fmt(peak.slots[hour/2])+' заказов. ':'')+
    (comparisons.length?'Superset: по сопоставимым группам всего ДС доля опозданий выше, чем у '+lag.length+' из '+comparisons.length+' доступных эталонов. ':'В Superset нет сопоставимых групп для этого слота. ')+
    (lag.length&&peak?'При проверке проекта начните с выдачи и доступности курьеров в М'+peak.id+' в этот интервал. ':'')+
    'Привязки опозданий отдельных заказов к микрозонам в Superset нет.</p>'+
    (comparisons.length?'<details><summary>Опоздания и покрытие сравнения в выбранном слоте</summary><table><thead><tr><th>Эталон</th><th>Сопоставлено заказов пилота</th><th>Покрытие пилота</th><th>Опоздания пилота</th><th>Опоздания эталона</th></tr></thead><tbody>'+
      comparisons.map(({shop,r})=>'<tr><td>'+esc(shop)+'</td><td>'+fmt(r.volume)+'</td><td>'+fmt(r.coverage)+' %</td><td>'+fmt(r.pilot)+' %</td><td>'+fmt(r.adjusted)+' %</td></tr>').join('')+'</tbody></table></details>':'')+
    '<p class="hint">Объём Geoheat относится к онлайн-заказам внутри контура. Superset сравнивает курьерские доставки всего ДС. Время доставки — измеренное среднее Geoheat внутри проектной границы. Прочерк означает отсутствие измерения.</p>';
}
async function originalPilot(day,revision){
  const root=$('pilot-result');
  root.textContent='Загрузка снимка…';
  try {
    const {grid:g}=await api('/api/grid'+(day?'?day='+encodeURIComponent(day):''));
    if(revision!==pilotRevision)return;
    if(!g){root.textContent='В SQLite пока нет измеренной сетки Geoheat для пилота.';return}
    const evidence=g.operations?.evidence||g.standalone;
    root.innerHTML=
      pilotTerritory(g)+
      '<h3>Сравнение с эталонами</h3><p>Курьерские доставки за день в совпадающих группах по часу, нормативу и признаку слота. Доля опозданий эталона взвешена по объёму пилота.</p>'+
      (evidence?.comparisons?.length?'<table><thead><tr><th>Эталон</th><th>Покрытие пилота</th><th>Опоздания пилота</th><th>Опоздания эталона</th></tr></thead><tbody>'+evidence.comparisons.map(c=>'<tr><td>'+esc(c.shop)+'</td>'+(c.pair?[c.pair.coverage,c.pair.pilot,c.pair.adjusted].map(x=>'<td>'+number(x)+' %</td>').join(''):'<td colspan="3">Нет сопоставимых групп</td>')+'</tr>').join('')+'</tbody></table>':'<p>Нет проверенного сравнения за выбранную дату.</p>')+
      '<h3>Очередь пилота · Superset</h3><div id="pilot-queue">Загрузка событий…</div><p><a href="/desk.html">Открыть диспетчерскую</a></p>';
    if(g.hex){
      const repaint=()=>paintTerritory(g.hex,evidence);
      $('pilot-layer').onchange=repaint;
      $('pilot-period').onchange=repaint;
      repaint();
    }
    const {frames}=await api('/api/pilot-queue?day='+encodeURIComponent(g.day));
    if(revision!==pilotRevision)return;
    const queue=$('pilot-queue');
    if(!frames.length){queue.textContent='Нет сохранённых событий за выбранный день.';return}
    const clock=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
    queue.innerHTML='<label>Исторический срез, МСК <select>'+frames.map(f=>'<option value="'+f.t+'" '+(f.t===960?'selected':'')+'>'+clock(f.t)+'</option>').join('')+'</select></label><p></p>';
    const select=queue.querySelector('select');
    function update(){const f=frames.find(row=>row.t===Number(select.value));queue.querySelector('p').textContent='Готовы и ждут выдачи — '+f.waiting+'. Окно открылось у '+f.open+', срок вручения истёк у '+f.expired+'. Числа относятся ко всему ДС.'}
    select.onchange=update;update();
  }catch(error){if(revision===pilotRevision)(root.querySelector('#pilot-queue')||root).textContent=error.message}
}

const referenceStores=['6028','8958','8471','9493'];
function storeLayers(target,snapshot){
  const store=snapshot.store, plan=snapshot.plan;
  if(!store?.zones.length)return;
  const points=store.zones.flatMap(z=>z.polygons.flat(2));
  const lon=points.map(p=>p[0]),lat=points.map(p=>p[1]);
  const left=Math.min(...lon),right=Math.max(...lon),top=Math.max(...lat),bottom=Math.min(...lat);
  const ratio=Math.cos(store.point[1]*Math.PI/180);
  const scale=Math.min(740/((right-left)*ratio),380/(top-bottom));
  const project=([x,y])=>[400+(x-(right+left)/2)*ratio*scale,210+((top+bottom)/2-y)*scale];
  const path=poly=>poly.map(r=>'M'+r.map(p=>project(p).map(n=>n.toFixed(2)).join(',')).join('L')+'Z').join('');
  const contours=[...store.zones].sort((a,b)=>b.minutes-a.minutes);
  const color=i=>['#b37715','#3569a4','#10806d','#9d458b'][i%4];
  const contourLines=contours.map((z,i)=>z.polygons.map(poly=>'<path d="'+path(poly)+'" fill="none" stroke="'+color(i)+'" stroke-width="2.8"><title>'+z.minutes+' мин</title></path>').join('')).join('');
  target.innerHTML='<div class="pilot-controls">'+(plan?'<label><input type="checkbox" checked> Наложить '+plan.zones.length+' микрозон</label><label>Спрос <select><option value="-1">За день</option>'+plan.slots.map((_,i)=>'<option value="'+i+'">'+2*i+':00–'+(2*i+2)+':00</option>').join('')+'</select></label>':'')+'</div><svg class="pilot-polygon" viewBox="0 0 800 420" role="img" aria-label="Контуры доставки точки '+store.id+'"></svg><p class="hint">'+contours.map((z,i)=>'<b style="color:'+color(i)+'">━ '+z.minutes+' мин</b>').join('　')+' · исходные контуры Geoheat · '+new Date(snapshot.at).toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'})+'</p><div class="store-detail"></div>';
  const svg=target.querySelector('svg'),box=target.querySelector('input'),period=target.querySelector('select');
  const [x,y]=project(store.point);
  function paint(){
    const slot=Number(period?.value??-1),active=box?.checked;
    const value=z=>slot<0?z.n:z.slots[slot];
    const zones=active?plan.zones:[];
    svg.innerHTML=zones.map((z,i)=>'<path d="'+path(z.poly)+'" fill-rule="evenodd" fill="hsl('+Math.round(i*137.5)%360+' 55% 60%)" fill-opacity=".52" stroke="#37445b" stroke-width="1.5"><title>М'+z.id+' · '+number(value(z))+' заказов</title></path>').join('')+contourLines+
      zones.map(z=>{
        const largest=z.members.map(j=>plan.cells[j]).sort((a,b)=>(b.n??0)-(a.n??0))[0];
        const pts=largest.poly[0].slice(0,-1).map(project);
        const [cx,cy]=[0,1].map(k=>pts.reduce((sum,p)=>sum+p[k],0)/pts.length);
        return '<text x="'+cx+'" y="'+cy+'" text-anchor="middle" fill="#192c40" stroke="white" stroke-width="3" paint-order="stroke" font-size="12" font-weight="700">М'+z.id+' · '+number(value(z))+'</text>';
      }).join('')+'<circle cx="'+x+'" cy="'+y+'" r="4" fill="#10293e" stroke="white"><title>ДС '+store.id+'</title></circle>';
    target.querySelector('.store-detail').innerHTML=active?'<p>'+number(plan.area)+' км² · '+number(slot<0?plan.control:plan.slots[slot])+' заказов внутри контура за выбранный период</p><details><summary>Показатели микрозон</summary><table><thead><tr><th>Зона</th><th>Заказы</th><th>Пик</th><th>Доставка в выбранном слоте или пике, мин</th></tr></thead><tbody>'+zones.map(z=>'<tr><td>М'+z.id+'</td><td>'+number(value(z))+'</td><td>'+z.peakHour+':00</td><td>'+number(z.slotMinutes?.[slot<0?z.peakHour/2:slot])+'</td></tr>').join('')+'</tbody></table></details>':'';
  }
  if(box){box.onchange=paint;period.onchange=paint}
  paint();
  if(!plan&&snapshot.daily?.total){
    const panel=document.createElement('div');
    target.append(panel);
    const chooser=document.createElement('label');
    chooser.innerHTML='Основа проекта <select><option value="orders">Заказы доставки на территории</option><option value="offline">Офлайн-выручка</option></select>';
    panel.before(chooser);
    const select=chooser.querySelector('select');
    let revision=0,previousLayer;
    async function loadHeat(){
      const request=++revision,mode=select.value,orders=mode==='orders';
      previousLayer?.remove();
      const metric=orders?'заказов территории':'офлайн-выручки';
      panel.textContent='Загрузка теплокарты и расчёт границ…';
      try{
        const {heat}=await api('/api/pilot-heat?shop='+snapshot.shop+'&day='+snapshot.day+'&mode='+mode,'POST',{});
        if(request!==revision)return;
        if(!heat){panel.textContent='Недостаточно данных для проекта по теплокарте.';return}
        panel.innerHTML='<label><input type="checkbox" checked> Проект по теплокарте · '+heat.zones.length+' микрозон</label>'+
          '<p>Geoheat · '+(orders?'заказы доставки на территории':'средняя офлайн-выручка в день')+' за '+esc(heat.from)+' — '+esc(heat.to)+'. Покрытие теплокартой '+number(heat.coverage)+' % площади. Для выбора числа зон использованы '+number(heat.deliveries)+' курьерских доставок Superset за '+esc(snapshot.day)+'.</p>'+
          '<p>Доля зоны рассчитана по гексагонам карты. На границах вес распределён по площади. У слоя нет фильтра по номеру магазина. Среднее время в слое заказов взвешено по заказам с известным временем.</p>'+
          '<details><summary>Показатели проекта</summary><table><tr><th>Зона</th><th>Доля '+metric+'</th><th>Площадь, км²</th><th>Покрытие</th>'+(orders?'<th>Доставка, мин</th>':'')+'</tr>'+
          heat.zones.map(z=>'<tr><td>М'+z.id+'</td><td>'+number(z.share)+' %</td><td>'+number(z.km2)+'</td><td>'+number(z.coverage)+' %</td>'+(orders?'<td>'+number(z.minutes)+'</td>':'')+'</tr>').join('')+'</table></details>';
        const layer=document.createElementNS('http://www.w3.org/2000/svg','g');
        previousLayer=layer;
        layer.innerHTML=heat.zones.map((z,i)=>'<path d="'+path(z.poly)+'" fill="hsl('+Math.round(i*137.5)%360+' 55% 60%)" fill-opacity=".52" fill-rule="evenodd" stroke="#37445b" stroke-width="1.7"><title>М'+z.id+' · '+number(z.share)+' % '+metric+'</title></path>').join('');
        for(const z of heat.zones){
          const rings=z.poly.map(r=>r.map(project)),ys=rings[0].map(p=>p[1]);
          const y=(Math.min(...ys)+Math.max(...ys))/2, crossings=[];
          for(const ring of rings)for(let i=1;i<ring.length;i++){
            const [x0,y0]=ring[i-1],[x1,y1]=ring[i];
            if((y0>y)!==(y1>y))crossings.push(x0+(y-y0)*(x1-x0)/(y1-y0));
          }
          crossings.sort((a,b)=>a-b);
          let x=0,width=0;
          for(let i=1;i<crossings.length;i+=2){
            const w=crossings[i]-crossings[i-1];
            if(w>width){x=(crossings[i]+crossings[i-1])/2;width=w}
          }
          if(width>12)layer.insertAdjacentHTML('beforeend','<text x="'+x+'" y="'+y+'" text-anchor="middle" fill="#192c40" stroke="white" stroke-width="3" paint-order="stroke" font-size="12" font-weight="700">М'+z.id+'</text>');
        }
        svg.prepend(layer);
        panel.querySelector('input').onchange=e=>layer.toggleAttribute('hidden',!e.target.checked);
      }catch{if(request!==revision)return;panel.innerHTML='<p>Проект по теплокарте недоступен.</p><button class="link">Повторить расчёт</button>';panel.querySelector('button').onclick=loadHeat}
    }
    select.onchange=loadHeat;
    void loadHeat();
  }
}
function renderStore(root,s,reference){
  root.innerHTML='<h3>'+esc(s.store?.name||('Точка '+s.shop))+'</h3>'+
    (s.store?'<p>'+esc(s.store.type)+' · '+esc(s.store.address)+'</p>':'')+
    s.messages.map(m=>'<p class="hint">'+esc(m)+'</p>').join('')+
    (s.daily?'<p>Superset · доставлено курьерами '+number(s.daily.total)+' · опоздали '+number(s.daily.late)+'</p>':'')+
    '<div class="store-map"></div>';
  storeLayers(root.querySelector('.store-map'),s);
  if(reference)return;
  if(s.comparisons?.length)root.insertAdjacentHTML('beforeend','<h3>Эталоны · сопоставимые курьерские доставки</h3><table><tr><th>ДС</th><th>Покрытие пилота</th><th>Опоздания пилота</th><th>Опоздания эталона</th></tr>'+s.comparisons.map(c=>'<tr><td>'+c.shop+'</td>'+(c.pair?[c.pair.coverage,c.pair.pilot,c.pair.adjusted].map(n=>'<td>'+number(n)+' %</td>').join(''):'<td colspan="3">Нет сопоставимых групп</td>')+'</tr>').join('')+'</table>');
  if(s.frames?.length){
    root.insertAdjacentHTML('beforeend','<h3>Очередь · Superset</h3><select aria-label="Время среза">'+s.frames.map((f,i)=>'<option value="'+i+'" '+(f.t===960?'selected':'')+'>'+Math.floor(f.t/60)+':'+String(f.t%60).padStart(2,'0')+'</option>').join('')+'</select><p class="queue-count"></p>');
    const sel=root.querySelector('select[aria-label]');
    sel.onchange=()=>{const f=s.frames[Number(sel.value)];root.querySelector('.queue-count').textContent='Готовы и ждут — '+f.waiting+' · окно открыто у '+f.open+' · срок истёк у '+f.expired};sel.onchange();
  }
}
const storedPilot=new URLSearchParams(location.search).get('pilot')||localStorage.getItem('bba-pilot-shop')||'';
let selectedPilot=/^[1-9]\d{0,7}$/.test(storedPilot)?storedPilot:'7745',selectedDay='';
async function showPilot(day=selectedDay,refresh=false){
  const revision=++pilotRevision, root=$('pilot-content');
  if(!day){const {grid}=await api('/api/grid');if(revision!==pilotRevision)return;day=grid?.day||new Date(Date.now()-86400000).toISOString().slice(0,10)}
  selectedDay=day;
  root.innerHTML='<form class="pilot-controls" id="pilot-picker"><label>Пилот <select id="pilot-shop">'+['7745','1518','9580','custom'].map(n=>'<option value="'+n+'" '+((n===selectedPilot||n==='custom'&&!['7745','1518','9580'].includes(selectedPilot))?'selected':'')+'>'+ (n==='custom'?'Другой номер':n)+'</option>').join('')+'</select></label><label id="pilot-custom-label">Номер точки <input id="pilot-custom" inputmode="numeric" pattern="[1-9][0-9]{0,7}" value="'+esc(selectedPilot)+'" required></label><label>Дата спроса <input id="pilot-date" type="date" required value="'+day+'"></label><button class="btn primary">Синхронизировать</button></form><p id="pilot-status" role="status"></p><div id="pilot-result"></div><h2>Карты эталонов</h2><div id="pilot-refs"></div>';
  const select=$('pilot-shop'),custom=$('pilot-custom');
  const toggle=()=>{custom.disabled=select.value!=='custom';$('pilot-custom-label').hidden=custom.disabled};
  toggle();
  function apply(force){
    if(!$('pilot-picker').reportValidity())return;
    selectedPilot=select.value==='custom'?custom.value:select.value;
    localStorage.setItem('bba-pilot-shop',selectedPilot);
    const link=new URL(location.href);link.searchParams.set('pilot',selectedPilot);link.hash='pilot';history.replaceState(null,'',link);
    showPilot($('pilot-date').value,force);
  }
  select.onchange=()=>{toggle();if(custom.disabled)apply(false);else{custom.value='';custom.focus()}};
  $('pilot-picker').onsubmit=e=>{e.preventDefault();apply(true)};
  $('pilot-date').onchange=()=>apply(false);
  async function load(shop,container,status,reference,force=false){
    const path='/api/pilot-store?shop='+shop+'&day='+day;
    try{
      status.textContent='ДС '+shop+' · проверка сохранённых данных';
      let state=await api(path);
      if(revision!==pilotRevision)return;
      if(shop==='7745'&&!reference&&!force&&!state.progress&&!state.snapshot){
        const {grid}=await api('/api/grid?day='+day);
        if(revision!==pilotRevision)return;
        if(grid?.hex){await originalPilot(day,revision);status.textContent='Сохранённый сверенный расчёт · ДС 7745';return}
      }
      if(!state.progress&&(force||!state.snapshot))state=await api(path,'POST',{});
      while(state.progress){
        if(revision!==pilotRevision)return;
        status.textContent='ДС '+shop+' · '+state.progress;
        await new Promise(resolve=>setTimeout(resolve,1500));
        if(revision!==pilotRevision)return;
        state=await api(path);
      }
      if(revision!==pilotRevision)return;
      renderStore(container,state.snapshot,reference);
      status.textContent=(state.snapshot.messages.length?'Загрузка завершена с замечаниями · ':'Синхронизация завершена · ')+new Date(state.snapshot.completedAt??state.snapshot.at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' МСК';
    }catch(error){if(revision===pilotRevision)status.textContent=error.message}
  }
  $('page-title').textContent='Зоны пилота · '+selectedPilot;
  void load(selectedPilot,$('pilot-result'),$('pilot-status'),false,refresh);
  for(const id of referenceStores.filter(id=>id!==selectedPilot)){
    const card=document.createElement('section');
    card.innerHTML='<div class="card-header"><h3>Эталон '+id+'</h3><button type="button" class="link">Обновить</button></div><p role="status">Загрузка…</p><div class="ref-result"></div>';$('pilot-refs').append(card);
    const button=card.querySelector('button');
    async function update(force){
      button.disabled=true;
      try{await load(id,card.querySelector('.ref-result'),card.querySelector('p'),true,force)}
      finally{button.disabled=false}
    }
    button.onclick=()=>update(true);
    void update(false);
  }
}
