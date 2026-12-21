import {Database} from 'bun:sqlite'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
export const knownTables=['hex_cache','pilot_evidence','daily_observations','geoheat_cache','shops','zones','slots','schema_migrations','source_audit','spatial_audit']
export function validateBundle(data:any){
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('bundle: object expected')
 const keys=Object.keys(data).sort().join()
 if(keys!==knownTables.sort().join())throw Error('bundle: tables '+keys)
 for(const t of knownTables){
  if(!Array.isArray(data[t]))throw Error('bundle: '+t+' array')
  if(data[t].length>200000)throw Error('bundle: '+t+' too large')
 }
 for(const r of data.hex_cache||[]){if(typeof r?.k!=='string'||typeof r?.payload!=='string')throw Error('bundle: hex_cache row')}
 for(const r of data.pilot_evidence||[]){if(typeof r?.day!=='string'||typeof r?.kind!=='string'||typeof r?.payload!=='string')throw Error('bundle: pilot_evidence row')}
 for(const r of data.daily_observations||[]){if(typeof r?.shop_no!=='string'||typeof r?.date!=='string')throw Error('bundle: daily row')}
 for(const r of data.geoheat_cache||[]){if(typeof r?.snapshot!=='string')throw Error('bundle: geoheat row')}
 return true
}
export function openBundle(dir:string,bundle:any){
 const dbPath=join(dir,'bundle.sqlite')
 mkdirSync(dir,{recursive:true})
 // Всегда свежий файл копии (не накапливаем строки от прошлых запусков: WAL/pending могли мешать INSERT)
 try{require('node:fs').unlinkSync(dbPath)}catch{}
 try{require('node:fs').unlinkSync(dbPath+'-wal')}catch{}
 try{require('node:fs').unlinkSync(dbPath+'-shm')}catch{}
 const db=new Database(dbPath,{create:true})
 db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;')
 db.exec(`CREATE TABLE IF NOT EXISTS hex_cache(k TEXT PRIMARY KEY,payload TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS pilot_evidence(day TEXT,kind TEXT,payload TEXT NOT NULL,PRIMARY KEY(day,kind));
  CREATE TABLE IF NOT EXISTS daily_observations(shop_no TEXT NOT NULL,date TEXT NOT NULL,metric TEXT NOT NULL,value REAL NOT NULL,unit TEXT NOT NULL,provenance TEXT NOT NULL,semantics_status TEXT NOT NULL,source_ref TEXT NOT NULL,source_hash TEXT NOT NULL,imported_at TEXT NOT NULL,PRIMARY KEY(shop_no,date,metric,source_ref));
  CREATE TABLE IF NOT EXISTS geoheat_cache(id INTEGER PRIMARY KEY CHECK(id=1),snapshot TEXT NOT NULL CHECK(json_valid(snapshot)));
  CREATE TABLE IF NOT EXISTS shops(shop_no TEXT PRIMARY KEY,title TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('target','benchmark')));
  CREATE TABLE IF NOT EXISTS zones(id TEXT PRIMARY KEY,shop_no TEXT NOT NULL,name TEXT NOT NULL,color TEXT NOT NULL,polygon_points TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,CHECK(json_valid(polygon_points)));
  CREATE TABLE IF NOT EXISTS slots(id TEXT PRIMARY KEY,label TEXT NOT NULL,ordinal INTEGER NOT NULL UNIQUE);
  CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY,applied_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS source_audit(id INTEGER PRIMARY KEY CHECK(id=1),report TEXT NOT NULL CHECK(json_valid(report)));
  CREATE TABLE IF NOT EXISTS spatial_audit(id INTEGER PRIMARY KEY CHECK(id=1),report TEXT NOT NULL CHECK(json_valid(report)));
  CREATE TABLE IF NOT EXISTS server_snapshot(id INTEGER PRIMARY KEY,stamp INTEGER,hash TEXT,body TEXT);`)
 // Полная перезапись копии: удаляем старые строки (файл мог остаться от прошлого запуска с другими данными)
 for(const t of knownTables)db.query(`DELETE FROM ${t}`).run()
 db.run('DELETE FROM server_snapshot')
 for(const r of bundle.hex_cache||[])db.query('INSERT OR IGNORE INTO hex_cache VALUES(?,?)').run(r.k,r.payload)
 for(const r of bundle.pilot_evidence||[])db.query('INSERT OR IGNORE INTO pilot_evidence VALUES(?,?,?)').run(r.day,r.kind,r.payload)
 for(const r of bundle.daily_observations||[])db.query('INSERT OR IGNORE INTO daily_observations VALUES(?,?,?,?,?,?,?,?,?,?)').run(r.shop_no,r.date,r.metric,r.value,r.unit,r.provenance,r.semantics_status,r.source_ref,r.source_hash,r.imported_at)
 if(bundle.geoheat_cache?.length)db.query('INSERT OR REPLACE INTO geoheat_cache VALUES(1,?)').run(bundle.geoheat_cache[0].snapshot)
 for(const r of bundle.shops||[])db.query('INSERT OR IGNORE INTO shops VALUES(?,?,?)').run(r.shop_no,r.title,r.kind)
 for(const r of bundle.zones||[])db.query('INSERT OR IGNORE INTO zones VALUES(?,?,?,?,?,?)').run(r.id,r.shop_no,r.name,r.color,r.polygon_points,r.enabled)
 for(const r of bundle.slots||[])db.query('INSERT OR IGNORE INTO slots VALUES(?,?,?)').run(r.id,r.label,r.ordinal)
 for(const r of bundle.schema_migrations||[])db.query('INSERT OR IGNORE INTO schema_migrations VALUES(?,?)').run(r.version,r.applied_at)
 if(bundle.source_audit?.length)db.query('INSERT OR REPLACE INTO source_audit VALUES(1,?)').run(bundle.source_audit[0].report)
 if(bundle.spatial_audit?.length)db.query('INSERT OR REPLACE INTO spatial_audit VALUES(1,?)').run(bundle.spatial_audit[0].report)
 return db
}
export const files=['dynamic12','pools13','balance14','desk15']
export function bundleReport(db:any,key:string){
 const row=db.query('SELECT payload FROM hex_cache WHERE k=?').get(key) as {payload:string}|null
 if(!row)return null
 try{return JSON.parse(row.payload)}catch{return null}
}
export function readGrid(db:any){return bundleReport(db,'grid/latest')}
export function desk15(db:any){return bundleReport(db,'desk15/latest')}
export function shops(db:any){return db.query('SELECT shop_no,kind,title FROM shops ORDER BY kind DESC,shop_no').all() as {shop_no:string,kind:string,title:string}[]}
export function dailyFacts(db:any,shop:string,date:string){return db.query("SELECT shop_no,date,metric,value,unit,provenance,semantics_status,source_ref FROM daily_observations WHERE shop_no=? AND date=? ORDER BY metric").all(shop,date) as any[]}
export function evidenceKind(db:any,kind:string){return db.query('SELECT day,kind,payload FROM pilot_evidence WHERE kind=? ORDER BY day').all(kind) as {day:string,payload:string}[]}
export function geoheat(db:any){const r=db.query('SELECT snapshot FROM geoheat_cache WHERE id=1').get() as {snapshot:string}|null;return r?JSON.parse(r.snapshot):null}
export function deskDays(db:any){const d=desk15(db);return d&&Array.isArray(d.days)?d.days.map((x:any)=>x.day):[]}
export function diagnosticDays(db:any){return db.query("SELECT DISTINCT date FROM daily_observations WHERE provenance='SUPERSET_3035' ORDER BY date DESC").all() as {date:string}[]}