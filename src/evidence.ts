import {openDatabase} from './db';
import {readGrid,grid} from './grid';
import {refreshGeoheat} from './geoheat';
import {probe,query,shops} from './superset';
import type {Database} from 'bun:sqlite';

export function saved(db:Database,day:string,kind:string){
  if(!db.query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pilot_evidence'").get())return null;
  const r=db.query("SELECT payload FROM pilot_evidence WHERE day=? AND kind=?").get(day,kind) as {payload:string}|null;
  return r?JSON.parse(r.payload):null;
}
const metrics=['qty_orders_delivered','qty_not_in_slot_all','qty_not_in_slot_above_all','avg_collection','avg_delivery','avg_distance','avg_wait','qty_collection_delay_all'];
const distinct=(key:string)=>({expressionType:'SIMPLE',column:{column_name:key},aggregate:'COUNT_DISTINCT',label:'n_'+key});
if(import.meta.main){
 const db=openDatabase();
 try{
  const run=readGrid(db)!;
  const day=run.day,kind=Bun.argv[2];
  db.exec('CREATE TABLE IF NOT EXISTS pilot_evidence(day TEXT,kind TEXT,payload TEXT NOT NULL,PRIMARY KEY(day,kind))');
  function save(key:string,value:unknown){
    db.query('INSERT INTO pilot_evidence VALUES(?,?,?)').run(day,key,JSON.stringify(value));
  }
  if(kind==='density'){
    const result=await refreshGeoheat(db,Bun.env,fetch,async(snapshot,_get,polygon)=>{
      for(const store of snapshot.stores){
        if(store.type!=='Даркстор'||store.id==='7745'||saved(db,day,kind+store.id))continue;
        await Bun.sleep(1000);
        const to=new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
        const body=await polygon!(kind+store.id,{from:day,to,check_type:'online',store_ids:[store.id],
          polygon:{type:'Polygon',coordinates:[grid(store.point)[0].ring]}});
        const data=body.stores[store.id],orders=data.polygon_order_count,total=data.order_count;
        if(!Number.isSafeInteger(orders)||!Number.isSafeInteger(total)||orders<0||orders>total)throw Error();
        save(kind+store.id,{orders,total});
        console.log(store.id,orders,total);
      }
    });
    console.log(result.http,result.ok);
    if(!result.ok)process.exitCode=1;
  }else if(['mix','jobs','shifts','types','stages','batches','day','activity'].includes(kind)&&!saved(db,day,kind)){
    const report=await probe(Bun.env,fetch,false,{day,ids:shops,save(){}},async(d,chart,_day,catalog)=>{
      const shift=kind==='shifts',jobs=kind==='jobs';
      if(shift) d=(await catalog(7802)).result;
      const keys=shift?['id_shift','id_courier']:jobs?['id_delivery_job','id_courier','id_order','id_general']:kind==='batches'?['id_delivery_job','date_delivery_start','id_courier','zone_cluster']:[];
      const selected=shift||jobs?[]:metrics.filter(m=>d.metrics.some((x:any)=>x.metric_name===m));
      if(['stages','day','activity'].includes(kind))selected.push('avg_wait2','avg_order_time','avg_qty_delivered_per_1_courier');
      if(kind==='activity')keys.push('id_courier');
      const body=query(day,[...selected,...keys.map(distinct)],shops);
      const q=body.queries[0];
      if(shift){
        body.datasource.id=7802;q.granularity='dt';q.filters[1].col='dt';
      }
      if(kind==='mix')q.columns.push('time_supply','sla_order_time','slots');
      if(kind==='types')q.columns.push('delivery_type_group','gettype');
      if(['stages','batches','day','activity'].includes(kind)){
        const expr=d.metrics.find((m:any)=>m.metric_name==='avg_qty_delivered_per_1_courier').expression;
        const status=expr.match(/status_name\s*=\s*'([^']+)'/i)?.[1];
        const group=expr.match(/delivery_type_group\s*=\s*'([^']+)'/i)?.[1];
        if(!status||group!=='Курьеры')throw Error();
        q.filters.push({col:'status_name',op:'IN',val:[status]},{col:'delivery_type_group',op:'IN',val:[group]});
        if(kind==='stages')q.columns.push('time_supply','sla_order_time','slots');
        if(kind==='activity'){
          q.columns.push('hour_delivered');
          q.granularity='date_delivered';q.filters[1].col='date_delivered';
        }
      }
      if(![...q.columns,...keys,q.granularity].every(k=>d.columns.some((c:any)=>c.column_name===k)))throw Error();
      q.row_limit=kind==='mix'||kind==='stages'?1000:kind==='types'||kind==='activity'?150:6;
      const result=(await chart(kind,body)).result[0];
      if(result.error||result.status&&result.status!=='success'||!Array.isArray(result.data)||!result.data.length||result.data.length>=q.row_limit)throw Error();
      const names=[...q.columns,...selected,...keys.map(k=>'n_'+k)];
      const rows=result.data.map((r:any)=>Object.fromEntries(names.map(k=>{
        const v=r[k];
        if(k==='delivery_type_group'&&typeof v==='string'&&/^[а-яёА-ЯЁa-zA-Z _-]{1,60}$/.test(v))return [k,v];
        if(v!==null&&(v===''||!Number.isFinite(Number(v))))throw Error();
        return [k,v===null?null:Number(v)];
      })));
      if(rows.some((r:any)=>!shops.includes(r.shopno)))throw Error();
      console.log(rows.length);
      save(kind,rows);
    });
    console.log(report.http,report.ok);
    if(!report.ok)process.exitCode=1;
  }
 }catch{console.log('no validated response');process.exitCode=1}
 finally{db.close()}
}
