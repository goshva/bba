import {snapshot,publish} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s);
const r=await publish('http://127.0.0.1:8217','o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y',raw);
console.log('publish',r.hash.slice(0,16),'updated',r.updated>0);
const fs=require('fs');const sid=(fs.readFileSync('tmp/cl17.jar','utf8').match(/bba-sid=([^;]+)/)||[])[1]||'console.log';
