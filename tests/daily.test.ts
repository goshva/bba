import {expect,test} from 'bun:test';
import {openDatabase} from '../src/db';
import {seedDemo} from './fixture';
import {syncYesterday} from '../src/daily';
import {diagnostics,shops,yesterday,probe} from '../src/superset';
import {readDaily,benchmarkComparison} from '../src/domain';

test('Moscow midnight switches the supply day',()=>{
  expect(yesterday(Date.parse('2026-12-15T20:59:59Z'))).toBe('2026-12-14');
  expect(yesterday(Date.parse('2026-12-15T21:00:00Z'))).toBe('2026-12-15');
});

test('startup fills gaps, skips complete shops and never substitutes demo or null for observed data',async()=>{
  const db=openDatabase(':memory:');
  seedDemo(db);
  const day=(db.query('select max(date) day from daily_observations').get() as {day:string}).day;
  const calls:number[][]=[];
  const mock:typeof probe=async(_env,_send,_verify,request)=>{
    calls.push(request!.ids);
    const rows=request!.ids.filter(id=>calls.length>1||id!==8471).map(shopno=>({
      ...Object.fromEntries(diagnostics.map(m=>[m,calls.length])),
      shopno,share_not_in_slot_all:0.125,avg_distance:calls.length===1 && shopno===9493?null:0
    }));
    request!.save(rows);
    return {ok:true,stage:'ready',http:{chart:200},columns:[],metrics:diagnostics,tested:diagnostics,found:rows.map(r=>r.shopno)};
  };
  expect((await syncYesterday(db,mock,day)).added).toBe(47);
  expect(benchmarkComparison(db,'7745',day).rows.find(r=>r.shopNo==='8471')).toBeUndefined();
  expect((await syncYesterday(db,mock,day)).added).toBe(13);
  expect((await syncYesterday(db,mock,day)).added).toBe(0);
  expect(calls).toEqual([shops,[8471,9493]]);
  const rows=readDaily(db,'9493',day);
  expect(rows.find(r=>r.metric==='qty_orders_delivered')?.value).toBe(1);
  expect(rows.find(r=>r.metric==='avg_distance')?.value).toBe(0);
  expect(rows.find(r=>r.metric==='share_not_in_slot_all')?.value).toBe(12.5);
  db.close();
});

import {prepareShops} from '../src/seed';
import {supersetDaily,importDarkStore} from '../src/domain';

test('startup removes only demo facts and excludes operator values from the web',()=>{
  const db=openDatabase(':memory:');
  seedDemo(db);
  const day=(db.query('select max(date) day from daily_observations').get() as {day:string}).day;
  importDarkStore(db,JSON.stringify({snapshot:{shopno:'7745',date:day,orders_per_day:99}}));
  prepareShops(db);
  prepareShops(db);
  expect(readDaily(db,'7745',day)).toHaveLength(1);
  expect(supersetDaily(db,'7745',day).dailyFacts).toEqual([]);
  expect(benchmarkComparison(db,'7745',day).rows).toEqual([]);
  expect(db.query('select 1 from zone_slot_facts').get()).toBeNull();
  db.close();
});
