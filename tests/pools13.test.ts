import {expect,test} from 'bun:test';
import {simulate,decide,rules} from '../src/pools13';
import {slots} from '../src/dynamic';
const zones=slots.map(()=>[0,0,1]),staff=[{c:1,start:116},{c:1,start:156}];
const job=(t:number,due=240,z=0)=>({z,p:{out:4,back:8},release:t,ready:t,deadline:due,due,rate:117,slot:Math.floor(t/120),express:false,common:true,deliverySla:45} as any);
const run=(a:any[],cap=8,hold=10)=>simulate(a,staff,zones,()=>1,{cap,hold},3);
test('BBA13 all caps, full pools leave without additional hold',()=>{
 for(let cap=1;cap<=8;cap++){
  const m=run(Array.from({length:cap},()=>job(116)),cap)[0];
  expect(m.trips).toBe(1);expect(m.size[cap-1]).toBe(1);expect(m.hold).toBe(0);
 }
});
test('BBA13 adapts to returns and available drivers',()=>{
 const x=job(116,240);
 expect(decide(x,rules[0],4,1,132,116).gate).toBe(131);
 expect(decide(x,rules[0],4,4,118,116).gate).toBe(121);
 expect(decide(x,rules[0],4,1,118,116).gate).toBe(126);
});
test('BBA13 timeout, dispatch buffer and immediate express',()=>{
 expect(run([job(116)])[0].hold).toBe(10);
 expect(run([job(116,126)])[0].hold).toBe(1);
 expect(run([{...job(116),express:true},job(116)])[0].trips).toBe(2);
 expect(decide(job(116,159),rules.at(-1)!,3,1,145,116).gate).toBe(116);
});
test('BBA13 actual accumulation excludes time with no driver',()=>{
 const a=run([job(116),job(121)],1,0);
 expect(a[1].carry).toBe(1);expect(a[1].hold).toBe(0);expect(a[1].queue).toBe(10);
});
test('BBA13 same zone, SLA and capacity constraints',()=>{
 expect(run([job(116),job(116,230,2)])[0].trips).toBe(2);
 expect(run([job(116,125),job(116,125)],2)[0].trips).toBe(2);
 expect(run(Array.from({length:9},()=>job(116)),8)[0].trips).toBe(2);
 expect(()=>run([job(116)],9)).toThrow();
});
test('BBA13 release ordering and conservation',()=>{
 const a=[job(116),job(117),job(118),job(122),job(127)];
 for(const rule of rules){
  const r=simulate(a,staff,zones,()=>1,rule,3);
  expect(r[0].pay+r[1].pay).toBe(585);
  for(const s of r.slice(0,2)){
   expect(s.n).toBe(s.size.reduce((n,x,i)=>n+x*(i+1),0));
   expect(s.hold+s.queue).toBe(s.wait);
  }
 }
});
