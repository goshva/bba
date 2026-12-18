import {openDatabase} from './db';
import {readGrid,collect,summary} from './grid';
import {collectSlots,readSlots} from './slot-grid';
import {syncYesterday} from './daily';
import {propose} from './microzones';
import {evidence} from './benchmark';
import {readBuckets} from './pilot-hours';
import {saved} from './evidence';

const db=openDatabase();
try{
 const day=Bun.argv[2]||readGrid(db)?.day||'2026-12-14';
 await collect(db,day);
 const r=readGrid(db);
 if(!r||r.day!==day||summary(r).difference!==0)throw Error('Incomplete daily grid');
 const report=await syncYesterday(db,undefined,day);
 console.log('Daily',day,report.added,'incomplete',report.missing);
 const failures:string[]=[];
 for(const name of ['hours','mix','stages','day','batches','activity','types','density']){
   if(name==='hours'?readBuckets(db,day).length:name==='density'?['6028','8958','9493'].every(id=>saved(db,day,'density'+id)):saved(db,day,name))continue;
   if(readGrid(db)?.day!==day)throw Error('Active day changed');
   const args=name==='hours'?['src/pilot-hours.ts']:['src/evidence.ts',name];
   const child=Bun.spawn([process.execPath,...args],{stdout:'inherit',stderr:'inherit'});
   if(await child.exited)failures.push(name);
 }
 if(readGrid(db)?.day!==day)throw Error('Active day changed');
 await collectSlots(db);
 const s=readSlots(db,r,propose(r));
 const e=evidence(db,r);
 console.log('Geoheat',s.received,s.expected,s.balanced,'Superset',e?.comparisons.map(x=>[x.shop,x.pair?.volume??null]),'failed',failures);
 if(!s.balanced||!e||failures.length)process.exitCode=1;
}finally{db.close()}
