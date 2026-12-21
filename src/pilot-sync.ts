import type {Database} from 'bun:sqlite';
import {refreshGeoheat} from './geoheat';
import {geometry,init,metricKey,read,save} from './hex';
import {build,finalize} from './hex-plan';
import {compareStores,totals} from './benchmark';
import {probe,query,shops} from './superset';
import {fetchPilot} from './source15';
import {queueFrames} from './desk15';

const refs=shops.filter(id=>id!==7745);
const running=new Map<string,string>();
const prefix=(shop:string)=>'pilot/'+shop+'/';
export function pilotState(db:Database,shop:string,day:string){
  init(db);
  const key=prefix(shop)+day;
  return {progress:running.get(key)??null,snapshot:running.has(key)?null:read(db,key+'/snapshot')??null};
}
async function synchronize(db:Database,shop:string,day:string){
  const base=prefix(shop),key=base+day;
  const progress=(message:string)=>running.set(key,message);
  const snapshot:any={shop,day,at:Date.now(),store:null,plan:null,comparisons:[],frames:[],messages:[]};
  const previous=read(db,key+'/snapshot');
  progress('Superset · доставленные заказы и сопоставимые группы');
  const metrics=['qty_orders_delivered','qty_not_in_slot_all','qty_not_in_slot_above_all','qty_collection_delay_all'];
  const ids=[...new Set([Number(shop),...refs])];
  const report=await probe(Bun.env,fetch,false,{day,ids,save(){}},async(dataset,chart)=>{
    const expr=dataset.metrics.find((m:any)=>m.metric_name==='avg_qty_delivered_per_1_courier')?.expression??'';
    const status=expr.match(/status_name\s*=\s*'([^']+)'/i)?.[1];
    if(!status)throw Error();
    const body=query(day,metrics,ids),q=body.queries[0];
    q.filters.push({col:'delivery_type_group',op:'IN',val:['Курьеры']},{col:'status_name',op:'IN',val:[status]});
    q.columns.push('time_supply','sla_order_time','slots');
    q.row_limit=5000;
    const result=(await chart('segments',body)).result[0];
    if(result.error||!Array.isArray(result.data)||result.data.length>=q.row_limit)throw Error();
    const rows=result.data;
    if(rows.some((r:any)=>!ids.includes(r.shopno)||!totals([r])))throw Error();
    snapshot.daily=totals(rows.filter((r:any)=>r.shopno===Number(shop)));
    snapshot.comparisons=compareStores(rows,Number(shop),refs);
  });
  if(!report.ok)snapshot.messages.push('Superset · ошибка загрузки групп ('+report.stage+')');
  else if(!snapshot.daily)snapshot.messages.push('Superset · за дату нет завершённых курьерских доставок');
  if(snapshot.daily){
    progress('Superset · восстановление очереди по событиям');
    try{
      const data=await fetchPilot(day,Number(shop));
      snapshot.frames=queueFrames(data.orders);
    }catch{snapshot.messages.push('Superset · события для очереди недоступны')}
  }
  progress('Geoheat · карточка точки и текущие контуры');
  let reason='';
  const geo=await refreshGeoheat(db,Bun.env,fetch,async(s,_get,polygon)=>{
    const store=s.stores.find(x=>x.id===shop);
    snapshot.store=store??null;
    if(!store?.zones.length){
      snapshot.messages.push(store?'Geoheat не вернул контуры доставки для этой точки':'Точка отсутствует в ответе Geoheat');
      return;
    }
    const {cells,shape}=geometry(store);
    const scope={pilot:store,at:s.updatedAt,results:[]};
    save(db,base+'scope/'+day,scope);
    const stamp=(h:number)=>new Date(Date.parse(day)+h*3600000).toISOString();
    type Poly=typeof shape[number];
    async function collect(polys:Poly[],hourly:boolean,stage:string){
      const hours=hourly?Array.from({length:12},(_,i)=>i*2):[-1];
      let finished=0;
      for(const poly of polys)for(const h of hours){
        progress(stage+' · '+(++finished)+' / '+polys.length*hours.length);
        const k=base+metricKey(day,poly,h);
        if(read(db,k)!==undefined)continue;
        await Bun.sleep(200);
        const from=h<0?day:stamp(h).slice(0,19)+'+03:00';
        const to=h<0?stamp(24).slice(0,10):stamp(h+2).slice(0,19)+'+03:00';
        try{
          const body=await polygon!('polygon',{from,to,store_ids:[shop],check_type:'online',polygon:{type:'Polygon',coordinates:poly}});
          const m=body.stores?.[shop],n=m?.polygon_order_count;
          if(!Number.isSafeInteger(n)||n<0||n>m.order_count)throw Error();
          save(db,k,{n,minutes:m.polygon_mean_delivery_time,status:200});
        }catch(e){if((e as any).status!==404)throw e;save(db,k,{n:null,status:404})}
      }
    }
    await collect([...shape,...cells.map(c=>c.poly)],false,'Geoheat · дневной спрос');
    await collect([...shape,...store.zones.filter(z=>z.minutes<60).flatMap(z=>z.polygons)],true,'Geoheat · профили по слотам');
    progress('Расчёт связных микрозон');
    reason='Не удалось сверить спрос и построить связные зоны';
    const plan=build(db,day,base);
    reason='';
    await collect(plan.zones.map(z=>z.poly),true,'Geoheat · проверка микрозон по слотам');
    reason='Суммы по слотам расходятся с контрольным контуром';
    snapshot.plan=finalize(db,plan,base);
  },1800000,[shop]);
  if(!geo.ok)snapshot.messages.push(reason||'Geoheat · ошибка загрузки ('+geo.stage+')');
  if(!geo.ok&&previous?.plan){snapshot.plan=previous.plan;snapshot.store=previous.store;snapshot.messages.push('Показан предыдущий сверенный план')}
  if(!report.ok&&previous?.daily){snapshot.daily=previous.daily;snapshot.comparisons=previous.comparisons;snapshot.frames=previous.frames;snapshot.messages.push('Показаны сохранённые данные Superset')}
  snapshot.completedAt=Date.now();
  save(db,key+'/snapshot',snapshot);
}
export function startPilotSync(db:Database,shop:string,day:string){
  init(db);
  const key=prefix(shop)+day;
  if(!running.has(key)){
    const marker=key+'/pending';
    if(!read(db,marker)){
      db.transaction(()=>{
        save(db,marker,{shop,day});
        // Completed snapshots stay readable while a fresh measurement is collected.
        if(read(db,key+'/snapshot')?.plan)db.query('DELETE FROM hex_cache WHERE k GLOB ? OR k GLOB ?')
          .run(key+'/-1/*',key+'/[0-9]*/*');
      })();
    }
    running.set(key,'Начало синхронизации');
    void synchronize(db,shop,day).catch(()=>{
      const previous=read(db,key+'/snapshot')??{shop,day,comparisons:[],frames:[]};
      save(db,key+'/snapshot',{...previous,messages:['Ошибка синхронизации. Повторите загрузку.']});
    }).finally(()=>{
      db.query('DELETE FROM hex_cache WHERE k=?').run(marker);
      running.delete(key);
    });
  }
  return {progress:running.get(key)};
}

export function resumePilotSync(db:Database){
  init(db);
  const pending=db.query("SELECT payload FROM hex_cache WHERE k GLOB 'pilot/*/*/pending'").all() as {payload:string}[];
  for(const row of pending){
    const {shop,day}=JSON.parse(row.payload);
    startPilotSync(db,shop,day);
  }
}
