import type {Database} from 'bun:sqlite';
import {probe,query,shops,yesterday,type AuditChart} from './superset';
import {refreshGeoheat,type AuditLayers} from './geoheat';

const labels:Record<string,string>={
  shopno:'Номер магазина',geo:'География',date_supply:'Начало интервала',date_supply_until:'Конец интервала',
  date_order:'Создание заказа',date_collect_start:'Начало сборки',date_collected:'Завершение сборки',
  date_delivery_start:'Начало доставки',date_delivered:'Завершение доставки',id_courier:'Курьер',
  order_slot:'Продолжительность интервала',order_distance:'Расстояние',zone_cluster:'Кластер зоны',
  in_dark_area:'Принадлежность территории',id_order:'Заказ',id_general:'Группа заказов',
  id_delivery_job:'Задание доставки',sla_delivery_time_all:'Признак SLA',is_returned_store:'Признак возврата',
  latitude:'Широта',longitude:'Долгота',id_trip:'Ходка',id_route:'Маршрут',id_shift:'Смена',date_return:'Время возврата'
};
const uncertain:Record<string,string>={
  id_delivery_job:'Связь задания с ходкой требует проверки',id_general:'Правило объединения требует проверки',
  in_dark_area:'Значения требуют расшифровки',zone_cluster:'Связь с микрозонами не установлена',
  order_distance:'Единица и метод расчёта не подтверждены',sla_delivery_time_all:'Смысл значений требует проверки',
  is_returned_store:'Флаг не определяет время возвращения курьера'
};
type Status='confirmed'|'review'|'missing'|'unchecked';
type Item={key:string,title:string,status:Status,note:string};
type Counts=Record<string,number>;
const item=(key:string,title:string,status:Status,note:string):Item=>({key,title,status,note});
const simple=(key:string)=>({expressionType:'SIMPLE',column:{column_name:key},aggregate:'COUNT_DISTINCT',label:'n_'+key});

// Only grouped counts cross the network. Never select order or courier identifiers as dimensions.
export async function counts(chart:Parameters<AuditChart>[1],day:string,id:3035|5431,keys:string[]){
  const body=query(day,keys.map(simple),shops);
  body.datasource.id=id;
  const result=(await chart('counts'+id,body))?.result?.[0];
  const rows=result?.data;
  if(result?.error||(result?.status && result.status!=='success')||!Array.isArray(rows)||rows.length>shops.length)throw Error();
  const data:Record<string,Counts>={};
  for(const row of rows){
    const shop=String(row.shopno);
    if(!shops.map(String).includes(shop)||data[shop])throw Error();
    const values:Counts={};
    for(const key of keys){
      const raw=row['n_'+key];
      if(!/^\d+$/.test(String(raw))||!Number.isSafeInteger(Number(raw)))throw Error();
      values[key]=Number(raw);
    }
    data[shop]=values;
  }
  return data;
}

export function spatialChecks(day:string){
  const fields:Item[]=[];
  let byShop:Record<string,Counts>|undefined;
  const inspect:AuditChart=async(dataset,chart,_day,catalog)=>{
    const columns=new Map<string,any>(dataset.columns.map((c:any)=>[c.column_name,c]));
    const keys=Object.keys(labels).filter(k=>columns.has(k));
    for(const [key,title] of Object.entries(labels)){
      fields.push(columns.has(key)?item(key,title,'unchecked','Есть в каталоге, нет проверки значений'):
        item(key,title,'missing','Нет поля с таким именем в 3035'));
    }
    byShop=await counts(chart,day,3035,keys);
    for(const field of fields){
      if(field.status==='missing')continue;
      const key=field.key;
      const values=Object.values(byShop).map(v=>v[key]);
      if(!values.length)continue;
      const filled=values.filter(n=>n>0).length;
      const prefix=filled+' из '+values.length+' точек с данными · ';
      field.status=!filled?'missing':uncertain[key]||filled!==values.length?'review':'confirmed';
      field.note=prefix+(uncertain[key]||'проверены уникальные значения');
      if(key==='geo'){
        field.status=filled?'review':'missing';
        field.note=(/string/i.test(columns.get(key)?.type)?'Строка. ':'')+'До '+Math.max(...values)+' уникальных значений на точку. Координаты заказов не подтверждены';
      }
      if(key==='order_slot'){
        const expr=columns.get(key)?.expression??'';
        const minutes=/datediff\s*\(\s*['"]minute['"]\s*,\s*date_supply\s*,\s*date_supply_until\s*\)/i.test(expr);
        if(!minutes&&filled)field.status='review';
        field.note=prefix+(minutes?'разница границ интервала в минутах. Не доказано совпадение с SLA':'формула не подтверждена');
      }
    }
    const coords=item('5431','Альтернативный источник координат','unchecked','Проверка каталога не завершена');
    fields.push(coords);
    const alt=(await catalog())?.result;
    if(alt?.id!==5431||!Array.isArray(alt.columns))throw Error();
    const names=new Set(alt.columns.map((c:any)=>c.column_name));
    const spatial=['latitude','longitude','id_order'];
    if(![...spatial,'shopno','date_supply'].every(k=>names.has(k))){
      coords.status='missing';coords.note='Нет полного набора полей для проверки';return;
    }
    coords.status='review';
    coords.note='В каталоге есть latitude, longitude, id_order, shopno и date_supply. Доступ к значениям не подтверждён';
    const rows=await counts(chart,day,5431,spatial);
    const varied=Object.values(rows).filter(r=>r.latitude>1&&r.longitude>1&&r.id_order>1);
    coords.note='Точки с различными координатами и заказами · '+varied.length+'. Связь со строками 3035 не проверена';
  };
  return {inspect,fields,rows:()=>byShop};
}

export function layerChecks(day:string){
  const fields:Item[]=[];
  const stores:Record<string,{type:string,minutes:number[]}>={};
  const inspect:AuditLayers=async(snapshot,get)=>{
    for(const s of snapshot.stores)stores[s.id]={type:s.type,minutes:s.zones.map(z=>z.minutes).sort((a,b)=>a-b)};
    const pilot=snapshot.stores.find(s=>s.id==='7745');
    async function check(key:string,title:string,fn:()=>Promise<[Status,string]>){
      try{const [state,note]=await fn();fields.push(item(key,title,state,note))}
      catch{fields.push(item(key,title,'unchecked','Нет проверенного ответа'))}
    }
    await check('layers','Пользовательские слои',async()=>{
      const layers=(await get('layers','/api/v1/custom-layers')).custom_layers;
      if(!Array.isArray(layers)) throw Error();
      const ready=layers.filter(l=>l.status==='READY');
      const matches=ready.filter(l=>/микрозон|microzone/i.test(l.name)||shops.some(id=>String(l.name).includes(String(id))));
      fields.push(item('expert','Экспертная нарезка','review','Совпадений по названию или номеру точки · '+matches.length+'. Авторство и границы не подтверждены'));
      return ['confirmed','Видимых слоёв · '+layers.length+', готовы · '+ready.length+', GeoJSON · '+ready.filter(l=>l.is_geojson).length];
    });
    fields.push(item('barriers','Дорожные барьеры','unchecked','Отдельный источник препятствий не подтверждён'),
      item('history','История границ','unchecked','Проверен только текущий снимок'));
    if(!pilot)return;
    const [lon,lat]=pilot.point;
    const box='bbox=['+[lon-.018,lat-.010,lon+.018,lat+.010].join(',')+']';
    const period='from='+day+'&to='+day;
    await check('neighbors','Соседние магазины «ВкусВилл»',async()=>{
      const nearby=(await get('neighbors','/api/v1/stores?'+box)).features;
      const ids=[...new Set<string>(nearby.filter((f:any)=>f.properties?.type==='ВкусВилл')
        .map((f:any)=>String(f.properties.store_id)).filter((id:string)=>/^\d+$/.test(id)))].slice(0,3);
      if(!ids.length)return ['missing','Нет подходящих магазинов в окне вокруг 7745'];
      const zones=(await get('whiteZones','/api/v1/delivery-zones?store_numbers='+ids.join(','))).features;
      const n=zones.filter((z:any)=>ids.includes(String(z.properties?.store_number))&&['MultiPolygon','Polygon'].includes(z.geometry?.type)).length;
      return [n?'confirmed':'review','Точек в окне · '+nearby.length+', проверено соседей · '+ids.length+', зон · '+n+'. Доля исполнения не измерена'];
    });
    await check('iso','Изохрона 7745',async()=>{
      const list=(await get('iso','/api/v1/stores/delivery-isochrones?'+period+'&store_numbers=7745&radius_minutes=5')).features;
      const n=list.filter((f:any)=>['Polygon','MultiPolygon'].includes(f.geometry?.type)&&f.geometry.coordinates?.length).length;
      return [n?'confirmed':'missing','5 минут · полигонов '+n+'. Возврат на ДС не проверен'];
    });
    await check('cells','Пространственная агрегация',async()=>{
      const cells=(await get('cells','/api/v1/stores/hexagons?'+period+'&'+box+'&zoom=13')).features;
      if(!Array.isArray(cells))throw Error();
      return ['review','Ячеек вокруг 7745 · '+cells.length+' при zoom 13. Распределение заказов не подтверждено'];
    });
  };
  return {inspect,fields,stores};
}

export async function runAudit(db:Database){
  const day=yesterday();
  const ss=spatialChecks(day),geo=layerChecks(day);
  const [a,b]=await Promise.all([probe(Bun.env,fetch,false,undefined,ss.inspect),refreshGeoheat(db,Bun.env,fetch,geo.inspect)]);
  const rows=ss.rows();
  const report={day,checkedAt:Date.now(),superset:{http:a.http,stage:a.stage,fields:ss.fields},
    geoheat:{http:b.http,stage:b.stage,fields:geo.fields},
    stores:shops.map(id=>({id,counts:rows?.[id]??null,checked:!!rows,geo:geo.stores[id]??null}))};
  if(rows||Object.keys(geo.stores).length)db.query('INSERT OR REPLACE INTO source_audit(id,report) VALUES(1,?)').run(JSON.stringify(report));
  return report;
}

export function readAudit(db:Database){
  const row=db.query('SELECT report FROM source_audit WHERE id=1').get() as {report:string}|null;
  return row?JSON.parse(row.report):null;
}
