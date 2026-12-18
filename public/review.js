'use strict';
function mountReview(root,day,load){
 const fmt=v=>v==null?'—':Number(v).toLocaleString('ru-RU',{maximumFractionDigits:2});
 const pct=v=>v==null?'—':fmt(v)+' %';
 const hh=h=>String(h).padStart(2,'0')+':00';
 const table=(cols,rows)=>'<div class="hx-scroll"><table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 root.innerHTML=`<header><div><small>BBA-09 · 7745 · ${day}</small><h2>Доставки и проверка графика</h2></div><b>Пул до 5 заказов</b></header>
 <div class="hx-tools"><label>Возврат по модели <select data-r="back">${[10,15,20,30].map(m=>'<option value="'+m+'" '+(m===15?'selected':'')+'>'+m+' мин</option>').join('')}</select></label>
 <label>Ставка, ₽/ч <input data-r="rate" type="number" min="0" step="any" placeholder="Нет тарифа"></label>
 <label>Часы по табелю <input data-r="hours" type="number" min="0" step="any" placeholder="Нет табеля"></label></div>
 <div data-r="body"></div>`;
 const el=k=>root.querySelector('[data-r="'+k+'"]');
 let rev=0;
 async function render(){
  const stamp=++rev,b=el('body');b.textContent='Сверка…';
  try{
   const [x,y]=await load(+el('back').value);
   if(stamp!==rev)return;
   if(!x||!y){b.textContent='Нужны снимки BBA-08 и доставки за выбранную дату.';return}
   const l=x.ledger;
   const cards=[['Заказы',fmt(x.total)],['Поздние',fmt(x.late)+' · '+pct(100*x.late/x.total)],['Курьеры с интервалами',x.crew],['Часы доставки',fmt(x.observedHours)],['Пик готовых заказов',x.waitPeak]];
   const replay=r=>fmt(r.late)+' / '+fmt(r.paired);
   b.innerHTML='<div class="s8-count">'+cards.map(([label,value])=>'<div>'+label+'<strong>'+value+'</strong></div>').join('')+'</div>'+
    '<p>'+(l?'Загружен журнал событий ДС.':'Журнал смен, пулов, возвратов и очереди не получен. Прочерк означает отсутствие данных.')+' Доставка измерена по '+fmt(x.total-x.excluded)+' заказам. Перекрывающиеся интервалы одного курьера объединены.</p>'+
    table(['За календарные сутки','Факт','План по SLA','План по среднему'],[
     ['Начало смен',fmt(l?.starts),x.plan.starts,y.plan.starts],
     ['Часы смен внутри суток',fmt(l?.hours),fmt(x.plan.hours),fmt(y.plan.hours)],
     ['Ходки',fmt(l?.trips),x.plan.trips,y.plan.trips],
     ['Часы на ходках с возвратом',fmt(l?.busy),fmt(x.plan.busy),fmt(y.plan.busy)],
     ['Загрузка с возвратом',pct(l?.util),pct(x.plan.util),pct(y.plan.util)],
     ['Опоздания при исходном старте¹',fmt(x.observed.base)+' / '+fmt(x.observed.paired),replay(x.observed),replay(y.observed)],
     ['Более ранняя отправка¹','Сценарий',replay(x.ready),replay(y.ready)]])+
    '<div data-r="cost"></div><p>¹ Проверка доступности смен на '+x.packets+' расчётных группах с исходной длительностью доставок без ограничений по зонам. Первый сценарий допускает только задержку старта. Второй разрешает отправку после сборки и с учётом начала обещанного интервала. Это оценка чувствительности, не прогноз экономии или качества.</p>'+
    '<p>По '+x.runs+' интервалам работы найдено '+x.gaps+' пауз, медиана '+fmt(x.medianGap)+' мин. Из них '+x.shortGaps+' короче выбранного возврата. Паузы могут включать ожидание, перерыв или другие задания. Медиана от сборки до старта доставки — '+fmt(x.waitMedian)+' мин. Пик готовых заказов не измеряет очередь курьеров.</p>'+
    (l?'<p>Подтверждённые возвраты · '+l.returns+'. Время обратного пути · '+fmt(l.returnHours)+' ч. В очереди · '+fmt(l.queueHours)+' ч.</p>':'')+
    '<details><summary>По слотам · доставка, ожидание и опоздания</summary>'+
    table(['Слот','Заказы','Позже','Пик доставляющих','Часы доставки','Пик готовых','Смена SLA','Смена по среднему','Позже¹ факт','SLA¹','Среднее¹'],
    x.slots.map((v,i)=>[hh(v.hour)+'–'+hh(v.hour+2),v.orders,v.late,v.peak,fmt(v.observedHours),v.waiting,v.staff,y.slots[i].staff,v.pairedLate,v.replayLate,y.slots[i].replayLate]))+
    '<p>Заказы и опоздания отнесены к обещанному интервалу. Занятость и ожидание относятся ко времени события. Готовые заказы включают собранные заранее.</p></details>';
   function cost(){
    const rate=+el('rate').value,actual=+el('hours').value||l?.hours;
    const valid=rate>0&&Number.isFinite(rate);
    const money=v=>v==null?'—':fmt(v)+' ₽';
    el('cost').innerHTML=table(['Затраты','Текущий график','По SLA','По среднему'],[
     ['По единой ставке',money(valid&&actual>0?actual*rate:null),money(valid?x.plan.hours*rate:null),money(valid?y.plan.hours*rate:null)]])+
     '<p>Начислено по журналу · '+money(l?.paidRub)+'. Для расчёта по общей ставке введите ₽/ч и при наличии часы табеля за сутки. Поля не сохраняются.</p>';
   }
   el('rate').oninput=cost;el('hours').oninput=cost;cost();
  }catch{if(stamp===rev)b.textContent='Не удалось сверить данные. Проверьте снимки BBA-08 и BBA-09.'}
 }
 el('back').onchange=render;return render();
}
