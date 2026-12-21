import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s);
const gz=require('zlib').gzipSync(raw);
const r=await fetch('http://127.0.0.1:8166/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':Bun.SHA256.hash(raw,'hex')},body:gz});
console.log('sync',r.status,await r.text().slice(0,80));
