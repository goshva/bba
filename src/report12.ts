import {prepare,sum} from './hybrid';
import {inside} from './roads';
import {groups} from './dispatch';
import {empty,design12,replay,slots,references,sampleDay,summarize,round} from './dynamic';
import {read,save} from './hex';
import {openDatabase} from './db';
import {saved} from './evidence';
import {train,spatial} from './source12';
export function evaluate(source:any,days:any[],osm:any,reps=12){
 const {base,iso,rows,pilot}=source,input=prepare(base,iso,rows,osm);
 const near=(p:any)=>pilot.zones.some((z:any)=>z.minutes<=30&&z.polygons.some((poly:any)=>inside(p.p,poly)));
 const layout=design12(base,input,days[0].events,near);
 const H=slots.map(()=>layout.ix),D=layout.plans.map(x=>x.zone);
 const results=days.map((data,index)=>{
  const e=data.events,legs=e.legs;
  const packets=groups(legs,2);
  const runs=Array.from({length:reps},(_,i)=>{
   const jobs=sampleDay(data,input,layout,near,7745+i*31457+Number(e.day.slice(-2))*17);
   const scenarios=[3,5].flatMap(t=>[H,D].map(z=>replay(jobs,legs,z,input.between,t)));
   if(scenarios[0].some((x,h)=>x.pay!==scenarios[1][h].pay||x.n!==scenarios[1][h].n))throw Error('Unpaired');
   return {scenarios,jobs};
  });
  const stats=[...slots,12].map(h=>{
   const all=h===12,selected=(x:any)=>all||x.hour>>1===h;
   const facts=e.byHour.filter((_:any,j:number)=>all||j>>1===h);
   const n=sum(facts.map((x:any)=>x.count)),late=sum(facts.map((x:any)=>x.late));
   const a=legs.filter(selected),p=packets.filter(g=>g.some(selected));
   const refs=references(data.stages,h);
   const models=[H,D,H,D].map((zones,k)=>{
    const trials=runs.map(r=>{
     const list=r.scenarios[k];
     return all?list.reduce((a,x)=>{for(const key of Object.keys(a) as (keyof typeof a)[])a[key]+=x[key];return a},empty()):list[h];
    });
    const m=summarize(trials);
    const counts=all||k>1?[]:(k?layout.plans[h].polys:layout.H).map((_,z)=>round(sum(runs.map(r=>r.jobs.filter(x=>x.slot===h&&zones[h][x.z]===z).length))/reps));
    return {...m,counts};
   });
   const diff=runs.map(r=>100*sum(slots.filter(j=>all||j===h).map(j=>r.scenarios[1][j].late-r.scenarios[0][j].late))/(models[0].n||1));
   return {n,late,actual:n?round(100*late/n):null,wait:a.length?round(sum(a.map((x:any)=>x.start-x.ready))/a.length):null,
    expired:a.filter((x:any)=>x.start>x.due).length,packets:p.length,geo:all?data.weights.filter(Boolean).length:!!data.weights[h],
    refs:{count:refs.count,pcts:refs.pcts},models:models.slice(0,2),slow:models.slice(2),delta:[round(Math.min(...diff)),round(Math.max(...diff))],wins:diff.filter(d=>d<0).length};
  });
  console.log(e.day,stats[8].n,stats[8].actual,stats[8].models.map(m=>m.late));
  return {day:e.day,stats};
 });
 return {results,center:base.center,H:layout.H,D:layout.plans.map(x=>x.polys),reps};
}
if(import.meta.main){
 const db=openDatabase();
 try{
  const base=read(db,'result/'+train),iso=read(db,'access/'+train),rows=saved(db,train,'courierSla'),pilot=read(db,'scope/'+train).pilot;
  const dates=[train,...(Bun.argv.length>2?Bun.argv.slice(2):['2026-12-13','2026-12-15','2026-12-16'])];
  if(new Set(dates).size!==dates.length||dates.slice(1).some(d=>!/^\d{4}-\d\d-\d\d$/.test(d)))throw Error('Validation dates');
  const days=dates.map(day=>{
   const data=saved(db,day,'replay12');if(data?.version!==2)throw Error('Run source12 for '+day);
   const weights=spatial(db,day,base);
   if(weights.some(x=>!x))console.warn('Using training geometry weights for missing Geoheat slots',day);
   if(weights.some(x=>!x)&&day!==Bun.env.BBA_GEOMETRY_PROXY&&day!=='2026-12-16')throw Error('Incomplete Geoheat '+day+' '+weights.map((x,i)=>x?null:i*2).filter(x=>x!==null));
   return {...data,weights};
  });
  const result=evaluate({base,iso,rows,pilot},days,await Bun.file('data/roads-7745.json').json());
  save(db,'dynamic12/latest',result);
  await Bun.write('public/dynamic12.js','window.BBA12='+JSON.stringify(result)+';');
 }finally{db.close()}
}
