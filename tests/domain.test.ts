import { test, expect, describe } from 'bun:test';
import { openDatabase } from '../src/db';
import { seedDemo } from '../src/seed';
import { diagnostics, benchmarkComparison, importDarkStore, importDdsCsv, importSlotCsv, saveSlotFact, saveZone, DomainError, isDate } from '../src/domain';

function fixture(){const db=openDatabase(':memory:');seedDemo(db);return db;}
function dateOf(db:ReturnType<typeof fixture>):string{
  const row=db.query('SELECT date FROM zone_slot_facts WHERE shop_no=? ORDER BY date DESC LIMIT 1').get('7745') as {date:string};
  return row.date;
}

describe('BBA local contracts',()=>{
  test('SQLite migration is idempotent and demo contains exactly 5 DS',()=>{
    const db=fixture();
    expect((db.query('SELECT count(*) AS n FROM shops').get() as any).n).toBe(5);
    seedDemo(db);
    expect((db.query('SELECT count(*) AS n FROM shops').get() as any).n).toBe(5);
    expect((db.query('SELECT count(*) AS n FROM slots').get() as any).n).toBe(7);
    db.close();
  });
  test('diagnostics distinguishes courier attendance and on-time delivery',()=>{
    const db=fixture();const d=diagnostics(db,'7745',dateOf(db));
    expect(d.byZone.length).toBe(4);
    expect(d.bySlot.length).toBe(7);
    expect(d.provenance).toBe('DEMO_SYNTHETIC');
    expect(d.total.ordersDelivered).toBeGreaterThan(0);
    expect(d.attendancePct).toBeGreaterThan(0);
    expect(d.onTimePct).toBeGreaterThan(0);
    expect(d.limitations.join(' ')).toContain('разные показатели');
    db.close();
  });
  test('benchmarks are demo-only, not real validation',()=>{
    const db=fixture();const c=benchmarkComparison(db,'7745',dateOf(db));
    expect(c.rows.length).toBe(5);
    expect(c.baselineReady).toBe(true);
    expect(c.verifiedRealComparison).toBe(false);
    expect(c.baselineProvenance).toBe('DEMO_SYNTHETIC');
    db.close();
  });
  test('darkStore JSON import is idempotent and separate from slot model',()=>{
    const db=fixture(),date=dateOf(db);
    const original=diagnostics(db,'7745',date).total.ordersDelivered;
    const text=JSON.stringify({snapshot:{shopno:'7745',date,orders_per_day:1234,qty_orders_declined:33,share_not_in_slot_pct:12.4,avg_check_rub:1499,revenue_rub:1_849_766}});
    const a=importDarkStore(db,text),b=importDarkStore(db,text);
    expect(a.status).toBe('IMPORTED');expect(a.added).toBe(5);
    expect(b.status).toBe('DUPLICATE');
    const d=diagnostics(db,'7745',date);
    expect(d.total.ordersDelivered).toBe(original); // no blending daily and slots
    const m=d.dailyFacts.find(x=>x.metric==='qty_orders_delivered')!;
    expect(m.value).toBe(1234);expect(m.provenance).toBe('OPERATOR_IMPORT');
    expect(m.semanticsStatus).toBe('PROVISIONAL');
    db.close();
  });
  test('real daily import for only one DS makes benchmark comparison blocked',()=>{
    const db=fixture(),date=dateOf(db);
    importDarkStore(db,JSON.stringify({shopno:'7745',date,orders_per_day:1000}));
    const c=benchmarkComparison(db,'7745',date);
    expect(c.baselineReady).toBe(false);
    expect(c.benchmarkAverage).toBeNull();
    db.close();
  });
  test('unknown dataset is not inferred when importing DDS canonical CSV',()=>{
    const db=fixture(),date=dateOf(db);
    const csv=`date,shop_no,metric,value,source_slice_id,source_dataset_id,source_run_id,quality_status\n${date},7745,qty_orders_delivered,1280,20624,3035,run-1,PASS\n`;
    const res=importDdsCsv(db,csv);
    expect(res.added).toBe(1);
    expect(diagnostics(db,'7745',date).dailyFacts.find(x=>x.metric==='qty_orders_delivered')!.value).toBe(1280);
    expect(()=>importDdsCsv(db,csv.replace('qty_orders_delivered','arbitrary_metric'))).toThrow(DomainError);
    db.close();
  });
  test('operator slot CSV updates only explicitly specified slot and provenance',()=>{
    const db=fixture(),date=dateOf(db);
    const before=diagnostics(db,'7745',date);
    const csv=`date,shop_no,zone_id,slot_id,couriers_planned,couriers_actual,orders_planned,orders_delivered,orders_on_time\n${date},7745,7745:Z1,08-10,10,9,180,165,155\n`;
    const out=importSlotCsv(db,csv);
    expect(out.added).toBe(1);
    const after=diagnostics(db,'7745',date);
    expect(after.provenance).toBe('MIXED_UNVERIFIED');
    expect(after.rows.find(x=>x.zoneId==='7745:Z1'&&x.slotId==='08-10')!.ordersOnTime).toBe(155);
    expect(after.rows.length).toBe(before.rows.length);
    db.close();
  });
  test('manual adjustment does not claim real operator import',()=>{
    const db=fixture(),date=dateOf(db);
    saveSlotFact(db,{shopNo:'7745',date,zoneId:'7745:Z2',slotId:'12-14',couriersPlanned:10,couriersActual:7,ordersPlanned:180,ordersDelivered:120,ordersOnTime:102});
    expect(diagnostics(db,'7745',date).provenance).toBe('SCENARIO_EDITED');
    db.close();
  });
  test('cannot attribute on-time deliveries above delivered or another DS zone',()=>{
    const db=fixture(),date=dateOf(db);
    expect(()=>saveSlotFact(db,{shopNo:'7745',date,zoneId:'7745:Z2',slotId:'12-14',couriersPlanned:5,couriersActual:5,ordersPlanned:90,ordersDelivered:5,ordersOnTime:6})).toThrow();
    expect(()=>saveSlotFact(db,{shopNo:'6028',date,zoneId:'7745:Z1',slotId:'12-14',couriersPlanned:5,couriersActual:5,ordersPlanned:90,ordersDelivered:50,ordersOnTime:42})).toThrow();
    db.close();
  });
  test('zone polygon is persisted and rejects out-of-range points',()=>{
    const db=fixture();
    const res=saveZone(db,{id:'7745:Z1',shopNo:'7745',name:'Север — обновлено',color:'#5689DD',points:[[10,10],[40,10],[30,40]]});
    expect(res.name).toBe('Север — обновлено');
    expect(()=>saveZone(db,{...res,points:[[-1,10],[40,10],[30,40]]})).toThrow();
    db.close();
  });
  test('dates validated round-trip, not just regex',()=>{
    expect(isDate('2026-02-29')).toBe(false);
    expect(isDate('2028-02-29')).toBe(true);
  });
  test('darkStore aggregate shopno=all is rejected',()=>{
    const db=fixture();
    expect(()=>importDarkStore(db,JSON.stringify({shopno:'all',date:dateOf(db),orders_per_day:1000}))).toThrow();
    db.close();
  });
});
