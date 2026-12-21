import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s),gz=require('zlib').gzipSync(raw),hash=Bun.SHA256.hash(raw,'hex');
const res=await fetch('http://127.0.0.1:8100/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
console.log('sync',res.status);
const home=await (await fetch('http://127.0.0.1:8100/',{headers:{'Cookie':'sid=abc'}})).text();
console.log('home has',home.includes('Доставка в вечерний пик')?'ДОСТАВКА':'Копия базы');
const shops=await (await fetch('http://127.0.0.1:8100/api/shops',{headers:{'Cookie':'sid=abc'}})).json();
console.log('shops ok',shops.ok,'count',shops.shops?.length);
