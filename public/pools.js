(()=>{
const {results,reps,zoneCounts}=window.BBA13;
const days=[...results].sort((a,b)=>a.day.localeCompare(b.day));
const f=x=>x==null?'—':Number(x).toLocaleString('ru-RU',{maximumFractionDigits:2}),pct=x=>x==null?'—':f(x)+' %';
const interval=i=>i===12?'Сутки':String(i*2).padStart(2,'0')+':00–'+String(i*2+2).padStart(2,'0')+':00';
const name=d=>d.day.slice(-2)+'.12'+(d.day.endsWith('11')?' · проверка':d.day.endsWith('14')?' · настройка':d.geo<12?' *':'');
const tab=(heads,rows,on=-1)=>'<div class="scroll"><table><thead><tr>'+heads.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map((r,i)=>'<tr class="'+(i===on?'on':'')+'">'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const bars=(a,labels)=>'<div class="bars">'+a.map((x,i)=>'<div>'+f(x)+'<i style="height:'+Math.max(1,100*x/Math.max(1,...a))+'px"></i>'+labels[i]+'</div>').join('')+'</div>';
let day=days.findIndex(d=>d.day.endsWith('14')),h=8,choice=31;
const control=document.getElementById('controls'),report=document.getElementById('report');
const select=(key,label,a,i)=>'<label>'+label+'<select id="'+key+'">'+a.map((v,j)=>'<option value="'+j+'" '+(i===j?'selected':'')+'>'+v+'</option>').join('')+'</select></label>';
control.innerHTML=select('date','Декабрь 2026',days.map(name),day)+select('hours','Слот по Москве',Array.from({length:13},(_,i)=>interval(i)),h);
control.querySelector('#date').onchange=e=>{day=+e.target.value;render()};
control.querySelector('#hours').onchange=e=>{h=+e.target.value;render()};
function render(){
 const d=days[day],s=d.actual[h],list=d.variants[0].scenarios,metric=i=>list[i].metrics[h],m=metric(0),b=metric(list.length-1);
 const overview=days.map(v=>{
  const z=v.actual[h],a=v.variants[0].scenarios;
  return [name(v),z.l+' / '+z.n,pct(z.late),f(z.wait),z.expired,pct(a.at(-1).metrics[h].late),pct(a[31].metrics[h].late),pct(a[0].metrics[h].late)];
 });
 const cards=[['Факт · опоздания',s.l+' из '+s.n],['Ожидание выдачи · факт',f(s.wait)+' мин'],['Выезд после срока · факт',s.expired],['BBA-13 · заказов в ходке',f(m.pool)]];
 const selected=list[choice].rule;
 const matrix=Array.from({length:8},(_,i)=>[i+1,...[0,1,2,3].map(j=>{
  const k=1+4*i+j,v=metric(k);
  return '<button class="cell" data-id="'+k+'" style="background:hsl('+(163-1.6*v.late)+' 55% 88%);'+(choice===k?'outline:2px solid #12333f':'')+'">'+pct(v.late)+'</button>';
 })]);
 const details=[['BBA-13',0],['Лимит '+selected.cap+' · '+selected.hold+' мин',choice],['Полный норматив',33],['BBA-12',34]].map(([label,id])=>{
 const x=metric(id);
 return [label,pct(x.late),f(x.trips),f(x.pool),f(x.wait),id===34?'—':f(x.hold),id===34?'—':f(x.queue),f(x.cycle),f(x.back),h===12?'—':f(x.carry),f(x.hours),f(x.reserve)];
 });
 const refs=days.map(v=>{const a=v.actual[h].refs,y=v.variants[0].scenarios[0].metrics[h];return [name(v),a.n,...a.pcts.map(pct),'н/д',y.common,pct(y.commonPct)]});
 const slow=[...d.variants].sort((x,y)=>x.service-y.service).map(v=>{
 const a=v.scenarios;
 return [v.service,...[a.at(-1),a.find(x=>x.rule&&!x.rule.auto&&x.rule.cap===5&&x.rule.hold===10),a.find(x=>x.rule&&!x.rule.auto&&x.rule.cap===8&&x.rule.hold===10),a[0]].map(x=>pct(x.metrics[h].late))];
 });
 report.innerHTML='<div class="cards">'+cards.map(([k,v])=>'<article><span>'+k+'</span><b>'+v+'</b></article>').join('')+'</div>'+
 '<section><h2>'+interval(h)+' · сравнение дней</h2>'+tab(['День','Опоздали / всего','Факт','Готов → выезд, мин','Уже поздно при выезде','BBA-12','8 × 10 мин','BBA-13'],overview,day)+
 '<p class="notice">Три правых столбца — сценарный риск при 4 минутах на адрес. Не используйте его как прогноз фактических опозданий. * За 16 декабря географический профиль взят за 14-е.</p></section>'+
 '<section><h2>'+name(d)+' · где потерян запас времени</h2>'+tab(['До готовности','Между готовностью и выездом','После выезда','Нет отметок'],[[s.before,s.lost,s.road,s.unknown]])+
 '<p>Из '+s.l+' опозданий. Запас исчерпан, когда до конца окна остаётся меньше норматива доставки. Выезд после срока вручения — отдельный показатель.</p></section>'+
 '<section><h2>Сколько заказов выпускать вместе</h2><p>Выберите ячейку, чтобы сравнить её с BBA-13. В строках — предельный размер пула, в столбцах — предельное накопление. Цвет показывает риск опоздания.</p><div class="matrix">'+tab(['Заказов до','0 мин','5 мин','10 мин','15 мин'],matrix)+'</div><p>Лимит в один заказ всегда означает немедленную выдачу при наличии курьера.</p></section>'+
 '<section><h2>Выдача и возврат · '+interval(h)+'</h2>'+tab(['Правило','Риск','Ходки','В пуле','Ожидание','Накопление','Очередь','Цикл','Назад','Заняты на входе','Часы','Вне графика'],details,0)+
 '<p>Времена в минутах, кроме суммарных часов в ходках. Ожидание от готовности включает время до открытия выдачи. «Полный норматив» прекращает накопление при исчерпании нормативного запаса.</p><h2 style="margin-top:20px">BBA-13 · среднее число ходок каждого размера</h2>'+bars(m.size,[1,2,3,4,5,6,7,8])+
 '<p>'+reps+' парных прогонов · '+m.n+' заказов с полными событиями'+(h===12?'':' · '+zoneCounts[h]+' зон')+'.</p></section>'+
 '<section><h2>Фактические заказы по размеру восстановленной группы</h2>'+tab(['Размер','Заказы','Опоздали','Доля','До готовности последнего, мин','Далее до выезда, мин'],s.buckets.map((v,i)=>[i===8?'9+':i+1,v.n,v.late,pct(v.late),f(v.hold),f(v.after)]))+'<p>Группа объединяет выезды одного курьера в пределах двух минут от первого. Это приближение. Средние времена рассчитаны для групп, готовых к первому выезду.</p></section>'+
 '<section><h2>Чувствительность к времени на адрес</h2>'+tab(['Минуты','BBA-12','5 × 10 мин','8 × 10 мин','BBA-13'],slow)+'</section>'+
 '<section><h2>Эталоны · опоздания в сопоставимых группах</h2>'+tab(['День','Объём 7745','7745','6028','8958','9493','8471','В модели','BBA-13'],refs,day)+'<p>Фактические доли приведены к структуре спроса 7745. Отсутствие общей группы показано прочерком.</p></section>';
 report.querySelectorAll('button').forEach(t=>t.onclick=()=>{choice=+t.dataset.id;render()});
}
render();
})();
