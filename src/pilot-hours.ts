import {probe,query} from './superset';
import {openDatabase} from './db';
import {readGrid} from './grid';
import type {Database} from 'bun:sqlite';

export type Bucket={hour:number|null,delivery:number|null,order:number|null,count:number};
export function parseBuckets(rows:any[],total:number){
  function integer(v:unknown){
    if(v===null)return null;
    if(!/^\d+$/.test(String(v))||!Number.isSafeInteger(Number(v)))throw Error();
    return Number(v);
  }
  if(!Array.isArray(rows)||!rows.length||rows.length>=1000)throw Error();
  const buckets:Bucket[]=rows.map(r=>{
    const hour=integer(r.time_supply),count=integer(r.qty_orders_delivered);
    if(Number(r.shopno)!==7745||count===null||(hour!==null&&hour>23))throw Error();
    return {hour,count,delivery:integer(r.sla_delivery_time_all),order:integer(r.sla_order_time)};
  });
  const keys=new Set(buckets.map(b=>JSON.stringify([b.hour,b.delivery,b.order])));
  if(keys.size!==rows.length||buckets.reduce((n,b)=>n+b.count,0)!==total)throw Error();
  return buckets.filter(b=>b.count>0);
}

export function readBuckets(db:Database,day:string):Bucket[]{
  if(!db.query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pilot_hours'").get())return [];
  const row=db.query('SELECT payload FROM pilot_hours WHERE day=?').get(day) as {payload:string}|null;
  return row?JSON.parse(row.payload):[];
}

if(import.meta.main){
  const db=openDatabase();
  try{
    const day=readGrid(db)!.day;
    const total=db.query("SELECT value FROM daily_observations WHERE shop_no='7745' AND date=? AND metric='qty_orders_delivered' AND provenance='SUPERSET_3035'").get(day) as {value:number};
    if(!total)throw Error();
    if(!readBuckets(db,day).length){
      const report=await probe(Bun.env,fetch,false,{day,ids:[7745],save(){}},async(dataset,chart)=>{
        const body=query(day,['qty_orders_delivered'],[7745]);
        const q=body.queries[0];
        q.columns.push('time_supply','sla_delivery_time_all','sla_order_time');
        if(!q.columns.every(k=>dataset.columns.some((c:any)=>c.column_name===k)))throw Error();
        q.row_limit=1000;
        const result=(await chart('hours',body)).result[0];
        if(result.error||result.status&&result.status!=='success')throw Error();
        const rows=result.data;
        console.log('groups',rows.length);
        const buckets=parseBuckets(rows,total.value);
        db.exec('CREATE TABLE IF NOT EXISTS pilot_hours(day TEXT PRIMARY KEY,payload TEXT NOT NULL)');
        db.query('INSERT INTO pilot_hours VALUES(?,?)').run(day,JSON.stringify(buckets));
      });
      console.log(report.http,report.ok);
      if(!report.ok)process.exitCode=1;
    }
  }catch{console.log('no validated profile');process.exitCode=1}
  finally{db.close()}
}
