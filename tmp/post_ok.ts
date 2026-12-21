import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s),gz=require('zlib').gzipSync(raw),hash=Bun.SHA256.hash(raw,'hex');
const res=await fetch('http://127.0.0.1:8123/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
console.log('sync',res.status);
const fs=require('fs');const jar=fs.readFileSync('tmp/cs.jar','utf8');const sid=(jar.match(/sid=([^;]+)/)||[])[1]||'';
const j='sid='+sid;
try{const sh=await (await fetch('http://127.0.0.1:8123/api/shops',{headers:{'Cookie':j}})).json();console.log('shops ok',sh.ok,'n',sh.shops?.length,'first',sh.shops?.[0]?.shopNo);}catch(e){console.log('shops ERR',e.message)}
const home=await (await fetch('http://127.0.0.1:8123/',{headers:{'Cookie':j}})).text();
console.log('home:',home.includes('Доставка в вечерний пик')?'ДОСТАВКА (данные!)':'Копия базы (пусто)');
const desk=await (await fetch('http://127.0.0.1:8123/desk15.js',{headers:{'Cookie':j}})).text();console.log('desk15 head',desk.slice(0,50));
const dg=await (await fetch('http://127.0.0.1:8123/api/diagnostics?shop=7745&date=2026-12-20',{headers:{'Cookie':j}})).json();console.log('diag ok',dg.ok,'facts',dg.data?.dailyFacts?.length);
