import type {Database} from 'bun:sqlite';
import {openDatabase} from './db';
import {readGrid,grid,sampleOf,summary} from './grid';
import {refreshGeoheat} from './geoheat';
import type {propose} from './microzones';

type Run=NonNullable<ReturnType<typeof readGrid>>;
type Entry={hour:number,cell:string,status:number,orders:number|null,online:number|null};
export const hours=Array.from({length:12},(_,i)=>i*2);
const stamp=(day:string,h:number)=>new Date(Date.parse(day)+h*3600000).toISOString().slice(0,19)+'+03:00';
const key=(r:Run)=>JSON.stringify([7745,r.day,r.center,200,5,'MSK']);
function entries(db:Database,r:Run){
 if(!db.query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='geo_slots'").get())return [];
 return db.query('SELECT hour,cell,status,orders,online FROM geo_slots WHERE scope=?').all(key(r)) as Entry[];
}
export async function collectSlots(db:Database){
 const r=readGrid(db);
 if(!r||summary(r).difference!==0)throw Error('Check daily grid first');
 db.exec('CREATE TABLE IF NOT EXISTS geo_slots(scope TEXT,hour INTEGER,cell TEXT,status INTEGER,orders INTEGER,online INTEGER,PRIMARY KEY(scope,hour,cell))');
 const done=entries(db,r);
 const areas=grid(r.center).filter(a=>r.samples[a.id]);
 const jobs=areas.flatMap(a=>hours.map(h=>({a,h}))).filter(({a,h})=>!done.some(x=>x.hour===h&&x.cell===a.id));
 if(!jobs.length)return;
 const report=await refreshGeoheat(db,Bun.env,fetch,async(_,get,polygon)=>{
   for(const {a,h} of jobs){
    await Bun.sleep(1000);
    let status=200,orders=null,online=null;
    try{
     const sample=sampleOf(await polygon!(a.id+'-'+h,{from:stamp(r.day,h),to:stamp(r.day,h+2),store_ids:['7745'],check_type:'online',polygon:{type:'Polygon',coordinates:[a.ring]}}));
     orders=sample.orders;online=sample.online;
    }catch(e){if((e as any).status!==404)throw e; status=404}
    db.query('INSERT OR REPLACE INTO geo_slots VALUES(?,?,?,?,?,?)').run(key(r),h,a.id,status,orders,online);
    if(h===22){
     const rows=entries(db,r).filter(x=>x.cell===a.id);
     const sum=rows.reduce((s,x)=>s+(x.orders??0),0);
     console.log(a.id,rows.length,sum,r.samples[a.id].orders,rows.filter(x=>x.status===404).length);
     if(a.id==='total'){console.log(rows.map(x=>[x.hour,x.orders,x.online]));if(sum!==r.samples.total.orders)throw Error()}
    }
   }
 },600000);
 if(!report.ok)throw Error(report.stage+' '+report.http[report.stage]);
}
if(import.meta.main){const db=openDatabase();try{await collectSlots(db)}finally{db.close()}}

export function slotReport(r:Run,plan:ReturnType<typeof propose>,rows:Entry[]){
 const cells=grid(r.center).slice(1).map(a=>a.id);
 const measured=cells.filter(id=>!!r.samples[id]);
 const values=new Map(rows.map(x=>[x.cell+'/'+x.hour,x]));
 const get=(cell:string,h:number)=>values.get(cell+'/'+h);
 const amount=(cell:string,h:number)=>{
   const x=get(cell,h);
   return x?.status===200&&Number.isSafeInteger(x.orders)&&x.orders!>=0?x.orders:null;
 };
 const sum=(v:(number|null)[])=>v.reduce<number>((a,b)=>a+(b??0),0);
 const checked=(id:string)=>hours.every(h=>{
   const x=get(id,h);
   return amount(id,h)!==null||(id!=='total'&&x?.status===404);
 })&&sum(hours.map(h=>amount(id,h)))===r.samples[id]?.orders;
 const daily=summary(r).difference===0&&checked('total');
 const complete=daily&&measured.every(checked)&&values.size===rows.length;
 const slots=hours.map(hour=>{
   const counts=Object.fromEntries(cells.map(c=>[c,r.samples[c]?amount(c,hour):null]));
   const total=amount('total',hour),observed=sum(Object.values(counts));
   const matched=complete&&total!==null&&total===observed;
   return {hour,total,observed,matched,counts,known:Object.values(counts).filter(v=>v!==null).length,
     zones:plan?.parts.map(p=>matched?sum(p.cells.map(c=>counts[c])):null)??[]};
 });
 return {daily,measured:measured.length,received:rows.length,expected:(measured.length+1)*12,
   balanced:slots.every(s=>s.matched),slots};
}
export function readSlots(db:Database,r:Run,p:ReturnType<typeof propose>){
 return slotReport(r,p,entries(db,r));
}
