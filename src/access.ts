import {read,save} from './hex';
import {refreshGeoheat} from './geoheat';
import {openDatabase} from './db';
import type {Database} from 'bun:sqlite';
export async function contours(db:Database,day:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Date');
 const base=read(db,'result/'+day);
 if(!base)throw Error('Missing BBA-07');
 const key='access/'+day;
 if(read(db,key))return read(db,key);
 const iso=[];
 const r=await refreshGeoheat(db,Bun.env,fetch,async(s,get)=>{
  if(JSON.stringify(s.stores.find(t=>t.id==='7745')?.point)!==JSON.stringify(base.center))throw Error('Store moved');
  for(const minutes of [5,10,15,20,25,30]){
   const f=(await get('iso'+minutes,'/api/v1/stores/delivery-isochrones?from='+day+'&to='+day+'&store_numbers=7745&radius_minutes='+minutes)).features;
   if(f.length!==1||f[0].geometry.type!=='Polygon')throw Error('Geometry');
   iso.push({minutes,poly:f[0].geometry.coordinates});
   console.log(minutes,iso.at(-1).poly[0].length);
   await Bun.sleep(750);
  }
 });
 if(!r.ok&&iso.length<4)throw Error(r.stage);
 save(db,key,iso);
 return iso;
}
if(import.meta.main){const db=openDatabase();try{await contours(db,Bun.argv[2])}finally{db.close()}}
