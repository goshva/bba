import {dates,ids} from './source14';
import {openDatabase} from './db';
import {saved} from './evidence';
import {save} from './hex';
import {timeline,overview,compare,focus,type Leg} from './balance14';
import {plan} from './reserve14';
export function evaluate14(ds:any[]){
 const days=ds.map(data=>{
  const sources=[data.events,...data.refs];
  const sets:Leg[][]=sources.map((s,i)=>{
   if(!s||s.day!==data.day||i&&s.shop!==ids[i]||s.total!==s.legs.length+s.excluded)throw Error('Missing or inconsistent source '+data.day+' '+ids[i]);
   return s.legs;
  });
  const shops=sets.map((legs,i)=>{
   const e=sources[i];
   const {rows,episodes,clipped}=timeline(legs);
   const full=e.byHour.slice(16,18);
   const n=full[0].count+full[1].count,late=full[0].late+full[1].late;
   const observed=legs.filter(focus);
   if(observed.length>n||observed.filter(x=>x.late).length>late)throw Error('Coverage');
   const summary=overview(legs,rows);
   return {id:ids[i],total:e.total,measured:legs.length,n,late,rows,episodes,clipped,summary};
  });
  const a=sets[0];
  const main=plan(a);
  const variants=[plan(a,5),plan(a,15),plan(a,0,false),plan(a,0,true,true)].map(v=>({arrivals:v.chosen.arrivals,pre:v.chosen.pre,n:v.chosen.n,peak:v.chosen.peak,earlier:v.chosen.earlier}));
  return {day:data.day,shops,comparison:compare(data.stages,sets),main,variants};
 });
 return {days};
}
if(import.meta.main){
 const db=openDatabase();
 try{
  const result=evaluate14(dates.map(day=>({day,...saved(db,day,'replay12'),refs:ids.slice(1,4).map(id=>saved(db,day,'balance14/'+id))})));
  save(db,'balance14/latest',result);
  await Bun.write('public/balance14.js','window.BBA14='+JSON.stringify(result)+';');
  console.log(result.days.map(d=>[d.day,d.main.chosen.pre,d.main.chosen.n]));
 }finally{db.close()}
}
