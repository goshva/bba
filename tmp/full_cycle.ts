import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s),gz=require('zlib').gzipSync(raw),hash=Bun.SHA256.hash(raw,'hex');
const res=await fetch('http://127.0.0.1:8108/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
console.log('sync',res.status);
const [sh,home,startup,diag] = await Promise.all([
  (await fetch('http://127.0.0.1:8108/api/shops',{headers:{'Cookie':'sid=abc'}})).json(),
  (await fetch('http://127.0.0.1:8108/',{headers:{'Cookie':'sid=abc'}})).text(),
  (await fetch('http://127.0.0.1:8108/api/startup',{headers:{'Cookie':'sid=abc'}})).json(),
  (await fetch('http://127.0.0.1:8108/api/diagnostics?shop=7745&date=2026-12-20',{headers:{'Cookie':'sid=abc'}})).json()
]);
console.log('shops ok',sh.ok,'count',sh.shops?.length);
console.log('home tag:',home.includes('Доставка в вечерний пик')?'ДОСТАВКА (данные!)':'Копия базы (пусто)');
console.log('startup day',startup.day,'ok',startup.ok);
console.log('diag ok',diag.ok,'facts',diag.data?.dailyFacts?.length);
const desk=await (await fetch('http://127.0.0.1:8108/desk15.js',{headers:{'Cookie':'sid=abc'}})).text();
console.log('desk15.js first 50:',desk.slice(0,50));
