import type {Database} from 'bun:sqlite';
import {train15,fetchPilot} from './source15';
import {saved} from './evidence';
import {frame,train} from './desk15';
import {reserve} from './replay15';
import {read,save} from './hex';
export function clock15(now:number){
 const local=new Date(now+10800000);
 return {day:local.toISOString().slice(0,10),t:60*local.getUTCHours()+15*Math.floor(local.getUTCMinutes()/15)};
}
export function delay15(now:number){return 900000-now%900000+1500}
async function vpn(){
 const proc=Bun.spawn(['powershell.exe','-NoProfile','-NonInteractive','-Command',"$a=Get-NetAdapter | Where-Object { $_.InterfaceDescription -match 'OpenVPN' -and $_.Status -eq 'Up' }; if(!$a){exit 1}"],{stdout:'ignore',stderr:'ignore',windowsHide:true});
 return await proc.exited===0;
}
export function freshness(data:any,t:number){
 const stamps:number[]=data.orders.flatMap((x:any)=>x.parts.flatMap((p:any)=>[p.created,p.ready,p.start,p.end,p.cancel])).filter((n:any)=>Number.isFinite(n)&&n<=t);
 return stamps.length?Math.ceil(t-Math.max(...stamps)):Infinity;
}
export function liveReport(db:Database,now=Date.now()){
 const {day,t}=clock15(now);
 const log=read(db,'live15/'+day)??[];
 return {day,t,frames:log.filter((x:any)=>x.t<=t&&x.decision).map((x:any)=>x.decision),status:t<840||t>=1200?'outside':log.find((x:any)=>x.t===t)?.status??'pending',age:log.find((x:any)=>x.t===t)?.age??null};
}
export function start15(db:Database){
 let running=false;
 async function run(){
  const {day,t}=clock15(Date.now());
  if(running||t<840||t>=1200)return;
  running=true;
  try{
   const key='live15/'+day,entries:any[]=read(db,key)??[];
   if(entries.some(x=>x.t===t&&x.decision))return;
   const update=(status:string,age:number|null=null,decision?:any)=>save(db,key,[...entries.filter(x=>x.t!==t),{t,status,age,decision}]);
   try{
    if(!await vpn()){update('vpn');return}
    const data=await fetchPilot(day),age=freshness(data,t);
    if(!(age<=15)){update('stale',Number.isFinite(age)?age:null);return}
    const model=train(saved(db,train15,'input15').orders);
    const v=frame(data.orders,t,read(db,'geo15'),model).decision;
    const prev=entries.find(x=>x.t===t-15)?.decision;
    const already=entries.filter(x=>x.t<t&&x.decision).at(-1)?.decision?.proposed??0;
    update('ok',age,reserve(v,prev?.target??0,already));
   }catch{update('unavailable')}
  }finally{running=false}
 }
 function arm(){
  setTimeout(()=>{arm();void run().catch(()=>console.error('BBA-15 tick failed'))},delay15(Date.now()));
 }
 arm();void run().catch(()=>console.error('BBA-15 initial check failed'));
}
