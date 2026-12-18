import {probe,query,shops} from './superset';
import {enrich} from './dispatch-source';
import {openDatabase} from './db';
import {saved} from './evidence';
import {read,fetchHex,metricKey} from './hex';
import type {Database} from 'bun:sqlite';
export const train='2026-12-14';
export async function collect12(db:Database,day:string){
 if(!/^\d{4}-\d\d-\d\d$/.test(day)||new Date(day).toISOString().slice(0,10)!==day)throw Error('Invalid validation date');
 if(saved(db,day,'replay12')?.version===2)return;
 const r=await probe(Bun.env,async(u,o)=>fetch(u,{...o,signal:AbortSignal.timeout(30000)}),false,{day,ids:shops,save(){}},async(d,c)=>{
  async function get(detail:boolean){
   const b=query(day,['qty_orders_delivered','qty_not_in_slot_above_all','qty_collection_delay_all'],detail?[7745]:shops);
   const q=b.queries[0];
   q.columns.push('time_supply','sla_order_time','slots');
   if(detail)q.columns.push('order_distance','zone_cluster','id_general','id_order','id_courier','date_delivery_start','date_delivered','date_supply','date_supply_until','hour_delivered','date_collected','date_collect_start','sla_delivery_time_all','is_express');
   q.filters.push({col:'status_name',op:'IN',val:['Успешно завершен']},{col:'delivery_type_group',op:'IN',val:['Курьеры']});
   q.row_limit=6000;
   const a=(await c(detail?'legs12':'control12',b)).result[0];
   if(a.error||!a.data?.length||a.data.length>=6000)throw Error('Incomplete data');
   return a.data;
  }
  const stages=await get(false),rows=await get(true);
  const events=enrich(day,rows,stages);
  if(!events.legs.length||events.expressByHour.some(x=>x==null))throw Error('Invalid events');
  const g=new Map<string,any[]>();
  for(const x of rows){const k=String(x.id_general??x.id_order);if(!g.has(k))g.set(k,[]);g.get(k)!.push(x)}
  const good=[...g.values()].filter(a=>a[0].id_courier&&a.every(x=>x.id_courier===a[0].id_courier&&x.date_supply_until===a[0].date_supply_until&&x.date_supply===a[0].date_supply&&x.date_delivery_start&&x.date_delivered>x.date_delivery_start&&x.date_supply_until));
  events.legs.forEach((v:any,i)=>Object.assign(v,{express:good[i][0].is_express,distance:good[i][0].order_distance,order:good[i][0].sla_order_time,slot:good[i][0].slots}));
  console.log(day,'clusters',new Set(rows.map((x:any)=>x.zone_cluster)).size,'distance',rows.filter((x:any)=>x.order_distance>0).length,rows.reduce((n:number,x:any)=>n+x.order_distance,0)/rows.length);
  db.query('INSERT OR REPLACE INTO pilot_evidence VALUES(?,?,?)').run(day,'replay12',JSON.stringify({events,stages,version:2}));
 });
 if(!r.ok)throw Error('Superset '+day+' '+r.stage+' '+JSON.stringify(r.http));
}
export function spatial(db:Database,day:string,base:any){
 const get=(p:any)=>Array.from({length:12},(_,i)=>read(db,metricKey(day,p,2*i))?.n);
 const control=get(base.shape[0]),zones=base.zones.map((z:any)=>get(z.poly));
 return control.map((n,i)=>n>0&&zones.every((z:any)=>z[i]!==undefined)&&zones.reduce((s:number,z:any)=>s+(z[i]??0),0)===n?zones.map((z:any)=>z[i]??0):null);
}
if(import.meta.main){
 const db=openDatabase();
 try{for(const day of Bun.argv.slice(2)){
  await collect12(db,day);
  console.log(day,saved(db,day,'replay12').events.total);
  const b=read(db,'result/'+train);
  if(Bun.env.BBA_GEO12==='1')await fetchHex(db,day,'profiles',[...b.shape,...b.zones.map((z:any)=>z.poly)]);
 }}finally{db.close()}
}
