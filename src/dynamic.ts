import {prepare,coverage,cuts,split,sum,type Sample} from './hybrid';
import {inside,type Poly} from './roads';
import {rates,groups} from './dispatch';
export const slots=Array.from({length:12},(_,i)=>i);
export const round=(n:number)=>Math.round(n*100)/100;
const avg=(a:number[])=>a.length?sum(a)/a.length:0;
const pct=(l:number,n:number)=>n?round(100*l/n):null;
const inSlot=(h:number,i:number)=>i===12||Math.floor(h/2)===i;
type Input=ReturnType<typeof prepare>;
type Job={deliverySla?:number|null,p:Sample,release:number,deadline:number,due:number,rate:number,z:number,h:number,slot:number,express:boolean,ready:number,common:boolean};
export function rate(express:boolean,near:boolean){return express?rates[20]:near?rates[30]:rates[60]}
export function references(rows:any[],i:number){
 const ids=[7745,6028,8958,9493],key=(r:any)=>[r.time_supply,r.sla_order_time,r.slots].join('/');
 const maps=ids.map(id=>new Map(rows.filter(r=>r.shopno===id&&r.qty_orders_delivered>0&&inSlot(r.time_supply,i)).map(r=>[key(r),r])));
 const keys=[...maps[0].keys()].filter(k=>maps.every(m=>m.has(k)));
 const count=sum(keys.map(k=>maps[0].get(k).qty_orders_delivered));
 return {keys,count,pcts:maps.map(m=>pct(sum(keys.map(k=>maps[0].get(k).qty_orders_delivered*m.get(k).qty_not_in_slot_above_all/m.get(k).qty_orders_delivered)),count))};
}
export function design12(base:any,input:Input,training:any,near:(p:Sample)=>boolean){
 const {points}=input;
 const H:Poly[]=base.zones.map((z:any)=>z.poly);
 const ix=points.map(p=>H.findIndex(z=>inside(p.p,z)));
 if(ix.includes(-1))throw Error('Point outside H3');
 const plans=slots.map(i=>{
  const a=training.legs.filter((x:any)=>inSlot(x.hour,i));
  const mass=sum(points.map(p=>p.slots[i]));
  const pressure=avg(a.map((x:any)=>x.express?2:Math.min(1.7,60/(x.deliverySla??90))));
  const profile=points.map(p=>{
   const w=p.slots[i]+.015*p.w*mass/base.control;
   const effort=(p.out+p.back+9)*(1+.25*pressure)*(rate(false,near(p))/117);
   return {...p,w,load:slots.map(j=>j===i?w*effort:0)};
  });
  const work=sum(profile.map(p=>p.load[i]))/sum(profile.map(p=>p.w));
  const k=Math.max(2,Math.min(12,Math.ceil(a.length*work/900)));
  function partition(poly:Poly,ps:Sample[],n:number):Poly[]{
   if(n===1)return [poly];
   const {left,candidates}=cuts({poly,points:ps,n:ps.length,k:n},base.center,'D');
   for(const c of candidates){
    const t=(c.pos(c.sorted[c.i])+c.pos(c.sorted[c.i-1]))/2;
    const halves=split(poly,base.center,c.dx,c.dy,t);
    if(!halves)continue;
    const a=ps.filter(p=>c.pos(p)<t),b=ps.filter(p=>c.pos(p)>=t);
    if(a.length<left||b.length<n-left)continue;
    return [...partition(halves[0],a,left),...partition(halves[1],b,n-left)];
   }
   throw Error('Cannot partition slot '+i);
  }
  const polys=partition(base.shape[0],profile,k);
  coverage(base.shape,polys);
  const zone=points.map(p=>polys.findIndex(z=>inside(p.p,z)));
  if(zone.includes(-1))throw Error('Unassigned location');
  return {polys,zone};
 });
 return {plans,H,ix};
}
// Paired synthetic locations, ordered by recorded delivery distance inside each supply slot.
export function sampleDay(data:any,input:Input,layout:ReturnType<typeof design12>,near:(p:Sample)=>boolean,seed:number){
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const jobs:Job[]=[];
 for(const i of slots){
  const events=data.events.legs.filter((x:any)=>inSlot(x.hour,i)&&x.ready!=null&&x.ready<=x.start);
  const keys=references(data.stages,i).keys;
  const weight=data.weights[i];
  const den=layout.H.map((_,z)=>sum(input.points.map((p,j)=>layout.ix[j]===z?p.w:0)));
  let total=0;
  const cdf=input.points.map((p,j)=>total+=weight?p.w*weight[layout.ix[j]]/den[layout.ix[j]]:p.slots[i]);
  if(!total&&events.length)throw Error('No demand support');
  const indices=events.map(()=>{const u=rand()*total;return cdf.findIndex(v=>v>u)}).sort((a:number,b:number)=>input.points[a].out-input.points[b].out);
  const ranked=events.map((x:any)=>({x,d:x.distance>0?x.distance:rand()*3.8,t:rand()})).sort((a:any,b:any)=>a.d-b.d||a.t-b.t);
  for(const [j,{x}] of ranked.entries()){
   const z=indices[j],p=input.points[z],express=!!x.express;
   const release=Math.ceil(Math.max(x.ready,x.window-p.out-3));
   jobs.push({deliverySla:x.deliverySla,z,p,h:x.hour,slot:i,express,ready:x.ready,release,due:x.due,deadline:express?Math.min(x.due,x.window+20):x.due,rate:rate(express,near(p)),common:keys.includes([x.hour,x.order,x.slot].join('/'))});
  }
 }
 return jobs.sort((a,b)=>a.release-b.release);
}
export function fleet(legs:any[]){
 const drivers=new Map<number,number[][]>();
 for(const x of [...legs].sort((a,b)=>a.start-b.start)){
  if(!drivers.has(x.c))drivers.set(x.c,[]);
  const spans=drivers.get(x.c)!,last=spans.at(-1);
  if(!last||x.start-last[1]>120)spans.push([Math.floor(x.start)-15,x.start]);
  else last[1]=x.start;
 }
 return [...drivers.values()].map(spans=>({free:-Infinity,spans:spans.map(([a,b])=>[a,Math.ceil(b)+30])}));
}
export const empty=()=>({n:0,late:0,common:0,commonLate:0,trips:0,cycle:0,back:0,wait:0,pay:0,near:0,far:0,express:0,carry:0,reserve:0,early:0,hold:0,queue:0});
type Stat=ReturnType<typeof empty>;
export function summarize(a:Stat[]){
 const v=empty();
 for(const x of a)for(const k of Object.keys(v) as (keyof Stat)[])v[k]+=x[k];
 const n=v.n||1,t=v.trips||1;
 return {n:v.n/a.length,late:pct(v.late,v.n),common:pct(v.commonLate,v.common),matched:v.common/a.length,trips:round(v.trips/a.length),pool:round(v.n/t),cycle:round(v.cycle/t),back:round(v.back/t),wait:round(v.wait/n),hold:round(v.hold/n),queue:round(v.queue/n),pay:round(v.pay/a.length),near:round(v.near/a.length),far:round(v.far/a.length),express:round(v.express/a.length),hours:round(v.cycle/60/a.length),carry:round(v.carry/a.length),reserve:round(v.reserve/a.length)};
}
export function replay(jobs:Job[],legs:any[],zones:number[][],between:Input['between'],service=3){
 if(jobs.length&&!legs.length)throw Error("No roster");
 const staff=fleet(legs),out=slots.map(empty),routes:{start:number,end:number}[]=[];
 const pending:Job[]=[];
 let j=0,now=jobs[0]?.release??0;
 const latest=(x:Job)=>x.deadline-x.p.out-service;
 const gate=(x:Job)=>Math.max(x.release,Math.min(x.release+(x.express?0:x.rate===127?12:15),Math.floor(latest(x)-2)));
 while(j<jobs.length||pending.length){
  if(!pending.length)now=Math.max(now,jobs[j].release);
  while(j<jobs.length&&jobs[j].release<=now)pending.push(jobs[j++]);
  pending.sort((a,b)=>latest(a)-latest(b)||a.release-b.release);
  const a=pending.find(x=>gate(x)<=now);
  if(!a){now++;continue}
  const driver=staff.find(d=>d.free<=now&&d.spans.some(([lo,hi])=>lo<=now&&hi>=now));
  if(!driver&&staff.some(d=>d.spans.some(([,hi])=>hi>=now))){now++;continue}
  const pool=[a],elapsed=[a.p.out+service];
  const zid=(x:Job)=>zones[x.slot][x.z];
  const others=pending.filter(b=>b!==a&&!b.express&&a.slot===b.slot&&zid(a)===zid(b));
  while(!a.express&&pool.length<5){
   const last=pool.at(-1)!;
   let best:Job|undefined,score=Infinity,dt=0;
   for(const b of others){
    if(pool.includes(b))continue;
    const step=between(last.p,b.p)+service,t=elapsed.at(-1)!+step;
    if(step>14||now+t>b.deadline&&now+b.p.out+service<=b.deadline)continue;
    const cost=step+.3*b.p.back+.04*Math.max(-60,b.deadline-now-t)-.02*(b.rate-117);
    if(cost<score){score=cost;best=b;dt=t}
   }
   if(!best)break;
   pool.push(best);elapsed.push(dt);
  }
  const back=pool.at(-1)!.p.back,cycle=elapsed.at(-1)!+back,v=out[a.slot];
  if(driver)driver.free=now+cycle;else {const extra=staff.find(d=>d.free<=now);if(!extra){now++;continue}extra.free=now+cycle;v.reserve++}
  routes.push({start:now,end:now+cycle});
  v.trips++;v.cycle+=cycle;v.back+=back;
  for(const [k,b] of pool.entries()){
   pending.splice(pending.indexOf(b),1);
   const late=Number(now+elapsed[k]>b.deadline);
   v.n++;v.late+=late;v.wait+=now-b.ready;v.pay+=b.rate;
   v.hold+=Math.min(now,gate(b))-b.release;v.queue+=Math.max(0,now-gate(b));
   if(b.common){v.common++;v.commonLate+=late}
   if(b.express)v.express++;else if(b.rate===117)v.near++;else v.far++;
  }
 }
 for(const i of slots)out[i].carry=routes.filter(r=>r.start<i*120&&r.end>i*120).length;
 if(sum(out.map(s=>s.n))!==jobs.length)throw Error('Lost order');
 return out;
}
