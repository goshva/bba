import {readFileSync} from 'node:fs';
const gz=readFileSync('tmp/cloud-env/bundle.json.gz');
const hash=Bun.SHA256.hash(gz.toString(),'hex');
const res=await fetch('http://127.0.0.1:8095/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
const txt=await res.text();
console.log('POST status',res.status,txt.slice(0,300));
