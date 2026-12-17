import type {Database} from 'bun:sqlite';
import {grid,readGrid} from './grid';
import {propose} from './microzones';
import {readBuckets,type Bucket} from './pilot-hours';
import {openDatabase} from './db';
import {shops} from './superset';
import {evidence} from './benchmark';

type Run=NonNullable<ReturnType<typeof readGrid>>;
type Plan=NonNullable<ReturnType<typeof propose>>;
type Demand={cell:string,hour:number,sla:number,count:number};
type Profile={day:string,shop:number,center:number[],cycle20?:number,rows:Demand[]};
const pools=[3,4,5],levels=[20,30,60];
const sum=(values:number[])=>values.reduce((a,b)=>a+b,0);
const slot=(hour:number)=>2*Math.floor(hour/2);

export function validate(data:Profile,run:Run){
  if(data.shop!==7745||data.day!==run.day||JSON.stringify(data.center)!==JSON.stringify(run.center)||
    !Array.isArray(data.rows)||!data.rows.length||data.rows.length>1800||
    (data.cycle20!==undefined&&(!Number.isSafeInteger(data.cycle20)||data.cycle20<=0)))throw Error();
  const keys=new Set<string>(),counts=new Map<string,number>();
  for(const r of data.rows){
    const key=[r.cell,r.hour,r.sla].join('/');
    if(typeof r.cell!=='string'||!/^([A-E][1-5])$/.test(r.cell)||!run.samples[r.cell]||
      !Number.isInteger(r.hour)||r.hour<0||r.hour>23||!levels.includes(r.sla)||
      !Number.isSafeInteger(r.count)||r.count<=0||keys.has(key))throw Error();
    keys.add(key);
    counts.set(r.cell,(counts.get(r.cell)??0)+r.count);
  }
  for(const {id} of grid(run.center).slice(1)){
    if(run.samples[id]&&(counts.get(id)??0)!==run.samples[id].orders)throw Error();
  }
  // Store only allowlisted aggregate fields.
  return {day:run.day,shop:7745,center:run.center,cycle20:data.cycle20,
    rows:data.rows.map(({cell,hour,sla,count})=>({cell,hour,sla,count}))};
}

export function staffing(rows:Demand[],pool:number,cycle20?:number){
  if(!pools.includes(pool))throw Error();
  const slots=[...new Set(rows.map(r=>slot(r.hour)))].sort((a,b)=>a-b).map(hour=>{
    const groups=levels.map(sla=>{
      const count=sum(rows.filter(r=>r.sla===sla&&slot(r.hour)===hour).map(r=>r.count));
      const trips=Math.ceil(count/pool);
      const cycle=sla===30?40:sla===60?75:cycle20;
      const capacity=cycle?Math.floor(120/cycle):null;
      return {sla,count,trips,cycle,staff:capacity?Math.ceil(trips/capacity):null};
    }).filter(g=>g.count);
    return {hour,groups,trips:sum(groups.map(g=>g.trips)),
      staff:groups.every(g=>g.staff!==null)?sum(groups.map(g=>g.staff!)):null};
  });
  return {pool,slots,trips:sum(slots.map(s=>s.trips)),peak:slots.length&&slots.every(s=>s.staff!==null)?Math.max(...slots.map(s=>s.staff!)):null};
}

export function storeProfile(buckets:Bucket[],total?:number){
  if(!buckets.length||sum(buckets.map(b=>b.count))!==total)return null;
  function split(key:'order'|'delivery'|'hour'){
    const sums=new Map<number|null,number>();
    for(const b of buckets){
      const k=key==='hour'&&b.hour!==null?slot(b.hour):b[key];
      sums.set(k,(sums.get(k)??0)+b.count);
    }
    return [...sums].sort(([a],[b])=>(a??Infinity)-(b??Infinity)).map(([value,count])=>({value,count}));
  }
  return {order:split('order'),delivery:split('delivery'),slots:split('hour').map(s=>({
    ...s,equivalent:s.value===null?null:Math.ceil(s.count*6/47.5)
  }))};
}

function footprint(run:Run,plan:Plan){
  const zones=run.zones as {minutes:number,polygons:[number,number][][][]}[];
  return grid(run.center).slice(1).map(({id,ring})=>{
    if(!run.samples[id]||plan.borders[id].length)return {id};
    const x=(ring[0][0]+ring[2][0])/2,y=(ring[0][1]+ring[2][1])/2;
    const matches=zones.filter(z=>z.polygons.some(poly=>poly.reduce((inside,r)=>{
      for(let i=0;i<r.length;i++){
        const [a,b]=r[i],[u,v]=r[(i+1)%r.length];
        if((b>y)!==(v>y)&&x<a+(u-a)*(y-b)/(v-b))inside=!inside;
      }
      return inside;
    },false))).map(z=>z.minutes);
    return {id,level:matches.length===1?matches[0]:undefined};
  });
}

export function operations(db:Database,run:Run,plan:Plan){
  const daily=db.query("SELECT shop_no,metric,value FROM daily_observations WHERE date=? AND provenance='SUPERSET_3035'").all(run.day) as {shop_no:string,metric:string,value:number}[];
  const stores=shops.flatMap(shop=>{
    const m=Object.fromEntries(daily.filter(d=>d.shop_no===String(shop)).map(d=>[d.metric,d.value]));
    return m.qty_orders_delivered===undefined?[]:[{shop,total:m.qty_orders_delivered,minutes:m.avg_delivery,productivity:m.avg_qty_delivered_per_1_courier,late:m.share_not_in_slot_all}];
  });
  const profile=storeProfile(readBuckets(db,run.day),stores.find(s=>s.shop===7745)?.total);
  let input:Profile|undefined;
  if(db.query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pilot_sla'").get()){
    const raw=db.query('SELECT payload FROM pilot_sla WHERE day=?').get(run.day) as {payload:string}|null;
    if(raw)try{input=validate(JSON.parse(raw.payload),run)}catch{}
  }
  const geo=footprint(run,plan);
  const parts=plan.parts.map(p=>{
    const rows=input?.rows.filter(r=>p.cells.includes(r.cell));
    const spatial=levels.map(sla=>({sla,count:sum(geo.filter(g=>g.level===sla&&p.cells.includes(g.id)).map(g=>run.samples[g.id].orders))})).filter(g=>g.count);
    const demand=rows?levels.map(sla=>({sla,count:sum(rows.filter(r=>r.sla===sla).map(r=>r.count))})).filter(g=>g.count):null;
    const scenarios=pools.map(pool=>({pool,minimum:Math.ceil(p.orders/pool),
      cycles:[40,75].map(minutes=>({minutes,trips:Math.floor(720/minutes),
        staff:Math.ceil(p.orders/(pool*Math.floor(720/minutes)))})),
      model:rows?staffing(rows,pool,input?.cycle20):null}));
    const model=scenarios[2].model;
    const blockers:string[]=[];
    if(p.missing.length)blockers.push('Нет данных по ячейкам '+p.missing.join(', '));
    if(p.via.length)blockers.push('Проверить проходимость '+p.via.join(', '));
    if(!model)blockers.push('Нет подтверждённой разбивки по SLA и слотам');
    else if(model.peak===null)blockers.push('Нет подходящего цикла с возвратом');
    else if(model.peak>p.couriers)blockers.push('Пик выше дневного состава');
    if(p.load<85||p.load>95)blockers.push('Загрузка вне 85–95%');
    const comparisons=stores.filter(s=>s.shop!==7745&&s.productivity!=null).map(s=>({shop:s.shop,delta:p.orders/p.couriers-s.productivity}));
    return {spatial,unclassified:p.orders-sum(spatial.map(g=>g.count)),demand,scenarios,blockers,comparisons,
      planned:p.couriers,slowCapacity:p.couriers*5*Math.floor(720/75)};
  });
  return {parts,stores,profile,cycle20:input?.cycle20,evidence:evidence(db,run)};
}

if(import.meta.main){
  const db=openDatabase();
  try{
    const run=readGrid(db)!;
    if(!propose(run))throw Error();
    const profile=validate(await Bun.file('data/pilot-sla.json').json(),run);
    db.exec('CREATE TABLE IF NOT EXISTS pilot_sla(day TEXT PRIMARY KEY,payload TEXT NOT NULL)');
    db.query('INSERT OR REPLACE INTO pilot_sla VALUES(?,?)').run(run.day,JSON.stringify(profile));
    console.log('Validated aggregates',profile.rows.length);
  }catch{console.log('No validated zone profile imported');process.exitCode=1}
  finally{db.close()}
}
