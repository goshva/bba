import {probe,query} from './superset';
import {openDatabase} from './db';
import {saved} from './evidence';
import {readGrid} from './grid';
import type {Database} from 'bun:sqlite';
export type Demand={hour:number,order:number,sla:number|null,count:number,late:number,delivery:number|null};
export function check(rows:Demand[],stages:any[]){
 const totals=new Map<string,number[]>(),keys=new Set<string>();
 const add=(h:number,o:number,n:number,l:number,sign:number)=>{
  if(![h,o,n,l].every(Number.isSafeInteger)||h<0||h>23||o<=0||n<0||l<0||l>n)throw Error('Invalid segment');
  const k=h+'/'+o,[a,b]=totals.get(k)??[0,0];totals.set(k,[a+n*sign,b+l*sign]);
 };
 for(const r of stages.filter(r=>r.shopno===7745))add(r.time_supply,r.sla_order_time,r.qty_orders_delivered,r.qty_not_in_slot_above_all,-1);
 for(const r of rows){
  const k=[r.hour,r.order,r.sla].join('/');
  if(keys.has(k)||r.sla!==null&&(!Number.isSafeInteger(r.sla)||r.sla<=0)||r.delivery!==null&&(!Number.isFinite(r.delivery)||r.delivery<0))throw Error('Invalid SLA');
  keys.add(k);add(r.hour,r.order,r.count,r.late,1);
 }
 if(!rows.length||[...totals.values()].some(([a,b])=>a!==0||b!==0))throw Error('Hourly control mismatch');
}
export async function collectShift(db:Database,day:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Date');
 const stages=saved(db,day,'stages');
 if(!stages)throw Error('Run demand first');
 const report=await probe(Bun.env,fetch,false,{day,ids:[7745],save(){}},async(d,chart)=>{
  const body=query(day,['qty_orders_delivered','qty_not_in_slot_above_all','avg_delivery'],[7745]);
  const q=body.queries[0];
  q.columns.push('time_supply','sla_order_time','sla_delivery_time_all');
  q.filters.push({col:'status_name',op:'IN',val:['Успешно завершен']},{col:'delivery_type_group',op:'IN',val:['Курьеры']});
  q.row_limit=1000;
  const a=(await chart('courierSla',body)).result[0];
  if(a.error||a.status&&a.status!=='success'||!Array.isArray(a.data)||a.data.length>=1000)throw Error();
  const number=(x:any)=>x==null||x===''?NaN:Number(x);
  const rows:Demand[]=a.data.map((r:any)=>{
    if(Number(r.shopno)!==7745)throw Error();
    return {hour:number(r.time_supply),order:number(r.sla_order_time),sla:r.sla_delivery_time_all===null?null:number(r.sla_delivery_time_all),
     count:number(r.qty_orders_delivered),late:number(r.qty_not_in_slot_above_all),delivery:r.avg_delivery===null?null:number(r.avg_delivery)};
  });
  console.log('SLA',JSON.stringify(rows.map(r=>[r.hour,r.order,r.sla,r.count,r.late,Math.round(r.delivery??0)])));
  check(rows,stages);
  db.query('INSERT OR REPLACE INTO pilot_evidence(day,kind,payload) VALUES(?,?,?)').run(day,'courierSla',JSON.stringify(rows));
 });
 if(!report.ok)throw Error('Source failed '+JSON.stringify(report.http));
}
if(import.meta.main){const db=openDatabase();try{await collectShift(db,Bun.argv[2]??readGrid(db)?.day)}finally{db.close()}}
