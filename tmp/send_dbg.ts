import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s),gz=require('zlib').gzipSync(raw),hash=Bun.SHA256.hash(raw,'hex');
console.log('sending hash',hash.slice(0,16),'raw',raw.length,'gz',gz.length);
const res=await fetch('http://127.0.0.1:8131/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
const txt=await res.text();
console.log('sync',res.status,txt.slice(0,120));
