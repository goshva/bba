import type { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';

export class DomainError extends Error {
  constructor(public readonly code: string, message: string, public readonly status = 400) { super(message); }
}

export function sha(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}
export function isDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === v;
}
export function isShopNo(v: unknown): v is string { return typeof v === 'string' && /^\d{3,6}$/.test(v); }
function whole(v: unknown, name: string, nullable = false): number | null {
  if (nullable && (v == null || v === '')) return null;
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > 1e7) throw new DomainError('INVALID_NUMBER',`${name}: ожидается неотрицательное целое число`);
  return v;
}
function nonNegativeNumber(v: unknown, name: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new DomainError('INVALID_NUMBER',`${name}: ожидается неотрицательное число`);
  return v;
}
function label(v: unknown, name: string, max=100): string {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) throw new DomainError('INVALID_TEXT',`${name}: некорректное значение`);
  return v.trim();
}
function assertShop(db: Database, shop: unknown): string {
  if (!isShopNo(shop)) throw new DomainError('INVALID_SHOP','Некорректный shopNo');
  if (!db.query('SELECT shop_no FROM shops WHERE shop_no=?').get(shop)) throw new DomainError('UNKNOWN_SHOP',`Магазин ${shop} не зарегистрирован`,404);
  return shop;
}

export function listShops(db: Database) {
  return db.query('SELECT shop_no AS shopNo, title, kind FROM shops ORDER BY kind DESC, shop_no').all();
}

export function listZones(db:Database, shop: string) {
  assertShop(db,shop);
  return (db.query('SELECT id,name,color,polygon_points AS points,enabled FROM zones WHERE shop_no=? ORDER BY id').all(shop) as Array<{id:string;name:string;color:string;points:string;enabled:number}>).map(x=>({...x,points:JSON.parse(x.points)}));
}

export function saveZone(db:Database, input:any) {
  const id = label(input?.id,'id',60);
  const shop = assertShop(db,input?.shopNo);
  const exists = db.query('SELECT shop_no FROM zones WHERE id=?').get(id) as {shop_no:string}|null;
  if (exists && exists.shop_no!==shop) throw new DomainError('ZONE_SHOP_MISMATCH','Зона принадлежит другому ДС');
  if (!Array.isArray(input.points) || input.points.length<3 || input.points.length>20 ||
      !input.points.every((p:unknown)=>Array.isArray(p)&&(p as unknown[]).length===2&&(p as number[]).every(n=>Number.isFinite(n)&&n>=0&&n<=100))) {
    throw new DomainError('INVALID_POLYGON','Контур: 3–20 точек, координаты 0–100');
  }
  const name=label(input.name,'name',48);
  const color=/^#[0-9a-fA-F]{6}$/.test(input.color)?input.color:'#4F8CEF';
  if (exists) db.query('UPDATE zones SET name=?,color=?,polygon_points=? WHERE id=?').run(name,color,JSON.stringify(input.points),id);
  else db.query('INSERT INTO zones(id,shop_no,name,color,polygon_points) VALUES(?,?,?,?,?)').run(id,shop,name,color,JSON.stringify(input.points));
  return {id,shopNo:shop,name,color,points:input.points};
}

export function saveSlotFact(db: Database, input:any, provenance: 'SCENARIO_EDITED' | 'OPERATOR_IMPORT' = 'SCENARIO_EDITED') {
  const shop = assertShop(db,input?.shopNo);
  if (!isDate(input?.date)) throw new DomainError('INVALID_DATE','Нужна дата YYYY-MM-DD');
  const zoneId=label(input?.zoneId,'zoneId',60), slotId=label(input?.slotId,'slotId',32);
  if (!(db.query('SELECT 1 FROM zones WHERE id=? AND shop_no=?').get(zoneId,shop))) throw new DomainError('INVALID_ZONE','Зона не принадлежит ДС');
  if (!db.query('SELECT 1 FROM slots WHERE id=?').get(slotId)) throw new DomainError('INVALID_SLOT','Неизвестный слот');
  const cp=whole(input.couriersPlanned,'couriersPlanned',true), ca=whole(input.couriersActual,'couriersActual',true);
  const op=whole(input.ordersPlanned,'ordersPlanned',true), od=whole(input.ordersDelivered,'ordersDelivered',true);
  const ot=whole(input.ordersOnTime,'ordersOnTime',true);
  if (od!==null && ot!==null && ot>od) throw new DomainError('INVALID_COUNTS','Вовремя не может быть больше доставленных');
  // Caller cannot promote scenario inputs into operator facts via a client-controlled field.
  // Only the validated CSV importer passes OPERATOR_IMPORT internally.
  db.query(`INSERT INTO zone_slot_facts (shop_no,zone_id,date,slot_id,couriers_planned,couriers_actual,orders_planned,orders_delivered,orders_on_time,provenance,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(shop_no,zone_id,date,slot_id) DO UPDATE SET
    couriers_planned=excluded.couriers_planned,couriers_actual=excluded.couriers_actual,
    orders_planned=excluded.orders_planned,orders_delivered=excluded.orders_delivered,orders_on_time=excluded.orders_on_time,
    provenance=excluded.provenance,updated_at=excluded.updated_at`).run(shop,zoneId,input.date,slotId,cp,ca,op,od,ot,provenance,new Date().toISOString());
  return {shopNo:shop,zoneId,slotId,date:input.date,provenance};
}

function percent(part:number|null, total:number|null):number|null {
  return part===null||total===null||total<=0?null:Math.round(1000*part/total)/10;
}
export function diagnostics(db:Database, shop:string,date:string) {
  assertShop(db,shop);
  if (!isDate(date)) throw new DomainError('INVALID_DATE','Нужна дата YYYY-MM-DD');
  const slots=db.query('SELECT id,label,ordinal FROM slots ORDER BY ordinal').all() as Array<{id:string;label:string;ordinal:number}>;
  const zones=listZones(db,shop);
  type Fact={shop_no:string;zone_id:string;date:string;slot_id:string;couriers_planned:number|null;couriers_actual:number|null;orders_planned:number|null;orders_delivered:number|null;orders_on_time:number|null;provenance:string};
  const raw=db.query('SELECT * FROM zone_slot_facts WHERE shop_no=? AND date=? ORDER BY slot_id,zone_id').all(shop,date) as Fact[];
  const rows=raw.map(x=>({shopNo:x.shop_no,zoneId:x.zone_id,date:x.date,slotId:x.slot_id,
    couriersPlanned:x.couriers_planned,couriersActual:x.couriers_actual,
    ordersPlanned:x.orders_planned,ordersDelivered:x.orders_delivered,ordersOnTime:x.orders_on_time,
    provenance:x.provenance}));
  const sum=(arr:typeof rows, key:keyof typeof rows[number]) => arr.reduce((a,x)=>a+((typeof x[key]==='number')?(x[key] as number):0),0);
  const total={couriersPlanned:sum(rows,'couriersPlanned'),couriersActual:sum(rows,'couriersActual'),ordersPlanned:sum(rows,'ordersPlanned'),ordersDelivered:sum(rows,'ordersDelivered'),ordersOnTime:sum(rows,'ordersOnTime')};
  const bySlot=slots.map(s=>{
    const group=rows.filter(x=>x.slotId===s.id);
    const cp=sum(group,'couriersPlanned'),ca=sum(group,'couriersActual'),od=sum(group,'ordersDelivered'),ot=sum(group,'ordersOnTime'),op=sum(group,'ordersPlanned');
    const shortfall=demandShortfall(group);
    return {...s, couriersPlanned:cp,couriersActual:ca,ordersPlanned:op,ordersDelivered:od,ordersOnTime:ot,shortfall,
      attendancePct:percent(ca,cp),onTimePct:percent(ot,od),coveragePct:percent(ca*18,op),provenance:[...new Set(group.map(x=>x.provenance))]};
  });
  const byZone=zones.map(z=>{
    const group=rows.filter(x=>x.zoneId===z.id);
    const cp=sum(group,'couriersPlanned'),ca=sum(group,'couriersActual'),od=sum(group,'ordersDelivered'),ot=sum(group,'ordersOnTime');
    return {id:z.id,name:z.name,color:z.color,ordersDelivered:od,couriersPlanned:cp,couriersActual:ca,ordersOnTime:ot,shortfall:demandShortfall(group),
      attendancePct:percent(ca,cp),onTimePct:percent(ot,od)};
  });
  function demandShortfall(group:typeof rows):number {
    // Capacity 18 orders per courier per interval is only a DEMO planning assumption.
    // Count shortage per zone (not network-wide): couriers are not freely fungible across zones.
    return group.reduce((a,x)=>a+((x.ordersPlanned==null||x.couriersActual==null)?0:Math.max(0,Math.ceil(x.ordersPlanned/18)-x.couriersActual)),0);
  }
  const actualCount=rows.filter(x=>x.provenance==='OPERATOR_IMPORT').length;
  const dailyFacts=readDaily(db,shop,date);
  const alertRows=[] as Array<{severity:'high'|'medium'|'info';title:string;detail:string;zoneId?:string;slotId?:string}>;
  for(const z of byZone){
    if(z.shortfall>0)alertRows.push({severity:'medium',title:`Дефицит по плану: ${z.name}`,detail:`Нехватка ${z.shortfall} выходов по слотам (условный норматив 18 заказов на курьера)`,zoneId:z.id});
    if(z.attendancePct!==null && z.attendancePct<90) alertRows.push({severity:'high',title:`Выход курьеров: ${z.name}`,detail:`${z.attendancePct}% от плана; проверьте смены и нагрузку`,zoneId:z.id});
    if(z.onTimePct!==null && z.onTimePct<90) alertRows.push({severity:'medium',title:`Доставка в слот: ${z.name}`,detail:`${z.onTimePct}% вовремя; это показатель сценария по доступным строкам`,zoneId:z.id});
  }
  const missingSlots=slots.filter(s=>!rows.some(x=>x.slotId===s.id)).length;
  if(missingSlots) alertRows.unshift({severity:'info',title:'Неполное покрытие слотов',detail:`Нет данных для ${missingSlots} слотов`});
  if(dailyFacts.length===0) alertRows.push({severity:'info',title:'Нет импортированных дневных фактов',detail:'Используются только сценарные данные; загрузите DDS CSV / darkStore JSON'});
  const provenance=actualCount===rows.length&&rows.length>0?'OPERATOR_IMPORT':actualCount>0?'MIXED_UNVERIFIED':rows.some(x=>x.provenance==='SCENARIO_EDITED')?'SCENARIO_EDITED':'DEMO_SYNTHETIC';
  return {shopNo:shop,date,slots,zones,rows,bySlot,byZone,total,attendancePct:percent(total.couriersActual,total.couriersPlanned),
    onTimePct:percent(total.ordersOnTime,total.ordersDelivered),provenance,dailyFacts,alerts:alertRows,
    limitations:[
      'Слоты курьерских смен и доля заказов, доставленных вовремя, — разные показатели.',
      'Схема зон не является реальной геокартой. География и границы не подтверждены.',
      'Показатель вне слота из darkStore — прокси, не эквивалент SLA или onTimePct.',
      'Прогнозирование заблокировано: qty_orders_delivered PROVISIONAL, forecastEligible=false.'
    ]};
}

export function readDaily(db:Database,shop:string,date:string) {
  const rows=db.query(`SELECT shop_no AS shopNo,date,metric,value,unit,provenance,semantics_status AS semanticsStatus,
    source_ref AS sourceRef,imported_at AS importedAt FROM daily_observations WHERE shop_no=? AND date=? ORDER BY imported_at DESC`).all(shop,date) as Array<Record<string,unknown>>;
  const seen=new Set<string>();
  return rows.filter(x=>{const key=String(x.metric);if(seen.has(key))return false;seen.add(key);return true;});
}

export function benchmarkComparison(db:Database, target:string,date:string) {
  assertShop(db,target);if(!isDate(date)) throw new DomainError('INVALID_DATE','Некорректная дата');
  const shops=listShops(db) as Array<{shopNo:string;title:string;kind:string}>;
  const samples=shops.map(s=>{
    const daily=readDaily(db,s.shopNo,date);
    const delivered=daily.find(x=>x.metric==='qty_orders_delivered');
    const outside=daily.find(x=>x.metric==='share_not_in_slot_all');
    return {shopNo:s.shopNo,kind:s.kind,title:s.title,delivered:delivered?.value??null,
      deliveredOrigin:delivered?.provenance??null,deliveredSemantics:delivered?.semanticsStatus??null,
      outsideSlotPct:outside?.value??null,outsideOrigin:outside?.provenance??null};
  });
  const targetRow=samples.find(s=>s.shopNo===target)!;
  const benchmarkRows=samples.filter(s=>s.kind==='benchmark'&&s.shopNo!==target);
  const comparable=benchmarkRows.filter(s=>s.delivered!==null&&s.deliveredOrigin===targetRow.deliveredOrigin&&s.deliveredSemantics===targetRow.deliveredSemantics);
  const comparableActual=comparable.filter(s=>s.deliveredOrigin!=='DEMO_SYNTHETIC');
  const baseline = comparable.length===4 && targetRow.delivered!==null;
  const avg=baseline?Math.round(comparable.reduce((a,b)=>a+Number(b.delivered),0)/4):null;
  return {date,target,rows:samples,baselineReady:baseline,baselineProvenance:targetRow.deliveredOrigin,
    benchmarkAverage:avg,differencePct:baseline&&avg?Math.round((Number(targetRow.delivered)-avg)/avg*1000)/10:null,
    verifiedRealComparison:baseline&&comparableActual.length===4&&targetRow.deliveredOrigin!=='DEMO_SYNTHETIC'&&targetRow.deliveredSemantics==='CONFIRMED',
    note:baseline?'Сопоставимость по дате, происхождению и статусу семантики. Демоданные не являются реальными фактами.':'Для сопоставления нужны одинаковые дата, происхождение и семантика метрики по всем 5 ДС.'};
}

function recordImport(db:Database,kind:string,source:string,digest:string,items:Array<{shopNo:string;date:string;metric:string;value:number;unit:string;semantics:string}>) {
  source=label(source,'source',250);
  const registered = db.query('SELECT 1 FROM import_log WHERE source_hash=?').get(digest);
  if(registered) return {status:'DUPLICATE',added:0,digest};
  const now=new Date().toISOString();
  const stmt=db.query(`INSERT INTO daily_observations
    (shop_no,date,metric,value,unit,provenance,semantics_status,source_ref,source_hash,imported_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)`);
  db.transaction(()=>{
    for (const x of items){
      assertShop(db,x.shopNo);
      stmt.run(x.shopNo,x.date,x.metric,x.value,x.unit,'OPERATOR_IMPORT',x.semantics,`${kind}:${digest}`,digest,now);
    }
    db.query('INSERT INTO import_log(kind,source_hash,source_ref,rows_added,imported_at) VALUES(?,?,?,?,?)').run(kind,digest,source,items.length,now);
  })();
  return {status:'IMPORTED',added:items.length,digest};
}

export function importDarkStore(db:Database,text:string,source='darkStore/snapshot.json') {
  if (text.length>2_000_000) throw new DomainError('FILE_TOO_LARGE','JSON больше 2 МБ',413);
  let parsed:any;
  try {parsed=JSON.parse(text);}catch {throw new DomainError('INVALID_JSON','Некорректный JSON');}
  const raw=Array.isArray(parsed)?parsed:[parsed];
  if(!raw.length||raw.length>100)throw new DomainError('INVALID_SNAPSHOTS','Нужно 1–100 снапшотов');
  const items:Array<{shopNo:string;date:string;metric:string;value:number;unit:string;semantics:string}>=[];
  const unique=new Set<string>();
  for(const entry of raw){
    const s=entry?.snapshot??entry;
    if (!isShopNo(s?.shopno)||!isDate(s?.date)) throw new DomainError('INVALID_SNAPSHOT','Не хватает shopno/date');
    if(s.shopno==='all')throw new DomainError('AGGREGATE_REJECTED','Нужен снимок конкретного ДС, не всей сети');
    const dk=`${s.shopno}|${s.date}`;
    if(unique.has(dk)) throw new DomainError('DUPLICATE_DATE','Повтор shop/date в одном импорте');
    unique.add(dk);
    const mapping:Array<[string,string,string,string]>=[
      ['orders_per_day','qty_orders_delivered','orders','PROVISIONAL'],
      ['qty_orders_declined','qty_orders_declined','orders','UNVERIFIED'],
      ['share_not_in_slot_pct','share_not_in_slot_all','percent','UNVERIFIED'],
      ['avg_check_rub','avg_check_rub','RUB','UNVERIFIED'],
      ['revenue_rub','revenue_rub','RUB','UNVERIFIED']
    ];
    for(const [key,metric,unit,semantics] of mapping){
      const val=s[key];if(val==null)continue;
      if((key==='orders_per_day'||key==='qty_orders_declined') && (!Number.isSafeInteger(val)||val<0)) throw new DomainError('INVALID_SNAPSHOT',`${key}: неверное целое значение`);
      const num=nonNegativeNumber(val,key);
      if(metric==='share_not_in_slot_all'&&num>100)throw new DomainError('INVALID_SNAPSHOT','Доля вне слота должна быть ≤100%');
      items.push({shopNo:s.shopno,date:s.date,metric,value:num,unit,semantics});
    }
  }
  if(!items.some(x=>x.metric==='qty_orders_delivered'))throw new DomainError('NO_DELIVERED','Нет orders_per_day');
  return recordImport(db,'darkStore',source,sha(text),items);
}

export const DDS_COLUMNS=['date','shop_no','metric','value','source_slice_id','source_dataset_id','source_run_id','quality_status'] as const;
export function importDdsCsv(db:Database,text:string,source='dds/canonical_daily_delivered_orders.csv') {
  if(text.length>5_000_000) throw new DomainError('FILE_TOO_LARGE','CSV больше 5 МБ',413);
  const lines=text.replace(/\r?\n$/,'').split(/\r?\n/);
  if(lines.length<2||lines.length>10000||lines[0]!==DDS_COLUMNS.join(','))
    throw new DomainError('INVALID_CSV','Ожидается канонический DDS CSV с точным заголовком из 8 колонок');
  const items:Array<{shopNo:string;date:string;metric:string;value:number;unit:string;semantics:string}>=[];
  const keys=new Set<string>();
  for(let i=1;i<lines.length;i++){
    const cells=lines[i]!.split(',');
    if(cells.length!==8)throw new DomainError('INVALID_CSV',`Строка ${i+1}: неверное число колонок`);
    const [date,shop,metric,value,sliceId,datasetId,runId,quality]=cells;
    if(!isDate(date)||!isShopNo(shop)||metric!=='qty_orders_delivered'||!/^\d+$/.test(value!))
      throw new DomainError('INVALID_CSV',`Строка ${i+1}: неверная дата, магазин, метрика или значение`);
    if(!Number.isSafeInteger(Number(value)))throw new DomainError('INVALID_CSV',`Строка ${i+1}: значение вне диапазона`);
    if(datasetId !== '3035' || !/^\d+$/.test(sliceId!) || !runId?.trim()) throw new DomainError('SOURCE_PROFILE_UNSUPPORTED', `Строка ${i+1}: разрешён только подтверждённый dataset 3035 с корректной provenance`);
    const key=`${shop}|${date}`;
    if(keys.has(key))throw new DomainError('INVALID_CSV',`Строка ${i+1}: дублирующая дата`);
    keys.add(key);
    if(!quality)throw new DomainError('INVALID_CSV',`Строка ${i+1}: нет quality_status`);
    items.push({shopNo:shop,date,metric,value:Number(value),unit:'orders',semantics:'PROVISIONAL'});
  }
  return recordImport(db,'dds',source,sha(text),items);
}

export function importSlotCsv(db:Database,text:string,source='operator/slots.csv') {
  if(text.length>2_000_000)throw new DomainError('FILE_TOO_LARGE','CSV слишком большой',413);
  const required='date,shop_no,zone_id,slot_id,couriers_planned,couriers_actual,orders_planned,orders_delivered,orders_on_time';
  const lines=text.replace(/\r?\n$/,'').split(/\r?\n/);
  if(lines.length<2||lines.length>10000||lines[0]!==required)throw new DomainError('INVALID_CSV','Нужен CSV с девятью колонками слотов');
  const digest=sha(text);
  if(db.query('SELECT 1 FROM import_log WHERE source_hash=?').get(digest))return {status:'DUPLICATE',added:0,digest};
  const inputs=[] as any[];
  const keys=new Set<string>();
  for(let i=1;i<lines.length;i++){
    const parts=lines[i]!.split(',');if(parts.length!==9)throw new DomainError('INVALID_CSV',`Строка ${i+1}: число колонок`);
    const [date,shopNo,zoneId,slotId,...fields]=parts;
    if(!isDate(date)||!isShopNo(shopNo))throw new DomainError('INVALID_CSV',`Строка ${i+1}: дата/магазин`);
    const key=[date,shopNo,zoneId,slotId].join('|');
    if(keys.has(key))throw new DomainError('INVALID_CSV',`Строка ${i+1}: дубликат`);keys.add(key);
    const values=fields.map((x,j)=>{if(x==='')return null;if(!/^\d+$/.test(x))throw new DomainError('INVALID_CSV',`Строка ${i+1}: колонка ${j+5}`);return Number(x)});
    inputs.push({date,shopNo,zoneId,slotId,couriersPlanned:values[0],couriersActual:values[1],ordersPlanned:values[2],ordersDelivered:values[3],ordersOnTime:values[4],provenance:'OPERATOR_IMPORT'});
  }
  // Validate all inputs before transactional write; changes must be atomic.
  for(const x of inputs){assertShop(db,x.shopNo);
    if(!(db.query('SELECT 1 FROM zones WHERE id=? AND shop_no=?').get(x.zoneId,x.shopNo))) throw new DomainError('INVALID_ZONE',`Зона ${x.zoneId} не принадлежит ДС`);
    if(!db.query('SELECT 1 FROM slots WHERE id=?').get(x.slotId))throw new DomainError('INVALID_SLOT',`Слот ${x.slotId} не зарегистрирован`);
    ['couriersPlanned','couriersActual','ordersPlanned','ordersDelivered','ordersOnTime'].forEach(k=>whole(x[k],k,true));
    if(x.ordersOnTime!==null && x.ordersDelivered!==null && x.ordersOnTime>x.ordersDelivered)throw new DomainError('INVALID_COUNTS','Вовремя > доставлено');
  }
  db.transaction(()=>{
    for(const input of inputs)saveSlotFact(db,input,'OPERATOR_IMPORT');
    db.query('INSERT INTO import_log(kind,source_hash,source_ref,rows_added,imported_at) VALUES(?,?,?,?,?)').run('slots',digest,source,inputs.length,new Date().toISOString());
  })();
  return {status:'IMPORTED',added:inputs.length,digest};
}
