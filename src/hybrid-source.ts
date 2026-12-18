import type {Database} from 'bun:sqlite';
import {openDatabase} from './db';
import {read,save,metricKey} from './hex';
import {saved} from './evidence';
import {refreshGeoheat} from './geoheat';
import {contours} from './access';
import {prepare,design,coverage,sum} from './hybrid';
import type {Poly} from './roads';
export async function collect(db:Database,day:string,osm:any){
 const base=read(db,'result/'+day),iso=await contours(db,day),rows=saved(db,day,'courierSla');
 if(!base||!rows)throw Error('Requires BBA-07 and BBA-08');
 const {points,stats}=prepare(base,iso,rows,osm);
 const version=new Bun.CryptoHasher('sha256').update(JSON.stringify([base.shape,base.slots,stats,rows,iso,base.cells,base.zones])).digest('hex');
 const key='hybrid-input/'+day;
 const prior=read(db,key);
 if(prior?.version===version)return prior;
 const variants:any[]=[];
 const report=await refreshGeoheat(db,Bun.env,fetch,async(s,_,polygon)=>{
  const stamp=(h:number)=>new Date(Date.parse(day)+h*3600000).toISOString().slice(0,19)+'+03:00';
  let calls=0;
  async function measure(poly:Poly,h=-1){
   const id=metricKey(day,poly,h);
   const existing=read(db,id);
   if(existing)return existing.n;
   for(let retry=0;retry<3;retry++){
    await Bun.sleep(700*(1<<retry));
    try{
     const reply=await polygon!('zone'+(++calls),{from:h<0?day:stamp(h),to:h<0?stamp(24).slice(0,10):stamp(h+2),store_ids:['7745'],check_type:'online',polygon:{type:'Polygon',coordinates:poly}});
     const r=reply.stores['7745'],n=r.polygon_order_count;
     if(!Number.isSafeInteger(n)||n<0||n>r.order_count)throw Error('Order count');
     save(db,id,{status:200,n,minutes:r.polygon_mean_delivery_time});
     return n;
    }catch(e){
     const code=(e as any).status;
     if(code===404&&h>=0){save(db,id,{status:404,n:null});return null}
     if(retry===2||code&&code<500)throw e;
    }
   }
   throw Error('Failed request');
  }
  for(const mode of ['B','C','D']){
   const zones=await design(base,points,mode,measure);
   console.log(mode,zones.map(z=>z.n),coverage(base.shape,zones.map(z=>z.poly)),calls);
   for(const z of zones){
    const n=await measure(z.poly);
    if(n!==z.n)throw Error('Day control '+mode+' '+z.id+' '+n+' '+z.n);
   }
   variants.push({mode,zones});
  }
  save(db,'hybrid-outlines/'+day,{version,variants});
  for(const v of variants){
   for(const z of v.zones){
    z.slots=[];
    for(let i=0;i<24;i+=2)z.slots.push(await measure(z.poly,i));
    console.log(v.mode,z.id,z.n,sum(z.slots),calls);
    if(sum(z.slots)!==z.n)throw Error('Slot control');
   }
   if(base.slots.some((n:number,i:number)=>n!==sum(v.zones.map((z:any)=>z.slots[i]??0))))throw Error('Hourly mismatch');
   save(db,'hybrid-'+v.mode+'/'+day,v);
  }
 },900000);
 if(!report.ok)throw Error('Geoheat '+report.stage+' '+report.http[report.stage]);
 const data={version,variants,stats};
 save(db,key,data);
 return data;
}
if(import.meta.main){const db=openDatabase();try{await collect(db,Bun.argv[2],await Bun.file('data/roads-7745.json').json())}finally{db.close()}}
