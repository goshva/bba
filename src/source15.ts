import {probe,query} from './superset';
import {openDatabase} from './db';
import {saved} from './evidence';
import {dates} from './source14';
import type {Database} from 'bun:sqlite';
export const train15='2026-12-10';
export async function fetchPilot(day:string,shop=7745){
 if(!/^\d{4}-\d\d-\d\d$/.test(day))throw Error('date');
 let output:any;
 const r=await probe(Bun.env,async(u,o)=>fetch(u,{...o,signal:AbortSignal.timeout(30000)}),false,{day,ids:[shop],save(){}},async(d,c)=>{
  const b=query(day,['qty_orders_delivered','qty_not_in_slot_above_all'],[shop]);
  b.force=true;
  const q=b.queries[0];
  q.columns.push('id_general','id_order','date_order','date_collected','date_delivery_start','date_supply','date_supply_until','date_delivered','date_status','date_update','status_name','order_distance','sla_delivery_time_all','is_express','id_courier','time_supply','slots','sla_order_time');
  q.filters.push({col:'delivery_type_group',op:'IN',val:['Курьеры']});
  q.row_limit=6000;
  const a=(await c('desk15',b)).result[0];
  if(a.error||!a.data?.length||a.data.length>=6000||a.data.some((x:any)=>Number(x.shopno)!==shop))throw Error('Incomplete data');
  output=normalize(day,a.data);
 });
 if(!r.ok||!output)throw Error('Superset '+r.stage+' '+JSON.stringify(r.http));
 return output;
}
export function normalize(day:string,rows:any[]){
 const epoch=Date.parse(day),minute=(n:any)=>Number.isFinite(n)&&Math.abs(n-epoch)<3*86400000?(n-epoch)/60000:null;
 const hash=(k:any)=>new Bun.CryptoHasher('sha256').update('bba15/'+day+'/'+String(k)).digest('hex').slice(0,16);
 const map=new Map<string,any[]>();
 for(const x of rows){
  const k=String(x.id_general??x.id_order);
  if(!map.has(k))map.set(k,[]);map.get(k)!.push(x);
 }
 const orders=[];
 for(const [key,g] of map){
  const x=g[0],ready=g.map(v=>minute(v.date_collected)),starts=g.map(v=>minute(v.date_delivery_start)),ends=g.map(v=>minute(v.date_delivered));
  const ok=g.some(v=>v.status_name==='Успешно завершен');
  const cancel=g.filter(v=>['Отменен','Вернулся на полки'].includes(v.status_name)).map(v=>minute(v.date_status)).filter(Number.isFinite);
  const c=x.id_courier?hash('c'+x.id_courier):null;
  orders.push({parts:g.map(v=>({created:minute(v.date_order),ready:minute(v.date_collected),start:minute(v.date_delivery_start),end:minute(v.date_delivered),cancel:['Отменен','Вернулся на полки','Не выполнен'].includes(v.status_name)?minute(v.date_status):null,c:v.id_courier?hash('c'+v.id_courier):null,window:minute(v.date_supply),due:minute(v.date_supply_until),distance:v.order_distance,express:!!v.is_express,sla:v.sla_delivery_time_all})),id:hash(key),ready:ready.every(Number.isFinite)?Math.max(...ready):null,
   start:starts.some(Number.isFinite)?Math.min(...starts.filter(Number.isFinite)):null,
   end:ends.every(Number.isFinite)?Math.max(...ends):null,c,
   cancel:cancel.length?Math.min(...cancel):null,window:minute(x.date_supply),due:minute(x.date_supply_until),
   distance:x.order_distance,express:!!x.is_express,sla:x.sla_delivery_time_all,
   hour:x.time_supply,slot:x.slots,order:x.sla_order_time,ok,late:g.some(v=>v.qty_not_in_slot_above_all===1)});
 }
 return {day,orders,updated:Math.max(...rows.map(x=>minute(x.date_update)??-1)),last:Math.max(...rows.flatMap(x=>[minute(x.date_status)??-1,minute(x.date_collected)??-1,minute(x.date_delivery_start)??-1,minute(x.date_delivered)??-1])),statuses:Object.fromEntries([...new Set(rows.map(x=>x.status_name))].map(k=>[k,rows.filter(x=>x.status_name===k).length]))};
}
export async function load15(db:Database,day:string){
 if(saved(db,day,'input15')?.orders?.[0]?.parts)return;
 const snap=await fetchPilot(day),a=snap.orders;
 const prev=saved(db,day,'replay12')?.events;
 console.log(day,snap.statuses,a.length,a.filter((x:any)=>x.ok).length,prev?.total,a.filter((x:any)=>x.ready!==null&&x.due===null).length,Math.round(snap.updated),Math.round(snap.last));
 if(prev)db.query('INSERT OR REPLACE INTO pilot_evidence VALUES(?,?,?)').run(day,'input15',JSON.stringify(snap));
}
if(import.meta.main){const db=openDatabase();try{for(const day of [train15,...dates,...Bun.argv.slice(2)])await load15(db,day)}finally{db.close()}}
