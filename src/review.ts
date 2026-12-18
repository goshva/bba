import type {Database} from 'bun:sqlite';
import {saved} from './evidence';
import {schedule} from './shifts';
import type {Leg,Snapshot} from './actual-source';
type Interval={start:number,end:number};
type Run=Interval&{c:number,orders:Leg[],gap:number|null};
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
const overlap=(v:Interval,a=0,b=1440)=>Math.max(0,Math.min(v.end,b)-Math.max(v.start,a));
const round=(x:number)=>Math.round(x*100)/100;
function peak(rows:Interval[],a=0,b=1440){
 const changes=rows.filter(v=>overlap(v,a,b)>0).flatMap(v=>[[Math.max(a,v.start),1],[Math.min(b,v.end),-1]]);
 let total=0,max=0;
 for(const [,d] of changes.sort((x,y)=>x[0]-y[0]||x[1]-y[1]))max=Math.max(max,total+=d);
 return max;
}
export function episodes(legs:Leg[]){
 const result:Run[]=[];
 for(const packet of [...legs].sort((a,b)=>a.c-b.c||a.start-b.start||a.end-b.end)){
  const prev=result.at(-1),same=prev?.c===packet.c;
  if(same&&packet.start<prev.end){
   prev.end=Math.max(prev.end,packet.end);prev.orders.push(packet);
  }else result.push({c:packet.c,start:packet.start,end:packet.end,orders:[packet],gap:same?packet.start-prev.end:null});
 }
 return result;
}
// Stress-test staff availability. Keep observed service offsets, independent of the model's synthetic bundles.
export function replay(runs:Run[],shifts:Interval[],back:number,mode:'observed'|'ready'){
 const crew=shifts.map(s=>({...s,free:s.start}));
 const jobs=runs.map(r=>{
  let at=r.start;
  if(mode==='ready'&&r.orders.every(o=>o.ready!=null&&o.ready<=o.start)){
   // Advance only as far as the last collection and the earliest promised delivery permit.
   at=Math.min(r.start,Math.max(...r.orders.map(o=>Math.max(o.ready!,o.window-(o.end-r.start)))));
  }
  return {r,at};
 }).sort((x,y)=>x.at-y.at||x.r.start-y.r.start);
 let missed=0,paired=0,base=0,late=0,shifted=0,advanced=0;
 const byHour=Array.from({length:24},()=>({base:0,late:0,paired:0}));
 for(const {r,at} of jobs){
  const cycle=r.end-r.start+back;
  const eligible=crew.filter(s=>Math.max(s.free,at)+cycle<=s.end)
   .sort((a,b)=>Math.max(a.free,at)-Math.max(b.free,at)||a.end-b.end);
  if(!eligible.length){missed+=r.orders.length;continue}
  const d=eligible[0],start=Math.max(at,d.free);
  d.free=start+cycle;
  const delta=start-r.start;
  for(const o of r.orders){
   const after=Number(o.end+delta>o.due);
   const v=byHour[o.hour];v.paired++;v.base+=o.late;v.late+=after;
   paired++;base+=o.late;late+=after;
   if(delta>0)shifted++;else if(delta<0)advanced++;
  }
 }
 return {paired,base,late,missed,shifted,advanced,byHour};
}
export function review(db:Database,day:string,basis:'sla'|'average'='sla',back=15){
 const data=saved(db,day,'legs9') as Snapshot;
 if(!data)return null;
 const plan=schedule(db,day,5,back,basis);
 if(!plan||plan.total!==data.total||plan.late!==data.late)throw Error('Control mismatch');
 const s=plan.shared,legs=data.legs,runs=episodes(legs);
 const waiting=legs.filter(o=>o.ready!=null&&o.ready<=o.start).map(o=>({start:o.ready!,end:o.start}));
 const gaps=runs.flatMap(r=>r.gap==null?[]:[r.gap]).sort((a,b)=>a-b);
 const median=(a:number[])=>a.length?round((a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2):null;
 const crew=[...new Set(legs.map(l=>l.c))];
 const spans=crew.map(c=>{
  const a=runs.filter(t=>t.c===c);
  return {start:a[0].start,end:a.at(-1)!.end};
 });
 const hours=sum(s.shifts.map(t=>overlap(t)))/60;
 const busy=sum(s.slots.map(t=>t.busyMinutes))/60;
 const observedHours=sum(runs.map(t=>overlap(t)))/60,spanHours=sum(spans.map(t=>overlap(t)))/60;
 const packets=runs.flatMap(r=>{
   const list:Run[]=[];
   for(let i=0;i<r.orders.length;i+=plan.pool){
    const orders=r.orders.slice(i,i+plan.pool);
    list.push({c:r.c,orders,start:orders[0].start,end:Math.max(...orders.map(o=>o.end)),gap:null});
   }
   return list;
 });
 const observed=replay(packets,s.shifts,back,'observed'),ready=replay(packets,s.shifts,back,'ready');
 const slots=s.slots.map(t=>{
   const a=t.hour*60,b=a+120;
   const facts=data.byHour.slice(t.hour,t.hour+2);
   const part=runs.filter(r=>overlap(r,a,b)>0);
   const test=observed.byHour.slice(t.hour,t.hour+2);
   return {hour:t.hour,orders:sum(facts.map(v=>v.count)),late:sum(facts.map(v=>v.late)),active:new Set(part.map(v=>v.c)).size,
    peak:peak(part,a,b),observedHours:round(sum(part.map(r=>overlap(r,a,b)))/60),episodes:part.filter(r=>r.start>=a).length,
    waiting:peak(waiting,a,b),staff:t.staff,starts:t.starts,plannedHours:t.staff*2,plannedBusy:round(t.busyMinutes/60),
    paired:sum(test.map(v=>v.paired)),pairedLate:sum(test.map(v=>v.base)),replayLate:sum(test.map(v=>v.late))};
 });
 const ledger=saved(db,day,'ledger9');
 return {day,basis,back,total:data.total,late:data.late,raw:data.raw,excluded:data.excluded,crew:crew.length,
  runs:runs.length,packets:packets.length,larger:runs.filter(r=>r.orders.length>5).length,observedHours:round(observedHours),spanHours:round(spanHours),
  peak:peak(runs),waitPeak:peak(waiting),waitCount:waiting.length,waitMedian:median(waiting.map(v=>v.end-v.start).sort((a,b)=>a-b)),
  gaps:gaps.length,medianGap:median(gaps),shortGaps:gaps.filter(g=>g<back).length,
  plan:{starts:s.starts,staff:s.staff,peak:s.peak,trips:sum(s.slots.map(t=>t.trips)),hours,busy:round(busy),util:round(100*busy/hours)},
  observed,ready,slots,ledger,history:runs.map((r,i)=>({seq:i+1,c:r.c,start:round(r.start),end:round(r.end),orders:r.orders.length,
   late:sum(r.orders.map(o=>o.late)),gap:r.gap==null?null:round(r.gap)}))};
}
