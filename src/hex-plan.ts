import pc from 'polygon-clipping';
import * as h3 from 'h3-js';
import {area,geometry,read,metricKey,fetchHex,save,init} from './hex';
import {openDatabase} from './db';
import {readGrid} from './grid';
import {evidence} from './benchmark';
import type {Database} from 'bun:sqlite';
type Poly=[number,number][][];
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
const indices=Array.from({length:12},(_,i)=>i);
const unique=(v:number[])=>[...new Set(v)];
export function connected(group:number[],edges:number[][]){
 if(!group.length)return false;
 const seen=new Set([group[0]]);
 for(const i of seen)for(const j of edges[i])if(group.includes(j))seen.add(j);
 return seen.size===group.length;
}
export function scenario(n:number,cycle:number,pool=5){
 if(!Number.isSafeInteger(n)||n<0||cycle<=0||cycle>120||!Number.isInteger(cycle)||![3,4,5].includes(pool))return null;
 const trips=Math.ceil(n/pool);
 return {trips,staff:Math.ceil(trips/Math.floor(120/cycle))};
}
export function partition(cells:{n:number|null,profile:number[],cycle:number,x:number,y:number}[],edges:number[][],trials=64){
 const all=cells.map((_,i)=>i);
 const total=sum(cells.map(c=>c.n??0)),k=Math.max(1,Math.min(cells.length,Math.round(total/210)));
 if(!total||!connected(all,edges))throw Error('Disconnected geography or no demand');
 const target=total/k;
 function cost(g:number[]){
   const points=g.map(i=>cells[i]);
   const n=sum(points.map(p=>p.n??0));
   const x=sum(points.map(p=>p.x))/g.length,y=sum(points.map(p=>p.y))/g.length;
   const spread=sum(points.map(p=>(p.x-x)**2+(p.y-y)**2));
   const load=indices.map(h=>sum(points.map(p=>(p.n??0)*p.profile[h]*p.cycle/600)));
   const peak=Math.max(...load);
   const capacity=Math.ceil(n/47.5);
   return 40*Math.max(0,120-n)**2+2*Math.max(0,180-n,n-250)**2+
    ((n-target)/13)**2+0.9*spread+peak**2+4*Math.max(0,peak-capacity)**2+
    0.1*g.reduce((a,i)=>a+edges[i].filter(j=>!g.includes(j)).length,0);
 }
 let seed=7745;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 let best:number[][]=[],min=Infinity;
 for(let trial=0;trial<trials;trial++){
  let groups=all.map(i=>[i]);
  while(groups.length>k){
   const owner:number[]=[];
   groups.forEach((g,i)=>g.forEach(c=>owner[c]=i));
   let low=Infinity,p=-1,q=-1;
   for(const [i,g] of groups.entries()){
    for(const j of unique(g.flatMap(c=>edges[c].map(t=>owner[t])))){
     if(j<=i)continue;
     const both=[...g,...groups[j]];
     const count=sum(both.map(t=>cells[t].n??0));
     const value=(count+both.length*9+Math.max(0,count-240)*20)*(1+rand()*1.6);
     if(value<low){low=value;p=i;q=j}
    }
   }
   groups[p].push(...groups[q]);groups.splice(q,1);
  }
  const scores=groups.map(cost);
  for(let pass=0;pass<150;pass++){
    let move:null|{i:number,j:number,left:number[],right:number[],a:number,b:number}=null,delta=-1e-7;
    const owner:number[]=[];
    groups.forEach((g,i)=>g.forEach(c=>owner[c]=i));
    for(const t of all){
     const i=owner[t],dest=unique(edges[t].map(c=>owner[c])).filter(j=>j!==i);
     if(!dest.length)continue;
     const left=groups[i].filter(c=>c!==t);
     if(!connected(left,edges))continue;
     const a=cost(left);
     for(const j of dest){
      const right=[...groups[j],t],b=cost(right),d=a+b-scores[i]-scores[j];
      if(d<delta){delta=d;move={i,j,left,right,a,b}}
     }
    }
    if(!move)break;
    const {i,j,left,right,a,b}=move;groups[i]=left;groups[j]=right;scores[i]=a;scores[j]=b;
  }
  if(sum(scores)<min){min=sum(scores);best=groups}
 }
 return best.map(g=>g.sort((a,b)=>a-b)).sort((a,b)=>a[0]-b[0]);
}
export function build(db:Database,day:string,prefix=''){
 const scope=read(db,prefix+'scope/'+day),pilot=scope.pilot;
 const {shape,cells}=geometry(pilot);

 const daily=(p:Poly)=>read(db,prefix+metricKey(day,p));
 const slots=(p:Poly)=>indices.map(i=>read(db,prefix+metricKey(day,p,i*2)));
 const measured=shape.map(p=>daily(p)?.n);
 if(measured.some(n=>!Number.isSafeInteger(n)||n<0)||!sum(measured))throw Error('Missing daily control');
 const control=sum(measured);
 const profiles=[...pilot.zones.filter((z:any)=>z.minutes<60).flatMap((z:any)=>z.polygons.map((poly:Poly)=>({poly,minutes:z.minutes}))),...shape.map(poly=>({poly,minutes:60}))].map(s=>{
   const data=slots(s.poly);
   if(data.some(r=>!r))throw Error('Incomplete profile');
   const n=data.map(x=>x.n??0),total=sum(n);
   if(s.minutes===60&&total!==(daily(s.poly)?.n??0))throw Error('Bad profile');
   return {...s,profile:n.map(v=>total?v/total:0)};
 });
 const points=cells.map(c=>{
   const m=daily(c.poly);
   if(!m)throw Error('Incomplete daily data');
   const [lat,lon]=h3.cellToLatLng(c.h3);
   const x=(lon-pilot.point[0])*62.7,y=(lat-pilot.point[1])*111.32;
   const loc=profiles.find(s=>sum(pc.intersection(c.poly,s.poly).map(area))>=c.km2*.5)??profiles.at(-1)!;
   return {...c,n:m.n,x,y,profile:loc.profile,minutes:loc.minutes,cycle:loc.minutes===60?75:40};
 });
 const observed=sum(points.map(p=>p.n??0));
 console.log('Daily',control,observed,'measured',points.filter(c=>c.n!==null).length,'max',Math.max(...points.map(c=>c.n??0)));
 if(observed!==control)throw Error('Daily mismatch');
 const edges=points.map((a,i)=>points.flatMap((b,j)=>i!==j&&h3.areNeighborCells(a.h3,b.h3)&&pc.union(a.poly,b.poly).length===1?[j]:[]));
 const remaining=new Set(points.map((_,i)=>i));
 const parts:number[][]=[];
 while(remaining.size){
   const group=new Set([remaining.values().next().value!]);
   for(const i of group){remaining.delete(i);for(const j of edges[i])group.add(j)}
   const ids=[...group].sort((a,b)=>a-b);
   if(ids.length===points.length){parts.push(...partition(points,edges));break}
   const local=ids.map(i=>edges[i].map(j=>ids.indexOf(j)));
   if(ids.some(i=>(points[i].n??0)>0))parts.push(...partition(ids.map(i=>points[i]),local).map(g=>g.map(j=>ids[j])));
   else parts.push(ids);
 }
 const zones=parts.map((g,i)=>{
  const polygons=g.map(j=>points[j].poly);
  const merged=pc.union(polygons[0],...polygons.slice(1));
  if(merged.length!==1||!connected(g,edges))throw Error('Disconnected zone');
  return {id:i+1,poly:merged[0],members:g,n:sum(g.map(j=>points[j].n??0)),missing:g.filter(j=>points[j].n===null).length};
 });
 const union=pc.union(zones[0].poly,...zones.slice(1).map(z=>z.poly));
 const gap=sum(pc.xor(union,shape).map(area));
 if(gap>0.00001||new Set(parts.flat()).size!==cells.length||parts.flat().length!==cells.length)throw Error('Coverage error '+gap);
 console.log('zones',zones.map(z=>z.n),'gap',gap);
 return {day,shape,control,at:scope.at,center:pilot.point,heat:scope.results,gap,
  cells:points.map(({id,h3,poly,n,minutes})=>({id,h3,poly,n,minutes})),zones};
}
export function reconcile(totals:number[],matrix:(number|null)[][],control:number[]){
 if(matrix.length!==totals.length||!matrix.length||control.length!==12||
 matrix.some((row,i)=>row.length!==12||row.some(n=>n!==null&&(!Number.isSafeInteger(n)||n<0))||
 sum(row.map(n=>n??0))!==totals[i]))return false;
 return control.every((v,h)=>Number.isSafeInteger(v)&&sum(matrix.map(row=>row[h]??0))===v);
}
export function finalize(db:Database,plan:ReturnType<typeof build>,prefix=''){
 const day=plan.day;
 function slots(poly:Poly){
   return indices.map(i=>{
     const x=read(db,prefix+metricKey(day,poly,i*2));
     if(!x)throw Error('Missing slot');
     return x.n;
   });
 }
 const matrix=plan.zones.map(z=>slots(z.poly)),components=plan.shape.map(slots);
 const control=indices.map(i=>sum(components.map(hours=>hours[i]??0)));
 if(!reconcile(plan.zones.map(z=>z.n),matrix,control))throw Error('Zones do not reconcile');
 const zones=plan.zones.map((z,i)=>{
   const peak=Math.max(...matrix[i].map(n=>n??0));
   const slotMinutes=indices.map(h=>{
     const measurement=read(db,prefix+metricKey(day,z.poly,h*2));
     return measurement?.n>0 && Number.isFinite(measurement.minutes)?measurement.minutes:null;
   });
   return {...z,slots:matrix[i],slotMinutes,peak,peakHour:2*matrix[i].indexOf(peak),planned:Math.ceil(z.n/47.5)};
 });
 const r=prefix?null:readGrid(db,day);
 const comparisons=r?evidence(db,r)?.comparisons.map(({shop,pair,common})=>({shop,pair,common})):[];
 const result={...plan,zones,slots:control,comparisons,area:sum(plan.shape.map(area))};
 save(db,prefix+'result/'+day,result);
 console.log('Verified',day,control,zones.map(z=>[z.id,z.n,z.peak,z.peakHour]));
 return result;
}
if(import.meta.main){
 const db=openDatabase();
 try{
  const day=Bun.argv[2]??readGrid(db)?.day;
  if(!day)throw Error('Specify day');
  init(db);
  if(!Bun.argv.includes('--resume')){
   await fetchHex(db,day,'daily');
   const p=read(db,'scope/'+day).pilot;
   await fetchHex(db,day,'profiles',[...geometry(p).shape,...p.zones.filter((x:any)=>x.minutes<60).flatMap((x:any)=>x.polygons)]);
  }
  const plan=build(db,day);
  await fetchHex(db,day,'zones',plan.zones.map(z=>z.poly));
  finalize(db,plan);
 }finally{db.close()}
}
