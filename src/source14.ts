import {probe,query,shops} from './superset';
import {openDatabase} from './db';
import {saved} from './evidence';
import {clean} from './actual-source';
export const dates=Array.from({length:6},(_,i)=>'2026-12-'+(11+i));
export const ids=[7745,6028,8958,9493,8471];
export async function collectRefs(db:ReturnType<typeof openDatabase>){
 const result=await probe(Bun.env,async(u,o)=>fetch(u,{...o,signal:AbortSignal.timeout(45000)}),false,{day:dates[0],ids:shops,save(){}},async(d,c,_,catalog)=>{
 for(const id of [7802,1659,6845]){
 const a=(await catalog(id)).result;console.log(id,a.columns.map((x:any)=>x.column_name).join(','));
 }
 for(const day of dates){
 const source=saved(db,day,'replay12');if(!source)throw Error(day);
 for(const id of ids.slice(1)){
 const kind='balance14/'+id;
 const ctrl=source.stages.filter((x:any)=>x.shopno===id&&x.qty_orders_delivered>0).map((x:any)=>({...x,shopno:7745}));
 if(!ctrl.length||saved(db,day,kind))continue;
 const b=query(day,['qty_orders_delivered','qty_not_in_slot_above_all'],[id]);
 const q=b.queries[0];
 q.columns.push('time_supply','sla_order_time','slots','order_distance','id_general','id_order','id_courier','date_delivery_start','date_delivered','date_supply','date_supply_until','hour_delivered','date_collected','sla_delivery_time_all');
 q.filters.push({col:'status_name',op:'IN',val:['Успешно завершен']},{col:'delivery_type_group',op:'IN',val:['Курьеры']});
 q.row_limit=6000;
 const r=(await c('ref'+id,b)).result[0];
 if(r.error||!r.data?.length||r.data.some((x:any)=>x.shopno!==id))throw Error('Missing reference');
 const rows=r.data.map((x:any)=>({...x,shopno:7745}));
 try{
 const e=clean(day,rows,ctrl);
 const groups=new Map<string,any[]>();
 for(const x of rows){const key=String(x.id_general??x.id_order);if(!groups.has(key))groups.set(key,[]);groups.get(key)!.push(x)}
 const linked=[...groups.values()].filter(g=>g[0].id_courier&&g.every(x=>x.id_courier===g[0].id_courier&&x.date_supply_until===g[0].date_supply_until&&x.date_supply===g[0].date_supply&&x.date_delivery_start&&x.date_delivered>x.date_delivery_start&&x.date_supply_until));
 if(linked.length!==e.legs.length)throw Error('Unlinked');
 e.legs.forEach((v,i)=>{const a=linked[i][0];Object.assign(v,{deliverySla:a.sla_delivery_time_all,distance:a.order_distance,order:a.sla_order_time,slot:a.slots})});
 db.query('INSERT OR REPLACE INTO pilot_evidence VALUES(?,?,?)').run(day,kind,JSON.stringify({...e,shop:id}));
 console.log(day,id,e.total,e.legs.length);
 }catch(e){console.log('check',day,id,(e as Error).message)}
 await Bun.sleep(350);
 }
 }
 });
 if(!result.ok)throw Error(result.stage+' '+JSON.stringify(result.http));
}
if(import.meta.main){const db=openDatabase();try{await collectRefs(db)}finally{db.close()}}
