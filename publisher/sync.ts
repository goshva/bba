import {Database} from 'bun:sqlite'
import {gzipSync} from 'node:zlib'
import {join} from 'node:path'
import {validate} from './validate'
const args=Bun.argv.slice(2)
const source=process.env.BBA_DB_PATH||'D:/soft/bun/bba/data/bba.sqlite'
export function snapshot(path:string){
 const db=new Database(path,{readonly:true})
 try{
  db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=5000; BEGIN')
  const read=(key:string)=>JSON.parse((db.query('SELECT payload FROM hex_cache WHERE k=?').get(key) as any).payload)
  let last=null
  for(const {k} of db.query("SELECT k FROM hex_cache WHERE k GLOB 'live15/????-??-??' ORDER BY k DESC").all() as any[]){
   const frames=read(k).filter(x=>x.status==='ok'&&x.decision).map(x=>x.decision).sort((a,b)=>a.t-b.t)
   if(frames.length){last={day:k.slice(7),frames};break}
  }
  return validate({dynamic12:read('dynamic12/latest'),pools13:read('pools13/latest'),balance14:read('balance14/latest'),desk15:read('desk15/latest'),last})
 }finally{db.close()}
}
export async function publish(url:string,key:string,raw:string){
 const payload=gzipSync(raw)
 const hash=Bun.SHA256.hash(raw,'hex')
 const r=await fetch(url+'/sync',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:payload,redirect:'error',signal:AbortSignal.timeout(60000)})
 if(!r.ok)throw Error('HTTP '+r.status)
 const result:any=await r.json()
 if(result.hash!==hash)throw Error('checksum')
 return result
}
if(import.meta.main){
 const send=args.includes('--send'),watch=args.includes('--watch')
 if(watch&&!send)throw Error('use --send --watch')
 const url=process.env.BBA_URL||'',key=process.env.BBA_SYNC_KEY||''
 if(send&&(!/^https:\/\/[A-Za-z0-9.-]+$/.test(url)||key.length<32))throw Error('Set BBA_URL (https origin only) and BBA_SYNC_KEY')
 do{
  try{
   const s=snapshot(source),raw=JSON.stringify(s)
   console.log(new Date().toISOString(),'BBA 12-15',s.desk15.days.length,'days',s.last?.day,s.last?.frames.at(-1)?.t,'min',gzipSync(raw).length,'bytes')
   if(send)console.log(await publish(url,key,raw))
   else console.log('PREVIEW ONLY. No network request.')
  }catch(e){console.error('Sync failed:',e.message);if(!watch)process.exitCode=1}
  if(watch)await Bun.sleep(900000)
 }while(watch)
}
