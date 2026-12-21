import {Database} from 'bun:sqlite'
import {gzipSync} from 'node:zlib'
import {join} from 'node:path'
const args=Bun.argv.slice(2)
const source=process.env.BBA_DB_PATH||'D:/soft/bun/bba/data/bba.sqlite'
type Row={k:string,payload:string}|{day:string,kind:string,payload:string}|{shop_no:string,date:string,metric:string,value:number,unit:string,provenance:string,semantics_status:string,source_ref:string,source_hash:string,imported_at:string}|{id:number,snapshot:string}|{shop_no:string,title:string,kind:string}|{id:string,shop_no:string,name:string,color:string,polygon_points:string,enabled:number}|{id:string,label:string,ordinal:number}|{version:number,applied_at:string}|{report:string}|{day:string,kind:string,payload:string}
export function snapshot(path:string){
 const db=new Database(path,{readonly:true})
 try{
  db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=5000; BEGIN')
  const tables=['hex_cache','pilot_evidence','daily_observations','geoheat_cache','shops','zones','slots','schema_migrations','source_audit','spatial_audit'] as const
  const out:Record<string,any[]>={}
  for(const t of tables){
   const rows=db.query(`SELECT * FROM ${t}`).all() as any[]
   out[t]=rows.map(r=>{const o:any={};for(const k of Object.keys(r))o[k]=r[k];return o})
  }
  return out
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
   const kb=Math.round(Buffer.byteLength(raw)/1024),gz=Math.round(gzipSync(raw).length/1024)
   console.log(new Date().toISOString(),'bundle tables',Object.keys(s).join(','),'rows',Object.values(s).map(a=>a.length).join('/'),`${kb} KB raw / ${gz} KB gzip`)
   if(send)console.log(await publish(url,key,raw))
   else console.log('PREVIEW ONLY. No network request.')
  }catch(e){console.error('Sync failed:',e.message);if(!watch)process.exitCode=1}
  if(watch)await Bun.sleep(900000)
 }while(watch)
}