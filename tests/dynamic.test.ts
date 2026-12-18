import {test,expect} from 'bun:test';
import {rate,replay,slots,references} from '../src/dynamic';
const zones=slots.map(()=>[0,0]);
const j=(z:number,t:number,due:number,express=false)=>({z,p:{out:4,back:8},release:t,ready:t,deadline:due,due,rate:rate(express,true),slot:Math.floor(t/120),express,common:true} as any);
const staff=[{c:1,start:116},{c:1,start:145}];
test('BBA12 rate priority',()=>expect([rate(false,true),rate(false,false),rate(true,true)]).toEqual([117,127,169]));
test('BBA12 return blocks next slot',()=>{
 const a=replay([j(0,116,140,true),j(1,121,140,true)],staff,zones,()=>1);
 expect(a[1].carry).toBe(1);expect(a[1].queue).toBe(10);expect(a[0].pay).toBe(169);
});
test('BBA12 routing cannot break a feasible deadline',()=>{
 const a=replay([j(0,116,125),j(1,116,125)],staff,zones,()=>3);
 expect(a[0].trips).toBe(2);expect(a[0].late).toBe(1);
});
test('BBA12 merging changes trips and preserves pay',()=>{
 const jobs=[j(0,116,180),j(1,116,180)];
 const a=replay(jobs,staff,zones,()=>1),b=replay(jobs,staff,slots.map(()=>[0,1]),()=>1);
 expect(a[0].trips).toBe(1);expect(b[0].trips).toBe(2);expect(a[0].pay).toBe(b[0].pay);
});
test('BBA12 references use pilot weights and common support',()=>{
 const r=[7745,6028,8958,9493].flatMap(shopno=>[16,17].map(time_supply=>({shopno,time_supply,slots:1,sla_order_time:60,qty_orders_delivered:shopno===7745&&time_supply===16?3:1,qty_not_in_slot_above_all:time_supply===17?1:0})));
 expect(references(r,8).pcts).toEqual([25,25,25,25]);expect(references(r.slice(0,-1),8).count).toBe(3);
});
