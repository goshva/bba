import {Database} from 'bun:sqlite'
import {gunzipSync} from 'node:zlib'
import {timingSafeEqual,randomBytes} from 'node:crypto'
import {mkdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {validate,files} from './validate'
import {login,home,stamp} from './view'
const same=(a:string,b:string)=>timingSafeEqual(Bun.SHA256.hash(a),Bun.SHA256.hash(b))
export function create(dir:string,pass:string,key:string,local=false){
 if(!pass||pass.length<16||pass.length>256||!key||key.length<32||same(key,pass))throw Error('Configure distinct BBA_VIEW_PASSWORD and BBA_SYNC_KEY')
 mkdirSync(dir,{recursive:true})
 const db=new Database(join(dir,'showcase.sqlite'),{create:true})
 db.exec('PRAGMA synchronous=FULL;CREATE TABLE IF NOT EXISTS snapshot(id INTEGER PRIMARY KEY,stamp INTEGER,hash TEXT,body TEXT)')
 const saved:any=db.query('SELECT * FROM snapshot WHERE id=1').get()
 let data=saved?validate(JSON.parse(saved.body)):null,time=saved?.stamp||0,hash=saved?.hash
 const sessions=new Map<string,number>(),cookie=local?'sid':'__Host-bba'
 let attempts:number[]=[]
 const assets=new Map(['dynamic','balance','pools','desk'].flatMap(x=>[x+'.html',x+'.js']).concat('desk.css').map(n=>['/'+n,readFileSync(join(import.meta.dir,'web',n),'utf8')]))
 const reply=(body:string,status=200,type='text/html',extra={})=>new Response(body,{status,headers:{
 'Content-Type':type+'; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",...extra}})
 const redirect=(id:string)=>reply('',303,'text/plain',{Location:'/','Set-Cookie':cookie+'='+id+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+(id?14400:0)+(local?'':'; Secure')})
 async function handle(req:Request){
  const u=new URL(req.url),p=u.pathname,m=req.method
  if(p==='/health'&&m==='GET')return reply('ok',200,'text/plain')
  if(p==='/sync'&&m==='POST'){
   if(!same(req.headers.get('authorization')||'','Bearer '+key))return reply('',403)
   if(req.headers.get('content-type')!=='application/gzip')return reply('',415)
   let body,next,digest
   try{
    body=gunzipSync(Buffer.from(await req.arrayBuffer()),{maxOutputLength:12*1024*1024}).toString()
    digest=Bun.SHA256.hash(body,'hex')
    if(digest!==req.headers.get('x-snapshot-sha256'))return reply('',400)
    next=validate(JSON.parse(body))
   }catch{return reply('',422)}
   if(hash!==digest){
    const t=Date.now()
    db.run('INSERT OR REPLACE INTO snapshot VALUES(1,?,?,?)',[t,digest,body])
    data=next;time=t;hash=digest
   }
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
  if(p==='/')return reply(home(data,time))
  if(!data)return reply('',404)
  const i=files.findIndex(x=>p==='/'+x+'.js')
  if(i>=0)return reply('window.BBA'+(12+i)+'='+JSON.stringify(data[files[i]])+';'+(i===3?'window.savedFrame='+JSON.stringify(data.last)+';':''),200,'application/javascript')
  if(assets.has(p))return reply(assets.get(p)!.replace('{{sync}}',stamp(time)),200,p.endsWith('.css')?'text/css':p.endsWith('.js')?'application/javascript':'text/html')
  return reply('',404)
 }
 return {handle,close:()=>db.close()}
}
if(import.meta.main){
 const app=create('/data',Bun.env.BBA_VIEW_PASSWORD!,Bun.env.BBA_SYNC_KEY!)
 Bun.serve({hostname:'0.0.0.0',port:8080,maxRequestBodySize:2*1024*1024,fetch:app.handle,error:()=>new Response('Error',{status:500})})
}
