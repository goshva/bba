import {groups} from './dispatch';
import {episodes,travel,focus,type Leg} from './balance14';
export const windows=Array.from({length:20},(_,i)=>900+i*15);
export function tasks(legs:Leg[],back=0,onlyPeak=false){
 return (groups(legs,2) as Leg[][]).flatMap(g=>{
  const start=g[0].start,last=g.reduce((a,b)=>a.end>b.end?a:b);
  const target=g.filter(x=>x.hour>=(onlyPeak?16:14)&&x.hour<18&&x.late);
  if(!target.length||start<=900)return [];
  // Move the entire recorded group by the same amount, preserving all stop offsets.
  const at=Math.ceil(Math.max(900,...g.map(x=>x.window-(x.end-start)),...g.map(x=>x.ready)));
  const can=target.filter(x=>x.due-(x.end-start)>=at);
  if(!can.length||at>=1200||at>=start)return [];
  const latest=Math.floor(Math.min(...can.map(x=>x.due-(x.end-start))));
  return [{c:g[0].c,at,latest,start,duration:last.end-start+travel(last,back),size:g.length,
    peak:can.filter(focus).length,earlier:can.filter(x=>!focus(x)).length}];
 }).sort((a,b)=>a.at-b.at||a.latest-b.latest||b.peak-a.peak||b.earlier-a.earlier);
}
type Task=ReturnType<typeof tasks>[number];
type Gap=ReturnType<typeof episodes>['gaps'][number];
export function schedule(tasks:Task[],gaps:Gap[],limit:number,from=900){
 const spare:number[]=[],arrivals:number[]=[],log:{at:number,end:number,kind:string,size:number,peak:number,earlier:number}[]=[];
 const holes=gaps.map(g=>({...g}));let peak=0,earlier=0;
 const jobs=tasks.filter(v=>v.latest>=from).sort((a,b)=>Math.max(from,a.at)-Math.max(from,b.at)||a.latest-b.latest||b.peak-a.peak);
 for(const x of jobs){
  let at=Math.max(x.at,from),end=at+x.duration;
  const deadline=Math.min(1199,x.latest);
  // Do not assume that a displaced original trip creates another usable gap.
  const gap=holes.filter(g=>Math.ceil(g.lo)<=deadline&&(g.hi>=Math.max(at,Math.ceil(g.lo))+x.duration||g.c===x.c&&g.hi===x.start&&g.lo<g.hi&&Math.max(at,Math.ceil(g.lo))+x.duration<=g.bound)).sort((a,b)=>a.hi-b.hi)[0];
  let kind='gap';
  if(gap){at=Math.max(at,Math.ceil(gap.lo));end=at+x.duration;gap.lo=end}
  else{
   let id=spare.findIndex(t=>Math.ceil(t)<=at);
   if(id<0&&spare.length&&Math.ceil(Math.min(...spare))<=deadline){
    id=spare.indexOf(Math.min(...spare));at=Math.ceil(spare[id]);end=at+x.duration;
   }
   if(id<0){
    if(spare.length>=limit)continue;
    id=spare.length;arrivals.push(Math.floor(at/15)*15);
   }
   spare[id]=end;kind='extra';
  }
  peak+=x.peak;earlier+=x.earlier;
  log.push({at,end:Math.ceil(end),kind,size:x.size,peak:x.peak,earlier:x.earlier});
 }
 return {peak,earlier,n:arrivals.length,pre:arrivals.filter(t=>t<960).length,arrivals,log};
}
export function plan(legs:Leg[],back=0,useGaps=true,onlyPeak=false){
 const jobs=tasks(legs,back,onlyPeak),gaps=useGaps?episodes(legs,back).gaps:[];
 const full=schedule(jobs,gaps,Infinity),zero=schedule(jobs,gaps,0);
 const peakGoal=zero.peak+Math.ceil((full.peak-zero.peak)*.9);
 const earlyGoal=zero.earlier+Math.ceil((full.earlier-zero.earlier)*.9);
 const curve=Array.from({length:full.n+1},(_,k)=>{
  const {peak,earlier,pre,n}=schedule(jobs,gaps,k);
  return {peak,earlier,pre,n};
 });
 const k=curve.findIndex(v=>v.peak>=peakGoal&&v.earlier>=earlyGoal);
 const chosen=schedule(jobs,gaps,k);
 const starts=[900,915,930,945,960].map(from=>{
  const {peak,earlier,n,pre}=schedule(jobs,gaps,k,from);return {from,peak,earlier,n,pre};
 });
 return {chosen,curve,starts,peakGoal,earlyGoal,zero:{peak:zero.peak,earlier:zero.earlier},possible:{peak:full.peak,earlier:full.earlier}};
}
