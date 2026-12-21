import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s),gz=require('zlib').gzipSync(raw),hash=Bun.SHA256.hash(raw,'hex');
const syncRes=await fetch('http://127.0.0.1:8122/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
console.log('sync',syncRes.status);
const j='';
let ok=false;try{const sh=await (await fetch('http://127.0.0.1:8122/api/shops',{headers:{'Cookie':j}})).json();console.log('shops ok',sh.ok,'n',sh.shops?.length);ok=sh.ok;}catch(e){console.log('shops ERR',e.message)}
const home=await (await fetch('http://127.0.0.1:8122/',{headers:{'Cookie':j}})).text();
console.log('home:',home.includes('Доставка в вечерний пик')?'ДОСТАВКА (данные)':'Копия базы (пусто)');
const desk=await (await fetch('http://127.0.0.1:8122/desk15.js',{headers:{'Cookie':j}})).text();
console.log('desk15.js',desk.slice(0,45),'len',desk.length);
try{const dg=await (await fetch('http://127.0.0.1:8122/api/diagnostics?shop=7745&date=2026-12-20',{headers:{'Cookie':j}})).json();console.log('diag ok',dg.ok,'facts',dg.data?.dailyFacts?.length);}catch(e){}
