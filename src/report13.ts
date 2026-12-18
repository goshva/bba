import {prepare,sum} from './hybrid';
import {inside} from './roads';
import {slots,round,design12,sampleDay,references,replay} from './dynamic';
import {groups} from './dispatch';
import {rules,simulate,add,blank,summary} from './pools13';
import {openDatabase} from './db';
import {train,spatial} from './source12';
import {saved} from './evidence';
import {read,save} from './hex';
const periods=[...slots,12];
const mean=(a:number[])=>a.length?round(sum(a)/a.length):null;
const pct=(l:number,n:number)=>n?round(l*100/n):null;
const idx=(x:any)=>Math.floor(x.hour/2);
export function facts(data:any,h:number){
 const {events:e,stages}=data,inside=(x:any)=>h===12||idx(x)===h;
 const a=e.legs.filter(inside),miss=a.filter((x:any)=>x.late);
 const control=e.byHour.filter((_:any,j:number)=>h===12||Math.floor(j/2)===h);
 const n=sum(control.map((x:any)=>x.count)),l=sum(control.map((x:any)=>x.late));
 const refs=references(stages,h);
 const buckets=Array.from({length:9},()=>({n:0,late:0,hold:0,after:0,valid:0}));
 for(const g of groups(e.legs,2)){
  const b=buckets[Math.min(g.length,9)-1];
  const end=Math.max(...g.map(x=>x.ready??Infinity));
  for(const x of g.filter(inside)){
   b.n++;b.late+=x.late;
   if(x.ready!=null&&end<=g[0].start){b.valid++;b.hold+=end-x.ready;b.after+=x.start-end}
  }
 }
 if(sum(buckets.map(x=>x.n))!==a.length)throw Error('Pool grouping');
 const before=miss.filter((x:any)=>x.deliverySla&&x.ready>x.due-x.deliverySla).length;
 const lost=miss.filter((x:any)=>x.deliverySla&&x.ready<=x.due-x.deliverySla&&x.start>x.due-x.deliverySla).length;
 const road=miss.filter((x:any)=>x.deliverySla&&x.start<=x.due-x.deliverySla).length;
 return {n,l,late:pct(l,n),measured:a.length,expired:a.filter((x:any)=>x.start>x.due).length,before,lost,road,unknown:l-before-lost-road,
  wait:mean(a.map((x:any)=>x.start-x.ready)),refs:{n:refs.count,pcts:refs.pcts},buckets:buckets.map(b=>({...b,latePct:pct(b.late,b.n),hold:b.valid?round(b.hold/b.valid):null,after:b.valid?round(b.after/b.valid):null}))};
}
export function generate(db:ReturnType<typeof openDatabase>,osm:any,reps=8){
 const base=read(db,'result/'+train),iso=read(db,'access/'+train),pilot=read(db,'scope/'+train).pilot;
 const input=prepare(base,iso,saved(db,train,'courierSla'),osm);
 const near=(p:any)=>pilot.zones.some((z:any)=>z.minutes<=30&&z.polygons.some((poly:any)=>inside(p.p,poly)));
 const layout=design12(base,input,saved(db,train,'replay12').events,near);
 const D=layout.plans.map(p=>p.zone);
 const days=[train,'2026-12-11','2026-12-12','2026-12-13','2026-12-15','2026-12-16'];
 const results=[];
 for(const day of days){
  const data=saved(db,day,'replay12');
  if(data?.version!==2)throw Error('Run dynamic-source '+day);
  data.weights=spatial(db,day,base);
  const geo=data.weights.filter(Boolean).length;
  if(geo!==12&&day!=='2026-12-16')throw Error('Missing Geoheat '+day+' '+geo);
  const legs=data.events.legs;
  if(legs.some((x:any)=>x.ready==null||x.ready>x.start))throw Error('Invalid readiness');
  const actual=periods.map(h=>facts(data,h));
  const jobs=Array.from({length:reps},(_,i)=>sampleDay(data,input,layout,near,7745+i*31457+Number(day.slice(-2))*17));
  const variants=[];
  for(const service of [4,3,5]){
   const policies=service===4?rules:[rules[0],{cap:5,hold:10},{cap:8,hold:10}];
   const scenarios=[];
   for(const rule of [...policies,null]){
    const totals=periods.map(blank),peak:number[]=[],daily:number[]=[];
    for(const a of jobs){
     const rows=rule?simulate(a,legs,D,input.between,rule,service):replay(a,legs,D,input.between,service).map(x=>({...blank(),...x}));
     const full=rows.reduce(add,blank());
     peak.push(rows[8].late);daily.push(full.late);
     [...rows,full].forEach((row,h)=>{
      if(row.n!==actual[h].measured)throw Error('Missing events');
      add(totals[h],row)
     });
    }
    scenarios.push({rule,peak,daily,metrics:totals.map(v=>summary(v,reps))});
   }
   variants.push({service,scenarios});
   console.log(day,service,'peak',scenarios[0].metrics[8].late,scenarios.at(-1)!.metrics[8].late);
  }
  results.push({day,geo,actual,variants});
 }
 return {results,reps,zoneCounts:D.map(x=>new Set(x).size)};
}
if(import.meta.main){
 const db=openDatabase();
 try{
  const result=generate(db,await Bun.file('data/roads-7745.json').json());
  save(db,'pools13/latest',result);
  await Bun.write('public/pools13.js','window.BBA13='+JSON.stringify(result)+';');
 }finally{db.close()}
}
