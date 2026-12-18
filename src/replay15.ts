import {geo15} from './geo15';
import {observe,train,ticks,frame,pct,sum,round,type Input} from './desk15';
import type {Geo} from './geo15';
import {openDatabase} from './db';
import {saved} from './evidence';
import {read,save} from './hex';
import {dates} from './source14';
import {train15} from './source15';
export type View=ReturnType<typeof frame>['decision'];
export function reserve(v:View,prior=0,proposed=0){
 const confirmed=Math.min(prior,v.target);
 const call=v.t>=885&&v.t<1080?Math.max(0,confirmed-proposed):0;
 return {...v,confirmed,call,proposed:proposed+call};
}
export function replay15(orders:Input[],geo:Geo,model:ReturnType<typeof train>){
 let prior=0,proposed=0;
 const peakWarnings=new Map<string,number>();
 const warnings=new Map<string,number>();
 const alerts=new Map<string,{t:number,flag:boolean}>();
 const frames=ticks.map(t=>{
  const {decision,seen,flags}=frame(orders,t,geo,model);
  const out=reserve(decision,prior,proposed);
  if(t>=960&&t<1080)for(const id of flags)if(!peakWarnings.has(id))peakWarnings.set(id,t);
  for(const id of flags)if(!warnings.has(id))warnings.set(id,t);
  for(const id of seen)if(!alerts.has(id))alerts.set(id,{t,flag:flags.includes(id)});
  prior=decision.target;proposed=out.proposed;
  return out;
 });
 return {alerts,frames,warnings,peakWarnings};
}
// Joins to outcomes and benchmarks are confined to evaluation, after all decisions.
export function evaluate15(data:any,geo:Geo,model:ReturnType<typeof train>,compare:any){
 const {alerts,frames,warnings,peakWarnings}=replay15(data.orders,geo,model);
 const peak=data.orders.filter((x:any)=>x.ok&&x.hour>=16&&x.hour<18);
 const assessed=peak.filter((x:any)=>alerts.has(x.id));
 const late=peak.filter((x:any)=>x.late).length;
 const warned=assessed.filter((x:any)=>(warnings.get(x.id)??Infinity)<x.due);
 const tp=warned.filter((x:any)=>x.late).length;
 const positives=warned.length;
 const scoredLate=assessed.filter((x:any)=>x.late).length;
 const review=frames.map(v=>{
  const next=observe(data.orders,v.t+15);
  const arrivals=next.filter(x=>x.ready!==null&&x.ready>v.t&&x.window<=v.t+25).length;
  return {arrivals,diff:Math.abs(v.forecast-arrivals),naive:Math.abs(v.recent-arrivals)};
 });
 const at=frames.filter(x=>x.t>=960&&x.t<1080);
 const pre=sum(frames.filter(x=>x.t+15<960).map(x=>x.call)),by16=sum(frames.filter(x=>x.t+15<=960).map(x=>x.call));
 const hit=peak.filter((x:any)=>(peakWarnings.get(x.id)??Infinity)<x.due);
 const score={peakSignals:hit.length,peakTP:hit.filter((x:any)=>x.late).length,n:peak.length,late,rate:pct(late,peak.length),assessed:assessed.length,tp,positives,scoredLate,precision:pct(tp,positives),recall:pct(tp,late),pre,by16,total:frames.at(-1)!.proposed,openPeak:Math.max(...at.map(x=>x.open)),mae:round(sum(review.slice(8,16).map(x=>x.diff))/8),naive:round(sum(review.slice(8,16).map(x=>x.naive))/8)};
 return {day:data.day,score,frames,review,compare};
}
export function report(data:any[],geo:Geo,bench:any[]){
 if(data[0].day!==train15||data.slice(1).some(d=>d.day<=train15))throw Error('Training cutoff');
 const model=train(data[0].orders);
 const days=data.slice(1).map((d,i)=>evaluate15(d,geo,model,bench[i]));
 const {center,shape,control,streets}=geo;
 return {train:train15,days,map:{center,shape,control,streets,polys:geo.layouts.map(l=>l.polys)}};
}
if(import.meta.main){
 const db=openDatabase();
 try{
  const data=[train15,...dates].map(d=>saved(db,d,'input15'));
  const b=read(db,'balance14/latest');
  const geo=read(db,'geo15')??geo15(db,await Bun.file('data/roads-7745.json').json());
  save(db,'geo15',geo);
  const r=report(data,geo,dates.map(d=>b.days.find((x:any)=>x.day===d).comparison));
  for(const d of r.days){
   const f=b.days.find((x:any)=>x.day===d.day).shops[0];
   if(f.n!==d.score.n||f.late!==d.score.late)throw Error('Control '+d.day);
  }
  save(db,'desk15/latest',r);
  await Bun.write('public/desk15.js','window.BBA15='+JSON.stringify(r)+';');
  console.log(r.days.map(d=>[d.day,d.score.by16,d.score.total]));
 }finally{db.close()}
}
