import {expect,test} from 'bun:test';
import {parseBuckets} from '../src/pilot-hours';
import {staffing,storeProfile,validate,operations} from '../src/operations';
import {grid} from '../src/grid';
import {propose} from '../src/microzones';
import {openDatabase} from '../src/db';
import {runInNewContext} from 'node:vm';

const row={shopno:7745,time_supply:11,sla_delivery_time_all:null,sla_order_time:90,qty_orders_delivered:7};
test('3035 enforces shop, hour, distinct groups and daily reconciliation',()=>{
  for(const rows of [[row,row],[{...row,shopno:6028}],[{...row,time_supply:24}],[{...row,qty_orders_delivered:null}]]){
    expect(()=>parseBuckets(rows,7)).toThrow();
  }
  expect(()=>parseBuckets([row],8)).toThrow();
  const buckets=parseBuckets([row,{...row,time_supply:10}],14);
  expect(storeProfile(buckets,15)).toBeNull();
  const profile=storeProfile(buckets,14)!;
  expect(profile.delivery).toEqual([{value:null,count:14}]);
  expect(profile.slots).toEqual([{value:10,count:14,equivalent:2}]);
});
const demand={cell:'A1',hour:10,sla:30,count:6};
test('round up trips separately by SLA and slot, include full returns',()=>{
  const rows=[demand,{...demand,hour:11,count:4},{...demand,sla:60,count:6},{...demand,hour:12,count:1}];
  const model=staffing(rows,5);
  expect(model.trips).toBe(5);
  expect(model.slots[0].staff).toBe(3);
  expect(model.peak).toBe(3);
  expect(staffing(rows,4).trips).toBe(6);
  expect(staffing(rows,3).trips).toBe(7);
  expect(()=>staffing(rows,6)).toThrow();
});
test('unknown or overlong 20 min cycle prevents full staffing result',()=>{
  const rows=[{...demand,sla:20}];
  expect(staffing(rows,5).peak).toBeNull();
  expect(staffing(rows,5,121).peak).toBeNull();
  expect(staffing(rows,5,40).peak).toBe(1);
});
function fixture(){
  const center:[number,number]=[37,55];
  const areas=grid(center);
  const samples=Object.fromEntries(areas.map(({id})=>[id,{orders:id==='total'?400:16,minutes:25,online:400}]));
  const run={day:'2026-01-01',samples,center,started:0,updated:1,elapsed:1,zoneTime:1,
    zones:[{minutes:30,polygons:[[areas[0].ring]]}],requests:[]};
  const input={day:run.day,shop:7745,center,rows:areas.slice(1).map(({id})=>({...demand,cell:id,count:16}))};
  return {run,input};
}
test('local aggregate import requires exact day, centre and cell counts',()=>{
  const {run,input}=fixture();
  expect(validate(input,run).rows.length).toBe(25);
  for(const update of [{day:'wrong'},{center:[38,55]},{shop:6028},{rows:input.rows.slice(1)},
    {rows:[...input.rows,demand]},{cycle20:0}]){
    expect(()=>validate({...input,...update},run)).toThrow();
  }
});
test('without local facts no assigned SLA, nested contours ambiguous, peak blocks pilot',async()=>{
  const {run,input}=fixture();
  const plan=propose(run)!;
  const db=openDatabase(':memory:');
  try{
    const before=operations(db,run,plan);
    expect(before.parts[0].demand).toBeNull();
    expect(before.parts[0].unclassified).toBe(0);
    run.zones.push({...run.zones[0],minutes:60});
    db.exec('CREATE TABLE pilot_sla(day TEXT,payload TEXT)');
    db.query('INSERT INTO pilot_sla VALUES(?,?)').run(run.day,JSON.stringify(input));
    const after=operations(db,run,plan);
    expect(after.parts[0].spatial).toEqual([]);
    expect(after.parts[0].blockers).toContain('Пик выше дневного состава');
    const render=runInNewContext((await Bun.file(import.meta.dir+'/../public/grid.js').text())+'\noperationView',{number:String,esc:String});
    expect(render(before)).not.toContain('пик курьеров');
    expect(render(after)).toContain('пик курьеров');
  }finally{db.close()}
});
