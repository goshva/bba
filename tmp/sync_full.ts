import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite');
const raw=JSON.stringify(s);
const gz=require('zlib').gzipSync(raw);
const hash=Bun.SHA256.hash(raw,'hex');
const res=await fetch('http://127.0.0.1:8099/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
console.log('sync',res.status);
// после sync: читаем bundle.sqlite в этом же процессе? сервер обрабатывает в своём. проверяем файл после ответа:
const {Database}=require('bun:sqlite');
const db=new Database('tmp/cloud-env/bundle.sqlite',{readonly:true});
console.log('bundle after sync: hex rows',db.query('SELECT count(*) c FROM hex_cache').get().c,'snapshot body len',db.query('SELECT length(body) l FROM snapshot WHERE id=1').get()?.l);
