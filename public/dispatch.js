'use strict';
async function mountDispatch(root,load){
 const f=n=>n==null?'—':Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
 const pct=(n,total)=>total?f(100*n/total)+' %':'—';
 const label=s=>[s.lo,s.hi].map(h=>String(h).padStart(2,'0')+':00').join('–');
 const table=(cols,rows)=>'<div class="hx-scroll"><table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const el=k=>root.querySelector('[data-d="'+k+'"]');
 try{
  const p=await load();
  if(!p){root.textContent='Для анализа выдачи нужен снимок BBA-09.';return}
  const options=[...p.slots,...p.hours,p.day];
  root.innerHTML=`<header><div><small>BBA-10 · ДС 7745 · ${p.date}</small><h2>Сборка, выдача и доставка</h2></div>
  <select aria-label="Интервал обещания" data-d="slot">${options.map((s,i)=>'<option value="'+i+'" '+(i===8?'selected':'')+'>'+label(s)+'</option>').join('')}</select></header>
  <p>Курьерские заказы по началу обещанного интервала. Данные Superset 3035. ${p.enriched?'':'Доступен только снимок BBA-09. Индивидуальные нормативы и начало сборки отсутствуют.'}</p><div data-d="report"></div>`;
  function draw(){
   const a=options[+el('slot').value],b=a.byBudget;
   const stats=[['Заказы',a.n],['Опоздали',a.late+' · '+pct(a.late,a.n)],['Старт после срока',a.lateDispatch+a.lateAssembly],['Медиана опоздания',f(a.lateTimes.over)+' мин']];
   const rows=[['К окончанию сборки',b.assembly,'Заказ собран, когда осталось меньше норматива доставки'],['Между сборкой и стартом',b.dispatch,'При готовности времени хватало, при старте — уже нет'],['На доставке',b.road,'На старте оставался полный норматив'],['Нет данных',b.unknown,'Не хватает отметок или норматива']];
   const metric=(name,key)=>[name,f(a.onTime[key]),f(a.lateTimes[key])];
   el('report').innerHTML='<div class="s8-count">'+stats.map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('')+'</div>'+
    '<h3>Когда перестало хватать времени по нормативу</h3>'+
    table(['Этап','Заказы','Доля опозданий','Правило'],rows.map(([t,v,d])=>[t,v,pct(v,a.late),d]))+
    '<p>Контрольная точка — конец обещанного интервала минус норматив самой доставки. Каждый опоздавший заказ учтён один раз. Время назначения и передачи курьеру отдельно не записано.</p>'+
    '<p>Отдельные признаки могут пересекаться. Нарушение регламента сборки отмечено у '+a.assemblyFlag+' заказов из '+a.n+'. Превышение времени в пути — у '+a.overTravel+' из '+a.sources+' опоздавших с известным нормативом.</p>'+
    table(['Медианы, минуты','Вовремя','С опозданием'],[metric('Сборка','assembly'),metric('От готовности до старта','wait'),metric('В пути','drive'),metric('Запас до срока на старте','slack')])+
    '<details open><summary>Формирование пулов и выдача</summary>'+
    '<p>Гипотеза объединяет старты одного курьера за 2 минуты от первого старта. ID пула недоступен. Из '+b.dispatch+' опозданий на этапе выдачи у '+a.beforeGroup+' запас исчерпан до готовности последнего заказа предполагаемой группы, у '+a.afterGroup+' — после неё. Без надёжного сопоставления с группой — '+a.noGroup+'.</p>'+
    '<p>У опоздавших в сопоставленных группах медиана от готовности своего заказа до последнего в группе — '+f(a.lateHold)+' мин, затем до первого старта — '+f(a.lateFree)+' мин. Медианы не складываются.</p>'+
    table(['Разброс старта','Группы с заказами интервала','Из них с 2+ заказами','Заказы в группах 2+','Группы крупнее 5','Потеря запаса до готовности группы','После готовности'],a.sensitivity.map(v=>[v.minutes+' мин',v.groups,v.multi,v.orders,v.above5,v.before,v.after]))+
    '<p>Группы могут включать заказы из других интервалов. Число групп зависит от выбранного порога. Превышение пяти не доказывает нарушение размера пула.</p></details>'+
    '<details><summary>Что изменит ускорение выдачи</summary>'+
    table(['Лимит ожидания','Успели бы · каждый отдельно','Успели бы · группы сохранены'],a.caps.map(v=>[v.cap+' мин',v.recovered,v.grouped]))+
    '<p>Сколько опоздавших могли бы успеть при прежней длительности пути. В первом сценарии сокращается ожидание каждого заказа с момента сборки. Во втором сдвигается вся группа после последней сборки с учётом начала обещанного интервала. Наличие свободных курьеров не проверяется. Это сценарии, не прогноз.</p></details>'+
    '<details><summary>Регламент заказа и сравнение часов</summary>'+
    table(['Весь заказ','Заказов','Поздние','Доля','Сборка позже норматива'],a.sla.map(v=>[v.sla+' мин',v.n,v.late,pct(v.late,v.n),v.assembly]))+
    table(['Час','Заказы','Позже','Сборка','До старта','В пути','Без данных'],p.hours.map(v=>[label(v),v.n,v.late,v.byBudget.assembly,v.byBudget.dispatch,v.byBudget.road,v.byBudget.unknown]))+'</details>'+
    '<details open><summary>Оплата по зоне доставки</summary>'+
    '<p>Ближняя 30 мин — '+p.rates[30]+' ₽, дальняя 60 мин — '+p.rates[60]+' ₽, экспресс 20 мин — '+p.rates[20]+' ₽. По признаку экспресса в источнике — '+f(a.express)+'. Расчётный диапазон оплаты — от '+f(a.minCost)+' до '+f(a.maxCost)+' ₽. Регламент заказа не определяет тарифную зону.</p>'+
    '<div class="hx-tools"><label>Ближние <input type="number" min="0" data-d="near" placeholder="Количество"></label><label>Экспресс <input type="number" min="0" data-d="express" value="'+(a.express??'')+'"></label><b data-d="amount"></b></div></details>';
   function calc(){
    const n=el('near').value,e=el('express').value,left=a.n-Number(n)-Number(e);
    const ok=[n,e].every(v=>v!==''&&Number.isInteger(+v)&&+v>=0)&&left>=0;
    el('amount').textContent=ok?'Дальние · '+left+'   /   Всего · '+f(n*p.rates[30]+left*p.rates[60]+e*p.rates[20])+' ₽':'Укажите количество в пределах '+a.n+' заказов';
   }
   el('near').oninput=calc;el('express').oninput=calc;calc();
  }
  el('slot').onchange=draw;draw();
 }catch{root.textContent='Не удалось сверить данные выдачи за выбранную дату.'}
}
