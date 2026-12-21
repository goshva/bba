import {test,expect} from 'bun:test';
import {matched,totals} from '../src/benchmark';
import {runInNewContext} from 'node:vm';
function row(shopno:number,time_supply:number,n:number,l:number){
  return {shopno,time_supply,slots:0,sla_order_time:60,qty_orders_delivered:n,
    qty_not_in_slot_all:l+1,qty_not_in_slot_above_all:l,qty_collection_delay_all:0,
    avg_wait2:null,avg_order_time:null,avg_delivery:null,n_id_delivery_job:n,n_id_courier:1,n_zone_cluster:1,
    hour_delivered:time_supply,delivery_type_group:'Курьеры'};
}
test('total detects early, late and invalid counts',()=>{
  expect(totals([row(7745,12,10,5),row(7745,13,5,0)])).toEqual({total:15,outside:7,early:2,late:5,assembly:0});
  expect(totals([row(7745,12,10,10)])).toBeNull();
  expect(totals([])).toBeNull();
});
test('standardisation uses pilot weights and common hours, excludes other segments',()=>{
  const a=row(7745,10,10,5),b=row(6028,10,90,9);
  const x=matched([a,b,row(7745,11,90,5),row(6028,11,10,2),row(7745,12,10,1),
    {...a,slots:1},{...b,sla_order_time:120}])!;
  expect(x.volume).toBe(100);
  expect(x.rate).toBe(10);
  expect(x.adjusted).toBe(19);
  expect(matched([a])).toBeNull();
});
test('comparison omits a missing match and unobserved hours',async()=>{
  const view=runInNewContext((await Bun.file(import.meta.dir+'/../public/grid.js').text())+'\nbenchmarkView',{esc:String});
  const html=view({stores:[],geometryAt:1},'2026-12-14');
  expect(html).not.toContain('undefined');
  expect(html).not.toContain('NaN');
  expect(html).not.toContain('51,45');
});
test('comparison uses the selected pilot volume and excludes the pilot from references',async()=>{
  const {compareStores}=await import('../src/benchmark');
  const results=compareStores([row(9580,12,10,2),row(6028,12,20,1),row(7745,12,90,6)],9580,[6028,9580]);
  expect(results.map(x=>x.shop)).toEqual([6028]);
  expect(results[0].pair).toMatchObject({volume:10,observed:20,pilot:20,adjusted:5});
});
