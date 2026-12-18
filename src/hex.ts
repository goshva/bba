import * as h3 from 'h3-js';
import pc from 'polygon-clipping';
import {refreshGeoheat,readGeoheat} from './geoheat';
import {grid} from './grid';
import {openDatabase} from './db';
import type {Database} from 'bun:sqlite';
type Point=[number,number];
type Poly=Point[][];
type Store=NonNullable<ReturnType<typeof readGeoheat>>['stores'][number];
export function area(p:Poly){
 return p.reduce((n,r,i)=>n+(i?-1:1)*Math.abs(r.slice(1).reduce((a,[x,y],j)=>a+(r[j][0]*y-x*r[j][1]),0))*0.5*111.32*111.32*Math.cos(r[0][1]*Math.PI/180),0);
}
export function geometry(s:Store){
 const polygons=s.zones.flatMap(z=>z.polygons);
 const shape=pc.union(polygons[0],...polygons.slice(1));
 const ids=new Set(shape.flatMap(p=>h3.polygonToCellsExperimental(p,9,h3.POLYGON_TO_CELLS_FLAGS.containmentOverlapping,true)));
 const cells=[...ids].sort().flatMap(id=>{
   const hex=[h3.cellToBoundary(id,true) as Point[]];
   return pc.intersection(shape,hex).map((poly,i)=>({id:id+'-'+i,h3:id,poly,km2:area(poly)}));
 });
 return {shape,cells};
}
export function init(db:Database){
 db.exec('CREATE TABLE IF NOT EXISTS hex_cache(k TEXT PRIMARY KEY, payload TEXT NOT NULL)');
}
export function read(db:Database,key:string){
 const row=db.query('SELECT payload FROM hex_cache WHERE k=?').get(key) as {payload:string}|null;
 return row?JSON.parse(row.payload):undefined;
}
export function save(db:Database,key:string,value:any){
 db.query('INSERT OR REPLACE INTO hex_cache VALUES(?,?)').run(key,JSON.stringify(value));
}
const next=(d:string,h=24)=>new Date(Date.parse(d)+3600000*h).toISOString();
export async function fetchHex(db:Database,day:string,mode:string,extra?:Poly[]){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||next(day,0).slice(0,10)!==day)throw Error('date');
 init(db);
 const report=await refreshGeoheat(db,Bun.env,fetch,async(snapshot,get,polygon)=>{
  const pilot=snapshot.stores.find(t=>t.id==='7745')!;
  const {shape,cells}=geometry(pilot);
  console.log('km2',shape.map(area),'rings',shape.map(p=>p.length),'cells',cells.length,'area',cells.reduce((a,x)=>a+x.km2,0));
  const results=[];
  for(const s of snapshot.stores){
   const key='heat/'+day+'/'+s.id;
   let summary=read(db,key);
   if(!summary){
    const ring=grid(s.point)[0].ring;
    const box=[...ring[0],...ring[2]];
    const a=await get('heat'+s.id,'/api/v1/stores/hexagons?from='+day+'&to='+day+'&bbox=['+box+']&zoom=16');
    const counts=a.features.map((f:any)=>f.properties.daily_avg_check_count).sort((a:number,b:number)=>b-a);
    if(!counts.every((n:number)=>Number.isFinite(n)&&n>=0))throw Error();
    summary={shop:s.id,type:s.type,n:counts.length,checks:counts.reduce((a:number,b:number)=>a+b,0),top:counts.slice(0,5).reduce((a:number,b:number)=>a+b,0)};
    save(db,key,summary);
    await Bun.sleep(750);
   }
   results.push(summary);
  }
  console.log(results);
  const scope=read(db,'scope/'+day)??{pilot,at:snapshot.updatedAt,results};
  if(JSON.stringify(scope.pilot.zones)!==JSON.stringify(pilot.zones))throw Error('geometry changed');
  save(db,'scope/'+day,scope);
  const list=extra??(mode==='control'?shape:mode==='daily'?[...shape,...cells.map(c=>c.poly)]:[]);
  let fetched=0;
  for(const [i,poly] of list.entries()){
   for(const h of (extra?Array.from({length:12},(_,i)=>i*2):[-1])){
    const key=metricKey(day,poly,h);
    if(read(db,key)!==undefined)continue;
    await Bun.sleep(1000);
    const stamp=(n:number)=>next(day,n).slice(0,19)+'+03:00';
    for(let attempt=0;;attempt++)try{
     const body=await polygon!('poly'+i+'-'+h,{from:h<0?day:stamp(h),to:h<0?next(day).slice(0,10):stamp(h+2),
      store_ids:['7745'],check_type:'online',polygon:{type:'Polygon',coordinates:poly}});
     const m=body.stores['7745'],n=m.polygon_order_count;
     if(!Number.isSafeInteger(n)||n<0||n>m.order_count)throw Error();
     save(db,key,{n,minutes:m.polygon_mean_delivery_time,status:200});
     if(i<shape.length||extra&&h===0)console.log(i,h,n,m.order_count);
     break;
    }catch(e){
     const code=(e as any).status;
     if(code===404){save(db,key,{status:404,n:null});break}
     if(attempt>=2||code&&code<500)throw e;
     await Bun.sleep(2000*(attempt+1));
    }
    if(++fetched%25===0)console.log('saved',fetched);
   }
  }
 },900000);
 if(!report.ok)throw Error(report.stage+' '+report.http[report.stage]);
}
export function metricKey(day:string,p:Poly,h=-1){
 return day+'/'+h+'/'+new Bun.CryptoHasher('sha256').update(JSON.stringify(p)).digest('hex');
}
if(import.meta.main){const db=openDatabase();try{await fetchHex(db,Bun.argv[2],Bun.argv[3]??'control')}finally{db.close()}}
