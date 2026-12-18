import {groups} from './dispatch';
import {references,round} from './dynamic';
export type Leg={c:number,start:number,end:number,ready:number,due:number,window:number,hour:number,late:number,distance:number|null,order:number,slot:number,deliverySla:number|null};
export type Span={c:number,start:number,last:number,back:number,first:boolean,continued:boolean};
export const times=Array.from({length:360},(_,i)=>840+i);
const sum=(a:number[])=>a.reduce((s,n)=>s+n,0);
const avg=(a:number[])=>a.length?round(sum(a)/a.length):null;
const count=<T>(a:T[],f:(x:T)=>boolean)=>a.reduce((n,x)=>n+Number(f(x)),0);
export const focus=(x:Leg)=>x.hour>=16&&x.hour<18;
export const travel=(x:Leg,fixed=0)=>fixed||Math.min(20,Math.max(3,Math.ceil(2+4*(x.distance&&x.distance>0?x.distance:1.5))));
export function episodes(legs:Leg[],fixed=0){
 const a:(Span&{stop:Leg})[]=[];
 for(const x of [...legs].sort((a,b)=>a.c-b.c||a.start-b.start)){
  if(![x.ready,x.start,x.end,x.window,x.due].every(Number.isFinite)||x.ready>x.start||x.end<=x.start)throw Error('Invalid timeline');
  const p=a.at(-1);
  if(p&&p.c===x.c&&x.start<=p.last){
   if(x.end>p.last){p.last=x.end;p.stop=x}
  }else a.push({c:x.c,start:x.start,last:x.end,back:0,first:false,continued:false,stop:x});
 }
 const gaps:{c:number,lo:number,hi:number,bound:number}[]=[];
 let clipped=0;
 for(const [i,p] of a.entries()){
  const prev=a[i-1],next=a[i+1];
  p.first=!prev||prev.c!==p.c||p.start-prev.last>120;
  p.continued=!!next&&next.c===p.c&&next.start-p.last<=120;
  p.back=p.last+travel(p.stop,fixed);
  if(p.continued){
   if(p.back>next.start)clipped++;
   p.back=Math.min(p.back,next.start);
   if(p.back<next.start)gaps.push({c:p.c,lo:p.back,hi:next.start,bound:Math.min(next.last+travel(next.stop,fixed),i+2<a.length&&a[i+2].c===p.c?a[i+2].start:Infinity)});
  }
 }
 return {a,gaps,clipped};
}
export function timeline(legs:Leg[]){
 const {a,gaps,clipped}=episodes(legs);
 const pools=groups(legs,2) as Leg[][];
 const link=new Map<Leg,{end:number,valid:boolean}>();
 for(const g of pools){
  const end=Math.max(...g.map(x=>x.ready)),valid=end<=g[0].start;
  for(const x of g)link.set(x,{end,valid});
 }
 const rows=times.map(t=>{
  const event=(n:number)=>n>t-1&&n<=t;
  const q=legs.filter(x=>x.ready<=t&&t<x.start);
  const due=q.filter(x=>x.window<=t);
  const driving=count(a,p=>p.start<=t&&t<p.last),returning=count(a,p=>p.last<=t&&t<p.back);
  const idle=count(gaps,g=>g.lo<=t&&t<g.hi);
  const forming=count(q,x=>link.get(x)!.valid&&link.get(x)!.end>t);
  const unknown=count(q,x=>!link.get(x)!.valid);
  const ready=q.length-forming-unknown;
  return {t,queue:q.length,open:due.length,future:q.length-due.length,forming,packed:ready,unknown,
   urgent:count(q,x=>x.deliverySla!=null&&x.due-x.deliverySla<=t),expired:count(q,x=>x.due<t),
   age:round(Math.max(0,...due.map(x=>t-Math.max(x.ready,x.window)))),
   driving,returning,idle,active:driving+returning+idle,
   collected:count(legs,x=>event(x.ready)),sent:count(legs,x=>event(x.start)),pools:count(pools,g=>event(g[0].start)),
   starts:count(a,p=>event(p.start)),finished:count(a,p=>event(p.last)),returns:count(a,p=>event(p.back)),
   enter:count(a,p=>p.first&&event(p.start)),exit:count(a,p=>!p.continued&&event(p.back)),
   soon:count(a,p=>p.last<=t&&t<p.back&&p.back<=t+10)};
 });
 for(let i=1;i<rows.length;i++){
  const p=rows[i-1],v=rows[i];
  if(v.queue!==p.queue+v.collected-v.sent||v.active!==p.active+v.enter-v.exit||v.driving!==p.driving+v.starts-v.finished||v.returning!==p.returning+v.finished-v.returns)throw Error('Balance at '+v.t);
 }
 return {rows,clipped,episodes:a.length};
}
export function overview(legs:Leg[],rows:ReturnType<typeof timeline>['rows']){
 const peak=rows.slice(120,240),win=legs.filter(focus);
 const at=rows[120],mx=peak.reduce((a,b)=>b.open>a.open?b:a);
 const sizes=new Map<Leg,number>();
 for(const g of groups(legs,2))for(const x of g)sizes.set(x as Leg,g.length);
 return {n:win.length,wait:avg(win.map(x=>x.start-x.ready)),openWait:avg(win.map(x=>Math.max(0,x.start-Math.max(x.ready,x.window)))),
  meanQueue:avg(peak.map(r=>r.open)),normalized:win.length?round(100*sum(peak.map(r=>r.open))/120/win.length):null,
  max:mx.open,maxT:mx.t,at,returns:sum(peak.map(r=>r.returns)),avgBusy:avg(peak.map(r=>r.driving+r.returning)),avgIdle:avg(peak.map(r=>r.idle)),
  pool:avg(win.map(x=>sizes.get(x)!)),pools:sum(peak.map(r=>r.pools))};
}
export function compare(stages:any[],sets:Leg[][]){
 const ref=references(stages,8);
 const key=(x:Leg)=>[x.hour,x.order,x.slot].join('/');
 const common=ref.keys.filter(k=>sets.every(a=>a.some(x=>key(x)===k)));
 const weight=common.map(k=>count(sets[0],x=>key(x)===k)),n=sum(weight);
 const match=sets.map(a=>{
  const slices=common.map(k=>a.filter(x=>key(x)===k));
  const size=new Map<Leg,number>();for(const g of groups(a,2))for(const x of g)size.set(x as Leg,g.length);
  const metric=(get:(x:Leg)=>number)=>n?round(sum(slices.map((s,i)=>weight[i]*sum(s.map(get))/s.length))/n):null;
  return {wait:metric(x=>x.start-x.ready),afterWindow:metric(x=>Math.max(0,x.start-Math.max(x.ready,x.window))),pool:metric(x=>size.get(x)!),late:metric(x=>100*x.late)};
 });
 return {n,match,refN:ref.count,late:ref.pcts};
}
