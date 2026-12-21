import {openDatabase} from './src/db';
import {saved} from './src/evidence';
const db=openDatabase();
try{
  for(const d of ['2026-12-17','2026-12-18','2026-12-11']){
    const s=saved(db,d,'input15');
    const orders=s?.orders ?? [];
    const parts=(orders[0]?.parts ?? []) as any[];
    console.log(d,'orders='+orders.length,'first parts[0]=',JSON.stringify(parts[0]),'hour sample', orders.slice(0,3).map((o:any)=>o.hour).join(','));
  }
  const live=db.query("select k,payload from hex_cache where k like 'live15/%'").all() as any[];
  console.log('live15 entries:', live.map(r=>r.k).join(', '));
  const t=db.query("select payload from hex_cache where k='live15/2026-12-19'").get() as any;
  if(t){ const a=JSON.parse(t.payload); const last=a.filter((x:any)=>x.t<=945).at(-1); console.log('live15/2026-12-19 last<=945:', last?{t:last.t,status:last.status,age:last.age,decision:last.decision?Object.keys(last.decision).join(','):null}:null, 'count',a.length); }
}catch(e){console.log('FAIL',e.message)}
finally{db.close()}
