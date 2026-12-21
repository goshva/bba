import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s),gz=require('zlib').gzipSync(raw),hash=Bun.SHA256.hash(raw,'hex');
const res=await fetch('http://127.0.0.1:8109/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
console.log('sync',res.status);
const j=new Set();for(const c of require('fs').readFileSync('tmp/cf.jar','utf8').split('\n')){const m=c.match(/([^=]+)=([^;]+)/);if(m)j.add(m[1]);}
const jar=[...j].map(k=>k+'='+require('fs').readFileSync('tmp/cf.jar','utf8').match(new RegExp(k+'=([^;]+)'))?.[1]).join('; ');
const sh=await (await fetch('http://127.0.0.1:8109/api/shops',{headers:{'Cookie':jar}})).json();
console.log('shops ok',sh.ok,'count',sh.shops?.length);
const home=await (await fetch('http://127.0.0.1:8109/',{headers:{'Cookie':jar}})).text();
console.log('home:',home.includes('Доставка в вечерний пик')?'ДОСТАВКА (данные!)':'Копия базы (пусто)');
const st=await (await fetch('http://127.0.0.1:8109/api/startup',{headers:{'Cookie':jar}})).json();
console.log('startup day',st.day,'ok',st.ok);
const dg=await (await fetch('http://127.0.0.1:8109/api/diagnostics?shop=7745&date=2026-12-20',{headers:{'Cookie':jar}})).json();
console.log('diag ok',dg.ok,'facts',dg.data?.dailyFacts?.length);
const desk=await (await fetch('http://127.0.0.1:8109/desk15.js',{headers:{'Cookie':jar}})).text();
console.log('desk15.js head',desk.slice(0,40));
