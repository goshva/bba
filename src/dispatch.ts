import type {Database} from 'bun:sqlite';
import {saved} from './evidence';
import type {Leg,Snapshot} from './actual-source';

export const rates={20:169,30:117,60:127};
type Row=Leg&{assembly?:boolean,deliverySla?:number|null,collectStart?:number|null};
type Data=Omit<Snapshot,"legs">&{legs:Row[],expressByHour?:(number|null)[]};
const count=<T>(a:T[],test:(r:T)=>boolean)=>a.filter(test).length;
const round=(x:number)=>Math.round(x*100)/100;
function med(a:number[]){
 const n=a.length,b=a.sort((x,y)=>x-y);
 return n?round((b[Math.floor(n/2)]+b[Math.floor((n-1)/2)])/2):null;
}
export function cost(n:number,near:number,far:number,express:number){
 if(![n,near,far,express].every(v=>Number.isSafeInteger(v)&&v>=0)||near+far+express!==n)throw Error('Check tariff counts');
 return rates[30]*near+rates[60]*far+rates[20]*express;
}
export function groups(rows:Row[],minutes:number){
 const result:Row[][]=[];
 for(const r of [...rows].sort((a,b)=>a.c-b.c||a.start-b.start)){
  const g=result.at(-1);
  if(g&&g[0].c===r.c&&r.start-g[0].start<=minutes)g.push(r);
  else result.push([r]);
 }
 return result;
}
const valid=(r:Row)=>r.ready!=null&&r.ready<=r.start&&r.start<=r.end;
export function phase(r:Row){
 if(!r.late)return 'onTime';
 if(!valid(r))return 'unknown';
 if(r.ready!>r.due)return 'assembly';
 if(r.start>r.due)return 'dispatch';
 return 'road';
}
function times(a:Row[]){
 const validRows=a.filter(valid);
 return {n:a.length,late:count(a,r=>!!r.late),timed:validRows.length,
  wait:med(validRows.map(r=>r.start-r.ready!)),drive:med(validRows.map(r=>r.end-r.start)),
  slack:med(validRows.map(r=>r.due-r.start)),over:med(validRows.filter(r=>r.late).map(r=>r.end-r.due)),
  assembly:med(validRows.flatMap(r=>r.collectStart!=null&&r.collectStart<=r.ready!?[r.ready!-r.collectStart]:[]))};
}
export function analyze(data:Data,stages:any[]){
 const rows:Row[]=data.legs;
 if(!data.total||rows.some(r=>r.late!==Number(r.end>r.due)))throw Error('Deadline mismatch');
 const control=stages.filter(s=>s.shopno===7745);
 const anchored=[0,1,2,5].map(minutes=>({minutes,packets:groups(rows,minutes)}));
 const batch=new Map<Row,Row[]>();
 for(const g of anchored[2].packets)for(const r of g)batch.set(r,g);
 function segment(lo:number,hi:number){
  const inside=(h:number)=>h>=lo&&h<hi;
  const ss=control.filter(s=>inside(s.time_supply));
  const sum=(field:string)=>ss.reduce((a,b)=>a+b[field],0);
  const n=sum('qty_orders_delivered'),late=sum('qty_not_in_slot_above_all'),assemblyFlag=sum('qty_collection_delay_all');
  const a=rows.filter(r=>inside(r.hour)),l=a.filter(r=>r.late),v=l.filter(valid);
  const facts=data.byHour.slice(lo,hi);
  if(n!==facts.reduce((s,t)=>s+t.count,0)||late!==facts.reduce((s,t)=>s+t.late,0)||n<a.length||late<l.length||n-late<a.length-l.length||!Number.isSafeInteger(assemblyFlag)||assemblyFlag>n)throw Error('Bad controls');
  const sensitivity=anchored.map(({minutes,packets})=>{
    const linked=packets.filter(g=>g.some(r=>inside(r.hour)));
    const multi=linked.filter(g=>g.length>1);
    const members=multi.flat().filter(r=>inside(r.hour));
    let before=0,after=0;
    for(const g of multi){
      if(!g.every(x=>valid(x)&&x.ready!<=g[0].start))continue;
      const last=Math.max(...g.map(x=>x.ready!));
      for(const r of g){
        if(!inside(r.hour)||!r.late||!r.deliverySla||r.deliverySla<0)continue;
        const cut=r.due-r.deliverySla;
        if(r.ready!<=cut&&r.start>cut){if(last>cut)before++;else after++}
      }
    }
    return {minutes,before,after,groups:linked.length,multi:multi.length,orders:members.length,late:count(members,r=>!!r.late),above5:count(linked,g=>g.length>5)};
  });
  const grouped=a.filter(r=>batch.get(r)!.length>1);
  const packed=grouped.filter(r=>batch.get(r)!.every(t=>valid(t)&&t.ready!<=batch.get(r)![0].start));
  const afterLast=packed.map(r=>r.start-Math.max(...batch.get(r)!.map(t=>t.ready!)));
  // Common advance preserves the gaps between starts and all delivery durations.
  const advances=packed.map(r=>{
   const g=batch.get(r)!;
   const release=Math.max(...g.map(x=>x.ready!));
   const room=Math.min(...g.map(x=>Math.max(0,x.end-x.window)));
   return {r,hold:release-r.ready!,free:g[0].start-release,room};
  });
  const loss=advances.filter(({r})=>r.late&&r.deliverySla!=null&&r.deliverySla>0&&r.ready!<=r.due-r.deliverySla&&r.start>r.due-r.deliverySla);
  const beforeGroup=count(loss,({r,hold})=>r.ready!+hold>r.due-r.deliverySla!);
  const lateAssembly=count(v,r=>phase(r)==='assembly'),lateDispatch=count(v,r=>phase(r)==='dispatch'),lateRoad=count(v,r=>phase(r)==='road');
  const signals=v.filter(r=>r.deliverySla!=null&&r.deliverySla>0);
  const expr=data.expressByHour?.slice(lo,hi);
  const express=expr?.length===hi-lo&&expr.every(v=>v!==null)?expr.reduce<number>((s,v)=>s+v!,0):null;
  const byBudget={assembly:count(signals,r=>r.ready!>r.due-r.deliverySla!),dispatch:count(signals,r=>r.ready!<=r.due-r.deliverySla!&&r.start>r.due-r.deliverySla!),road:count(signals,r=>r.start<=r.due-r.deliverySla!),unknown:late-signals.length};
  return {lo,hi,n,late,express,byBudget,beforeGroup,afterGroup:loss.length-beforeGroup,noGroup:byBudget.dispatch-loss.length,assemblyFlag,measured:a.length,lateAssembly,lateDispatch,lateRoad,unknown:late-v.length,
   sources:signals.length,lateFlag:l.every(r=>typeof r.assembly==='boolean')?count(l,r=>!!r.assembly):null,
   overTravel:count(signals,r=>r.end-r.start>r.deliverySla!),afterSafe:count(signals,r=>r.start>r.due-r.deliverySla!),
   noSlack:count(v,r=>r.ready!+(r.end-r.start)>r.due),
   lateTimes:times(l),onTime:times(a.filter(r=>!r.late)),all:times(a),
   separate:times(a.filter(r=>batch.get(r)!.length===1)),grouped:times(grouped),afterLast:med(afterLast),packed:packed.length,sensitivity,
   poolWait:med(advances.map(x=>x.hold)),waitAfterReady:med(advances.map(x=>x.free)),
   latePacked:count(advances,x=>!!x.r.late),readyTooLate:count(advances,x=>!!x.r.late&&x.hold+x.r.ready!>x.r.due),
   afterReadyLate:count(advances,x=>!!x.r.late&&x.r.start-x.free>x.r.due),
   lateHold:med(advances.filter(x=>x.r.late).map(x=>x.hold)),lateFree:med(advances.filter(x=>x.r.late).map(x=>x.free)),
   caps:[0,5,10,15,20,30].map(cap=>({cap,grouped:count(advances,x=>!!x.r.late&&x.r.end-Math.min(x.room,Math.max(0,x.free-cap))<=x.r.due),recovered:count(v,r=>r.end-Math.max(0,r.start-r.ready!-cap)<=r.due)})),
   sla:[...new Set(ss.map(s=>s.sla_order_time))].sort((a,b)=>a-b).map(sla=>{
    const g=ss.filter(s=>s.sla_order_time===sla);
    return {sla,n:g.reduce((n,r)=>n+r.qty_orders_delivered,0),late:g.reduce((n,r)=>n+r.qty_not_in_slot_above_all,0),assembly:g.reduce((n,r)=>n+r.qty_collection_delay_all,0)};
   }),
   minCost:cost(n,n-(express??0),0,express??0),maxCost:cost(n,0,n-(express??n),express??n)};
 }
 const detail=rows.map(r=>({hour:r.hour,late:r.late,phase:phase(r),wait:valid(r)?round(r.start-r.ready!):null,drive:round(r.end-r.start),slack:round(r.due-r.start),delay:round(Math.max(0,r.end-r.due)),size:batch.get(r)!.length,assembly:r.assembly??null,sla:r.deliverySla??null,budget:!r.late?"onTime":!valid(r)||!r.deliverySla?"unknown":r.ready!>r.due-r.deliverySla?"assembly":r.start>r.due-r.deliverySla?"dispatch":"road"}));
 const day=segment(0,24);
 if(day.n!==data.total||day.late!==data.late)throw Error('Bad day');
 return {date:data.day,rates,day,slots:Array.from({length:12},(_,i)=>segment(i*2,i*2+2)),hours:[segment(16,17),segment(17,18)],detail};
}
export function dispatch(db:Database,day:string){
 const rich=saved(db,day,'dispatch10'),data=rich??saved(db,day,'legs9'),stages=saved(db,day,'stages');
 if(!data||!stages)return null;
 return {...analyze(data,stages),enriched:!!rich};
}
