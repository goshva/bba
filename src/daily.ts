import type { Database } from 'bun:sqlite';
import { diagnostics, shops, probe, yesterday } from './superset';

const units:Record<string,string>={
  qty_orders_delivered:'заказов',qty_orders_declined:'заказов',qty_not_in_slot_all:'заказов',
  share_not_in_slot_all:'%',sum_with_bonuses:'₽',sum_without_bonuses:'₽',avg_check:'₽',
  qty_couriers:'чел.',avg_qty_delivered_per_1_courier:'заказов/чел.'
};

export async function syncYesterday(db:Database, fetchDaily=probe, day=yesterday()){
  const local=db.query("SELECT metric FROM daily_observations WHERE shop_no=? AND date=? AND provenance='SUPERSET_3035'");
  function incomplete(){
    return shops.filter(id=>{
      const saved=new Set((local.all(String(id),day) as {metric:string}[]).map(r=>r.metric));
      return diagnostics.some(m=>!saved.has(m));
    });
  }
  const ids=incomplete();
  let added=0;
  if(!ids.length) return {day,ids,added,missing:[],report:null};
  const insert=db.query(`INSERT INTO daily_observations
    (shop_no,date,metric,value,unit,provenance,semantics_status,source_ref,source_hash,imported_at)
    VALUES(?,?,?,?,?,'SUPERSET_3035',?,'superset:3035',?,?)
    ON CONFLICT(shop_no,date,metric,source_ref) DO NOTHING`);
  const save=db.transaction((rows:Record<string,unknown>[])=>{
    let count=0;
    const now=new Date().toISOString();
    for(const row of rows){
      const shop=String(row.shopno);
      const hash=new Bun.CryptoHasher('sha256').update(JSON.stringify([day,row])).digest('hex');
      for(const metric of diagnostics){
        const raw=row[metric];
        if(typeof raw!=='number' && !(typeof raw==='string' && /^\d+(\.\d+)?$/.test(raw))) continue;
        const value=Number(raw);
        if(!Number.isFinite(value)||value<0||(metric.startsWith('qty_')&&!Number.isSafeInteger(value))) continue;
        const share=metric==='share_not_in_slot_all';
        if(share && value>1) continue;
        count+=insert.run(shop,day,metric,share?100*value:value,units[metric]??'ед. источника',
          share?'PROXY':'PROVISIONAL',hash,now).changes;
      }
    }
    return count;
  });
  const report=await fetchDaily(Bun.env,fetch,false,{ids,day,save:rows=>{added=save(rows)}});
  return {day,ids,added,missing:incomplete(),report};
}
