import {pilotHeat} from './pilot-heat';
import {pilotState,startPilotSync,resumePilotSync} from './pilot-sync';
import {start15,liveReport} from './live15';
import {dispatch} from './dispatch';
import {review} from './review';
import {schedule} from './shifts';
import {readSlots} from './slot-grid';
import {queueFrames,type Input} from './desk15';
import {saved} from './evidence';
import {evidence} from './benchmark';
import { resolve, extname } from 'node:path';
import { readFile } from 'node:fs/promises';
import { openDatabase } from './db';
import { prepareShops } from './seed';
import { syncYesterday } from './daily';
import {runAudit,readAudit} from './audit';
import {runSpatial,readSpatial} from './spatial';
import {readGrid,grid,summary,gridDays} from './grid';
import {propose} from './microzones';
import {operations} from './operations';
import { readGeoheat, refreshGeoheat } from './geoheat';
import { checkSuperset, yesterday } from './superset';
import { DomainError, listShops, supersetDaily, benchmarkComparison, importDarkStore, importDdsCsv, importSlotCsv } from './domain';

const db = openDatabase();
prepareShops(db);

const WEB_ROOT=resolve(import.meta.dir,'../public');
const contentTypes:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
const PORT=Number(process.env.PORT??'3131');
const HOST=process.env.BBA_HOST || '127.0.0.1';
const headers={ 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'" };
function json(value:unknown,status=200){return Response.json(value,{status,headers});}
function fail(err:unknown){
  if(err instanceof DomainError) return json({ok:false,code:err.code,message:err.message},err.status);
  console.error('[BBA]',err instanceof Error?err.message:String(err));
  return json({ok:false,code:'SERVER_ERROR',message:'Внутренняя ошибка сервиса'},500);
}
async function body(req:Request):Promise<any>{
  const size=Number(req.headers.get('content-length')??0);
  if(size>6_000_000)throw new DomainError('TOO_LARGE','Тело запроса слишком большое',413);
  const raw=await req.text();
  if(raw.length>6_000_000)throw new DomainError('TOO_LARGE','Тело запроса слишком большое',413);
  try {return JSON.parse(raw);}catch{throw new DomainError('INVALID_JSON','Нужен корректный JSON');}
}
function asText(v:any){if(!v || typeof v.text!=='string')throw new DomainError('INVALID_INPUT','Нужно поле text со строкой');return v.text;}

type Check = Awaited<ReturnType<typeof checkSuperset>> & {checkedAt:number,partial?:boolean};
let startup:Promise<Awaited<ReturnType<typeof syncYesterday>> | null> | undefined;
let lastCheck: Check | null=null;
let checking: Promise<Check> | undefined;
let geoRefresh: ReturnType<typeof refreshGeoheat> | undefined;
let geoTime=0;
let auditTask:ReturnType<typeof runAudit>|undefined;
let auditStarted=0;
let spatialTask:ReturnType<typeof runSpatial>|undefined;
let spatialStarted=0;
function refreshMaps(){
  if(!geoRefresh || Date.now()-geoTime>60000){
    geoTime=Date.now();
    geoRefresh=refreshGeoheat(db);
  }
  return geoRefresh;
}
async function connection() {
  if(lastCheck && !lastCheck.partial && Date.now()-lastCheck.checkedAt<60000) return lastCheck;
  checking ??= checkSuperset().then(result=>lastCheck={...result,checkedAt:Date.now()})
    .finally(()=>{checking=undefined});
  return checking;
}

export async function app(req:Request):Promise<Response>{
  const url=new URL(req.url);
  const pathname=url.pathname;
  try{
    if(pathname.startsWith('/api/')){
      if(!['GET','HEAD','OPTIONS'].includes(req.method)) {
        const origin=req.headers.get('origin');
        if(origin && origin !== url.origin) throw new DomainError('CROSS_ORIGIN_DENIED','Изменения разрешены только из локального интерфейса',403);
        if(req.headers.get('sec-fetch-site')==='cross-site') throw new DomainError('CROSS_SITE_DENIED','Cross-site запрос отклонён',403);
        if(req.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new DomainError('JSON_REQUIRED','Нужен application/json',415);
      }
      if(req.method==='GET' && pathname==='/api/startup')return json({ok:true,sync:await startup,day:yesterday()});
      if(pathname==='/api/audit' && req.method==='GET')return json({ok:true,report:readAudit(db)});
      if(pathname==='/api/spatial' && req.method==='GET')return json({ok:true,report:readSpatial(db)});
      if(pathname==='/api/desk15'&&req.method==='GET')return json(liveReport(db));
      if(pathname==='/api/hybrid'&&req.method==='GET'){
        const day=url.searchParams.get('day')??readGrid(db)?.day;
        if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day))return json({ok:false,message:'Проверьте дату'},400);
        const row=db.query("SELECT 1 FROM sqlite_master WHERE name='hex_cache'").get()&&db.query('SELECT payload FROM hex_cache WHERE k=?').get('hybrid-result/'+day) as any;
        return json({ok:true,report:row?JSON.parse(row.payload):null});
      }
      if(pathname==='/api/dispatch'&&req.method==='GET'){
        const day=url.searchParams.get('day')??readGrid(db)?.day;
        if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day))return json({ok:false,message:'Проверьте дату'},400);
        return json({ok:true,report:dispatch(db,day)});
      }
      if(pathname==='/api/review'&&req.method==='GET'){
        const day=url.searchParams.get('day')??readGrid(db)?.day;
        const back=Number(url.searchParams.get('back')??15);
        if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day)||![10,15,20,30].includes(back))return json({ok:false,message:'Проверьте дату и время возврата'},400);
        return json({ok:true,plans:[review(db,day,'sla',back),review(db,day,'average',back)]});
      }
      if(pathname==='/api/shifts'&&req.method==='GET'){
        const param=url.searchParams;
        const day=param.get('day')??readGrid(db)?.day;
        const pool=Number(param.get('pool')??5),back=Number(param.get('back')??15),basis=param.get('basis')??'sla';
        if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day)||![3,4,5].includes(pool)||
          ![10,15,20,30].includes(back)||(basis!=='sla'&&basis!=='average'))return json({ok:false,message:'Проверьте параметры расчёта'},400);
        return json({ok:true,plan:schedule(db,day,pool,back,basis)});
      }
      if((pathname==='/api/pilot-store' && ['GET','POST'].includes(req.method))||(pathname==='/api/pilot-heat' && req.method==='POST')){
        const shop=url.searchParams.get('shop')??'',day=url.searchParams.get('day')??'';
        if(!/^[1-9]\d{0,7}$/.test(shop)||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)
          return json({ok:false,message:'Проверьте номер точки и дату'},400);
        if(pathname==='/api/pilot-heat')return json({ok:true,heat:await pilotHeat(db,shop,day,url.searchParams.get('mode')==='offline'?'offline':'orders')});
        return json({ok:true,...(req.method==='POST'?startPilotSync(db,shop,day):pilotState(db,shop,day))});
      }
      if(pathname==='/api/pilot-queue' && req.method==='GET'){
        const day=url.searchParams.get('day')??'';
        if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return json({ok:false,message:'Неверная дата'},400);
        const orders:Input[]|undefined=saved(db,day,'input15')?.orders;
        const frames=queueFrames(orders??[]);
        return json({ok:true,day,frames});
      }
      if(pathname==='/api/grid' && req.method==='GET'){
        const run=readGrid(db,url.searchParams.get('day')||undefined);
        if(!run)return json({ok:true,grid:null});
        const spatial=readSpatial(db);
        const comparison=spatial?.day===run.day?spatial.rows.find((row:{id:string})=>row.id==='7745'):null;
        const superset=comparison?.online===run.samples.total?.online?comparison?.delivered:null;
        const plan=propose(run);
        return json({ok:true,grid:{...run,areas:grid(run.center),summary:summary(run),superset,plan,
          days:[...new Set([run.day,...gridDays(db)])].sort().reverse(),hex:db.query("SELECT 1 FROM sqlite_master WHERE name='hex_cache'").get()?JSON.parse((db.query('SELECT payload FROM hex_cache WHERE k=?').get('result/'+run.day) as any)?.payload??'null'):null,slotGrid:readSlots(db,run,plan),standalone:plan?null:evidence(db,run),operations:plan?operations(db,run,plan):null}});
      }
      if(pathname==='/api/spatial' && req.method==='POST'){
        if(!spatialTask || Date.now()-spatialStarted>120000){
          spatialStarted=Date.now();
          spatialTask=runSpatial(db);
        }
        return json({ok:true,report:await spatialTask});
      }
      if(pathname==='/api/audit' && req.method==='POST'){
        if(!auditTask || Date.now()-auditStarted>120000){
          auditStarted=Date.now();
          auditTask=runAudit(db);
        }
        return json({ok:true,report:await auditTask});
      }
      if(req.method==='GET' && pathname==='/api/health')return json({ok:true,status:'ok',runtime:'bun',storage:'sqlite',liveSuperset:!!lastCheck?.ok && Date.now()-lastCheck.checkedAt<60000});
      if(pathname==='/api/superset' && ['GET','POST'].includes(req.method)){
        return json({ok:true,connection:req.method==='POST'?await connection():lastCheck});
      }
      if(pathname==='/api/geoheat' && ['GET','POST'].includes(req.method)){
        const check=req.method==='POST'?await refreshMaps():undefined;
        return json({ok:true,check,snapshot:readGeoheat(db)});
      }
      if(req.method==='GET' && pathname==='/api/shops')return json({ok:true,shops:listShops(db)});
      if(req.method==='GET' && pathname==='/api/diagnostics'){
        const shop=url.searchParams.get('shop')??'7745', date=url.searchParams.get('date')??yesterday();
        return json({ok:true,data:supersetDaily(db,shop,date)});
      }
      if(req.method==='GET' && pathname==='/api/consol'){
        const shop=url.searchParams.get('shop')??'7745', date=url.searchParams.get('date')??yesterday();
        return json({ok:true,data:benchmarkComparison(db,shop,date)});
      }
if(req.method==='GET' && pathname==='/api/benchmarks'){
        const shop=url.searchParams.get('shop')??'7745', date=url.searchParams.get('date')??yesterday();
        return json({ok:true,data:benchmarkComparison(db,shop,date)});
      }
      if(req.method==='GET' && pathname==='/api/zones')return json({ok:true,zones:[]});
      if(req.method==='POST' && pathname==='/api/import/darkstore'){
        const v=await body(req);return json({ok:true,result:importDarkStore(db,asText(v),v.source??'darkStore/snapshot.json')});
      }
      if(req.method==='POST' && pathname==='/api/import/dds'){
        const v=await body(req);return json({ok:true,result:importDdsCsv(db,asText(v),v.source??'dds/canonical.csv')});
      }
      if(req.method==='POST' && pathname==='/api/import/slots'){
        const v=await body(req);return json({ok:true,result:importSlotCsv(db,asText(v),v.source??'operator/slots.csv')});
      }
      return json({ok:false,code:'NOT_FOUND'},404);
    }
    if(req.method!=='GET')return json({ok:false,code:'METHOD_NOT_ALLOWED'},405);
    const path=pathname==='/'?'index.html':pathname.replace(/^\//,'');
    if(!['index.html','app.js','geoheat.js','audit.js','grid.js','pilot.js','style.css','hex.js','hex.css','shifts.js','shifts.css','review.js','dispatch.js','hybrid.js','hybrid.css','dynamic.html','dynamic12.js','dynamic.js','pools.html','pools13.js','pools.js','balance.html','balance14.js','balance.js','desk.html','desk15.js','desk.css','consolidated.js','zone-7745.svg','desk.js'].includes(path))return new Response('Not found',{status:404});
    const bytes=await readFile(resolve(WEB_ROOT,path));
    return new Response(bytes,{headers:{...headers,'Content-Type':contentTypes[extname(path)]??'application/octet-stream'}});
  }catch(e){return fail(e)}
}

if(import.meta.main){
  if(!Number.isSafeInteger(PORT)||PORT<1||PORT>65535)throw new Error('PORT invalid');
  Bun.serve({hostname:HOST,port:PORT,fetch:app,idleTimeout:90});
  resumePilotSync(db);
  if(Bun.env.BBA_DESK15!=='off')start15(db);
  startup=syncYesterday(db).then(sync=>{
    if(sync.report) lastCheck={...sync.report,partial:sync.ids.length<5,checkedAt:Date.now()};
    return sync;
  }).catch(()=>null);
  console.log(`[BBA] http://${HOST}:${PORT} | bun:sqlite | LOCAL ONLY | Superset 3035`);
}
