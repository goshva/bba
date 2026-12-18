import {test,expect} from 'bun:test';
import {analyze,phase,cost,groups} from '../src/dispatch';
import {enrich} from '../src/dispatch-source';
const leg=(ready:number,start:number,end=110)=>({c:1,start,end,ready,due:100,window:0,hour:16,late:+(end>100),deliverySla:40});
function input(){
 const byHour=Array.from({length:24},(_,i)=>({count:i===16?5:0,late:i===16?4:0}));
 const legs=[leg(61,70),leg(60,70),leg(55,60),leg(40,41,98)];
 const snap={byHour,day:'2026-12-14',legs,raw:5,total:5,late:4,excluded:1,expressByHour:Array(24).fill(0)};
 const stages=[{shopno:7745,time_supply:16,sla_order_time:60,qty_orders_delivered:5,qty_not_in_slot_above_all:4,qty_collection_delay_all:1}];
 return {snap,stages};
}
test('first stage without full travel budget partitions all late orders, keeping missing separate',()=>{
 const {snap,stages}=input(),r=analyze(snap,stages);
 expect(r.slots[8].byBudget).toEqual({assembly:1,dispatch:1,road:1,unknown:1});
 expect(r.slots[8].beforeGroup).toBe(1);
 expect(r.slots[8].afterGroup).toBe(0);
 expect(r.day.caps[0].grouped).toBe(0);
 expect(r.day.caps[0].recovered).toBe(1);
 expect(phase(leg(10,101))).toBe('dispatch');
 expect(phase(leg(101,102))).toBe('assembly');
 expect(phase({...leg(10,101),ready:null})).toBe('unknown');
});
test('groups are anchored to first start, split drivers and retain adjacent slots',()=>{
 const g=groups([leg(1,10),leg(1,12),leg(1,13),{...leg(1,10),c:2}],2);
 expect(g.map(x=>x.length)).toEqual([2,1,1]);
});
test('tariffs apply per order, validate full counts and reject fractional volumes',()=>{
 expect(cost(3,1,1,1)).toBe(413);expect(cost(232,232,0,0)).toBe(27144);
 expect(()=>cost(3,1,1,0)).toThrow();expect(()=>cost(1,.5,.5,0)).toThrow();
});
test('bad hourly comparison rejected and unknown SLA never assigned to road',()=>{
 const {snap,stages}=input();snap.legs[0].deliverySla=0;
 expect(analyze(snap,stages).day.byBudget.unknown).toBe(2);
 stages[0].qty_orders_delivered++;expect(()=>analyze(snap,stages)).toThrow();
});
test('assembly flags deduplicate by general order and must match hourly controls',()=>{
 const day='2026-12-14',a=Date.parse(day);
 const row={shopno:7745,id_order:3,id_general:1,id_courier:22,date_supply:a,time_supply:0,hour_delivered:0,
 date_collect_start:a+200,date_collected:a+400,date_delivery_start:a+1000,date_delivered:a+2000,date_supply_until:a+1500,
 qty_orders_delivered:1,qty_not_in_slot_above_all:1,qty_collection_delay_all:1,sla_delivery_time_all:45,is_express:true};
 const control=[{shopno:7745,time_supply:0,qty_orders_delivered:1,qty_not_in_slot_above_all:1,qty_collection_delay_all:1,sla_order_time:60}];
 const enriched=enrich(day,[row,{...row,id_order:4}],control);
 expect(enriched.expressByHour[0]).toBe(1);expect(enriched.legs[0].assembly).toBeTrue();
 control[0].qty_collection_delay_all=0;expect(()=>enrich(day,[row],control)).toThrow();
});
