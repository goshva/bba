'use strict';

const auditStates={confirmed:'Подтверждено',review:'Уточнить',missing:'Недоступно',unchecked:'Не проверено'};
function auditTable(head,rows){
  return '<div class="table-wrap"><table><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(cells=>'<tr>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function auditFields(source,stores){
  if(!source.fields.length)return '<p>Проверка остановилась на этапе '+esc(source.stage)+'</p>';
  const columns=stores?stores.map(s=>String(s.id)):[];
  return auditTable(['Данные','Статус',...columns,'Результат'],source.fields.map(f=>{
    const counts=stores?stores.map(s=>number(s.counts?.[f.key])):[];
    const status=f.key==='5431'&&source.http.counts5431>=400?'missing':f.status;
    const failure=f.key==='5431'&&source.http.counts5431>=400?' · HTTP '+source.http.counts5431:'';
    return [esc(f.title)+(stores?'<code>'+esc(f.key)+'</code>':''),
      '<span class="audit-badge '+esc(status)+'">'+esc(auditStates[status])+'</span>',...counts,esc(f.note+failure)];
  }));
}
function auditHttp(source){
  return Object.entries(source.http).map(([k,v])=>esc(k)+' '+esc(v)).join(' · ');
}
function drawAudit(report){
  const {stores,superset,geoheat}=report;
  const pilot=stores.find(s=>s.id===7745);
  const candidates=stores.filter(s=>s.id!==7745&&s.geo?.type==='Даркстор'&&s.geo.minutes.length&&s.counts?.id_order>0);
  const alt=superset.http.counts5431;
  const summary=[
    pilot?.counts?.geo===1?'Для 7745 найдено одно значение geo на '+number(pilot.counts.id_order)+' уникальных ID заказов.':'Координаты заказов 7745 не подтверждены.',
    alt>=400?'Данные 5431 · HTTP '+alt+'.':'',
    'Эталоны с заказами и зонами доставки · '+(candidates.map(s=>s.id).join(', ')||'не подтверждены')+'.'
  ].join(' ');
  $('audit-report').innerHTML='<div class="audit-note"><strong>Проверка координат отдельных заказов</strong><p>'+esc(summary)+'</p></div>'+
    '<h3>Пилот и эталоны</h3>'+auditTable(['Точка','Тип Geoheat','Зоны, мин','ID заказов','Задания доставки','Проверка'],stores.map(s=>{
      const note=!s.geo?'Нет карточки':s.geo.type!=='Даркстор'?'Уточнить номер ДС':!s.geo.minutes.length?'Нет зон':!s.checked?'Нет проверки 3035':!s.counts?'Нет строк за день':s.id===7745?'Пилот':'Есть данные обоих источников';
      return [esc(s.id),esc(s.geo?.type||'—'),esc(s.geo?.minutes.join(' / ')||'—'),number(s.counts?.id_order),number(s.counts?.id_delivery_job),esc(note)];
    }))+
    '<p class="hint">Учтены все статусы заказов. Задание доставки пока нельзя считать ходкой. Зоны Geoheat отражают время доставки, экспертные границы требуют отдельного подтверждения.</p>'+
    '<h3>Geoheat · слои и геометрия</h3>'+auditFields(geoheat)+
    '<h3>Superset · поля 3035 и проверка 5431</h3>'+
    '<p class="hint">В столбцах магазинов указано число уникальных непустых по SQL значений за день. Ноль означает, что COUNT DISTINCT вернул 0. Прочерк означает отсутствие результата. Статус подтверждает доступ к значению, а не бизнес-определение.</p>'+
    auditFields(superset,stores)+
    '<details><summary>HTTP-статусы проверок</summary><p>Superset · '+auditHttp(superset)+'</p><p>Geoheat · '+auditHttp(geoheat)+'</p></details>';
}
async function showAudit(refresh=false){
  const button=$('audit-run'),message=$('audit-status');
  if(button.disabled)return;
  button.disabled=true;
  message.textContent=refresh?'Проверяем источники за вчера по Москве…':'Открываем последний отчёт…';
  try{
    const {report}=await api('/api/audit',refresh?'POST':'GET',refresh?{}:undefined);
    if(!report){
      message.textContent='Запустите проверку за вчера по Москве. Сохраняются только агрегаты и результаты проверок.';
      return;
    }
    message.textContent='Данные за '+report.day+' · проверено '+new Date(report.checkedAt).toLocaleString('ru-RU')+' · повторная проверка доступна через 2 минуты после запуска';
    drawAudit(report);
  }catch{message.textContent='Не удалось получить отчёт. Проверьте соединение с BBA.'}
  finally{button.disabled=false}
}
$('audit-run').onclick=()=>showAudit(true);

function drawSpatial(report){
  const valid=report.rows.filter(row=>Number.isFinite(row.inside));
  const pilot=valid.find(row=>row.id==='7745');
  let split='';
  if(pilot && Number.isFinite(pilot.west) && Number.isFinite(pilot.east)){
    const sum=pilot.west+pilot.east;
    const label=sum===pilot.inside?'Сумма совпадает с целым полигоном':'Сумма отличается от целого полигона';
    const cell=Number.isFinite(pilot.cell)?'<p>Ячейка около 200 × 200 м с центром в ДС · <strong>'+number(pilot.cell)+'</strong> онлайн-заказов. Входит в контрольный полигон.</p>':'';
    split='<div class="audit-note"><strong>7745 · Проверка двух половин</strong><p>Запад '+number(pilot.west)+' + восток '+number(pilot.east)+' = '+number(sum)+'. '+label+'.</p>'+cell+'</div>';
  }
  $('spatial-result').innerHTML=split+(valid.length?auditTable(
    ['ДС','Внутри полигона','Geoheat · онлайн по ДС','Superset · доставлено по ДС','Разность итогов'],
    valid.map(r=>[esc(r.id),number(r.inside),number(r.online),number(r.delivered),Number.isFinite(r.delivered)?number(r.online-r.delivered):'—'])):'')+
    '<p class="hint">Для каждого даркстора проверяется свой прямоугольник около 1,25 × 1,11 км с центром в точке магазина. Это контрольная область, а не зона доставки. Geoheat считает онлайн-заказы по полигону без выдачи адресов. Состав и время учёта заказов в двух системах могут различаться.</p>'+
    '<details><summary>HTTP-статусы проверок</summary><p>Geoheat · '+auditHttp(report.geo)+'</p><p>Superset · '+auditHttp(report.superset)+'</p></details>';
}
async function showSpatial(refresh=false){
  const button=$('spatial-run'),message=$('spatial-status');
  if(button.disabled)return;
  button.disabled=true;
  message.textContent=refresh?'Проверяем контрольные области за позавчера по Москве…':'Открываем отчёт…';
  try{
    const {report}=await api('/api/spatial',refresh?'POST':'GET',refresh?{}:undefined);
    if(!report){
      message.textContent='Проверка охватывает один день за позавчера по Москве. В SQLite сохраняются только агрегаты.';
      return;
    }
    message.textContent='Данные за '+report.day+' · проверено '+new Date(report.checkedAt).toLocaleString('ru-RU')+
      (report.geo.ok?'':' · ошибка Geoheat на этапе '+report.geo.stage)+(report.superset.ok?'':' · ошибка Superset на этапе '+report.superset.stage);
    drawSpatial(report);
  }catch{message.textContent='Не удалось получить результаты проверки полигонов.'}
  finally{button.disabled=false}
}
$('spatial-run').onclick=()=>showSpatial(true);
