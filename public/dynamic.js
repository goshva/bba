(()=>{
const {results,H,D,center,reps}=window.BBA12;
const fmt=v=>v==null?'—':Number(v).toLocaleString('ru-RU',{maximumFractionDigits:2}),pct=v=>v==null?'—':fmt(v)+' %';
let day=results.findIndex(d=>d.day==='2026-12-15');if(day<0)day=0;
let slot=8;
const table=(heads,rows,on=-1)=>'<div class="scroll"><table><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map((r,i)=>'<tr class="'+(on===i?'on':'')+'">'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const interval=h=>h===12?'Сутки':String(h*2).padStart(2,'0')+':00–'+String(h*2+2).padStart(2,'0')+':00';
const date=d=>d.day.slice(8)+'.'+d.day.slice(5,7)+(d===results[0]?' · настройка':d.stats[12].geo!==12?' *':'');
const xy=([x,y])=>[(x-center[0])*6270,-(y-center[1])*11132];
const points=H.flat(2).map(xy),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x0=Math.min(...xs)-12,y0=Math.min(...ys)-12;
const box=[x0,y0,Math.max(...xs)-x0+12,Math.max(...ys)-y0+12].join(' ');
function map(polys,m,max,name){
 const paths=polys.map((poly,i)=>{
 const d=poly.map(r=>'M'+r.map(p=>xy(p).map(v=>v.toFixed(2)).join(',')).join('L')+'Z').join('');
 return '<path fill-rule="evenodd" stroke="white" stroke-width="1.5" fill="hsl(170 53% '+(94-67*m.counts[i]/max)+'%)" d="'+d+'"><title>М'+(i+1)+' · '+fmt(m.counts[i])+' заказа</title></path>';
 });
 const labels=polys.map((p,i)=>{
 const a=p[0].map(xy);let sx=0,sy=0,w=0;
 a.slice(1).forEach(([x,y],j)=>{const [u,v]=a[j],k=u*y-x*v;w+=k;sx+=(u+x)*k;sy+=(v+y)*k});
 return '<text x="'+sx/(3*w)+'" y="'+sy/(3*w)+'" font-size="12" font-weight="700" text-anchor="middle" pointer-events="none" fill="'+(m.counts[i]/max>.58?'white':'#173942')+'">'+fmt(Math.round(m.counts[i]))+'</text>';
 });
 return '<article><h2>'+name+' · '+polys.length+' зон</h2><svg viewBox="'+box+'" role="img" aria-label="'+name+'">'+paths.join('')+labels.join('')+'<circle cx="0" cy="0" r="5" fill="#f97316" stroke="white" stroke-width="2"><title>ДС 7745</title></circle></svg><p>Максимум в одной зоне <strong>'+fmt(Math.max(...m.counts))+'</strong> · средний пул <strong>'+fmt(m.pool)+'</strong></p></article>';
}
function render(){
 const selected=results[day],s=selected.stats[slot],m=s.models;
 const controls=document.getElementById('controls');
 controls.innerHTML=results.map((d,i)=>'<button aria-pressed="'+(day===i)+'">'+date(d)+'</button>').join('')+'<select aria-label="Слот">'+D.map((_,i)=>'<option value="'+i+'" '+(slot===i?'selected':'')+'>'+interval(i)+'</option>').join('')+'</select>';
 controls.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{day=i;render()});
 controls.querySelector('select').onchange=e=>{slot=+e.target.value;render()};
 const max=Math.max(1,...m.flatMap(x=>x.counts));
 const overview=h=>table(['Декабрь 2026','Факт / всего','Факт, %','Выехали позже срока¹','H3 · риск','Динамика · риск','Разница, п. п.','Лучше H3'],results.map(d=>{
 const v=d.stats[h],[a,b]=v.models;
 return [date(d),v.late+' / '+v.n,pct(v.actual),v.expired,pct(a.late),pct(b.late),a.late==null?'—':fmt(b.late-a.late),v.wins+' / '+reps];
 }),day);
 const fields=[['n','Заказы в модели'],['late','Риск опоздания, %'],['trips','Ходки'],['pool','Заказов в ходке'],['wait','Готовность → выезд, мин'],['hold','Из них ожидание пула, мин'],['queue','Из них очередь после ожидания пула, мин'],['cycle','Цикл, мин'],['back','Возврат, мин'],['carry','Заняты на начало слота'],['reserve','Ходки вне графика'],['hours','Курьеро-часы в ходках'],['near','Ближние · 117 ₽'],['far','Дальние · 127 ₽'],['express','Экспресс · 169 ₽'],['pay','Выплаты за заказы, ₽']];
 const ref=h=>table(['День','Заказов ДС','7745','6028','8958','9493','8471','H3 · модель','Динамика · модель'],results.map(d=>{const v=d.stats[h];return [date(d),v.refs.count,...v.refs.pcts.map(pct),'н/д',...v.models.map(x=>pct(x.common))]}),day);
 document.getElementById('report').innerHTML='<section><h2>'+interval(slot)+' · факт и модель</h2>'+overview(slot)+'<p>¹ Крайний срок вручения уже прошёл при выезде. Учтены только полные отметки. Разница рассчитана как динамика минус H3. Отрицательное значение означает меньший риск.</p><p>* За 16 декабря фактические события Superset дополнены географическим профилем 14 декабря. Нулевые значения спроса вместо пропусков не подставлялись.</p></section>'+
 '<div class="maps">'+map(H,m[0],max,'H3')+map(D[slot],m[1],max,'Динамика')+'</div><p>0 <span class="legend"></span> '+fmt(max)+' заказов · оранжевая точка обозначает ДС. На карте округлённые средние.</p>'+
 '<section><h2>'+selected.day+' · '+interval(slot)+' · 3 мин на адрес · '+reps+' парных прогонов</h2>'+table(['Показатель','H3','Динамика'],fields.map(([key,label])=>[label,...m.map(x=>fmt(x[key]))]))+'<h2 style="margin-top:16px">Чувствительность к времени на адрес</h2>'+table(['Минуты','H3 · риск','Динамика · риск','H3 · часы','Динамика · часы'],[s.models,s.slow].map(([a,b],i)=>[i?5:3,pct(a.late),pct(b.late),fmt(a.hours),fmt(b.hours)]))+'<p>Фактическое ожидание от готовности до выезда в среднем '+fmt(s.wait)+' мин. Разброс разницы риска от '+fmt(s.delta[0])+' до '+fmt(s.delta[1])+' п. п.</p></section>'+
 '<section><h2>Сутки · все слоты</h2>'+overview(12)+'</section><section><h2>Опоздания на общем срезе · '+interval(slot)+'</h2>'+ref(slot)+'<h2 style="margin-top:20px">Общий срез за сутки</h2>'+ref(12)+'<p>Столбцы ДС показывают фактические доли с весами пилота. Модели учитывают только заказы с полными отметками.</p></section>';
}
render();
})();
