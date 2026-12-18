import {openDatabase} from './db';
import {refreshGeoheat} from './geoheat';
import type {Database} from 'bun:sqlite';

type Point=[number,number];
type Area={id:string,ring:Point[]};
type Sample={orders:number,minutes:number|null,online:number};
type Run={day:string,center:Point,zoneTime:number,zones:unknown[],started:number,updated:number,
  samples:Record<string,Sample>,requests:{id:string,ms:number,status:number}[],elapsed:number};


export function grid([lon,lat]:Point){
  // WGS84 radii of curvature at the store, with shared edges for neighbouring cells.
  const phi=lat*Math.PI/180,e2=0.00669437999014;
  const w=Math.sqrt(1-e2*Math.sin(phi)**2);
  const dx=180/Math.PI*w/(6378137*Math.cos(phi)),dy=180/Math.PI*w**3/(6378137*(1-e2));
  function vertex(col:number,row:number):Point{
    return [lon+(col-2.5)*200*dx,lat+(2.5-row)*200*dy];
  }
  function box(id:string,c:number,r:number,n:number):Area{
    return {id,ring:[vertex(c,r+n),vertex(c+n,r+n),vertex(c+n,r),vertex(c,r),vertex(c,r+n)]};
  }
  const areas=[box('total',0,0,5)];
  for(let r=0;r<5;r++)for(let c=0;c<5;c++)areas.push(box('ABCDE'[r]+String(c+1),c,r,1));
  return areas;
}

function numeric(v:unknown){
  if(typeof v==='number')return v;
  return typeof v==='string' && /^\d+(\.\d+)?$/.test(v)?Number(v):NaN;
}
export function sampleOf(body:any):Sample{
  const s=body?.stores?.['7745'];
  const orders=numeric(s?.polygon_order_count),online=numeric(s?.order_count);
  const duration=numeric(s?.polygon_mean_delivery_time);
  if(!Number.isSafeInteger(orders)||!Number.isSafeInteger(online)||orders<0||online<orders)throw Error();
  return {orders,online,minutes:orders>0&&Number.isFinite(duration)&&duration>=0?duration:null};
}
export function summary(run:Run){
  const cells=grid(run.center).slice(1).map(a=>run.samples[a.id]).filter(Boolean);
  const total=run.samples.total;
  const sum=cells.reduce((n,c)=>n+c.orders,0);
  const times=run.requests.map(r=>r.ms).sort((a,b)=>a-b);
  const timed=cells.filter(c=>c.minutes!==null);
  const weight=timed.reduce((n,c)=>n+c.orders,0);
  const statuses=Object.fromEntries(run.requests.map(r=>[r.id,r.status]));
  const checked=!!total && grid(run.center).every(a=>!!run.samples[a.id]||statuses[a.id]===404);
  return {checked,complete:!!total&&cells.length===25,loaded:cells.length,sum,
    difference:checked?sum-total.orders:null,timed:timed.length,
    weighted:weight?timed.reduce((n,c)=>n+c.orders*c.minutes!,0)/weight:null,
    calls:times.length,meanMs:times.length?Math.round(times.reduce((a,b)=>a+b,0)/times.length):null,
    p95Ms:times[Math.ceil(times.length*.95)-1]??null,maxMs:times.at(-1)??null};
}
export function gridDays(db:Database){
 if(!db.query("SELECT 1 FROM sqlite_master WHERE name='grid_history'").get())return [];
 return (db.query('SELECT day FROM grid_history ORDER BY day DESC').all() as {day:string}[]).map(x=>x.day);
}
export function readGrid(db:Database,day?:string):Run|null{
  db.exec('CREATE TABLE IF NOT EXISTS pilot_grid(id INTEGER PRIMARY KEY CHECK(id=1), snapshot TEXT NOT NULL)');
  const row=db.query('SELECT snapshot FROM pilot_grid WHERE id=1').get() as {snapshot:string}|null;
  const active=row?JSON.parse(row.snapshot):null;
  if(!day||active?.day===day)return active;
  if(!gridDays(db).includes(day))return null;
  const old=db.query('SELECT snapshot FROM grid_history WHERE day=?').get(day) as {snapshot:string};
  return JSON.parse(old.snapshot);
}
export async function collect(db:Database,day=readGrid(db)?.day??'2026-12-14'){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||new Date(day).toISOString().slice(0,10)!==day)throw Error('Invalid day');
  const end=new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
  db.exec('CREATE TABLE IF NOT EXISTS grid_history(day TEXT PRIMARY KEY,snapshot TEXT NOT NULL)');
  const active=readGrid(db);
  const archive=db.query('INSERT OR REPLACE INTO grid_history VALUES(?,?)');
  if(active)archive.run(active.day,JSON.stringify(active));
  let run=readGrid(db,day);
  const activate=(r:Run)=>db.query('INSERT OR REPLACE INTO pilot_grid(id,snapshot) VALUES(1,?)').run(JSON.stringify(r));
  if(run&&summary(run).difference===0){activate(run);return}
  if(run&&summary(run).checked)return;
  const started=Date.now(),previous=run?.elapsed??0;
  const result=await refreshGeoheat(db,Bun.env,fetch,async(snapshot,_get,polygon)=>{
    const pilot=snapshot.stores.find(s=>s.id==='7745');
    if(!pilot||!polygon||!pilot.zones.length)throw Error();
    run??={day,center:pilot.point,zoneTime:snapshot.updatedAt,zones:pilot.zones,started,updated:started,elapsed:0,samples:{},requests:[]};
    if(run.day!==day||run.center.some((v,i)=>v!==pilot.point[i]))throw Error();
    for(const area of grid(run.center)){
      if(run.samples[area.id]||(area.id!=='total'&&run.requests.some(r=>r.id===area.id&&r.status===404)))continue;
      if(run.requests.length)await Bun.sleep(1000);
      const t=Date.now();
      let status=0;
      try{
        const response=await polygon(area.id,{from:day,to:end,store_ids:['7745'],check_type:'online',
          polygon:{type:'Polygon',coordinates:[area.ring]}});
        status=200;
        const sample=sampleOf(response);
        if(run.samples.total && sample.online!==run.samples.total.online)throw Error();
        run.samples[area.id]=sample;
      }catch(error){
        status=(error as {status?:number}).status??status;
        if(status!==404||area.id==='total')throw error;
      }finally{
        run.updated=Date.now();
        run.elapsed=previous+run.updated-started;
        run.requests.push({id:area.id,status,ms:run.updated-t});
        archive.run(day,JSON.stringify(run));
        if(summary(run).difference===0)activate(run);
      }
    }
  },300000);
  console.log(result.stage,result.http);
}
if(import.meta.main){
  const db=openDatabase();
  try{
    await collect(db,Bun.argv[2]);
    const run=readGrid(db);
    if(run)console.log(summary(run));
    if(!run||(Bun.argv[2]&&run.day!==Bun.argv[2])||summary(run).difference!==0)process.exitCode=1;
  }catch{console.log('grid unavailable');process.exitCode=1}
  finally{db.close()}
}
