import {snapshot,publish} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s);
try{const r=await publish('http://127.0.0.1:8233','o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y',raw);console.log('PUBLISH',r.hash.slice(0,16),'updated',r.updated>0,'ok true');}catch(e){console.log('PUBLISH ERR',e.message);}
