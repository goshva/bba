'use strict';
function mountShifts(root,day,load){
 const fmt=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:1});
 const hh=h=>String(h).padStart(2,'0')+':00';
 const interval=h=>hh(h)+'–'+hh(h+2);
 const table=(cols,rows)=>'<div class="hx-scroll"><table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 root.innerHTML=`<header><div><small>BBA-08 · ПЛАН СМЕН · ${day}</small><h2>Выходы курьеров · ДС 7745</h2></div><b>Расчётный сценарий</b></header>
 <div class="hx-tools"><label>Доставка <select data-k="basis"><option value="sla">Регламент SLA</option><option value="average">Среднее время по группе</option></select></label>
 <label>Возврат <select data-k="back">${[10,15,20,30].map(m=>'<option value="'+m+'" '+(m===15?'selected':'')+'>'+m+' мин</option>').join('')}</select></label>
 <label>Пул <select data-k="pool"><option>5</option><option>4</option><option>3</option></select></label></div>
 <div data-k="body" aria-live="polite"></div>`;
 const el=k=>root.querySelector('[data-k="'+k+'"]');
 let rev=0;
 async function render(){
  const stamp=++rev,b=el('body');b.textContent='Расчёт смен…';
  try{
   const p=await load(+el('pool').value,+el('back').value,el('basis').value);
   if(stamp!==rev)return;
   if(!p){b.textContent='Для этой даты нет проверенных данных по курьерским SLA и зонам.';return}
   const s=p.shared,f=p.fixed;
   const peak=Math.max(...s.slots.map(v=>v.starts));
   const cards=[['Курьерских заказов',fmt(p.total)],['Новых смен',s.starts],['Без помощи соседям',f.starts],['Пик на смене',s.staff],['Переходов между зонами',s.transfers]];
   b.innerHTML='<div class="s8-count">'+cards.map(([label,value])=>'<div>'+label+'<strong>'+value+'</strong></div>').join('')+'</div>'+
    '<p>В полночь продолжают работу '+s.previous+' курьеров. Для обоих сценариев предыдущие сутки смоделированы тем же спросом с закреплением за зонами. Смена длится 12 часов без перерывов. Фактическая явка и время возврата не получены.</p>'+
    table(['Интервал','Заказы','Новые смены','Без помощи','Продолжают','Завершили','На смене','Заняты на старте','Из них на возврате','Пик занятых','Переходы'],
    s.slots.map((v,i)=>[interval(v.hour),v.orders,'<span class="s8-bar" style="--pct:'+100*v.starts/Math.max(1,peak)+'%">'+v.starts+'</span>',f.slots[i].starts,v.continuing,v.ends,v.staff,v.carry,v.returning,v.peak,v.transfers]))+
    '<p>Новые смены начинаются в начале интервала. «Завершили» — смены, закончившиеся к этой границе. Занятые на старте продолжают ходку из предыдущего слота. Перейти в соседнюю зону можно после возврата на ДС.</p>'+
    '<details open><summary>Назначения по микрозонам</summary><label>Интервал <select data-k="slot">'+s.slots.map((v,i)=>'<option value="'+i+'" '+(v.starts===peak?'selected':'')+'>'+interval(v.hour)+'</option>').join('')+'</select></label><div data-k="zones"></div></details>'+
    '<details><summary>Фактические SLA и опоздания · Superset 3035</summary>'+
    table(['Регламент доставки','Заказы','Позже интервала','Доля, %'],p.sla.map(v=>[v.value==null?'Не указан':v.value+' мин',v.orders,v.late,v.orders?fmt(100*v.late/v.orders):'—']))+
    '<p>Измеренные опоздания относятся к исходным заказам. Модель не прогнозирует их снижение.</p></details>'+
    '<p>Часы обещанного интервала используются как ориентир для отправки. Заказы распределены по долям Geoheat в каждом слоте. '+(p.missing.length?'Пропущенные измерения исключены из весов ('+p.missing.map(m=>'М'+m.zone+' '+interval(m.hour)).join(', ')+'). ':'')+
    'Регламент и среднее время — два приближения длительности развоза пула. Без SLA используется резервный норматив 90 минут в режиме регламента. Возврат прибавляется отдельно.</p>';
   function detail(){
    const i=+el('slot').value;
    const slot=s.slots[i];
    el('zones').innerHTML=table(['Зона','Заказы, оценка','Новые смены','Ходки','Переходы в зону','Из зоны','Соседи'],slot.zones.map((v,j)=>['М'+(j+1),p.missing.some(m=>m.zone===j+1&&m.hour===slot.hour)?'—':v.orders,v.start,v.trips,v.inbound,v.outbound,p.edges[j].map(k=>'М'+(k+1)).join(', ')]));
   }
   el('slot').onchange=detail;detail();
  }catch(e){if(stamp===rev)b.textContent='Проверить расчёт не удалось. Проверьте снимок SLA и границы зон.'}
 }
 for(const k of ['pool','back','basis'])el(k).onchange=render;
 return render();
}
