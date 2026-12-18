import type {Database} from 'bun:sqlite';
import pc from 'polygon-clipping';
import {saved} from './evidence';
import {check,type Demand} from './shift-source';
const hours=Array.from({length:24},(_,i)=>i);
const sum=(values:number[])=>values.reduce((a,b)=>a+b,0);
type Zone={id:number,poly:[number,number][][],slots:(number|null)[],n:number};
type Job={returnTime?:number,at:number,zone:number,count:number,sla:number|null,order:number,travel:number};
type Trip=Job&{back:number,driver:number,from:number};
type Driver={id:number,start:number,end:number,free:number,last:number};
export function adjacency(zones:Zone[]){
 return zones.map((z,i)=>zones.flatMap((other,j)=>i!==j&&pc.union(z.poly,other.poly).length===1?[j]:[]));
}
// Allocate each SLA separately, carrying rounding errors between groups within the same two-hour slot.
export function jobsFor(rows:Demand[],zones:Zone[],pool:number,basis:'sla'|'average'){
 if(![3,4,5].includes(pool))throw Error('Pool');
 const jobs:Job[]=[];
 let balance=zones.map(()=>0);
 for(const hour of hours){
  if(hour%2===0)balance=zones.map(()=>0);
  const weights=zones.map(z=>z.slots[Math.floor(hour/2)]??0);
  const total=sum(weights);
  const groups=rows.filter(r=>r.hour===hour&&r.count>0).sort((a,b)=>a.order-b.order||(a.sla??999)-(b.sla??999));
  if(groups.length&&!total)throw Error('No spatial weights');
  const bundles:Job[][]=zones.map(()=>[]);
  for(const r of groups){
   const counts=zones.map(()=>0);
   weights.forEach((v,i)=>balance[i]+=v*r.count/total);
   for(let k=0;k<r.count;k++){
    let j=-1;
    for(let i=0;i<zones.length;i++)if(weights[i]>0&&(j<0||balance[i]>balance[j]))j=i;
    balance[j]--;counts[j]++;
   }
   const travel=basis==='average'&&r.delivery!=null&&r.delivery>0?Math.ceil(r.delivery):r.sla??90;
   counts.forEach((n,zone)=>{
    for(let i=0;i<n;i+=pool)bundles[zone].push({zone,count:Math.min(pool,n-i),sla:r.sla,order:r.order,at:0,travel});
   });
  }
  bundles.forEach((list,j)=>{
   // Spread departures within the hour. Stagger zones to avoid a simultaneous artificial wave.
   list.forEach((t,i)=>{
    t.at=hour*60+Math.floor((i+(.25+.5*((j*7+hour*3)%zones.length)/zones.length))*60/list.length);
    jobs.push(t);
   });
  });
 }
 return jobs.sort((a,b)=>a.at-b.at||a.zone-b.zone);
}
export function roster(jobs:Job[],edges:number[][],backMinutes:number,share:boolean,warm=true){
 if(!Number.isInteger(backMinutes)||backMinutes<1||backMinutes>90)throw Error('Return duration');
 const drivers:Driver[]=[],trips:Trip[]=[];
 for(const offset of warm?[-1440,0]:[0]){
  for(const job of jobs){
   const ret=job.returnTime??backMinutes;
   if(!Number.isFinite(ret)||ret<0)throw Error('Return duration');
   const at=job.at+offset,back=at+job.travel+ret;
   const start=Math.floor(at/120)*120;
   if(back>start+720)throw Error('Cycle exceeds shift');
   const options=drivers.filter(d=>d.free<=at&&d.end>=back&&(d.last===job.zone||share&&offset===0&&edges[d.last].includes(job.zone)));
   options.sort((a,b)=>Number(a.last!==job.zone)-Number(b.last!==job.zone)||a.end-b.end||a.free-b.free||a.id-b.id);
   let d=options[0];
   if(!d){
    d={id:drivers.length+1,start,end:start+720,free:start,last:job.zone};
    drivers.push(d);
   }
   trips.push({...job,at,back,driver:d.id,from:d.last});
   d.last=job.zone;d.free=back;
  }
 }
 const shifts=drivers.filter(d=>d.end>0).map(d=>{
   const work=trips.filter(t=>t.driver===d.id);
   return {id:d.id,start:d.start,end:d.end,first:work[0].zone,orders:sum(work.filter(t=>t.at>=0).map(t=>t.count))};
 });
 const slots=hours.filter(h=>h%2===0).map(h=>{
   const a=h*60,b=a+120;
   const live=shifts.filter(d=>d.start<=a&&d.end>a),starts=live.filter(d=>d.start===a);
   const active=trips.filter(t=>t.at<b&&t.back>a);
   const inside=active.filter(t=>t.at>=a),carry=active.filter(t=>t.at<a);
   const peak=Math.max(0,...[a,...inside.map(t=>t.at)].map(m=>active.filter(t=>t.at<=m&&t.back>m).length));
   const zones=edges.map((_,z)=>{
    const part=inside.filter(t=>t.zone===z);
    return {start:starts.filter(d=>d.first===z).length,orders:sum(part.map(t=>t.count)),trips:part.length,
     inbound:part.filter(t=>t.from!==z).length,outbound:inside.filter(t=>t.from===z&&t.zone!==z).length};
   });
   return {hour:h,orders:sum(inside.map(t=>t.count)),trips:inside.length,staff:live.length,starts:starts.length,
    ends:shifts.filter(d=>d.end===a).length,continuing:live.length-starts.length,carry:carry.length,
    returning:carry.filter(t=>t.at+t.travel<=a).length,carryOut:inside.concat(carry).filter(t=>t.back>b).length,peak,transfers:inside.filter(t=>t.zone!==t.from).length,
    busyMinutes:sum(active.map(t=>Math.min(t.back,b)-Math.max(t.at,a))),zones};
 });
 return {slots,shifts,trips:trips.filter(t=>t.back>0),starts:sum(slots.map(s=>s.starts)),transfers:sum(slots.map(s=>s.transfers)),
  previous:shifts.filter(d=>d.start<0).length,peak:Math.max(...slots.map(s=>s.peak)),staff:Math.max(...slots.map(s=>s.staff))};
}
export function calculate(rows:Demand[],plan:{day:string,zones:Zone[],slots:number[],control:number},pool=5,back=15,basis:'average'|'sla'='sla'){
 const zones=plan.zones;
 if(!zones.length||zones.some((z,i)=>z.id!==i+1||z.slots.length!==12||sum(z.slots.map(v=>v??0))!==z.n)||
 plan.slots.length!==12||sum(plan.slots)!==plan.control||plan.slots.some((n,i)=>n!==sum(zones.map(z=>z.slots[i]??0))))throw Error('Spatial controls');
 const edges=adjacency(zones);
 const work=jobsFor(rows,zones,pool,basis);
 const shared=roster(work,edges,back,true),fixed=roster(work,edges,back,false);
 const total=sum(rows.map(r=>r.count));
 if(sum(shared.slots.map(s=>s.orders))!==total)throw Error('Lost orders');
 const sla=[...new Set(rows.map(r=>r.sla))].sort((a,b)=>(a??999)-(b??999)).map(value=>{
   const g=rows.filter(r=>r.sla===value);
   return {value,orders:sum(g.map(r=>r.count)),late:sum(g.map(r=>r.late))};
 });
 return {day:plan.day,pool,back,basis,edges,total,sla,late:sum(sla.map(r=>r.late)),missing:zones.flatMap(z=>z.slots.flatMap((v,i)=>v===null?[{zone:z.id,hour:i*2}]:[])),
  shared,fixed:{slots:fixed.slots,starts:fixed.starts,staff:fixed.staff,previous:fixed.previous}};
}
export function schedule(db:Database,day:string,pool:number,back:number,basis:'sla'|'average'){
 const rows=saved(db,day,'courierSla');
 if(!rows||!db.query("SELECT 1 FROM sqlite_master WHERE name='hex_cache'").get())return null;
 const x=db.query('SELECT payload FROM hex_cache WHERE k=?').get('result/'+day) as {payload:string}|null;
 if(!x)return null;
 check(rows,saved(db,day,'stages'));
 return calculate(rows,JSON.parse(x.payload),pool,back,basis);
}
