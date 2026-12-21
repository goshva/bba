import type {Database} from 'bun:sqlite';
import {saved} from './evidence';
import {readGeoheat} from './geoheat';
import type {readGrid} from './grid';
import {shops} from './superset';

type Row={shopno:number,time_supply:number,slots:number,sla_order_time:number,
 qty_orders_delivered:number,qty_not_in_slot_all:number,qty_not_in_slot_above_all:number,
 qty_collection_delay_all:number,avg_wait2:number|null,avg_delivery:number|null,avg_order_time:number|null,
 n_id_delivery_job:number,n_id_courier:number,n_zone_cluster:number,hour_delivered:number,delivery_type_group:string};

export function totals(rows:Row[]){
  let total=0,outside=0,late=0,assembly=0;
  if(!rows.length)return null;
  for(const r of rows){
    const {qty_orders_delivered:n,qty_not_in_slot_all:o,qty_not_in_slot_above_all:l,qty_collection_delay_all:a}=r;
    if(![n,o,l,a].every(x=>Number.isSafeInteger(x)&&x>=0)||o>n||l>o||a>n)return null;
    total+=n;outside+=o;late+=l;assembly+=a;
  }
  return {total,outside,late,early:outside-late,assembly};
}

// A common promise class, no scheduled slots. Weight both rates by the pilot's hourly volumes.
export function matched(rows:Row[]){
  const group=rows.filter(r=>r.slots===0&&r.sla_order_time===60&&r.qty_orders_delivered>0);
  const pairs=[];
  let volume=0,late=0,expected=0;
  for(let hour=0;hour<24;hour++){
    const select=(shop:number)=>group.filter(r=>r.shopno===shop&&r.time_supply===hour);
    const a=select(7745),b=select(6028);
    if(a.length!==1||b.length!==1)continue;
    const project=(r:Row)=>({n:r.qty_orders_delivered,late:r.qty_not_in_slot_above_all,
      wait:r.avg_wait2,delivery:r.avg_delivery,duration:r.avg_order_time});
    const pilot=project(a[0]),ref=project(b[0]);
    volume+=pilot.n;late+=pilot.late;expected+=pilot.n*ref.late/ref.n;
    pairs.push({hour,pilot,ref});
  }
  return volume?{pairs,volume,late,rate:100*late/volume,adjusted:100*expected/volume}:null;
}

// Inputs are validated courier groups for one service day.
export function compareStores(rows:Row[],pilotId=7745,refIds=shops){
  const refs=refIds.filter(id=>id!==pilotId);
  const index=(shop:number)=>{
    const map=new Map<string,Row>();
    for(const r of rows.filter(x=>x.shopno===shop&&x.qty_orders_delivered>0)){
      if(!Number.isInteger(r.time_supply)||r.time_supply<0||r.time_supply>23||
        !Number.isInteger(r.sla_order_time)||r.sla_order_time<=0||![0,1].includes(r.slots))continue;
      const k=[r.time_supply,r.sla_order_time,r.slots].join('/');
      if(map.has(k)||!totals([r]))return new Map<string,Row>();
      map.set(k,r);
    }
    return map;
  };
  const pilot=index(pilotId), baseline=totals(rows.filter(r=>r.shopno===pilotId))?.total??0;
  const sets=refs.map(shop=>({shop,data:index(shop)}));
  const keys=[...pilot.keys()];
  const usable=sets.filter(s=>keys.some(k=>s.data.has(k)));
  const common=keys.filter(k=>usable.length>=2&&usable.every(s=>s.data.has(k)));
  return sets.map(({shop,data})=>{
    const matchedKeys=keys.filter(k=>data.has(k));
    function score(list:string[],base=baseline){
      if(!list.length||!base)return null;
      let volume=0,late=0,expected=0,observed=0;
      for(const k of list){
        const a=pilot.get(k)!,b=data.get(k)!;
        volume+=a.qty_orders_delivered;late+=a.qty_not_in_slot_above_all;
        expected+=a.qty_orders_delivered*b.qty_not_in_slot_above_all/b.qty_orders_delivered;
        observed+=b.qty_orders_delivered;
      }
      return {volume,observed,segments:list.length,coverage:100*volume/base,
        pilot:100*late/volume,adjusted:100*expected/volume,delta:100*(late-expected)/volume};
    }
    const slots=Array.from({length:12},(_,i)=>{
      const inside=(k:string)=>Math.floor(pilot.get(k)!.time_supply/2)===i;
      const base=keys.filter(inside).reduce((n,k)=>n+pilot.get(k)!.qty_orders_delivered,0);
      return {hour:2*i,base,result:score(matchedKeys.filter(inside),base)};
    });
    return {shop,baseline,available:data.size>0,pair:score(matchedKeys),
      common:matchedKeys.length?score(common):null,slots};
  });
}

export function evidence(db:Database,run:NonNullable<ReturnType<typeof readGrid>>){
  const read=(key:string):Row[]=>saved(db,run.day,key)??[];
  const mix=read('mix'),stages=read('stages'),day=read('day'),batch=read('batches'),activity=read('activity'),types=read('types');
  const geo=readGeoheat(db);
  const validated:Row[]=[];
  const stores=shops.flatMap(shop=>{
    const same=(r:Row)=>r.shopno===shop;
    const rows=mix.filter(same),all=totals(rows),c=day.find(same),b=batch.find(same);
    const segments=stages.filter(same),s=totals(segments);
    const check=db.query("SELECT metric,value FROM daily_observations WHERE shop_no=? AND date=? AND provenance='SUPERSET_3035'").all(String(shop),run.day) as {metric:string,value:number}[];
    const m=Object.fromEntries(check.map(v=>[v.metric,v.value]));
    if(!all||!all.total||all.total!==m.qty_orders_delivered||all.outside!==m.qty_not_in_slot_all||
       !c||!b||!s||!s.total||s.total!==c.qty_orders_delivered||s.total!==b.qty_orders_delivered||
       s.outside!==c.qty_not_in_slot_all||s.late!==c.qty_not_in_slot_above_all||!totals([c]))return [];
    validated.push(...segments);
    const density=shop===7745?run.samples.total:saved(db,run.day,'density'+shop);
    const peak=totals(rows.filter(r=>r.time_supply===16||r.time_supply===17));
    const taxi=totals(types.filter(r=>same(r)&&r.delivery_type_group==='Такси'));
    const levels=[...new Set(rows.filter(r=>r.qty_orders_delivered>0).map(r=>r.sla_order_time))].sort((a,b)=>a-b);
    const zones=geo?.stores.find(x=>x.id===String(shop))?.zones.map(z=>z.minutes);
    return [{shop,all,peak,taxi,levels,zones,clusters:b.n_zone_cluster,density:density?.orders,
      courier:s,jobs:b.n_id_delivery_job,couriers:b.n_id_courier,wait:c.avg_wait2,delivery:c.avg_delivery,duration:c.avg_order_time,
      activity:activity.filter(same).filter(r=>Number.isInteger(r.hour_delivered)&&r.hour_delivered>=0&&r.hour_delivered<24)
        .map(r=>({hour:r.hour_delivered,count:r.n_id_courier,orders:r.qty_orders_delivered})).sort((a,b)=>a.hour-b.hour)}];
  });
  if(!stores.length)return null;
  const refs=stores.filter(x=>x.shop!==7745);
  const pilot=stores.find(x=>x.shop===7745);
  const median=(values:(number|null|undefined)[])=>{
    const a=values.filter((v):v is number=>typeof v==='number'&&Number.isFinite(v)).sort((a,b)=>a-b);
    return a.length>=3?(a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2:null;
  };
  const wait=median(refs.map(x=>x.wait)),delivery=median(refs.map(x=>x.delivery)),density=median(refs.map(x=>x.density));
  const rules=pilot&&wait!==null&&delivery!==null&&density!==null&&pilot.density!=null?{
    wait,delivery,density,checkQueue:pilot.wait!=null&&pilot.wait>wait,
    checkRoute:pilot.delivery!=null&&pilot.delivery>delivery,
    refine:pilot.density>density
  }:null;
  const comparisons=compareStores(validated).map(c=>({...c,type:geo?.stores.find(s=>s.id===String(c.shop))?.type}));
  return {stores,rules,comparisons,matched:matched(validated),geometryAt:geo?.updatedAt};
}
