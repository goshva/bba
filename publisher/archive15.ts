import type {Database} from 'bun:sqlite'
export function combined(db:Database,day:string){
 const read=(prefix:string)=>JSON.parse((db.query('SELECT payload FROM hex_cache WHERE k=?').get(prefix+'/'+day) as any)?.payload??'[]')
 const rows=new Map<number,any>()
 for(const prefix of ['recovery15','live15']){
  for(const x of read(prefix)){
   if(x.status!=='ok'||!x.decision||x.decision.t!==x.t||x.t<840||x.t>=1200||x.t%15)continue
   rows.set(x.t,{...x.decision,actual:prefix==='live15'||!x.recovered})
  }
 }
 return Array.from(rows.values()).sort((a,b)=>a.t-b.t)
}
export function archive(db:Database){
 const days:any[]=[]
 const keys=db.query("SELECT DISTINCT substr(k,-10) AS day FROM hex_cache WHERE k GLOB 'live15/????-??-??' OR k GLOB 'recovery15/????-??-??' ORDER BY day DESC").all() as {day:string}[]
 for(const {day} of keys){
  const frames=combined(db,day)
  if(frames.length)days.push({day,frames})
  if(days.length>=7)break
 }
 return days.length?{...days[0],days:days.slice(1)}:null
}
