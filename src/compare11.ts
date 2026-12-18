import type {Database} from 'bun:sqlite';
import {read,save} from './hex';
import {openDatabase} from './db';
import {saved} from './evidence';
import {collect} from './hybrid-source';
import {prepare,coverage,accessMetrics,sum,type Sample} from './hybrid';
import {inside,type Poly} from './roads';
import {adjacency,jobsFor,roster} from './shifts';
import type {Demand} from './shift-source';
import {reconcile} from './hex-plan';
import {readGrid} from './grid';
const round=(x:number)=>Math.round(x*100)/100;
const mean=(a:number[])=>a.length?round(sum(a)/a.length):null;
const q=(a:number[],p:number)=>a.length?round([...a].sort((a,b)=>a-b)[Math.ceil(p*a.length)-1]):null;
const range=(n:number)=>Array.from({length:n},(_,i)=>i);
type Zone={id:number,poly:Poly,n:number,slots:(number|null)[]};
type Input=ReturnType<typeof prepare>;
type Served={h:number,z:number,travel:number,back:number,elapsed:number[],late:number,checked:number,refLate:number,refN:number,over:number};
export function route(stops:Sample[],between:Input['between'],service:number){
 const left=stops.slice(),elapsed:number[]=[];
 let prev:Sample|undefined,travel=0;
 while(left.length){
  const costs=left.map(p=>prev?between(prev,p):p.out);
  const i=costs.indexOf(Math.min(...costs));
  travel+=costs[i]+service;elapsed.push(travel);prev=left.splice(i,1)[0];
 }
 if(!prev||!Number.isFinite(travel+prev.back))throw Error('Invalid route');
 return {elapsed,travel,back:prev.back};
}
function weighted(a:Sample[],rand:()=>number){
 const total=sum(a.map(v=>v.w));if(!total)throw Error('No support');
 let x=rand()*total;
 for(const v of a){x-=v.w;if(x<=0)return v}
 return a.at(-1)!;
}
function metrics(a:Served[]){
 const n=sum(a.map(v=>v.checked)),refN=sum(a.map(v=>v.refN));
 return {cycle:mean(a.map(v=>v.travel+v.back)),back:mean(a.map(v=>v.back)),p90:q(a.map(v=>v.travel+v.back),.90),
   path:mean(a.flatMap(v=>v.elapsed)),latePct:n?round(sum(a.map(v=>v.late))*100/n):null,
   commonPct:refN?round(sum(a.map(v=>v.refLate))*100/refN):null,over:sum(a.map(v=>v.over))};
}
export function compare(base:any,v:{mode:string,zones:Zone[]},input:Input,rows:Demand[],legs:any[],service:number,reps=20){
 const {points,between}=input,zones=v.zones;
 const geometry=coverage(base.shape,zones.map(z=>z.poly));
 if(zones.length!==9||zones.some((z,i)=>z.id!==i+1||!Number.isInteger(z.n)||z.n<1)||!reconcile(zones.map(z=>z.n),zones.map(z=>z.slots),base.slots))throw Error('Slot controls failed');
 const support=zones.map(z=>points.filter(p=>inside(p.p,z.poly)));
 const edges=adjacency(zones);
 const jobs=jobsFor(rows,zones,5,'sla');
 const total=sum(jobs.map(j=>j.count));
 if(total!==sum(rows.map(r=>r.count)))throw Error('Courier count');
 const runs:Served[]=[],starts:number[]=[],hours:number[]=[],late:number[]=[],peak:number[]=[],ref:number[]=[];
 const slotStarts=range(12).map(()=>[] as number[]);
 const key=(hour:number,sla:number|null)=>hour+'/'+sla;
 const slack=new Map<string,number[]>();
 for(const o of legs){
  const k=key(o.hour,o.deliverySla);
  if(!slack.has(k))slack.set(k,[]);
  slack.get(k)!.push(o.due-o.start);
 }
 for(const i of range(reps)){
  let seed=7745+i*31337;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const times=new Map<string,number[]>();
  for(const [k,a] of slack){
   const b=a.slice();
   for(let j=b.length-1;j>0;j--){const u=Math.floor(rand()*(j+1));[b[j],b[u]]=[b[u],b[j]]}
   times.set(k,b);
  }
  const trip:Served[]=[];
  const sim=jobs.map(j=>{
    const z=j.zone,h=Math.floor(j.at/120),pool=support[z];
    const stops=range(j.count).map(()=>weighted(pool,rand));
    const r=route(stops,between,service);
    let late=0,checked=0,refLate=0,refN=0,over=0;
    for(const t of r.elapsed){
     if(j.sla!=null&&t>j.sla)over++;
     const available=times.get(key(Math.floor(j.at/60),j.sla))?.pop();
     if(available==null)continue;
     checked++;late+=Number(t>available);
     if(j.order===60){refLate+=Number(t>available);refN++}
    }
    trip.push({...r,z,h,late,checked,refLate,refN,over});
    return {...j,travel:r.travel,returnTime:r.back};
  });
  if([...times.values()].some(t=>t.length))throw Error('SLA support mismatch');
  const staff=roster(sim,edges,15,true);
  for(const [i,s] of staff.slots.entries())slotStarts[i].push(s.starts);
  starts.push(staff.starts);peak.push(staff.staff);hours.push(sum(staff.slots.map(s=>s.staff*2)));
  runs.push(...trip);
  const m=metrics(trip);late.push(m.latePct!);ref.push(m.commonPct!);
 }
 const loads=zones.map(z=>z.n);
 const slot=range(12).map(h=>{
   const a=runs.filter(t=>t.h===h);
   return {hour:2*h,orders:base.slots[h],max:Math.max(...zones.map(z=>z.slots[h]??0)),trips:a.length/reps,
    starts:mean(slotStarts[h]),...metrics(a),over:round(sum(a.map(t=>t.over))/reps)};
 });
 const summary=metrics(runs);
 return {mode:v.mode,geometry,service,total,reps,checked:sum(runs.map(t=>t.checked))/reps,refN:sum(runs.map(t=>t.refN))/reps,
  ...summary,over:round(summary.over/reps),trips:jobs.length,starts:mean(starts),peak:mean(peak),hours:mean(hours),
  startsRange:[Math.min(...starts),Math.max(...starts)],lateRange:[Math.min(...late),Math.max(...late)],
  commonRange:[Math.min(...ref),Math.max(...ref)],min:Math.min(...loads),max:Math.max(...loads),
  inRange:loads.filter(n=>n>=180&&n<=250).length,maxSlot:Math.max(...slot.map(s=>s.max)),slot,
  zones:zones.map((z,i)=>{
   const a=runs.filter(t=>t.z===i),m=metrics(a);
   return {id:z.id,poly:z.poly,n:z.n,slots:z.slots,...m,over:round(m.over/reps),access:accessMetrics(z.poly,points),trips:a.length/reps};
  })};
}
export async function publish(db:Database,day:string,osm:any){
 const base=read(db,'result/'+day),rows=saved(db,day,'courierSla'),events=saved(db,day,'dispatch10');
 if(!events||!rows||!base)throw Error('BBA-07, 08 and 10 required');
 const src=await collect(db,day,osm);
 const iso=read(db,'access/'+day),input=prepare(base,iso,rows,osm);
 const variants=[{mode:'A',zones:base.zones},...src.variants];
 const results=[];
 for(const v of variants){
  const m=compare(base,v,input,rows,events.legs,3);
  const slow=compare(base,v,input,rows,events.legs,5);
  const {zones,...sensitivity}=slow;
  results.push({...m,sensitivity});
  console.log(v.mode,m.inRange,m.trips,m.cycle,m.back,m.hours,m.starts,m.latePct,m.commonPct,m.refN);
 }
 const positions=new Map<number,number[]>();
 for(const e of osm.elements)if(e.type==='node')positions.set(e.id,[e.lon,e.lat]);
 const streets=osm.elements.filter((e:any)=>e.type==='way'&&['primary','secondary','tertiary','residential','cycleway','unclassified'].includes(e.tags.highway))
  .map((e:any)=>e.nodes.map((id:number)=>positions.get(id))).filter((r:number[][])=>r.some(([x,y])=>Math.abs(x-base.center[0])<.046&&Math.abs(y-base.center[1])<.026));
 const stages=saved(db,day,'stages')??[];
 const validShops=[7745,...base.comparisons.filter((c:any)=>c.common).map((c:any)=>c.shop)];
 const match=stages.filter((r:any)=>r.shopno===7745&&r.qty_orders_delivered>0&&validShops.every((id:number)=>stages.some((t:any)=>t.shopno===id&&r.sla_order_time===t.sla_order_time&&r.time_supply===t.time_supply&&r.slots===t.slots&&t.qty_orders_delivered>0)));
 const same=match.length>0&&match.every((r:any)=>r.sla_order_time===60)&&sum(match.map((r:any)=>r.qty_orders_delivered))===sum(rows.filter((r:Demand)=>r.order===60).map((r:Demand)=>r.count));
 const data={day,streets,same,center:base.center,shape:base.shape,control:base.control,stats:input.stats,iso,
  snap:accessMetrics(base.shape[0],input.points).snap,maxSnap:Math.max(...input.points.map(p=>p.snap)),
  comparisons:base.comparisons,total:events.total,late:events.late,results};
 save(db,'hybrid-result/'+day,data);
 return data;
}
if(import.meta.main){const db=openDatabase();try{await publish(db,Bun.argv[2]??readGrid(db)?.day,await Bun.file('data/roads-7745.json').json())}finally{db.close()}}
