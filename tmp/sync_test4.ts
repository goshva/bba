import {readFileSync} from 'node:fs';
import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite');
const json=JSON.stringify(s);
const gz=require('zlib').gzipSync(json);
const hash=Bun.SHA256.hash(json,'hex');
const res=await fetch('http://127.0.0.1:8095/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
console.log('PREVIEW hash',hash.slice(0,12),'gz',gz.length,'->',res.status,await res.text().slice(0,160));
