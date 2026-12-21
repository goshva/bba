import {readFileSync} from 'node:fs';
const raw=readFileSync('tmp/cloud-env/bundle.json.gz');
// пробую оба: (1) gzip-буфер как есть, хэш от bun-строки hex; (2) хэш от gzipSync(JSON) из pack
import {snapshot} from './publisher/pack';
const s=snapshot('data/bba.sqlite');
const json=JSON.stringify(s);
const gz2=require('zlib').gzipSync(json);
const hash2=Bun.SHA256.hash(json,'hex');
const res2=await fetch('http://127.0.0.1:8095/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash2},body:gz2});
console.log('raw gz2 hash',hash2,'len',gz2.length,'->',res2.status,await res2.text().slice(0,120));
