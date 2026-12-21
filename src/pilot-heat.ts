import pc from 'polygon-clipping';
import * as h3 from 'h3-js';
import type {Database} from 'bun:sqlite';
import {area,geometry,read,save} from './hex';
import {partition} from './hex-plan';
import {refreshGeoheat} from './geoheat';

type Poly=ReturnType<typeof geometry>['shape'][number];
function bounds(p:Poly){
  const ring=p[0],x=ring.map(v=>v[0]),y=ring.map(v=>v[1]);
  return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];
}
// Use one local projection for all area ratios, including clipped boundary cells.
function measure(p:Poly){
  return p.reduce((total,ring,i)=>{
    const [ox,oy]=ring[0];
    const twice=ring.slice(1).reduce((s,[x,y],j)=>s+(ring[j][0]-ox)*(y-oy)-(x-ox)*(ring[j][1]-oy),0);
    return total+(i?-1:1)*Math.abs(twice)/2;
  },0);
}
export function heatZones(store:Parameters<typeof geometry>[0],features:any[],deliveries:number,mode:"orders"|"offline"="offline"){
  const {shape,cells}=geometry(store);
  const heat=features.map(f=>{
    const raw=mode==='orders'?f.properties?.total_order_count:f.properties?.daily_avg_revenue;
    const value=typeof raw==='number'||(typeof raw==='string'&&raw.trim())?Number(raw):NaN;
    const poly=f.geometry?.coordinates as Poly;
    if(f.geometry?.type!=='Polygon'||!Number.isFinite(value)||value<0||!(measure(poly)>0))throw Error('heat format');
    const minutes=f.properties?.weighted_avg_delivery_time;
    return {poly,box:bounds(poly),density:value/measure(poly),minutes:Number.isFinite(minutes)&&minutes>=0?Number(minutes):null};
  });
  const samples=cells.map(cell=>{
    const [l,b,r,t]=bounds(cell.poly);
    let mass=0,covered=0,timedMass=0,weightedMinutes=0;
    for(const f of heat){
      if(f.box[2]<=l||f.box[0]>=r||f.box[3]<=b||f.box[1]>=t)continue;
      const area=pc.intersection(cell.poly,f.poly).reduce((sum,p)=>sum+measure(p),0);
      const weight=area*f.density;
      covered+=area;mass+=weight;
      if(f.minutes!==null){timedMass+=weight;weightedMinutes+=weight*f.minutes}
    }
    const [lat,lon]=h3.cellToLatLng(cell.h3);
    return {mass,covered,timedMass,weightedMinutes,x:(lon-store.point[0])*111.32*Math.cos(lat*Math.PI/180),y:(lat-store.point[1])*111.32};
  });
  const total=samples.reduce((s,p)=>s+p.mass,0);
  if(!(total>0&&deliveries>0))throw Error('no data');
  const points=samples.map(p=>({...p,n:p.mass/total*deliveries,profile:Array(12).fill(0),cycle:0}));
  const edges=cells.map((c,i)=>cells.flatMap((d,j)=>i!==j&&h3.areNeighborCells(c.h3,d.h3)&&pc.union(c.poly,d.poly).length===1?[j]:[]));
  const pending=new Set(cells.keys()), zones=[];
  while(pending.size){
    const component=new Set([pending.values().next().value!]);
    for(const i of component){pending.delete(i);for(const j of edges[i])component.add(j)}
    const ids=[...component];
    const groups=ids.some(i=>points[i].n>0)?partition(ids.map(i=>points[i]),ids.map(i=>edges[i].map(j=>ids.indexOf(j))),8):[ids.map((_,i)=>i)];
    for(const group of groups){
      const members=group.map(j=>ids[j]),polys=members.map(i=>cells[i].poly);
      const merged=pc.union(polys[0],...polys.slice(1));
      if(merged.length!==1)throw Error('disconnected');
      const mass=members.reduce((s,i)=>s+points[i].mass,0);
      const covered=members.reduce((s,i)=>s+points[i].covered,0);
      const timed=members.reduce((s,i)=>s+points[i].timedMass,0);
      const minutes=timed?members.reduce((s,i)=>s+points[i].weightedMinutes,0)/timed:null;
      zones.push({km2:area(merged[0]),minutes,id:zones.length+1,poly:merged[0],share:mass/total*100,coverage:100*covered/measure(merged[0])});
    }
  }
  const union=pc.union(zones[0].poly,...zones.slice(1).map(z=>z.poly));
  const wholeArea=shape.reduce((s,p)=>s+measure(p),0);
  if(pc.xor(union,shape).reduce((s,p)=>s+measure(p),0)>wholeArea*1e-6)throw Error('coverage');
  const coverage=samples.reduce((s,p)=>s+p.covered,0)/wholeArea*100;
  if(coverage>100.01)throw Error('overlapping heat cells');
  return {zones,coverage,deliveries};
}
const tasks=new Map<string,Promise<any>>();
export async function pilotHeat(db:Database,shop:string,day:string,mode:"orders"|"offline"="orders"){
  const base='pilot/'+shop+'/'+day,s=read(db,base+'/snapshot');
  if(!s?.store?.zones.length||!s.daily?.total)return null;
  const signature=new Bun.CryptoHasher('sha256').update(JSON.stringify([s.store.zones,s.daily.total])).digest('hex');
  const key=base+'/heat-v2/'+mode+'/'+signature;
  const cached=read(db,key);
  if(cached)return cached;
  const existing=tasks.get(key);if(existing)return existing;
  const task=(async()=>{
    const date=(offset:number)=>new Date(Date.parse(day)+offset*86400000).toISOString().slice(0,10);
    const from=date(-7),to=date(-1);
    let result;
    const response=await refreshGeoheat(db,Bun.env,fetch,async(_snap,get)=>{
      const polys=(s.store.zones as Parameters<typeof geometry>[0]['zones']).flatMap(z=>z.polygons).map(bounds);
      const bbox=[Math.min(...polys.map(p=>p[0])),Math.min(...polys.map(p=>p[1])),Math.max(...polys.map(p=>p[2])),Math.max(...polys.map(p=>p[3]))];
      const data=await get('heat',(mode==='orders'?'/api/v1/experimental/delivery-map':'/api/v1/stores/hexagons')+'?from='+from+'&to='+to+'&bbox=['+bbox+']&zoom=14');
      const worker=new Worker(new URL('./pilot-heat-worker.ts',import.meta.url).href);
      try{
        const model=await new Promise<ReturnType<typeof heatZones>>((resolve,reject)=>{
          worker.onmessage=event=>event.data.error?reject(Error('heat geometry')):resolve(event.data.model);
          worker.onerror=()=>reject(Error('heat worker'));
          worker.postMessage({mode,store:s.store,features:data.features,deliveries:s.daily.total});
        });
        result={...model,mode,from,to};
      }finally{worker.terminate()}
    },120000,[shop]);
    if(!response.ok||!result)throw Error('Не удалось получить или проверить офлайн-теплокарту');
    save(db,key,result);return result;
  })();
  tasks.set(key,task);
  try{return await task}finally{tasks.delete(key)}
}
