(()=>{
const {days}=window.BBA14,$=id=>document.getElementById(id);
let day=3,shop=0,minute=120;
const fmt=v=>v==null?'—':Number(v).toLocaleString('ru-RU',{maximumFractionDigits:2}),pct=v=>v==null?'—':fmt(v)+' %';
const stamp=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0'),date=d=>d.day.slice(-2)+'.12';
const table=(heads,rows,on=-1)=>'<div class="scroll"><table><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map((r,i)=>'<tr class="'+(i===on?'on':'')+'">'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const cards=items=>'<div class="kpi">'+items.map(([a,b])=>'<div>'+a+'<b>'+fmt(b)+'</b></div>').join('')+'</div>';
const times=a=>[...new Set(a)].sort((x,y)=>x-y).map(t=>stamp(t)+' × '+a.filter(v=>v===t).length).join('　')||'—';
function plot(rows,lines){
 const max=Math.max(5,Math.ceil(Math.max(...rows.flatMap(r=>lines.map(([k])=>r[k])))/5)*5);
 const x=i=>36+i*2.7,y=n=>146-130*n/max;
 const axis=[0,.5,1].map(n=>'<path stroke="#d7e3e7" d="M36 '+y(n*max)+'H1008"/><text x="29" y="'+(y(n*max)+4)+'" text-anchor="end">'+fmt(n*max)+'</text>').join('');
 const ticks=[0,60,120,180,240,300,360].map(i=>'<text x="'+x(i)+'" y="167" text-anchor="middle">'+stamp(840+i)+'</text>').join('');
 return '<div class="legend14">'+lines.map(([k,color,label])=>'<span><b style="background:'+color+'"></b>'+label+' · '+rows[minute][k]+'</span>').join('')+'</div><div class="chartbox"><svg class="plot" viewBox="0 0 1040 182" font-size="12" fill="#46636c"><rect x="360" width="324" y="8" height="138" fill="#edf1f4"/>'+axis+ticks+lines.map(([k,c])=>'<polyline stroke="'+c+'" stroke-width="2.1" fill="none" points="'+rows.map((r,i)=>x(i).toFixed(1)+','+y(r[k]).toFixed(1)).join(' ')+'"/>').join('')+'<line x1="'+x(minute)+'" x2="'+x(minute)+'" y1="8" y2="147" stroke="#1b3643" stroke-dasharray="4 3"/></svg></div>';
}
function frame(){
 const d=days[day],s=d.shops[shop],r=s.rows[minute];
 $('title').textContent='ДС '+s.id+' · '+date(d);
 $('clock').textContent=stamp(r.t);$('slider').value=minute;
 $('frame').innerHTML=cards([['Открытая очередь',r.open],['На будущие окна',r.future],['Доставляют',r.driving],['Возвращаются¹',r.returning],['В паузе¹',r.idle],['Возврат за 10 мин¹',r.soon]])+
 plot(s.rows,[['queue','#345079','Все готовые'],['open','#00806d','Окно открыто'],['urgent','#ce7225','Не хватает полного SLA'],['expired','#b93548','Срок истёк']])+
 plot(s.rows,[['active','#687689','Всего в расчёте¹'],['driving','#006f68','На доставке'],['returning','#d37821','Возврат¹'],['idle','#7561bd','Пауза¹']])+
 table(['Готовы','Ждут сборки остальных','Группа готова','Неточно','Выдано за минуту','Возвраты¹ за минуту'],[[r.queue,r.forming,r.packed,r.unknown,r.sent,r.returns]])+
 '<p>¹ Расчёт по последовательности выездов. Наличие свободного курьера на ДС требует подтверждения. События показаны за минуту до указанного времени включительно.</p>';
 $('frame').querySelectorAll('svg').forEach(svg=>svg.onclick=e=>{const b=svg.getBoundingClientRect();setMinute(Math.round(((e.clientX-b.left)/b.width*1040-36)/2.7))});
}
function setMinute(i){minute=Math.max(0,Math.min(359,i));frame()}
$('slider').oninput=e=>setMinute(+e.target.value);
$('back').onclick=()=>setMinute(minute-15);$('next').onclick=()=>setMinute(minute+15);
function render(){
 const d=days[day],a=d.main,c=a.chosen,z=a.zero;
 $('controls').innerHTML=days.map((v,i)=>'<button aria-pressed="'+(i===day)+'">'+date(v)+'</button>').join('')+'<select aria-label="ДС на графике">'+d.shops.map((s,i)=>'<option value="'+i+'" '+(i===shop?'selected':'')+'>ДС '+s.id+'</option>').join('')+'</select>';
 $('controls').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{day=i;render()});
 $('controls').querySelector('select').onchange=e=>{shop=+e.target.value;render()};
 frame();
 const cohort=days.map(v=>{
 const x=v.shops[0],r=x.summary.at,q=v.main.chosen;
 return [date(v),r.queue,r.open,r.driving,r.returning,r.idle,x.late+' / '+x.n,q.pre,v.variants[3].pre]});
 const schedule=days.map(v=>{const x=v.main.chosen;return [date(v),...[900,915,930,945].map(t=>x.arrivals.filter(k=>k===t).length),x.pre,times(x.arrivals.filter(t=>t>=960))]});
 const comp=d.comparison;
 $('tables').innerHTML='<section><h2>ДС 7745 · состояние в 16:00 и дополнительный резерв</h2>'+
 table(['День','Готовы','Окно открыто','Доставляют','Назад¹','Пауза¹','Опоздали 16–18','До 16 для 14–18','До 16 для 16–18'],cohort,day)+
 '<p class="callout">Последние два столбца — два отдельных сценария. Их нельзя складывать. Расчёт использует фактическое время в пути и известные постфактум опоздания. Это оценка резерва сверх наблюдаемой работы.</p></section>'+
 '<section><h2>Когда вывести резерв · ДС 7745 · окна 14–18</h2>'+table(['День','15:00','15:15','15:30','15:45','До 16:00','Позже · время × человек'],schedule,day)+
 '<p>Здесь указаны новые выходы. Возвратившийся курьер не считается новым выходом. Время округлено вниз до четверти часа.</p>'+
 '<h2 class="pad">'+date(d)+' · чувствительность к возвратам</h2>'+table(['Сценарий','До 16','За весь период','Заказы 14–16¹','Заказы 16–18¹'],[c,...d.variants].map((v,i)=>[['По расстоянию','Возврат 5 мин','Возврат 15 мин','Без использования пауз','Только окно 16–18'][i],v.pre,v.n,i===4?'—':v.earlier,v.peak]),0)+
 '<p>¹ Сколько поздних заказов теоретически можно доставить вовремя при сдвиге всей группы. Включена работа в паузах. Без новых выходов оценка для двух окон составляет '+z.earlier+' и '+z.peak+' соответственно.</p>'+
 '<h2 class="pad">Если ограничить число выходов</h2>'+table(['Лимит резерва','До 16','Успеют дополнительно 14–16','Успеют дополнительно 16–18'],a.curve.map(v=>[v.n,v.pre,v.earlier-z.earlier,v.peak-z.peak]),c.n)+'</section>'+
 '<section><h2>'+date(d)+' · очередь и выдача в 16–18</h2>'+table(['ДС','Полные события','Средняя открытая очередь','Максимум','Время пика','Ждали выдачи, мин','Возвраты¹','Ходок по группам'],d.shops.map(x=>{const v=x.summary;return [x.id,v.n,v.meanQueue,v.max,stamp(v.maxT),fmt(v.wait),v.returns,v.pools]}),shop)+
 '<h2 class="pad">Сравнение с весами ДС 7745</h2>'+table(['ДС','От готовности, мин','После открытия окна, мин','Размер группы на заказ','Опоздали'],[...comp.match.map((v,i)=>[d.shops[i].id,fmt(v.wait),fmt(v.afterWindow),fmt(v.pool),pct(v.late)]),[8471,'—','—','—','—']],shop)+
 '<p>Общий срез · '+comp.n+' заказов 7745. '+(comp.n?'Веса по часу, нормативу и признаку слота.':'Сопоставимых групп на эту дату нет.')+' Первая таблица описывает весь поток каждого ДС, вторая — совпадающие группы.</p></section>';
}
render();
})();
