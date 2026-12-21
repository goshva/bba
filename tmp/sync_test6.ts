import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite');
const raw=JSON.stringify(s);
const gz=require('zlib').gzipSync(raw);
const hash=Bun.SHA256.hash(raw,'hex');
const res=await fetch('http://127.0.0.1:8096/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
console.log('sync->',res.status,await res.text().slice(0,120));
