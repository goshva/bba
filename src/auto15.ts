import {Database} from 'bun:sqlite'
import {DEFAULT_DB} from './db'
import {saved} from './evidence'
import {read,save} from './hex'
import {clock15,freshness} from './live15'
import {train15,fetchPilot} from './source15'
import {train,ticks} from './desk15'
import {replay15} from './replay15'
import {combined} from '../publisher/archive15'
import {publish,snapshot} from '../publisher/sync'

export function missing(db:Database,day:string,now:number){
 const local=clock15(now)
 const seen=new Set(combined(db,day).map(f=>f.t))
 return ticks.filter(t=>!seen.has(t)&&(day<local.day||day===local.day&&t<=local.t))
}
export function mergeRecovery(db:Database,day:string,frames:any[],data:any,now:number){
 const local=clock15(now)
 const key='recovery15/'+day
 return db.transaction(()=>{
  const entries=read(db,key)??[]
  const need=missing(db,day,now)
  let added=0
  for(const v of frames){
   if(!need.includes(v.t))continue
   const age=freshness(data,v.t)
   if(!Number.isFinite(age)||age>15&&!(data.last>=v.t))continue
   const recovered=day!==local.day||v.t!==local.t||age>15||now%900000>120000
   entries.push({t:v.t,status:'ok',decision:v,age,recovered,computedAt:now})
   added++
  }
  if(added)save(db,key,entries.sort((a,b)=>a.t-b.t))
  return added
 }).immediate()
}
async function run(){
 const url=Bun.env.BBA_URL,key=Bun.env.BBA_SYNC_KEY
 const settings=await Bun.file(import.meta.dir+'/../data/auto15.json').json()
 if(!url||url!==settings.origin||!/^https:\/\/[A-Za-z0-9.-]+$/.test(url)||!key||key.length<32)throw Error('configuration')
 const path=Bun.env.BBA_DB_PATH||DEFAULT_DB
 const db=new Database(path,{create:false})
 db.exec('PRAGMA busy_timeout=10000')
 const now=Date.now(),local=clock15(now)
 let pending=0
 try{
  const model=train(saved(db,train15,'input15').orders),geo=read(db,'geo15')
  const queue:string[]=[]
  for(let d=Date.parse(local.day);d>=Date.parse('2026-12-17');d-=86400000){
   const day=new Date(d).toISOString().slice(0,10)
   if(missing(db,day,now).length)queue.push(day)
  }
  const vpn=Bun.argv.includes('--vpn-up')
  console.log('day='+local.day,'slot='+local.t,'vpn='+vpn,'incompleteDays='+queue.length)
  const past=queue.filter(d=>d!==local.day)
  const offset=past.length?Math.floor(now/900000)*2%past.length:0
  const selected=new Set([local.day,...past.slice(offset),...past.slice(0,offset)].slice(0,4))
  for(const day of queue){
   if(vpn&&selected.has(day)){
    try{
     const data=await fetchPilot(day)
     if(data.day!==day||!data.orders.length)throw Error('data')
     const {frames}=replay15(data.orders,geo,model)
     const count=mergeRecovery(db,day,frames,data,now)
     console.log(day,'added='+count)
    }catch(e){console.log(day,'fetch_or_replay_failed',String(e.message).match(/Superset [\w-]+/)?.[0]||'')}
   }
   const left=missing(db,day,now).length
   pending+=left
   if(left)console.log(day,'pending='+left)
  }
 }finally{db.close()}
 const snap=snapshot(path)
 const r=await publish(url,key,JSON.stringify(snap))
 console.log('checksum=OK','version='+new Date(r.updated).toISOString(),'last='+snap.last?.day,'t='+snap.last?.frames.at(-1)?.t,'pending='+pending)
 if(pending)process.exitCode=2
}
if(import.meta.main)run().catch(e=>{console.error('sync_failed',String(e.message).match(/^HTTP \d+|^configuration$/)?.[0]||'source_or_transport');process.exitCode=1})
