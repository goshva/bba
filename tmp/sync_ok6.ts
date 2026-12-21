import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s),gz=require('zlib').gzipSync(raw),hash=Bun.SHA256.hash(raw,'hex');
const res=await fetch('http://127.0.0.1:8106/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
const txt=await res.text();console.log('sync',res.status,txt.slice(0,80));
const sh=await (await fetch('http://127.0.0.1:8106/api/shops',{headers:{'Cookie':'sid=abc'}})).json();
console.log('shops ok',sh.ok,'count',sh.shops?.length);
const home=await (await fetch('http://127.0.0.1:8106/',{headers:{'Cookie':'sid=abc'}})).text();
console.log('home:',home.includes('Доставка в вечерний пик')?'ДОСТАВКА (данные!)':'Копия базы (пусто)');
