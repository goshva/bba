import {test,expect} from 'bun:test';
import {episodes,replay} from '../src/review';
import {clean} from '../src/actual-source';
import {summarize} from '../src/ledger';
const leg=(start:number,end:number,c=1)=>({start,end,c,window:0,hour:0,due:50,ready:0,late:Number(end>50)});
test('merge only intersecting intervals for one driver and retain gaps',()=>{
 const r=episodes([leg(10,25),leg(0,20),leg(12,21,2),leg(25,40),leg(60,70)]);
 expect(r.map(x=>[x.c,x.start,x.end,x.gap])).toEqual([[1,0,25,null],[1,25,40,0],[1,60,70,20],[2,12,21,null]]);
});
test('replay requires returning to the store and rejects impossible assignments',()=>{
 const r=episodes([leg(0,25),leg(25,45)]);
 expect(replay(r,[{start:0,end:90}],10,'observed')).toMatchObject({base:0,late:1,shifted:1});
 expect(replay(r,[{start:0,end:50}],10,'observed')).toMatchObject({paired:1,missed:1});
 expect(replay(episodes([leg(45,65)]),[{start:0,end:90}],10,'ready')).toMatchObject({advanced:1,base:1,late:0});
});
test('deduplicate general orders and check hourly control, discard IDs',()=>{
 const day='2026-12-14',a=Date.parse(day);
 const r={shopno:7745,id_order:654321,id_general:123456,id_courier:999999,date_supply:a,time_supply:0,hour_delivered:0,
 date_delivery_start:a+1000,date_delivered:a+2000,date_supply_until:a+1500,qty_orders_delivered:1,qty_not_in_slot_above_all:1};
 const b=[{shopno:7745,time_supply:0,qty_orders_delivered:1,qty_not_in_slot_above_all:1}];
 const s=clean(day,[r,{...r,id_order:654322}],b);
 expect(s.legs.length).toBe(1);expect(s.late).toBe(1);
 expect(JSON.stringify(s)).not.toContain('999999');
 expect(()=>clean(day,[r],[])).toThrow();
 expect(()=>clean(day,[{...r,hour_delivered:2}],b)).toThrow();
});
const day='2026-12-14';
const source={day,shop:7745,complete:true,paidRub:3000,shifts:[{id:'a',courier:'c',start:-60,end:180}],
 trips:[{shift:'a',pool:'p',start:90,last:110,returned:130}],queue:[{shift:'a',start:130,end:150}]};
test('ledger clips midnight and splits return and queue at slot boundaries',()=>{
 const v=summarize(source,day);
 expect(v.hours).toBe(3);expect(v.starts).toBe(0);
 expect(v.slots[0].returns).toBeCloseTo(10/60);expect(v.slots[1].returns).toBeCloseTo(10/60);
 expect(v.queueHours).toBeCloseTo(20/60);expect(v.util).toBeCloseTo(100*40/180);
});
test('reject incomplete ledgers, duplicates, overlaps and mismatched date',()=>{
 expect(()=>summarize({...source,complete:false},day)).toThrow();
 expect(()=>summarize({...source,trips:source.trips.concat(source.trips)},day)).toThrow();
 expect(()=>summarize({...source,queue:[{shift:'a',start:110,end:170}]},day)).toThrow();
 expect(()=>summarize(source,'2026-12-15')).toThrow();
});
