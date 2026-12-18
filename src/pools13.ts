import {fleet,slots,round,sampleDay} from './dynamic';
import type {Sample} from './hybrid';
type Order=ReturnType<typeof sampleDay>[number];
type Road=(a:Sample,b:Sample)=>number;
export type Rule={cap:number,hold:number,auto?:boolean,strict?:boolean};
export const rules:Rule[]=[{cap:8,hold:15,auto:true},...Array.from({length:8},(_,i)=>[0,5,10,15].map(hold=>({cap:i+1,hold}))).flat(),{cap:8,hold:15,auto:true,strict:true}];
export const blank=()=>({n:0,trips:0,late:0,wait:0,hold:0,queue:0,cycle:0,back:0,carry:0,reserve:0,after:0,common:0,commonLate:0,pay:0,size:Array(8).fill(0) as number[]});
type Metric=ReturnType<typeof blank>;
export function add(a:Metric,b:Metric){
 for(const k of Object.keys(a) as (keyof Metric)[])if(k!=='size')a[k]+=b[k];
 b.size.forEach((v,i)=>a.size[i]+=v);
 return a;
}
export function summary(v:Metric,reps:number){
 const n=v.n||1,t=v.trips||1,r=(x:number)=>round(x/reps);
 return {n:r(v.n),trips:r(v.trips),late:v.n?round(100*v.late/n):null,miss:r(v.late),pool:round(v.n/t),wait:round(v.wait/n),hold:round(v.hold/n),queue:round(v.queue/n),hours:r(v.cycle/60),cycle:round(v.cycle/t),back:round(v.back/t),carry:r(v.carry),reserve:r(v.reserve),after:r(v.after),common:r(v.common),commonPct:v.common?round(v.commonLate*100/v.common):null,pay:r(v.pay),size:v.size.map(r)};
}
export function decide(x:Order,rule:Rule,service:number,free:number,next:number,now:number){
 const latest=x.deadline-x.p.out-service-2;
 if(x.express||rule.cap===1)return {cap:1,gate:x.release};
 if(!rule.auto)return {cap:rule.cap,gate:Math.max(x.release,Math.min(x.release+rule.hold,Math.floor(latest)))};
 if(!rule.strict){
  const soon=next-now<=4;
  const wait=free>=4&&soon?5:free===1&&!soon?15:10;
  // A full delivery SLA is a warning. Keep the feasible single-stop deadline as hard cutoff.
  const buffer=x.deliverySla&&x.deadline-now<x.deliverySla?2:0;
  const gate=Math.max(x.release,Math.floor(Math.min(latest-buffer,x.release+Math.min(wait,rule.hold))));
  const cap=free>=4&&soon?6:rule.cap;
  return {cap:Math.min(cap,rule.cap),gate};
 }
 const spare=latest-now,scarce=free<=1&&next>now+5;
 const cap=spare<=0?rule.cap:Math.min(rule.cap,Math.max(1,1+Math.floor(Math.max(0,spare)/(service+2))+(scarce?2:0)));
 const maxWait=free>=3?5:scarce?15:10;
 const protect=x.deliverySla?x.deadline-x.deliverySla:latest;
 return {cap,gate:Math.max(x.release,Math.floor(Math.min(latest,protect,x.release+Math.min(rule.hold,maxWait))))};
}
// All scenarios share the same ordered job list. Only already released orders can enter a pool.
export function simulate(jobs:Order[],legs:any[],zones:number[][],road:Road,rule:Rule,service:number){
 if(!Number.isInteger(rule.cap)||rule.cap<1||rule.cap>8||rule.hold<0||service<=0)throw Error('Policy');
 const staff=fleet(legs),out=slots.map(blank);
 if(!jobs.length)return out;
 if(!staff.length)throw Error('No drivers');
 const drivers=staff.map(d=>({...d,end:d.spans.at(-1)![1]})),finish=Math.max(...drivers.map(d=>d.end));
 const latest=(x:Order)=>x.deadline-x.p.out-service;
 const zone=(x:Order)=>zones[x.slot][x.z];
 let now=jobs[0].release,j=0;
 const pending:Order[]=[],held=new Map<Order,number>();
 const order=(x:Order,y:Order)=>latest(x)-latest(y)||x.release-y.release;
 while(j<jobs.length||pending.length){
  if(!pending.length)now=Math.max(now,jobs[j].release);
  while(j<jobs.length&&jobs[j].release<=now){
   const x=jobs[j++];let l=0,h=pending.length;
   while(l<h){const mid=(l+h)>>1;if(order(pending[mid],x)<=0)l=mid+1;else h=mid}
   pending.splice(l,0,x);
  }
  const overtime=now>finish;
  let next=Infinity;
  const free=drivers.filter(d=>{
   if(d.free>now){next=Math.min(next,d.free);return false}
   return overtime||d.spans.some(([a,b])=>now>=a&&now<=b);
  });
  if(!free.length){now++;continue}
  let first:Order|undefined,limit=1;
  for(const a of pending){
   const choice=decide(a,rule,service,free.length,next,now);
   let count=1;
   if(now<choice.gate&&choice.cap>1){
    for(const b of pending)if(a!==b&&!b.express&&a.slot===b.slot&&zone(a)===zone(b)&&++count>=choice.cap)break;
   }
   if(now>=choice.gate||count>=choice.cap){
    first=a;limit=choice.cap;break;
   }
  }
  if(!first){for(const x of pending)held.set(x,(held.get(x)??0)+1);now++;continue}
  const a=first,route=[a],times=[a.p.out+service];
  const options=limit===1?[]:pending.filter(b=>!b.express&&a!==b&&a.slot===b.slot&&zone(a)===zone(b));
  while(route.length<limit&&options.length){
   const last=route.at(-1)!;
   let best=-1,bestScore=Infinity,dt=0;
   for(let i=0;i<options.length;i++){
    const b=options[i],step=road(last.p,b.p)+service,elapsed=times.at(-1)!+step;
    if(step>14||now+elapsed>b.deadline&&latest(b)>=now)continue;
    const score=step+.3*b.p.back+.04*Math.max(-60,b.deadline-now-elapsed)-.02*(b.rate-117);
    if(score<bestScore){bestScore=score;best=i;dt=elapsed}
   }
   if(best<0)break;
   route.push(options.splice(best,1)[0]);times.push(dt);
  }
  const back=route.at(-1)!.p.back,cycle=times.at(-1)!+back,v=out[a.slot];
  if(!Number.isFinite(cycle))throw Error('Route');
  const end=now+cycle;
  free[0].free=end;
  for(let i=Math.max(0,Math.floor(now/120)+1);i<12&&i*120<end;i++)out[i].carry++;
  v.trips++;v.size[route.length-1]++;v.cycle+=cycle;v.back+=back;v.reserve+=+overtime;
  for(let i=0;i<route.length;i++){
   const x=route[i],late=+(now+times[i]>x.deadline);
   const gate=x.release+(held.get(x)??0);
   v.n++;v.late+=late;v.wait+=now-x.ready;v.hold+=gate-x.release;v.queue+=now-gate;
   v.pay+=x.rate;v.after+=+(now>x.deadline);
   if(x.common){v.common++;v.commonLate+=late}
   pending.splice(pending.indexOf(x),1);
  }
 }
 if(out.reduce((s,v)=>s+v.n,0)!==jobs.length)throw Error('Lost orders');
 return out;
}
