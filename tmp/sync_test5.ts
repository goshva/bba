import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite');
const json=JSON.stringify(s);
const gz=require('zlib').gzipSync(json);
const hash=Bun.SHA256.hash(json,'hex');
const res=await fetch('http://127.0.0.1:8095/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
const txt=await res.text();
console.log('->',res.status,txt.slice(0,200));
