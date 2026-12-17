export const shops = [7745, 6028, 8958, 8471, 9493];
export const diagnostics = ['qty_orders_delivered','qty_orders_declined','qty_not_in_slot_all',
  'share_not_in_slot_all','sum_with_bonuses','sum_without_bonuses','avg_check',
  'avg_collection','avg_delivery','avg_distance','qty_couriers','avg_qty_delivered_per_1_courier'];
const fields = ['shopno','date_supply','date_order','date_supply_until','feature_tt','geo',
  'zone_cluster','in_dark_area','area_tt','order_distance','order_slot','hour_order',
  'hour_delivered','id_courier','date_delivery_start','date_delivered','zone_id','microzone_id',
  'shift_start','shift_end','couriers_planned','couriers_actual','slot_id'];

type Report = {
  ok: boolean;
  stage: string;
  http: Record<string,number>;
  columns: string[];
  metrics: string[];
  tested: string[];
  found: number[];
  day?: string;
  lookup?: 'found'|'no_rows'|'failed';
};

function empty(stage: string): Report {
  return {ok:false,stage,http:{},columns:[],metrics:[],tested:[],found:[]};
}

// darkStoreBB superset-core.js: one date_supply day. DDS source-profile: integer shopno.
export function yesterday(now=Date.now()){
  return new Date(now+3*3600000-86400000).toISOString().slice(0,10);
}
export function query(day:string, metrics:unknown[], shops:number[]) {
  const range = 'DATETIME("' + day + '") : DATEADD(DATETIME("' + day + '"), +1, day)';
  return {
    datasource:{id:3035,type:'table'},force:false,result_format:'json',result_type:'full',
    queries:[{
      time_range:range,granularity:'date_supply',columns:['shopno'],metrics,row_limit:shops.length,
      filters:[{col:'shopno',op:'IN',val:shops},{col:'date_supply',op:'TEMPORAL_RANGE',val:range}],
    }],
  };
}

type Env = Record<string,string|undefined>;
type Transport = (url:URL, init:RequestInit)=>Promise<Response>;

type DailyRequest={day:string,ids:number[],save:(rows:Record<string,unknown>[])=>void};
export type AuditChart=(dataset:any,chart:(stage:string,body:unknown)=>Promise<any>,day:string,spatialCatalog:(id?:5431|7802|1659|6845)=>Promise<any>)=>Promise<void>;
export async function probe(env:Env, send:Transport=fetch, verify8471=false,daily?:DailyRequest,audit?:AuditChart):Promise<Report> {
  const report = empty('config');
  const {SUPERSET_URL:base,SUPERSET_USERNAME:username,SUPERSET_PASSWORD:password,
    SUPERSET_PROVIDER:provider='db',SUPERSET_ACCESS_TOKEN:jwt}=env;
  if (!base || !(jwt || (username && password))) return report;
  try {
    const url = new URL(base);
    if (url.protocol!=='https:' || url.username || url.password) return report;
    // DDS SupersetClient / SqlLabClient. Keep all auth state within this probe.
    const headers = new Headers({'Accept':'application/json','Content-Type':'application/json'});
    async function request(stage:string,path:string,body?:unknown) {
      report.stage=stage;
      const response=await send(new URL(path,url),{
        method:body?'POST':'GET',headers:new Headers(headers),redirect:'manual',
        body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000),
      });
      report.http[stage]=response.status;
      if(!response.ok) throw new Error();
      const session=response.headers.getSetCookie().map(s=>s.split(';')[0]).find(s=>s.startsWith('session='));
      if(session) headers.set('Cookie',session);
      return await response.json() as any;
    }
    const token=jwt || (await request('login','/api/v1/security/login',{username,password,provider,refresh:true}))?.access_token;
    if(typeof token!=='string' || !token) return report;
    headers.set('Authorization','Bearer '+token);
    const dataset=(await request('dataset','/api/v1/dataset/3035'))?.result;
    if(dataset?.id!==3035 || !Array.isArray(dataset.columns) || !Array.isArray(dataset.metrics)) return report;
    report.columns=fields.filter(name=>dataset.columns.some((c:any)=>c?.column_name===name));
    report.metrics=diagnostics.filter(name=>dataset.metrics.some((m:any)=>m?.metric_name===name));
    report.stage='schema';
    const metrics=report.metrics;
    if(!['shopno','date_supply'].every(c=>report.columns.includes(c)) || !metrics.length) return report;
    const csrf=(await request('csrf','/api/v1/security/csrf_token/'))?.result;
    if(typeof csrf!=='string' || !csrf) return report;
    headers.set('X-CSRFToken',csrf);
    headers.set('Referer',url.origin+'/');
    report.day=daily?.day??yesterday();
    if(audit){
      await audit(dataset,(stage,body)=>request(stage,'/api/v1/chart/data',body),report.day,
        (id=5431)=>request('dataset'+id,'/api/v1/dataset/'+id));
      report.ok=true;
      report.stage='ready';
      return report;
    }
    const ids=daily?.ids??shops;
    if(!ids.length || ids.some(id=>!shops.includes(id))) return report;
    const result=(await request('chart','/api/v1/chart/data',query(report.day,metrics,ids)))?.result?.[0];
    const rows=result?.data;
    if(result?.error || (result?.status && result.status!=='success') || !Array.isArray(rows)
        || new Set(rows.map(r=>Number(r.shopno))).size!==rows.length || rows.length>ids.length || rows.some(r=>!ids.includes(Number(r?.shopno)) || metrics.some(m=>!Object.hasOwn(r,m)))) return report;
    report.found=ids.filter(id=>rows.some(r=>Number(r.shopno)===id));
    if(rows.length) report.tested=metrics;
    if(daily){
      report.stage='storage';
      daily.save(rows);
    }
    report.ok=true;
    // DDS benchmark lookup: only shopno, at most one row, no order details.
    if(verify8471 && !report.found.includes(8471)){
      report.lookup='failed';
      const lookup=await request('lookup8471','/api/v1/chart/data',{
        datasource:{id:3035,type:'table'},result_format:'json',result_type:'full',
        queries:[{columns:['shopno'],filters:[{col:'shopno',op:'IN',val:[8471]}],row_limit:1}],
      });
      const entry=lookup?.result?.[0];
      if(!entry?.error && Array.isArray(entry?.data)){
        if(!entry.data.length) report.lookup='no_rows';
        else if(Number(entry.data[0]?.shopno)===8471) report.lookup='found';
      }
    }
    report.stage='ready';
  } catch {
    // Never propagate request headers, remote bodies, URLs or exception text.
  }
  return report;
}

export function checkSuperset() {
  return probe(Bun.env);
}

if(import.meta.main) {
  const report=await probe(Bun.env,fetch,Bun.argv.includes('--verify-8471'));
  console.log(JSON.stringify(report));
  if(!report.ok || report.lookup==='failed') process.exitCode=1;
}
