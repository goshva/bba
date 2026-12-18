(()=>{
const {days,map}=window.BBA15,$=id=>document.getElementById(id);
let index=3,step=7,audit=false,live=null,playing=null;
const clock=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
const fmt=x=>x==null?'—':Number(x).toLocaleString('ru-RU',{maximumFractionDigits:2}),pct=x=>x==null?'—':fmt(x)+' %';
const date=d=>d.day.slice(-2)+'.12';
const current=()=>index<0?live:days[index];
const table=(heads,rows,on=-1)=>'<div class="scroll"><table><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map((r,i)=>'<tr class="'+(i===on?'focus':'')+'">'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const cards=items=>'<div class="kpis">'+items.map(([a,b,c,k])=>'<div class="kpi '+(k||'')+'">'+a+'<strong>'+b+'</strong><small>'+c+'</small></div>').join('')+'</div>';
const legend=a=>'<div class="legend">'+a.map(([name,color])=>'<span><i style="background:'+color+'"></i>'+name+'</span>').join('')+'</div>';
const xy=([x,y])=>[(x-map.center[0])*6270,-(y-map.center[1])*11132];
const path=r=>'M'+r.map(p=>xy(p).map(n=>n.toFixed(1)).join(',')).join('L');
const polygon=p=>p.map(r=>path(r)+'Z').join('');
const xyAll=map.shape.flat(2).map(xy),xs=xyAll.map(p=>p[0]),ys=xyAll.map(p=>p[1]),left=Math.min(...xs)-14,top=Math.min(...ys)-15;
const box=[left,top,Math.max(...xs)-left+14,Math.max(...ys)-top+15].join(' ');
const roads=map.streets.map(r=>path(r)).join('');
const palette=['#d6e7ea','#66cdb3','#f6bd63','#df6049'];
function midpoint(poly){
 const pts=poly[0].map(xy);let x=0,y=0,w=0;
 for(let i=1;i<pts.length;i++){const [a,b]=pts[i-1],[c,d]=pts[i],k=a*d-b*c;w+=k;x+=(a+c)*k;y+=(b+d)*k}
 return [x/(3*w),y/(3*w)];
}
function drawMap(v){
 const polys=map.polys[v.index];
 const zones=polys.map((p,i)=>{
 const z=v.zones[i],color=palette[z.risk>=4?3:z.risk>=2?2:z.risk?1:0];
 return '<g data-z="'+i+'"><title>М'+(i+1)+' · допускается '+z.n+' · риск '+z.risk+'</title><path d="'+polygon(p)+'" fill-rule="evenodd" fill="'+color+'" fill-opacity=".85" stroke="white" stroke-width="2"/></g>';
 });
 const labels=polys.map((p,i)=>{
 let [x,y]=midpoint(p);if(Math.hypot(x,y)<19)y+=24;
 return '<g transform="translate('+x+','+y+')" pointer-events="none"><rect x="-19" y="-10" width="38" height="20" rx="6" fill="#103344"/><text font-weight="600" font-size="10" text-anchor="middle" fill="white" y="3.5">М'+(i+1)+' · '+v.zones[i].n+'</text></g>';
 });
 return '<svg viewBox="'+box+'" aria-label="Расчётное распределение готовых заказов"><path d="'+roads+'" stroke="#b5c9d1" stroke-width="1" fill="none"/>'+zones.join('')+'<path pointer-events="none" d="'+roads+'" stroke="#fff" opacity=".42" stroke-width=".8" fill="none"/>'+labels.join('')+'<circle r="7" stroke="white" stroke-width="2" fill="#092636"/><circle r="2" fill="#88f8dc"/></svg>';
}
function graph(frames){
 const max=Math.max(5,Math.ceil(Math.max(...frames.map(x=>Math.max(x.open,x.urgent,x.forecast)))/10)*10);
 const x=t=>42+(t-840)*2.85,y=n=>157-139*n/max;
 let svg='<svg class="graph" viewBox="0 0 1060 192" fill="#617580" font-size="12"><rect fill="#f2f6f7" x="'+x(960)+'" width="342" y="10" height="147"/>';
 for(const n of [0,.5,1])svg+='<path stroke="#d4e0e5" d="M42 '+y(n*max)+'H1030"/><text x="34" text-anchor="end" y="'+(y(n*max)+4)+'">'+fmt(n*max)+'</text>';
 for(let t=840;t<1200;t+=30)svg+='<text x="'+x(t)+'" y="182" text-anchor="middle">'+clock(t)+'</text>';
 for(const [k,col] of [['open','#0a7d6e'],['urgent','#cb5235'],['forecast','#637bb6']]){
 svg+='<polyline stroke="'+col+'" stroke-width="2.6" fill="none" points="'+frames.map(v=>x(v.t)+','+y(v[k])).join(' ')+'"/>';
 for(const v of frames)svg+='<circle cx="'+x(v.t)+'" cy="'+y(v[k])+'" r="3" fill="'+col+'"><title>'+clock(v.t)+' · '+v[k]+'</title></circle>';
 }
 return svg+'</svg>';
}
function decision(d,v){
 const a=v.fleet;
 const action=v.call?'Предложить +'+v.call+' к '+clock(v.t+15):v.t<885||v.t>=1080?'Вне периода вызова резерва':v.target&&!v.confirmed?'Проверить дефицит на следующем шаге':'Новый вызов не требуется';
 return cards([['Готовы и ждут',v.waiting,'окно открыто у '+v.open],['Под риском SLA',v.urgent,'из них срок истёк у '+v.expired,'hot'],['Доступны¹',a.free,'на доставке '+a.road],['Вернутся за 15 мин¹',a.r15,'за 30 минут — '+a.r30],['Новый резерв','+'+v.call,'предложено всего '+v.proposed,'dark']])+
 '<div class="split"><section><div class="row"><h2>Карта нагрузки</h2><span class="badge">'+v.zones.length+' зон · модель</span></div><p>Метка показывает зону и число заказов, допущенных к выдаче.</p><div class="map" id="map">'+drawMap(v)+'</div>'+legend([['Без риска',palette[0]],['1 заказ',palette[1]],['2–3',palette[2]],['4+ под риском',palette[3]],['ДС','#103344']])+'<div id="zinfo"></div><p>Расположение заказов оценено по расстоянию и спросу 10 декабря.</p></section>'+
 '<section><div class="row"><h2>Решение на '+clock(v.t)+'</h2><span class="badge">Рекомендация</span></div><div class="action '+(v.call?'warn':'')+'"><b>'+action+'</b><p>Потребность '+v.target+' · разброс '+v.low+'–'+v.high+' · два среза подряд '+v.confirmed+'</p></div>'+
 '<div class="row line"><span>Выпустить сейчас¹</span><b>'+v.dispatch+' из '+v.pools.length+' пулов</b></div><div class="row line"><span>Нужен курьер</span><b class="hot">'+v.blockedPools+' пулов</b></div><div class="row line"><span>Продолжить накопление</span><b>'+(v.pools.length-v.ready)+' пулов</b></div><div class="row line"><span>Пулы из соседних зон</span><b>'+v.merged+'</b></div>'+
 '<div class="row line"><span>Прогноз готовности за 15 мин</span><b>'+v.forecast+' зак.</b></div>'+
 '<h2 class="top">Курьеры · оценка</h2><div class="bar">'+[['free','#13a388'],['back','#e5a749'],['road','#30536d']].map(([k,c])=>'<span style="background:'+c+';width:'+100*a[k]/Math.max(1,a.free+a.back+a.road)+'%"></span>').join('')+'</div>'+legend([['Доступны '+a.free,'#13a388'],['Обратно '+a.back,'#e5a749'],['Доставка '+a.road,'#30536d']])+
 '<p class="top">¹ Свободные курьеры и возвраты рассчитаны по уже известным событиям. Резерв не назначен автоматически.</p></section></div>'+
 '<section><div class="row"><h2>Пулы в порядке выдачи</h2><span class="badge">До '+v.cap+' заказов · '+v.eligible+' допущено</span></div><div class="small">'+(v.pools.length?table(['Пул','Зона старта','Заказы','Ожидание, мин','Запас до выезда, мин','Цикл, мин','Что делать'],v.pools.map((p,i)=>[i+1,'М'+(p.z+1)+(p.neighbor?' + соседняя':''),p.n,p.age,p.slack,p.cycle,i<v.dispatch?'Выпустить':i<v.ready?'Найти курьера':'Накопление'])):'<p>Пулов к выдаче нет.</p>')+'</div><p>Запас указан для первого адреса. Отрицательное значение означает, что расчётное время выезда прошло. Состав пулов носит сценарный характер.</p></section>'+
 '<section><h2>Ход смены до '+clock(v.t)+'</h2>'+legend([['Открытая очередь','#0a7d6e'],['Риск SLA','#cb5235'],['Прогноз на 15 мин','#637bb6']])+'<div class="scroll">'+graph(d.frames.slice(0,step+1))+'</div></section>';
}
function review(d){
 const heat=days.map((a,i)=>'<b>'+date(a)+'</b>'+a.frames.map((v,j)=>'<button data-day="'+i+'" data-step="'+j+'" style="background:'+ (v.urgent>45?'#bb4935;color:white':v.urgent>20?'#f59d68':v.urgent>8?'#ffd89c':v.urgent?'#b4e3d6':'#eef4f5')+'" title="'+date(a)+' · '+clock(v.t)+'">'+v.urgent+'</button>').join('')).join('');
 const total=k=>days.reduce((s,x)=>s+x.score[k],0),x=d.score;
 return cards([['Заказы 16–18',fmt(total('n')),'6 дней'],['Опоздали',total('late'),'по факту','hot'],['Сигналы 14–20',total('positives'),'уникальные заказы'],['Верные сигналы',total('tp'),'до конца окна'],['Найдено опозданий',pct(Math.round(total('tp')*1000/total('late'))/10),'от всех опозданий','dark']])+
 '<section><h2>Риск SLA по четвертям часа</h2><p>Число заказов под риском в очереди всех окон. Нажмите на ячейку, чтобы открыть решение в этот момент.</p><div class="scroll"><div class="heat"><span></span>'+[14,15,16,17,18,19].map(h=>'<span style="grid-column:span 4">'+h+':00</span>').join('')+heat+'</div></div></section>'+
 '<section><h2>Только сигналы с 16:00 до 17:45</h2><p>Для заказов окна 16–18 найдено <b>'+total('peakTP')+' из '+total('late')+'</b> опозданий. Из '+total('peakSignals')+' предупреждений '+(total('peakSignals')-total('peakTP'))+' пришлись на своевременные доставки.</p>'+table(['День','Сигналы','Верные','Ложные','Пропущено','Резерв к 16','К 18'],days.map(a=>{const s=a.score;return [date(a),s.peakSignals,s.peakTP,s.peakSignals-s.peakTP,s.late-s.peakTP,s.by16,s.total]}),index)+'</section>'+
 '<section><h2>Сигналы 14–20 по заказам окна 16–18</h2>'+table(['День','Опоздали / всего','Видны в очереди','Сигналы','Верные','Точность','Найдено','Резерв к 16','За пик¹'],days.map(a=>{const s=a.score;return [date(a),s.late+' / '+s.n,s.assessed,s.positives,s.tp,pct(s.precision),pct(s.recall),s.by16,s.total]}),index)+
 '<p class="note">Сигнал учитывается один раз до срока вручения. Заказы, которые успели выдать между срезами, могли не попасть в оценку. ¹ Накопленные предложения выходов к 18:00. Влияние на опоздания не измерено.</p></section>'+
 '<section><h2>'+date(d)+' · прогноз готовности с 16 до 18</h2>'+table(['Срез','Прогноз на 15 мин','Факт за 15 мин','Ошибка по модулю','Вызов резерва'],d.frames.slice(8,16).map((v,i)=>[clock(v.t),v.forecast,d.review[i+8].arrivals,d.review[i+8].diff,'+'+v.call]))+'<p>Средняя абсолютная ошибка '+fmt(x.mae)+' заказа. При повторении недавнего потока — '+fmt(x.naive)+'.</p></section>'+
 '<section><h2>'+date(d)+' · эталоны на общем срезе</h2>'+table(['ДС','Ожидание, мин','После открытия окна, мин','Размер группы на заказ','Опоздания'],[...d.compare.match.map((a,i)=>[[7745,6028,8958,9493][i],fmt(a.wait),fmt(a.afterWindow),fmt(a.pool),pct(a.late)]),[8471,'—','—','—','—']],0)+'<p>Заказов в общем срезе ДС 7745 — '+d.compare.n+'. Веса по часу, нормативу и признаку слота. Для 8471 сопоставимых курьерских данных нет.</p></section>';
}
function render(){
 const d=current(),v=d.frames[step];$('now').className=audit?'':'on';$('audit').className=audit?'on':'';
 $('clockbar').hidden=audit||!v;
 $('dates').innerHTML=days.map((a,i)=>'<button class="'+(index===i?'on':'')+'">'+date(a)+'</button>').join('')+(live&&!audit?'<button class="live '+(index<0?'on':'')+'">Сегодня · '+date(live)+'</button>':'');
 $('dates').querySelectorAll('button').forEach((el,i)=>el.onclick=()=>{stop();index=i===days.length?-1:i;step=index<0?Math.max(0,live.frames.length-1):Math.min(23,step);render()});
 if(!audit&&!v){$('body').innerHTML='<section><h2>Нет свежего среза</h2><p>'+statusText(live)+'</p></section>';return}
 if(!audit){
 $('time').textContent=clock(v.t);$('timebar').max=d.frames.length-1;$('timebar').value=step;
 $('mode').textContent=(index<0?'Сохранённый срез':'История')+' · '+date(d)+' · без будущих событий';
 $('prev').disabled=!step;$('next').disabled=step>=d.frames.length-1;
 $('scale').innerHTML=(index<0?[clock(d.frames[0].t),clock(d.frames.at(-1).t)]:['14:00','15:00','16:00','17:00','18:00','19:00','19:45']).map(x=>'<span>'+x+'</span>').join('');
 }
 $('body').innerHTML=audit?review(d):decision(d,v);
 if(audit){$('body').querySelectorAll('[data-day]').forEach(el=>el.onclick=()=>{index=+el.dataset.day;step=+el.dataset.step;audit=false;render();window.scrollTo(0,0)});return}
 const setZone=i=>{const z=v.zones[i];$('zinfo').textContent='М'+(i+1)+'　·　Заказов '+z.n+'　·　Под риском '+z.risk+'　·　Пулов со стартом здесь '+z.pools};
 setZone(v.zones.findIndex(z=>z.risk===Math.max(...v.zones.map(k=>k.risk))));
 $('map').querySelectorAll('[data-z]').forEach(el=>el.onclick=()=>setZone(+el.dataset.z));
}
function stop(){clearInterval(playing);playing=null;$('play').textContent='▶ По шагам'}
$('timebar').oninput=e=>{stop();step=+e.target.value;render()};
$('next').onclick=()=>{stop();step=Math.min(step+1,current().frames.length-1);render()};
$('prev').onclick=()=>{stop();step=Math.max(step-1,0);render()};
$('play').onclick=()=>{if(playing){stop();return}if(step>=current().frames.length-1)step=0;render();$('play').textContent='Ⅱ Пауза';playing=setInterval(()=>{if(step>=current().frames.length-1){stop();return}step++;render()},1600)};
$('audit').onclick=()=>{stop();if(index<0)index=3;audit=true;render()};
$('now').onclick=()=>{audit=false;render()};
function statusText(a){return ({ok:'Срез '+clock(a.t)+' · последнее событие '+a.age+' мин назад',outside:'Расчёт с 14:00 до 20:00 МСК',vpn:'Нет подключения OpenVPN',pending:'Ожидание данных',stale:'Данные задержаны · '+fmt(a.age)+' мин · расчёт остановлен',unavailable:'Источник недоступен'})[a.status]}
async function sync(){
 try{const a=await (await fetch('/api/desk15',{cache:'no-store'})).json();const follow=index<0&&(!live||step>=live.frames.length-1);live=a;$('status').textContent=statusText(a);if(follow)step=Math.max(0,a.frames.length-1);if(!playing)render()}
 catch{$('status').textContent='Нет связи с сервером'}
}
render();
if(location.protocol!=='file:'&&location.hostname==='127.0.0.1'){sync();setInterval(sync,60000)}
})();
