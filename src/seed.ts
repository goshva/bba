import type { Database } from 'bun:sqlite';
import { openDatabase } from './db';

const SHOP_SEEDS: ReadonlyArray<[string, string, 'target' | 'benchmark']> = [
  ['7745', 'ДС 7745 · пилот', 'target'],
  ['6028', 'ДС 6028 · эталон', 'benchmark'],
  ['8958', 'ДС 8958 · эталон', 'benchmark'],
  ['8471', 'ДС 8471 · эталон', 'benchmark'],
  ['9493', 'ДС 9493 · эталон', 'benchmark']
];
const SLOT_SEEDS: ReadonlyArray<[string, string]> = [
  ['08-10','08:00–10:00'], ['10-12','10:00–12:00'], ['12-14','12:00–14:00'],
  ['14-16','14:00–16:00'], ['16-18','16:00–18:00'], ['18-20','18:00–20:00'], ['20-22','20:00–22:00']
];
const ZONE_SEEDS = [
  { id: 'Z1', name:'Север', color:'#5184E8', polygon:[[7,10],[55,7],[48,34],[26,45],[8,37]] },
  { id: 'Z2', name:'Центр', color:'#20A68D', polygon:[[26,45],[48,34],[70,32],[86,54],[56,67],[30,67]] },
  { id: 'Z3', name:'Запад', color:'#EEA450', polygon:[[8,37],[26,45],[30,67],[43,88],[11,89],[4,66]] },
  { id: 'Z4', name:'Юг', color:'#9D79D7', polygon:[[30,67],[56,67],[86,54],[93,83],[65,93],[43,88]] }
];
const referenceDate = () => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0,10);
};

export function seedDemo(db: Database, reset = false): void {
  const shop = db.query('INSERT OR IGNORE INTO shops(shop_no,title,kind) VALUES (?,?,?)');
  const zone = db.query('INSERT OR IGNORE INTO zones(id,shop_no,name,color,polygon_points) VALUES (?,?,?,?,?)');
  const slot = db.query('INSERT OR IGNORE INTO slots(id,label,ordinal) VALUES (?,?,?)');
  const fact = db.query(`INSERT OR IGNORE INTO zone_slot_facts
    (shop_no,zone_id,date,slot_id,couriers_planned,couriers_actual,orders_planned,orders_delivered,orders_on_time,provenance,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  const daily = db.query(`INSERT OR IGNORE INTO daily_observations
    (shop_no,date,metric,value,unit,provenance,semantics_status,source_ref,source_hash,imported_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  db.transaction(() => {
    if (reset) {
      db.exec('DELETE FROM zone_slot_facts; DELETE FROM daily_observations; DELETE FROM import_log; DELETE FROM zones; DELETE FROM slots; DELETE FROM shops;');
    }
    for (const [no,title,kind] of SHOP_SEEDS) shop.run(no,title,kind);
    SLOT_SEEDS.forEach(([id,label],i)=>slot.run(id,label,i));
    for (const [shopNo,,kind] of SHOP_SEEDS) {
      const shape = kind === 'target' ? ZONE_SEEDS : [{ id:'ALL',name:'Весь ДС',color:'#94A3B8',polygon:[[9,8],[91,8],[91,91],[9,91]] }];
      for (const item of shape) zone.run(`${shopNo}:${item.id}`,shopNo,item.name,item.color,JSON.stringify(item.polygon));
    }
    const anchor = referenceDate();
    const now = new Date().toISOString();
    for (const [shopNo,,kind] of SHOP_SEEDS) {
      for (let day = 0; day < 14; day++) {
        const date = new Date(`${anchor}T00:00:00.000Z`);
        date.setUTCDate(date.getUTCDate() - day);
        const dateStr = date.toISOString().slice(0,10);
        let dailyDelivered = 0, dailyOnTime = 0;
        const zones = kind === 'target' ? ZONE_SEEDS : [{ id:'ALL',name:'Весь ДС',color:'#94A3B8',polygon:[] }];
        for (let zi=0; zi<zones.length; zi++) {
          for (let si=0; si<SLOT_SEEDS.length; si++) {
            // Синтетика детерминированная: одинаковый seed -> одинаковые цифры.
            const base = kind === 'target' ? 23 + zi*6 : 121 + (Number(shopNo)%17);
            const peak = si===4 || si===5 ? 1.65 : si===2 ? 1.27 : si===0 ? 0.62 : 1;
            const variability = 0.92 + ((day*7+zi*3+si*11+Number(shopNo)) % 15)/100;
            const planned = Math.round(base*peak*variability);
            const delivered = Math.round(planned * (0.9 + ((day+si+zi)%7)*0.018));
            const onTime = Math.min(delivered, Math.round(delivered*(kind==='target'?0.865:0.925) + ((day+si)%5)));
            const couriersPlanned = Math.max(1,Math.ceil(planned/18));
            const couriersActual = Math.max(0,couriersPlanned-(((day+zi*2+si)%9===0)?1:0));
            fact.run(shopNo,`${shopNo}:${zones[zi]!.id}`,dateStr,SLOT_SEEDS[si]![0],couriersPlanned,couriersActual,planned,delivered,onTime,'DEMO_SYNTHETIC',now);
            dailyDelivered += delivered; dailyOnTime += onTime;
          }
        }
        daily.run(shopNo,dateStr,'qty_orders_delivered',dailyDelivered,'orders','DEMO_SYNTHETIC','PROVISIONAL','bba:demo-seed','demo-v1',now);
        daily.run(shopNo,dateStr,'share_not_in_slot_all',dailyDelivered ? 100*(dailyDelivered-dailyOnTime)/dailyDelivered : 0,'percent','DEMO_SYNTHETIC','UNVERIFIED','bba:demo-seed','demo-v1',now);
      }
    }
  })();
}

if (import.meta.main) {
  const db = openDatabase();
  seedDemo(db, process.argv.includes('--reset'));
  console.log('DEMO_SYNTHETIC seeded in SQLite. No Superset calls.');
  db.close();
}
