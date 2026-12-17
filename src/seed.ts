import type { Database } from 'bun:sqlite';


const SHOP_SEEDS: ReadonlyArray<[string, string, 'target' | 'benchmark']> = [
  ['7745', 'ДС 7745 · пилот', 'target'],
  ['6028', 'ДС 6028 · эталон', 'benchmark'],
  ['8958', 'ДС 8958 · эталон', 'benchmark'],
  ['8471', 'ДС 8471 · эталон', 'benchmark'],
  ['9493', 'ДС 9493 · эталон', 'benchmark']
];

export function prepareShops(db:Database){
  db.transaction(()=>{
    const insert=db.query('INSERT OR IGNORE INTO shops(shop_no,title,kind) VALUES(?,?,?)');
    for(const shop of SHOP_SEEDS) insert.run(...shop);
    db.exec("DELETE FROM daily_observations WHERE provenance='DEMO_SYNTHETIC'; DELETE FROM zone_slot_facts WHERE provenance='DEMO_SYNTHETIC';");
  })();
}
