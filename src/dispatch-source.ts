import {probe,query} from './superset';
import {clean} from './actual-source';
import {openDatabase} from './db';
import {readGrid} from './grid';
import {saved} from './evidence';
import {analyze} from './dispatch';
import type {Database} from 'bun:sqlite';
export function enrich(day:string,rows:any[],control:any[]){
 const snap=clean(day,rows,control);
 const map=new Map<string,any[]>();
 for(const r of rows){
   const key=String(r.id_general??r.id_order);
   if(!map.has(key))map.set(key,[]);
   map.get(key)!.push(r);
 }
 const groups=[...map.values()].filter(g=>g[0].id_courier&&g.every(x=>x.id_courier===g[0].id_courier&&
 x.date_supply_until===g[0].date_supply_until&&x.date_supply===g[0].date_supply&&x.date_delivery_start&&x.date_delivered>x.date_delivery_start&&x.date_supply_until));
 if(groups.length!==snap.legs.length)throw Error('Linkage');
 const legs=snap.legs.map((r,i)=>{
  const g=groups[i],sla=g[0].sla_delivery_time_all;
  const collectStart=g.every(x=>Number.isSafeInteger(x.date_collect_start))?(Math.min(...g.map(x=>x.date_collect_start))-Date.parse(day))/60000:null;
  if(r.start!==(Math.min(...g.map(x=>x.date_delivery_start))-Date.parse(day))/60000||g.some(x=>![0,1].includes(x.qty_collection_delay_all)))throw Error('Invalid timestamps');
  return {...r,assembly:g.some(x=>x.qty_collection_delay_all===1),deliverySla:g.every(x=>x.sla_delivery_time_all===sla)&&Number.isSafeInteger(sla)?sla:null,collectStart};
 });
 for(let h=0;h<24;h++){
  const n=[...map.values()].filter(g=>g[0].time_supply===h&&g.some(x=>x.qty_collection_delay_all===1)).length;
  if(n!==control.filter(r=>r.shopno===7745&&r.time_supply===h).reduce((a,r)=>a+r.qty_collection_delay_all,0))throw Error('Assembly control');
 }
 const expressByHour=Array.from({length:24},(_,i)=>{
 const groupsAtHour=[...map.values()].filter(g=>g[0].time_supply===i);
 if(groupsAtHour.some(g=>g.some(x=>typeof x.is_express!=='boolean'||x.is_express!==g[0].is_express)))return null;
 return groupsAtHour.filter(g=>g[0].is_express).length;
 });
 const data={...snap,legs,expressByHour};analyze(data,control);return data;
}
export async function collect(db:Database,day:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Invalid date');
 const control=saved(db,day,'stages');
 if(!control)throw Error('Missing stages');
 const result=await probe(Bun.env,fetch,false,{day,ids:[7745],save(){}},async(d,c)=>{
  const body=query(day,['qty_orders_delivered','qty_not_in_slot_above_all','qty_collection_delay_all'],[7745]);
  const q=body.queries[0];
  q.columns.push('id_general','id_order','id_courier','date_delivery_start','date_delivered','date_supply','date_supply_until','hour_delivered','time_supply','date_collected','date_collect_start','sla_delivery_time_all','is_express');
  q.filters.push({col:'status_name',op:'IN',val:['Успешно завершен']},{col:'delivery_type_group',op:'IN',val:['Курьеры']});
  q.row_limit=6000;
  const r=(await c('dispatch',body)).result[0];
  if(r.error||r.status&&r.status!=='success'||!Array.isArray(r.data))throw Error();
  const data=enrich(day,r.data,control);
  db.query('INSERT OR REPLACE INTO pilot_evidence(day,kind,payload) VALUES(?,?,?)').run(day,'dispatch10',JSON.stringify(data));
 });
 if(!result.ok)throw Error('No refresh: '+result.stage+' '+JSON.stringify(result.http));
}
if(import.meta.main){const db=openDatabase();try{await collect(db,Bun.argv[2]??readGrid(db)?.day)}finally{db.close()}}
