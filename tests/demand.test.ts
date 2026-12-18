import {test,expect} from 'bun:test';
import {compareStores} from '../src/benchmark';
import {slotReport,hours} from '../src/slot-grid';
import {grid} from '../src/grid';
import {runInNewContext} from 'node:vm';
const row=(shopno:number,time_supply:number,n:number,l:number,sla_order_time=60,slots=0):any=>({
 shopno,time_supply,sla_order_time,slots,qty_orders_delivered:n,qty_not_in_slot_above_all:l,qty_not_in_slot_all:l,qty_collection_delay_all:0
});
test('four references and common support use pilot mix and exact SLA, hour and slots',()=>{
 const rows=[row(7745,8,90,9),row(7745,9,10,1),row(6028,8,10,2),row(6028,9,90,0),
 row(8958,8,40,2),row(8471,8,30,3),row(9493,8,10,4),row(8958,9,10,5,30),row(8958,9,10,5,60,1)];
 const c=compareStores(rows);
 expect(c.map(x=>x.common?.volume)).toEqual([90,90,90,90]);
 expect(c[0].pair?.adjusted).toBe(18);
 expect(c[1].slots[4].result?.coverage).toBe(90);
 expect(c[0].slots[5].result).toBeNull();
 expect(compareStores(rows.filter(r=>r.shopno!==8471))[2].pair).toBeNull();
 expect(compareStores([...rows,rows[2]])[0].pair).toBeNull();
});
test('missing cells stay null and mismatches block distribution',async()=>{
 const center:[number,number]=[37,55];
 const r:any={center,samples:{total:{orders:12},A1:{orders:12}},requests:grid(center).slice(2).map(a=>({id:a.id,status:404,ms:1}))};
 const rows=hours.flatMap(hour=>['total','A1'].map(cell=>({hour,cell,status:200,orders:1,online:12})));
 const p:any={parts:[{cells:['A1','A2']}]};
 const s=slotReport(r,p,rows);
 expect(s.balanced).toBeTrue();
 expect(s.slots[0].counts.A2).toBeNull();
 expect(s.slots[0].zones).toEqual([1]);
 const view=runInNewContext((await Bun.file(import.meta.dir+'/../public/grid.js').text())+'\nslotView',{esc:String});
 expect(view(s,'test')).toContain('22:00–24:00');
 rows[1].orders=0;
 expect(slotReport(r,p,rows).slots[0].zones).toEqual([null]);
 expect(slotReport(r,p,rows.slice(2)).balanced).toBeFalse();
});
