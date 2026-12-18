import {openDatabase} from './db';
import {saved} from './evidence';
type Span={start:number,end:number};
type Shift=Span&{id:string,courier:string};
type Trip={shift:string,pool:string,start:number,last:number,returned:number};
type Queue=Span&{shift:string};
type Ledger={shop:number,day:string,complete:boolean,shifts:Shift[],trips:Trip[],queue:Queue[],paidRub?:number};
const key=(x:unknown)=>typeof x==='string'&&x.trim().length>0;
const duration=(a:Span,lo=0,hi=1440)=>Math.max(0,Math.min(hi,a.end)-Math.max(lo,a.start));
const minutes=(a:Span[],lo=0,hi=1440)=>a.reduce((n,x)=>n+duration(x,lo,hi),0);
export function summarize(x:Ledger,day:string){
 if(x.shop!==7745||x.day!==day||!/^\d{4}-\d{2}-\d{2}$/.test(day)||x.complete!==true||!Array.isArray(x.shifts)||!x.shifts.length||
 !Array.isArray(x.trips)||!x.trips.length||!Array.isArray(x.queue)||x.paidRub!==undefined&&(!Number.isFinite(x.paidRub)||x.paidRub<0))throw Error('Ledger scope');
 const map=new Map<string,Shift>(),pools=new Set<string>(),clock=new Map<string,Span[]>();
 function record(id:string,v:Span){
  if(![v.start,v.end].every(Number.isFinite)||!duration(v)||v.start< -1440||v.end>2880)throw Error('Invalid span');
  const list=clock.get(id)??[];list.push(v);clock.set(id,list);
 }
 for(const s of x.shifts){
  if(!key(s.id)||!key(s.courier)||map.has(s.id))throw Error('Invalid shift');
  map.set(s.id,s);record('crew/'+s.courier,s);
 }
 function event(shift:string,v:Span){
  const s=map.get(shift);
  if(!s||v.start<s.start||v.end>s.end)throw Error('Event outside shift');
  record('events/'+shift,v);
 }
 for(const t of x.trips){
  if(!key(t.pool)||pools.has(t.pool)||!Number.isFinite(t.last)||t.last<t.start||t.last>t.returned)throw Error('Bad pool');
  pools.add(t.pool);event(t.shift,{start:t.start,end:t.returned});
 }
 for(const q of x.queue)event(q.shift,q);
 for(const a of clock.values()){
  a.sort((u,v)=>u.start-v.start);
  if(a.some((t,i)=>i>0&&a[i-1].end>t.start))throw Error('Overlapping events');
 }
 const cycles=x.trips.map(t=>({start:t.start,end:t.returned}));
 const returns=x.trips.map(t=>({start:t.last,end:t.returned}));
 const duty=minutes(x.shifts),busy=minutes(cycles);
 return {hours:duty/60,paidRub:x.paidRub??null,starts:x.shifts.filter(s=>s.start>=0).length,
  trips:x.trips.filter(t=>t.start>=0).length,returns:x.trips.filter(t=>t.returned>=0&&t.returned<1440).length,
  returnHours:minutes(returns)/60,queueHours:minutes(x.queue)/60,busy:busy/60,util:100*busy/duty,
  slots:Array.from({length:12},(_,i)=>{
   const a=i*120,b=a+120;
   return {hour:2*i,hours:minutes(x.shifts,a,b)/60,queue:minutes(x.queue,a,b)/60,busy:minutes(cycles,a,b)/60,
    returns:minutes(returns,a,b)/60,starts:x.shifts.filter(s=>s.start>=a&&s.start<b).length,
    trips:x.trips.filter(t=>t.start>=a&&t.start<b).length};
  })};
}
if(import.meta.main){
 const day=Bun.argv[2],db=openDatabase();
 try{
  if(!saved(db,day,'legs9'))throw Error('Collect BBA-09 first');
  const result=summarize(await Bun.file(Bun.argv[3]).json(),day);
  db.query('INSERT OR REPLACE INTO pilot_evidence(day,kind,payload) VALUES(?,?,?)').run(day,'ledger9',JSON.stringify(result));
  console.log('Validated',day,result.starts,result.trips);
 }finally{db.close()}
}
