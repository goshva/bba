'use strict';
function mountHex(root,p){
 const fmt=n=>n==null?'—':Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
 const hh=h=>String(h).padStart(2,'0')+':00';
 const interval=h=>hh(h)+'–'+hh(h+2);
 const colors=['#156b7b','#c46035','#4659a4','#8d4777','#348763','#a38131','#4c7fc1','#b54757','#5a5984','#298e87'];
 const shade=z=>colors[(z.id-1)%colors.length];
 const points=p.shape.flat(2);
 const project=([x,y])=>[(x-p.center[0])*62.7,(p.center[1]-y)*111.32];
 const px=points.map(t=>project(t)[0]),py=points.map(t=>project(t)[1]);
 const left=Math.min(...px),top=Math.min(...py),w=Math.max(...px)-left,h=Math.max(...py)-top;
 const xy=t=>{const [x,y]=project(t);return [20+600*(x-left)/w,20+600*(y-top)/w]};
 const path=poly=>poly.map(r=>'M'+r.map(t=>xy(t).map(x=>x.toFixed(3)).join(',')).join('L')+'Z').join('');
 const table=(headers,rows)=>'<div class="hx-scroll"><table><thead><tr>'+headers.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const peak=p.slots.indexOf(Math.max(...p.slots));
 root.innerHTML=`<header><div><small>ПРОЕКТ ГРАНИЦ · H3 / 9 · ${p.day}</small><h2>ДС 7745 · вся территория</h2></div><b>${fmt(p.control)} заказов · ${fmt(p.area)} км²</b></header>
 <div class="hx-tools"><label>Карта <select id="hx-time"><option value="-1">Микрозоны за день</option><option value="-2">Спрос по гексагонам за день</option>${p.slots.map((n,i)=>'<option value="'+i+'">'+interval(2*i)+' · '+n+' зак.</option>').join('')}</select></label>
 <label>Пул <select id="hx-pool"><option>5</option><option>4</option><option>3</option></select></label>
 <label>Цикл с возвратом <select id="hx-cycle"><option value="40">40 мин</option><option value="75">75 мин</option></select></label></div>
 <div class="hx-layout"><div><div id="hx-map"></div><p id="hx-legend"></p></div><div><h3 id="hx-title"></h3><div id="hx-table"></div><p id="hx-note"></p></div></div>
 <p>Пик контура · ${interval(2*peak)}, ${p.slots[peak]} заказов. В расчёте ${new Set(p.cells.map(c=>c.h3)).size} ячеек H3, после обрезки ${p.cells.length} фрагментов. Для ${p.cells.filter(c=>c.n==null).length} фрагментов Geoheat не вернул число заказов. Суммы измерений сверены с контуром. Штриховка означает отсутствие измерения.</p>
 <details><summary>Спрос по всем слотам · ${p.zones.length} зон</summary>${table(['Начало',...p.zones.map(z=>'М'+z.id),'Всего'],p.slots.map((n,i)=>[hh(i*2),...p.zones.map(z=>fmt(z.slots[i])),fmt(n)]))}</details>
 <details><summary>Тепловая карта и сравнение с эталонами</summary>
 ${table(['Точка','Гексагоны карты','Сумма чеков','Доля топ-5','Поздние на общем срезе'],p.heat.map(t=>{
 const c=p.comparisons?.find(v=>v.shop===Number(t.shop))?.common;
 const rate=t.shop==='7745'?p.comparisons?.find(v=>v.common)?.common.pilot:c?.adjusted;
 return [t.shop,t.n,fmt(t.checks),t.checks?fmt(100*t.top/t.checks)+' %':'—',rate==null?'—':fmt(rate)+' %'];
 }))}
 <p>Geoheat · одинаковые окна 1 × 1 км, zoom 16. Чеки относятся к территории, включая соседние магазины. Опоздания — отдельный срез Superset по общим часам, SLA и признаку слота, с весами 7745 (${fmt(p.comparisons?.find(v=>v.common)?.common.volume)} заказов). 8471 — микромаркет, нет подтверждённого сравнения по доставкам.</p></details>
 <p>Границы Geoheat на ${new Date(p.at).toLocaleDateString('ru-RU')}. Время слотов как в запросе, часовой пояс не подтверждён. Связность по общей стороне не гарантирует проезд. Перед пилотом нужны проверка дорог, SLA и реальные циклы.</p>`;
 const el=id=>root.querySelector('#hx-'+id);
 function paint(){
  const slot=+el('time').value,pool=+el('pool').value,cycle=+el('cycle').value;
  const max=Math.max(1,...p.cells.map(c=>c.n||0)),limit=Math.max(1,...p.zones.map(z=>z.slots[slot]||0));
  const map=p.zones.map(z=>{
   const n=slot<0?z.n:z.slots[slot];
   const layer=z.members.map(j=>{
    const c=p.cells[j];
    const fill=slot===-2?(c.n==null?'url(#hx-null)':'hsl(173,60%,'+(94-65*Math.sqrt(c.n/max))+'%)'):shade(z);
    return '<path d="'+path(c.poly)+'" fill="'+fill+'" fill-opacity="'+(slot<0?1:.15+.85*(n||0)/limit)+'" stroke="white" stroke-width=".8"><title>М'+z.id+' · '+c.h3+' · за день '+fmt(c.n)+'</title></path>';
   }).join('');
   const label=p.cells[z.members.reduce((a,b)=>(p.cells[a].n||0)>=(p.cells[b].n||0)?a:b)];
   const r=label.poly[0].slice(0,-1).map(xy);
   const [x,y]=[0,1].map(k=>r.reduce((a,t)=>a+t[k],0)/r.length);
   return [layer+'<path d="'+path(z.poly)+'" fill="none" stroke="#163348" stroke-width="1.7"/>',
    '<g transform="translate('+x+' '+y+')"><rect x="-32" y="-13" width="64" height="26" rx="8" fill="#10293e"/><text y="5" text-anchor="middle" fill="white" font-size="13">М'+z.id+' · '+fmt(n)+'</text></g>'];
  });
  const [x,y]=xy(p.center);
  el('map').innerHTML='<svg role="img" aria-label="Гексагональная карта ДС 7745" viewBox="0 0 640 '+(40+600*h/w)+'" fill-rule="evenodd"><defs><pattern id="hx-null" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0" stroke="#9eacb4"/></pattern></defs>'+map.map(m=>m[0]).join('')+map.map(m=>m[1]).join('')+'<circle cx="'+x+'" cy="'+y+'" r="7" stroke="white" stroke-width="3" fill="#f3a528"><title>ДС 7745</title></circle></svg>';
  el('legend').textContent='● Оранжевая точка — ДС. '+(slot===-2?'Темнее — больше заказов за день.':slot<0?'Цвет обозначает микрозону.':'Насыщенность показывает объём зоны в слоте.')+' Подпись — зона и заказы.';
  el('title').textContent=slot<0?'Максимум каждой зоны за день':interval(slot*2)+' · '+p.slots[slot]+' заказов';
  el('table').innerHTML=table(['Зона','День',slot<0?'Пик с':'Слот',slot<0?'Заказы':'Заказы','Ходки','Курьеры'],p.zones.map(z=>{
   const n=slot<0?z.peak:z.slots[slot],trips=n==null?null:Math.ceil(n/pool);
   return ['<b style="color:'+shade(z)+'">М'+z.id+'</b>',z.n,hh(slot<0?z.peakHour:slot*2),fmt(n),fmt(trips),fmt(trips==null?null:Math.ceil(trips/Math.floor(120/cycle)))];
  }));
  el('note').textContent='Сценарий для всех заказов при одном цикле с возвратом. За два часа помещается '+Math.floor(120/cycle)+' полных циклов на человека. Выходы на смену не измерены. '+(slot<0?'Пики зон могут приходиться на разное время.':'');
 }
 for(const id of ['time','pool','cycle'])el(id).onchange=paint;
 paint();
}
