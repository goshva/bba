import type {Geo} from './geo15';
export const ticks=Array.from({length:24},(_,i)=>840+15*i);
type Piece={created:number|null,ready:number|null,start:number|null,end:number|null,c:string|null,cancel:number|null,window:number,due:number,distance:number,express:boolean,sla:number|null};
export type Input={id:string,parts:Piece[]};
const seen=(n:number|null,t:number):n is number=>Number.isFinite(n)&&n!<=t;
const count=<T>(a:T[],fn:(v:T)=>boolean)=>a.reduce((n,x)=>n+Number(fn(x)),0);
export const sum=(a:number[])=>a.reduce((n,x)=>n+x,0);
export const round=(n:number)=>Math.round(n*100)/100;
export const pct=(n:number,d:number)=>d?round(100*n/d):null;
const med=(a:number[],fallback:number)=>a.length?[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)]:fallback;
export function observe(orders:Input[],t:number){
 const rows=[];
 for(const o of orders){
  const g=o.parts.filter(x=>(seen(x.created,t)||seen(x.ready,t)||seen(x.start,t))&&!seen(x.cancel,t));
  if(!g.length)continue;
  const x=g[0];if(!Number.isFinite(x.window)||!Number.isFinite(x.due))continue;
  const sent=g.filter(v=>seen(v.start,t)).sort((a,b)=>a.start!-b.start!);
  const ready=g.every(v=>seen(v.ready,t))?Math.max(...g.map(v=>v.ready!)):null;
  const end=g.every(v=>seen(v.end,t))?Math.max(...g.map(v=>v.end!)):null;
  rows.push({id:o.id,ready,end,start:sent[0]?.start??null,c:sent[0]?.c??null,window:x.window,due:x.due,
   km:x.distance>0?Math.min(x.distance,10):1.6,sla:x.sla&&x.sla>0?x.sla:45,express:!!x.express});
 }
 return rows.sort((a,b)=>a.id.localeCompare(b.id));
}
export function queueFrames(orders:Input[]){
 return orders.length?ticks.map(t=>{
   const waiting=observe(orders,t).filter(x=>x.ready!==null && x.start===null && x.end===null);
   return {t,waiting:waiting.length,open:waiting.filter(x=>x.window<=t).length,
     expired:waiting.filter(x=>x.due<t).length};
 }):[];
}
type Row=ReturnType<typeof observe>[number];
const travel=(r:Row)=>Math.ceil(2+4*r.km);
export function train(orders:Input[]){
 const a=observe(orders,2000);
 const trip=a.filter(x=>x.end!==null&&x.start!==null&&x.end>x.start).map(x=>x.end!-x.start!);
 const residual=Array.from({length:25},(_,i)=>Math.min(45,Math.ceil(med(trip.filter(n=>n>i*5).map(n=>n-i*5),10))));
 const arrivals=ticks.map(t=>count(a,x=>x.ready!==null&&x.ready>t&&x.ready<=t+15&&x.window<=t+25));
 return {residual,arrivals};
}
export function supply(a:Row[],t:number,model:ReturnType<typeof train>){
 const drivers=new Map<string,Row[]>();
 for(const x of a)if(x.c&&x.start!==null){
  if(!drivers.has(x.c))drivers.set(x.c,[]);drivers.get(x.c)!.push(x);
 }
 let free=0,road=0,back=0,started=0;
 const eta:number[]=[];
 for(const g of drivers.values()){
  const last=Math.max(...g.map(x=>x.start!));
  if(last>t-15)started++;
  const active=g.filter(x=>x.end===null&&last-x.start!<=120&&t-x.start!<=180);
  if(active.length){
   road++;
   const remaining=Math.max(...active.map(x=>model.residual[Math.min(24,Math.floor((t-x.start!)/5))]+travel(x)));
   eta.push(remaining);
  }else{
   const done=g.filter(x=>x.end!==null).sort((a,b)=>b.end!-a.end!)[0];
   if(!done)continue;
   const until=done.end!+travel(done)-t;
   if(until>0){back++;eta.push(Math.ceil(until))}
   else if(until>=-30)free++;
  }
 }
 return {free,road,back,started,r10:count(eta,x=>x<=10),r15:count(eta,x=>x<=15),r30:count(eta,x=>x<=30)};
}
function zoneFor(x:Row,geo:Geo,index:number,seed:number){
 const points=geo.points;
 let mass=0;
 const weights=points.map(p=>{const w=p.w/(1+((p.km-x.km)/.35)**2);mass+=w;return w});
 const r=((parseInt(x.id.slice(0,8),16)>>>0)/4294967296+seed*.61803398875)%1;
 let v=mass*r;
 for(let j=0;j<weights.length;j++){v-=weights[j];if(v<=0)return geo.layouts[index].zone[j]}
 return geo.layouts[index].zone.at(-1)!;
}
type Ready=Row&{z:number,deadline:number,age:number,flag:boolean};
export function pack(orders:Ready[],edges:number[][],t:number,cap:number){
 const pending=[...orders].sort((a,b)=>a.deadline-b.deadline||a.due-b.due||a.id.localeCompare(b.id));
 const out=[];
 while(pending.length){
  const a=pending.shift()!,batch=[a];
  let elapsed=travel(a)+4;
  if(!a.express)for(const neighbor of [false,true]){
   if(neighbor&&batch.length>=3)break;
   for(let j=0;j<pending.length&&batch.length<cap;j++){
    const x=pending[j];
    if(x.express||Math.abs(x.window-a.window)>60||(neighbor?!edges[a.z].includes(x.z):a.z!==x.z))continue;
    const cost=5+Math.ceil(2*Math.abs(x.km-batch.at(-1)!.km))+(neighbor?4:0);
    if(t+elapsed+cost>x.due||t+elapsed+cost<x.window)continue;
    batch.push(x);elapsed+=cost;pending.splice(j--,1);
   }
  }
  out.push({z:a.z,n:batch.length,neighbor:batch.some(x=>x.z!==a.z),flag:batch.some(x=>x.flag),slack:Math.floor(a.deadline-t),express:a.express,age:Math.floor(Math.max(...batch.map(x=>x.age))),cycle:Math.ceil(elapsed+travel(batch.at(-1)!))});
 }
 return out;
}
export function decide(rows:Row[],t:number,geo:Geo,model:ReturnType<typeof train>,seed=0){
 const index=Math.min(2,Math.max(0,Math.floor((t-840)/120))),layout=geo.layouts[index];
 const fleet=supply(rows,t,model);
 const waiting=rows.filter(x=>x.ready!==null&&x.start===null&&x.end===null);
 const due=waiting.filter(x=>x.window<=t+travel(x)+4);
 const open=count(waiting,x=>x.window<=t);
 const blocked=count(rows,x=>x.ready===null&&x.start===null&&x.window<=t+15);
 const recent=count(rows,x=>x.ready!==null&&x.ready>t-15&&x.window<=t+10);
 const future=count(waiting,x=>x.window>t+travel(x)+4&&x.window<=t+15+travel(x)+4);
 const forecast=Math.round(.5*recent+.5*(model.arrivals[ticks.indexOf(t)]??recent));
 const capacity=fleet.free+fleet.r15;
 const cap=fleet.free>=4&&fleet.r10>0?6:8;
 const q=due.map(x=>{
  const deadline=x.due-travel(x)-4-2;
  const age=t-Math.max(x.ready!,x.window-travel(x)-4);
  const flag=deadline-t<=15||x.due-t<=x.sla||age>=15;
  return {...x,z:zoneFor(x,geo,index,seed),deadline,age,flag};
 });
 const pools=pack(q,layout.edges,t,cap);
 const ready=pools.filter(p=>p.express||p.flag||p.n===cap||p.age>=10||p.slack<=15);
 const dispatch=Math.min(ready.length,fleet.free),blockedPools=Math.max(0,ready.length-dispatch);
 const zones=layout.polys.map((_:unknown,z:number)=>({n:count(q,x=>x.z===z),risk:count(q,x=>x.z===z&&x.flag),pools:count(pools,x=>x.z===z)}));
 const additional=Math.ceil((future+forecast)/5);
 const deficit=Math.max(0,pools.length+additional-capacity);
 const demand=Math.max(0,Math.ceil((q.length+future+forecast)/5)-capacity);
 // Use volume as a guard against requesting a separate rider for each synthetic point.
 const riskPools=count(ready,p=>p.flag||p.express);
 const target=Math.min(deficit,Math.max(demand,ready.length-capacity),Math.max(0,riskPools-capacity));
 const flags=q.filter(x=>x.flag).map(x=>x.id);
 return {index,t,fleet,waiting:waiting.length,open,blocked,recent,forecast,future,eligible:q.length,
   urgent:flags.length,expired:count(q,x=>x.due<t),cap,zones,pools:ready.concat(pools.filter(x=>!ready.includes(x))),
   dispatch,blockedPools,ready:ready.length,merged:count(pools,x=>x.neighbor),split:sum(zones.map(z=>Math.max(0,z.pools-1))),
   target,flags,seen:q.map(x=>x.id)};
}
export type Decision=ReturnType<typeof decide>;
export function frame(orders:Input[],t:number,geo:Geo,model:ReturnType<typeof train>){
 const rows=observe(orders,t),{flags,seen,...v}=decide(rows,t,geo,model);
 const targets=[v.target,...[1,2,3,4].map(i=>decide(rows,t,geo,model,i).target)].sort((a,b)=>a-b);
 return {decision:{...v,target:targets[2],low:targets[0],high:targets[4]},flags,seen};
}
