'use strict';
async function mountHybrid(root,load){
 const p=await load();
 if(!p){root.textContent='BBA-11 · Сравнение границ за эту дату ещё не собрано.';return}
 const fmt=x=>x==null?'—':Number(x).toLocaleString('ru-RU',{maximumFractionDigits:2});
 const pct=x=>x==null?'—':fmt(x)+' %';
 const at=h=>String(h).padStart(2,'0')+':00';
 const interval=h=>at(h)+'–'+at(h+2);
 const table=(headers,rows)=>'<div class="hx-scroll"><table><thead><tr>'+headers.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const names=['А · H3','Б · Плотность','В · Дорожная сеть','Г · Гибрид'];
 const colors=['#128580','#3971aa','#be6444','#7762ab','#ad8127','#527f57','#b34664','#287894','#695488'];
 const flat=p.shape.flat(2);
 const minX=Math.min(...flat.map(t=>t[0])),maxY=Math.max(...flat.map(t=>t[1]));
 const k=596/Math.max(62.7*(Math.max(...flat.map(t=>t[0]))-minX),111.32*(maxY-Math.min(...flat.map(t=>t[1]))));
 const xy=([x,y])=>[22+(x-minX)*62.7*k,22+(maxY-y)*111.32*k];
 const line=r=>'M'+r.map(t=>xy(t).map(x=>x.toFixed(2)).join(',')).join('L');
 const path=r=>r.map(t=>line(t)+'Z').join('');
 const street=p.streets.map(line).join('');
 const [cx,cy]=xy(p.center);
 function label(poly){
  const rings=poly.map(r=>r.map(xy)),pts=rings[0],x=pts.map(t=>t[0]),y=pts.map(t=>t[1]);
  const a=Math.min(...x),b=Math.min(...y),w=Math.max(...x)-a,h=Math.max(...y)-b;
  let best=-1,pos=pts[0];
  for(let i=1;i<20;i++)for(let j=1;j<20;j++){
   const u=a+i*w/20,v=b+j*h/20;
   let inside=false,near=(Math.hypot(u-cx,v-cy)-15)**2;
   for(const ring of rings)for(let l=1;l<ring.length;l++){
    const [x,y]=ring[l-1],[X,Y]=ring[l],dx=X-x,dy=Y-y;
    if((y>v)!==(Y>v)&&u<x+dx*(v-y)/dy)inside=!inside;
    const t=Math.max(0,Math.min(1,((u-x)*dx+(v-y)*dy)/(dx*dx+dy*dy||1)));
    near=Math.min(near,(u-x-t*dx)**2+(v-y-t*dy)**2);
   }
   if(inside&&near>best){best=near;pos=[u,v]}
  }
  return pos;
 }
 const maps=p.results.map(m=>m.zones.map(z=>({d:path(z.poly),pos:label(z.poly)})));
 const el=k=>root.querySelector('[data-h="'+k+'"]');
 const period=p.results[0].slot;
 let selected=3;
 root.innerHTML=`<header><div><small>BBA-11 · ДС 7745 · ${p.day}</small><h2>Четыре варианта микрозонирования</h2></div><b>${fmt(p.control)} онлайн-заказов · 9 зон</b></header>
 <div class="hb-picks">${p.results.map((m,i)=>'<button data-h="b'+i+'"><svg viewBox="0 0 640 640" fill-rule="evenodd">'+maps[i].map((z,j)=>'<path d="'+z.d+'" fill="'+colors[j]+'" stroke="white" stroke-width="6"/>').join('')+'</svg><strong>'+names[i]+'</strong><span>'+m.min+'–'+m.max+' заказов</span></button>').join('')}</div>
 <div class="hx-tools"><label>Спрос <select data-h="slot"><option value="-1">Все сутки</option>${period.map((s,i)=>'<option value="'+i+'">'+interval(s.hour)+'</option>').join('')}</select></label>
 <label>На адрес <select data-h="service"><option value="3">3 минуты</option><option value="5">5 минут</option></select></label>
 <label><input type="checkbox" checked data-h="roads"> Улицы</label>
 <label><input type="checkbox" data-h="iso"> Изохроны 5 / 10 / 15 мин</label></div>
 <div class="hx-layout"><div><div data-h="map"></div><p>Оранжевая точка — ДС. Подписи показывают номер зоны и заказы Geoheat. Север сверху. <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors · ODbL</a></p></div><div data-h="zones"></div></div>
 <h3>Сравнение за сутки</h3><div data-h="compare"></div>
 <p>Первые две числовые колонки получены по полигонам Geoheat. Остальные — средние по ${p.results[0].reps} симуляциям. Пул до пяти, 12-часовые смены. Часы учитывают только часть смены внутри суток. Увеличение времени вручения меняет расчёт маршрутов, границы остаются прежними.</p>
 <details open><summary>Эталоны · опоздания на общем срезе</summary><div data-h="refs"></div></details>
 <details><summary>Слоты · нагрузка и возвраты</summary><div data-h="periods"></div></details>
 <details><summary>Как интерпретировать расчёт</summary><p>Границы Б, В и Г построены рекурсивным делением общего контура. Для Б используется плотность, для В — дорожная доступность и направление подъезда, для Г — также нагрузка по слотам, нормативы доставки и обратный путь. Зоны связны геометрически. Заказы по новым полигонам проверены отдельно за сутки и в каждом слоте. Прочерк — пропуск источника.</p>
 <p>Маршруты по графу от ${p.stats.date.slice(0,10)} · ${fmt(p.stats.ways)} дорог и путей. Велосипед 15 км/ч, пешие отрезки 5 км/ч, порядок остановок по ближайшей точке. Места вручения сгенерированы в измеренных ячейках H3. Внутри ячейки распределение равномерное. Средняя привязка к узлу сети ${fmt(1000*p.snap)} м. Нет данных о пробках, фактическом транспорте и закрытых проходах.</p>
 <p>Из ${fmt(p.total)} курьерских заказов Superset для ${fmt(p.results[0].checked)} известен остаток времени при отправке. Риск опоздания сравнивает расчётное время до вручения с этим остатком внутри часа и SLA. Изменения очереди и ожидания не моделируются. Это сценарная оценка. Фактически опоздали ${p.late} из ${fmt(p.total)}.</p></details>`;
 function draw(){
  const slot=+el('slot').value,slow=el('service').value==='5';
  const sim=m=>slow?m.sensitivity:m;
  const m=p.results[selected],r=sim(m),val=z=>slot<0?z.n:z.slots[slot];
  const layers=el('roads').checked?'<path d="'+street+'" fill="none" stroke="#1b3646" opacity=".34" stroke-width="1.25"/>':'';
  const rings=el('iso').checked?p.iso.slice(0,3).map(s=>'<path d="'+path(s.poly)+'" fill="none" stroke="#273448" stroke-dasharray="6 4" stroke-width="2.2"/>').join(''):'';
  const shapes=maps[selected].map((z,i)=>'<path d="'+z.d+'" stroke="white" stroke-width="2.4" fill="'+colors[i]+'" fill-opacity=".72"><title>М'+(i+1)+' · '+fmt(val(m.zones[i]))+'</title></path>').join('');
  const labels=maps[selected].map(({pos:[x,y]},i)=>'<g transform="translate('+x+' '+y+')"><rect x="-36" y="-14" width="72" height="28" fill="#112d40" rx="8"/><text y="5" text-anchor="middle" fill="white" font-size="15">М'+(i+1)+' · '+fmt(val(m.zones[i]))+'</text></g>').join('');
  el('map').innerHTML='<svg role="img" aria-label="Выбранная нарезка" viewBox="0 0 640 640" fill-rule="evenodd">'+shapes+layers+rings+labels+'<circle cx="'+cx+'" cy="'+cy+'" r="8" fill="#f6971b" stroke="white" stroke-width="3"/><path d="M25 616h'+k*.5+'" stroke="#123" stroke-width="3"/><text x="25" y="607" font-size="13">500 м</text></svg>';
  el('zones').innerHTML='<h3>'+names[selected]+' · '+(slot<0?'сутки':interval(slot*2))+'</h3>'+table(['Зона','Заказы','Пик за 2 ч','До зоны¹','Назад¹'],m.zones.map((z,i)=>['<b style="color:'+colors[i]+'">М'+z.id+'</b>',fmt(val(z)),Math.max(...z.slots),fmt(z.access.out),fmt(z.access.back)]))+'<p>¹ Средние минуты по дорогам между ДС и точкой зоны в каждом направлении. Для полного маршрута с несколькими адресами смотрите цикл ниже.</p><p>Подтверждённый объём · '+fmt(slot<0?p.control:r.slot[slot].orders)+' заказов. В диапазоне 180–250 за день · '+m.inRange+' из 9.</p>';
  el('compare').innerHTML=table(['Метод','Зон в цели','Макс. за 2 ч','Ходки','Цикл, мин','Возврат, мин','Часы смен','Выходы','Риск опоздания'],p.results.map((v,i)=>{const a=sim(v);return [names[i],v.inRange+'/9',v.maxSlot,a.trips,fmt(a.cycle),fmt(a.back),fmt(a.hours),fmt(a.starts),pct(a.latePct)]}));
  const common=p.comparisons.find(c=>c.common)?.common;
  el('refs').innerHTML=table(['ДС','Общие заказы пилота','Опоздания, факт с весами 7745'],[['7745',fmt(common?.volume),pct(common?.pilot)],...p.comparisons.map(c=>[c.shop,c.common?fmt(c.common.volume):'Нет данных',pct(c.common?.adjusted)])])+
  '<p>Общие часы, норматив заказа и признак слота. 8471 отмечен как микромаркет, без курьерских данных.</p>'+
  (p.same?table(['Оценка для заказа 60 мин','С отметками','Риск, модель','Разброс по запускам'],p.results.map((v,i)=>[names[i],sim(v).refN,pct(sim(v).commonPct),sim(v).commonRange.map(fmt).join('–')+' %']))+'<p>В прогнозе исключены отсутствующие отметки. Разница с эталонами не доказывает эффект нарезки.</p>':'');
  el('periods').innerHTML=table(['Интервал','Заказы','Макс. зона','Ходки','Цикл, мин','Возврат, мин','Выходы','Риск'],r.slot.map(v=>[interval(v.hour),v.orders,v.max,v.trips,fmt(v.cycle),fmt(v.back),fmt(v.starts),pct(v.latePct)]));
  p.results.forEach((v,i)=>el('b'+i).setAttribute('aria-pressed',String(i===selected)));
 }
 p.results.forEach((m,i)=>el('b'+i).onclick=()=>{selected=i;draw()});
 for(const key of ['slot','roads','iso','service'])el(key).onchange=draw;
 draw();
}
