import { resolve, extname } from 'node:path';
import { readFile } from 'node:fs/promises';
import { openDatabase } from './db';
import { seedDemo } from './seed';
import { DomainError, listShops, listZones, saveZone, diagnostics, benchmarkComparison, saveSlotFact, importDarkStore, importDdsCsv, importSlotCsv } from './domain';

const db = openDatabase();
const total = (db.query('SELECT COUNT(*) AS n FROM shops').get() as {n:number}).n;
if(total===0) seedDemo(db);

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
      if(req.method==='GET' && pathname==='/api/health')return json({ok:true,status:'ok',runtime:'bun',storage:'sqlite',liveSuperset:false});
      if(req.method==='GET' && pathname==='/api/shops')return json({ok:true,shops:listShops(db)});
      if(req.method==='GET' && pathname==='/api/diagnostics'){
        const shop=url.searchParams.get('shop')??'7745', date=url.searchParams.get('date')??new Date(Date.now()-86400_000).toISOString().slice(0,10);
        return json({ok:true,data:diagnostics(db,shop,date)});
      }
      if(req.method==='GET' && pathname==='/api/benchmarks'){
        const shop=url.searchParams.get('shop')??'7745', date=url.searchParams.get('date')??new Date(Date.now()-86400_000).toISOString().slice(0,10);
        return json({ok:true,data:benchmarkComparison(db,shop,date)});
      }
      if(req.method==='GET' && pathname==='/api/zones')return json({ok:true,zones:listZones(db,url.searchParams.get('shop')??'7745')});
      if(req.method==='PUT' && pathname==='/api/zone')return json({ok:true,zone:saveZone(db,await body(req))});
      if(req.method==='PUT' && pathname==='/api/slot')return json({ok:true,result:saveSlotFact(db,await body(req))});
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
    if(!['index.html','app.js','style.css'].includes(path))return new Response('Not found',{status:404});
    const bytes=await readFile(resolve(WEB_ROOT,path));
    return new Response(bytes,{headers:{...headers,'Content-Type':contentTypes[extname(path)]??'application/octet-stream'}});
  }catch(e){return fail(e)}
}

if(import.meta.main){
  if(!Number.isSafeInteger(PORT)||PORT<1||PORT>65535)throw new Error('PORT invalid');
  Bun.serve({hostname:HOST,port:PORT,fetch:app});
  console.log(`[BBA] http://${HOST}:${PORT} | bun:sqlite | LOCAL ONLY | DEMO data explicitly tagged`);
}
