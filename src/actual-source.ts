import {probe,query} from './superset';
import {openDatabase} from './db';
import {saved} from './evidence';
import {readGrid} from './grid';
import type {Database} from 'bun:sqlite';
export type Leg={c:number,start:number,end:number,ready:number|null,due:number,window:number,hour:number,late:number};
export type Snapshot={day:string,raw:number,total:number,late:number,byHour:{count:number,late:number}[],legs:Leg[],excluded:number};
export function clean(day:string,rows:any[],control:any[]):Snapshot{
 const epoch=Date.parse(day);
 if(!Number.isFinite(epoch)||!rows.length||rows.length>=6000)throw Error('Missing or truncated input');
 const groups=new Map<string,any[]>(),couriers=new Map<number,number>();
 const minute=(t:number)=>{if(!Number.isSafeInteger(t)||Math.abs(t-epoch)>3*86400000)throw Error('Time');return (t-epoch)/60000};
 for(const r of rows){
  const key=r.id_general??r.id_order;
  if(r.shopno!==7745||!key||r.qty_orders_delivered!==1||![0,1].includes(r.qty_not_in_slot_above_all)||
    !Number.isInteger(r.time_supply)||r.time_supply<0||r.time_supply>23||Math.floor(minute(r.date_supply)/60)!==r.time_supply||
    r.date_delivered!=null&&new Date(r.date_delivered).getUTCHours()!==r.hour_delivered)throw Error('Source schema or clock');
  const g=groups.get(String(key))??[];g.push(r);groups.set(String(key),g);
 }
 const byHour=Array.from({length:24},()=>({count:0,late:0})),legs:Leg[]=[];
 for(const g of groups.values()){
  const a=g[0],hour=a.time_supply,late=Number(g.some(x=>x.qty_not_in_slot_above_all));
  byHour[hour].count++;byHour[hour].late+=late;
  if(!a.id_courier||g.some(x=>x.id_courier!==a.id_courier||x.date_supply_until!==a.date_supply_until||x.date_supply!==a.date_supply||
    !x.date_delivery_start||!x.date_delivered||x.date_delivered<=x.date_delivery_start||!x.date_supply_until))continue;
  const start=minute(Math.min(...g.map(x=>x.date_delivery_start))),end=minute(Math.max(...g.map(x=>x.date_delivered)));
  const ready=g.every(x=>x.date_collected)?minute(Math.max(...g.map(x=>x.date_collected))):null;
  const due=minute(a.date_supply_until),window=minute(a.date_supply);
  if(!couriers.has(a.id_courier))couriers.set(a.id_courier,couriers.size+1);
  legs.push({c:couriers.get(a.id_courier)!,start,end,ready,due,window,hour,late});
 }
 const expected=control.filter(x=>x.shopno===7745);
 for(const [h,b] of byHour.entries()){
  const a=expected.filter(r=>r.time_supply===h);
  if(b.count!==a.reduce((s,x)=>s+x.qty_orders_delivered,0)||b.late!==a.reduce((s,x)=>s+x.qty_not_in_slot_above_all,0))throw Error('Hourly control '+h);
 }
 if(groups.size!==expected.reduce((n,x)=>n+x.qty_orders_delivered,0))throw Error('Daily control');
 return {day,raw:rows.length,total:groups.size,late:byHour.reduce((a,b)=>a+b.late,0),byHour,legs,excluded:groups.size-legs.length};
}
export async function collectActual(db:Database,day:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Day');
 const control=saved(db,day,'stages');
 if(!control)throw Error('Run demand first');
 const report=await probe(Bun.env,fetch,false,{day,ids:[7745],save(){}},async(d,c)=>{
  const b=query(day,['qty_orders_delivered','qty_not_in_slot_above_all'],[7745]);
  const q=b.queries[0];
  q.columns.push('id_general','id_order','id_courier','date_delivery_start','date_delivered','date_supply','date_supply_until','hour_delivered','time_supply','date_collected');
  q.filters.push({col:'status_name',op:'IN',val:['Успешно завершен']},{col:'delivery_type_group',op:'IN',val:['Курьеры']});
  q.row_limit=6000;
  const a=(await c('legs',b)).result[0];
  if(a.error||a.status&&a.status!=='success'||!Array.isArray(a.data))throw Error('Invalid response');
  const snap=clean(day,a.data,control);
  db.query('INSERT OR REPLACE INTO pilot_evidence(day,kind,payload) VALUES(?,?,?)').run(day,'legs9',JSON.stringify(snap));
  const l=snap.legs;
  console.log('raw, orders, late, valid, couriers, conflicts, no ready, max duration',snap.raw,snap.total,snap.late,l.length,new Set(l.map(x=>x.c)).size,l.filter(x=>Number(x.end>x.due)!==x.late).length,l.filter(x=>x.ready==null).length,Math.max(...l.map(x=>x.end-x.start)));
 });
 if(!report.ok)throw Error('No validated snapshot '+JSON.stringify(report.http));
}
if(import.meta.main){const db=openDatabase();try{await collectActual(db,Bun.argv[2]??readGrid(db)?.day)}finally{db.close()}}
