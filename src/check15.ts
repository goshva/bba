import {openDatabase} from './db'
import {saved} from './evidence'
import {read} from './hex'
import {frame,train} from './desk15'
import {train15} from './source15'
import {reserve} from './replay15'
import assert from 'node:assert/strict'
const db=openDatabase()
try{
 const {days}=read(db,'desk15/latest'),geo=read(db,'geo15')
 const model=train(saved(db,train15,'input15').orders)
 let checked=0
 const timing=[0,0,0],correct=[0,0,0]
 for(const d of days){
  const orders=saved(db,d.day,'input15').orders
  let prev=0,total=0
  const warnings=new Map<string,number>(),peak=new Set<string>()
  for(const v of d.frames){
   const t=v.t
   const past=(x:any)=>Number.isFinite(x)&&x<=t?x:null
   const cut=orders.map((o:any)=>({id:o.id,parts:o.parts.filter((p:any)=>[p.created,p.ready,p.start].some(x=>past(x)!=null)).map((p:any)=>({...p,created:past(p.created),ready:past(p.ready),start:past(p.start),end:past(p.end),cancel:past(p.cancel),c:past(p.start)==null?null:p.c}))})).filter((o:any)=>o.parts.length).reverse()
   const {decision,flags}=frame(cut,t,geo,model)
   const result=reserve(decision,prev,total)
   assert.deepEqual(result,v)
   prev=result.target;total=result.proposed
   for(const id of flags){
    if(!warnings.has(id))warnings.set(id,t)
    if(t>=960&&t<1080&&orders.find((o:any)=>o.id===id).due>t)peak.add(id)
   }
   checked++
  }
  const eligible=orders.filter((o:any)=>o.ok&&o.hour>=16&&o.hour<18)
  assert.equal(eligible.filter((o:any)=>peak.has(o.id)&&o.late).length,d.score.peakTP)
  assert.equal(eligible.filter((o:any)=>peak.has(o.id)).length,d.score.peakSignals)
  for(const x of eligible){
   const t=warnings.get(x.id)??Infinity
   if(t>=x.due)continue
   const k=t<960?0:t<1080?1:2
   timing[k]++
   if(x.late)correct[k]++
  }
 }
 assert.equal(checked,144)
 console.log({checked,timing,correct})
}finally{db.close()}
