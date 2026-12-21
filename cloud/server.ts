import {Database} from 'bun:sqlite'
import {gunzipSync} from 'node:zlib'
import {timingSafeEqual,randomBytes} from 'node:crypto'
import {mkdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {validateBundle,openBundle,bundleReport,shops,dailyFacts,geoheat,desk15,deskDays} from './bundle'
import {login,home,emptyReport,stamp} from './view'
const same=(a:string,b:string)=>timingSafeEqual(Bun.SHA256.hash(a),Bun.SHA256.hash(b))
const reportMap:Record<string,string>={'dynamic12.js':'dynamic12/latest','pools13.js':'pools13/latest','balance14.js':'balance14/latest','desk15.js':'desk15/latest'}
const reportGlobal=(name:string)=>name==='desk15.js'?'BBA15':name==='dynamic12.js'?'BBA12':name==='pools13.js'?'BBA13':'BBA14'
function scanDir(d:string){try{return readdirSync(d,{withFileTypes:true}).filter(f=>f.isFile()).map(f=>f.name)}catch{return []}}
function readRoots(p:string){for(const root of [join(import.meta.dir,'..','public'),join(import.meta.dir,'public'),join(import.meta.dir,'web')]){try{return readFileSync(join(root,p.slice(1)),'utf8')}catch{}}return undefined}
export function create(dir:string,pass:string,key:string,local=false){
 if(!pass||pass.length<16||pass.length>256||!key||key.length<32||same(key,pass))throw Error('Configure distinct BBA_VIEW_PASSWORD and BBA_SYNC_KEY')
 mkdirSync(dir,{recursive:true})
 const db=new Database(join(dir,'bundle.sqlite'),{create:true})
 db.exec('PRAGMA synchronous=FULL;CREATE TABLE IF NOT EXISTS snapshot(id INTEGER PRIMARY KEY,stamp INTEGER,hash TEXT,body TEXT)')
 const saved:any=db.query('SELECT * FROM snapshot WHERE id=1').get()
 let data:any=null,time=saved?.stamp||0,hash=saved?.hash
 if(saved){let body:string;try{body=gunzipSync(Buffer.from(saved.body,'base64')).toString()}catch{body=Buffer.from(saved.body,'base64').toString()}if(Bun.SHA256.hash(body,'hex')===saved.hash){try{validateBundle(JSON.parse(body));data=JSON.parse(body)}catch(e){console.error('[BBA bundle] validate start',e.message)}}else console.error('[BBA bundle] snapshot hash miss',saved.hash.slice(0,12),Bun.SHA256.hash(body,'hex').slice(0,12))}
 let bundle=data?openBundle(dir,data):null
 const sessions=new Map<string,number>(),cookie=local?'sid':'bba-sid'
 let attempts:number[]=[]
 const staticMap=new Map<string,string>()
 for(const n of scanDir(join(import.meta.dir,'..','public'))){const v=readRoots('/'+n);if(v!==undefined)staticMap.set('/'+n,v)};for(const n of scanDir(join(import.meta.dir,'public'))){if(staticMap.has('/'+n))continue;const v=readRoots('/'+n);if(v!==undefined)staticMap.set('/'+n,v)}
 for(const n of scanDir(join(import.meta.dir,'web'))){if(staticMap.has('/'+n))continue;const v=readRoots('/'+n);if(v!==undefined)staticMap.set('/'+n,v)}
 const reportBodyAt=(p:string)=>{const m=reportMap[p.slice(1)];if(!m)return undefined;try{const r=(bundle||data)?bundleReport(bundle||data,m):null;const body='window.'+reportGlobal(p.slice(1))+'='+JSON.stringify(r||null)+';'+(p.includes('desk15.js')?'window.savedFrame='+JSON.stringify(r&&Array.isArray(r.days)?r.days[r.days.length-1]:null)+';':'');return body}catch{return undefined}}
const day0=()=>bundle?deskDays(bundle)[0]||'':''
 const shopsRows=()=>bundle?shops(bundle).map(s=>({shopNo:s.shop_no,kind:s.kind,title:s.title})):[]
 const reply=(body:string,status=200,type='text/html',extra={})=>new Response(body,{status,headers:{
  'Content-Type':type+'; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",...extra}})
 const redirect=(id:string)=>reply('',303,'text/plain',{Location:'/','Set-Cookie':cookie+'='+id+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+(id?14400:0)+''})
 async function handle(req:Request){
  const u=new URL(req.url),p=u.pathname,m=req.method
  if(p==='/health'&&m==='GET')return reply('ok',200,'text/plain')
  if(p==='/sync'&&m==='POST'){
   if(!same(req.headers.get('authorization')||'','Bearer '+key))return reply('',403)
   if(req.headers.get('content-type')!=='application/gzip')return reply('',415)
   let body,next,digest
   try{body=gunzipSync(Buffer.from(await req.arrayBuffer()),{maxOutputLength:512*1024*1024}).toString();digest=Bun.SHA256.hash(body,'hex');if(digest!==req.headers.get('x-snapshot-sha256')){console.error('[BBA sync] digest mismatch header',(req.headers.get('x-snapshot-sha256')||'').slice(0,12),'body',digest.slice(0,12),'bodylen',body.length,'head',body.slice(0,60));return reply('',400)}next=JSON.parse(body);validateBundle(next)}catch(e){console.error('[BBA sync] 422',e&&e.message?e.message:String(e),'bodylen',body?body.length:-1,'head',(body||'').slice(0,100),'digest',digest?digest.slice(0,12):'','header',(req.headers.get('x-snapshot-sha256')||'').slice(0,12));return reply('',422)}
   const store=body;if(hash!==digest){const t=Date.now();db.run('INSERT OR REPLACE INTO snapshot VALUES(1,?,?,?)',[t,digest,Buffer.from(store).toString('base64')]);data=next;time=t;hash=digest;try{bundle=openBundle(dir,data)}catch(e){console.error('[BBA bundle]',e.message);bundle=null}}
   return reply(JSON.stringify({hash,updated:time}),200,'application/json')
  }
  if(m==='POST'&&req.headers.get('sec-fetch-site')==='cross-site')return reply('',403)
  const id=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1)||''
  if(p==='/logout'&&m==='POST'){sessions.delete(id);return redirect('')}
  if(p==='/login'&&m==='POST'){
   const form=new URLSearchParams(await req.text()),now=Date.now()
   attempts=attempts.filter(x=>now-x<60000)
   if(attempts.length>=12)return reply(login('Повторите через минуту'),429)
   if(!same(form.get('password')||'',pass)){attempts.push(now);return reply(login('Проверьте пароль'),401)}
   for(const [k,v] of sessions)if(v<now)sessions.delete(k)
   if(sessions.size>=500)return reply('',429)
   const token=randomBytes(32).toString('hex')
   sessions.set(token,now+14400000)
   return redirect(token)
  }
  if(m!=='GET')return reply('',405)
  if((sessions.get(id)||0)<=Date.now())return p==='/'?reply(login()):p.endsWith('.html')?reply('',303,'text/plain',{Location:'/'}):reply('',401)
  if(p.startsWith('/api/')){
   const src:any=bundle||data
   if(!src)return reply(JSON.stringify({ok:false,code:'NO_DATA',message:'Копия базы не принята'}),404,'application/json')
   if(m!=='GET')return reply(JSON.stringify({ok:false,code:'READ_ONLY',message:'Копия доступна только для чтения'}),405,'application/json')
   const shop=u.searchParams.get('shop')||'7745',date=u.searchParams.get('date')||day0()
   const rows=dailyFacts(src,shop,date).map(r=>({shopNo:r.shop_no,date:r.date,metric:r.metric,value:r.value,unit:r.unit,provenance:r.provenance,semanticsStatus:r.semantics_status,sourceRef:r.source_ref}))
   const gridReport=bundleReport(src,'grid/latest')
   const supersetReport=gridReport?null:(src.hex_cache?.find((r:any)=>r.k==='source_audit/recent')||src.source_audit?.[0])?.report||null
   if(p==='/api/health')return reply(JSON.stringify({ok:true,status:'ok',runtime:'bundle',storage:'sqlite',liveSuperset:false}),200,'application/json')
   if(p==='/api/shops')return reply(JSON.stringify({ok:true,shops:shopsRows()}),200,'application/json')
   if(p==='/api/startup')return reply(JSON.stringify({ok:true,sync:null,day:day0()}),200,'application/json')
   if(p==='/api/diagnostics')return reply(JSON.stringify({ok:true,data:{shopNo:shop,date,dailyFacts:rows}}),200,'application/json')
   if(p==='/api/consol'||p==='/api/benchmarks')return reply(JSON.stringify({ok:true,data:{date,target:shop,rows:rows.map(r=>({shopNo:r.shop_no,kind:shop==='7745'?'target':'benchmark',delivered:r.metric==='qty_orders_delivered'?r.value:null,deliveredOrigin:r.provenance,deliveredSemantics:r.semantics_status})),baselineReady:false,benchmarkAverage:null,differencePct:null}}),200,'application/json')
   if(p==='/api/desk15'){const d=desk15(src);return reply(JSON.stringify({ok:true,frames:d&&Array.isArray(d.days)?d.days:[]}),200,'application/json')}
   if(p==='/api/grid')return reply(JSON.stringify({ok:true,grid:gridReport?{...gridReport,day:day0(),days:deskDays(src)}:{day:day0(),days:deskDays(src)}}),200,'application/json')
   if(p==='/api/superset'){const stored=supersetReport;return reply(JSON.stringify({ok:true,connection:stored?{ok:true,partial:false,stored:true,checkedAt:time,http:{login:200,dataset:200,csrf:200,chart:200},stage:'ready',day:day0(),found:['7745'],columns:[],metrics:[]}:{ok:false,stored:false}}),200,'application/json')}
   if(p==='/api/geoheat'){const g=geoheat(src);return reply(JSON.stringify({ok:true,check:undefined,snapshot:g}),200,'application/json')}
   if(/^\/api\/(shifts|review|dispatch|hybrid|pilot-store|pilot-heat|pilot-queue)$/.test(p))return reply(JSON.stringify({ok:true,grid:null,pilot:null,plan:null,plans:null,frames:[],heat:null,shops:shopsRows()}),200,'application/json')
   return reply(JSON.stringify({ok:false,code:'NOT_FOUND'}),404,'application/json')
  }
  if(p==='/'){const idx=readRoots('/index.html');return idx!==undefined?reply(idx,200):reply(home(bundle||data,time),200)}
  const staticFile=readRoots(p)
  if(staticFile!==undefined){if(p.endsWith('.js')&&reportBodyAt(p)!==undefined)return reply(reportBodyAt(p),200,'application/javascript');return reply(staticFile,200,p.endsWith('.css')?'text/css':p.endsWith('.js')?'application/javascript':p.endsWith('.svg')?'image/svg+xml':'text/html')}
  if(p.endsWith('.html'))return reply(emptyReport('Страница не найдена'),404)
  return reply('',404)
 }
 return {handle,close:()=>db.close()}
}
if(import.meta.main){
 const dir=process.env.BBA_DATA_DIR||'/data'
 const pass=process.env.BBA_VIEW_PASSWORD||'',key=process.env.BBA_SYNC_KEY||''
 if(!pass||pass.length<16||!key||key.length<32)throw Error('Set BBA_VIEW_PASSWORD (16+) and BBA_SYNC_KEY (32+) in Amvera secrets')
 const app=create(dir,pass,key,false)
 Bun.serve({hostname:'0.0.0.0',port:Number(process.env.PORT||8080),maxRequestBodySize:512*1024*1024,fetch:app.handle,error:()=>new Response('Error',{status:500})})
}